import { describe, expect, it } from 'vitest';
import { createInitialState } from '../persistence/storage';
import { withCatalogEquipment } from './equipmentDefaults';
import { DEMO_BATTERIES, DEMO_INVERTERS, DEMO_PANELS } from './demoEquipment';
import { VERIFIED_BATTERIES, VERIFIED_INVERTERS, VERIFIED_PANELS } from './verifiedEquipment';
import { eligibleCatalog } from '../recommender/recommend';
import { EXTRA_EQUIPMENT } from './showcase';

describe('catálogo local para recomendaciones', () => {
  it('incluye fichas verificadas y equipos demo antes de las plantillas genéricas', () => {
    const base = createInitialState();
    expect(base.panels.every((panel) => panel.isReference)).toBe(true);

    const prepared = withCatalogEquipment(base);
    expect(prepared.panels).toEqual([...VERIFIED_PANELS, ...DEMO_PANELS, ...base.panels]);
    expect(prepared.batteries.slice(0, VERIFIED_BATTERIES.length + DEMO_BATTERIES.length))
      .toEqual([...VERIFIED_BATTERIES, ...DEMO_BATTERIES]);
    expect(prepared.inverters.slice(0, VERIFIED_INVERTERS.length + DEMO_INVERTERS.length))
      .toEqual([...VERIFIED_INVERTERS, ...DEMO_INVERTERS]);
    expect(prepared.inverters[0].mppt[0]).not.toBe(VERIFIED_INVERTERS[0].mppt[0]);

    // El escaparate provisional forma parte del mismo catálogo técnico que
    // recibe el recomendador; cada ficha se mantiene marcada como DEMO.
    for (const item of EXTRA_EQUIPMENT) {
      const collection = item.kind === 'panel' ? prepared.panels
        : item.kind === 'battery' ? prepared.batteries
          : item.kind === 'inverter' ? prepared.inverters : prepared.powerStations;
      expect(collection.some((entry) => entry.id === item.id && entry.isDemo === true)).toBe(true);
    }

    expect(prepared.panels.filter((item) => item.isDemo)).toHaveLength(
      DEMO_PANELS.length + EXTRA_EQUIPMENT.filter((item) => item.kind === 'panel').length,
    );
    expect(prepared.batteries.filter((item) => item.isDemo)).toHaveLength(
      DEMO_BATTERIES.length + 1 + EXTRA_EQUIPMENT.filter((item) => item.kind === 'battery').length,
    );
    expect(prepared.inverters.filter((item) => item.isDemo)).toHaveLength(
      DEMO_INVERTERS.length + 4 + EXTRA_EQUIPMENT.filter((item) => item.kind === 'inverter').length,
    );
    expect(DEMO_INVERTERS.filter((item) => item.ratedW <= 1000)).toHaveLength(4);
  });

  it('el recomendador sólo recibe fichas eléctricas completas', () => {
    const prepared = withCatalogEquipment(createInitialState());
    const eligible = eligibleCatalog({
      panels: prepared.panels,
      batteries: prepared.batteries,
      inverters: prepared.inverters,
      powerStations: prepared.powerStations,
    });

    expect(eligible.panels).toHaveLength(
      VERIFIED_PANELS.length + DEMO_PANELS.length + EXTRA_EQUIPMENT.filter((item) => item.kind === 'panel').length,
    );
    expect(eligible.batteries).toHaveLength(
      VERIFIED_BATTERIES.length + DEMO_BATTERIES.length + EXTRA_EQUIPMENT.filter((item) => item.kind === 'battery').length,
    );
    expect(eligible.batteries.every((battery) => (battery.maxDischargeA ?? 0) > 0)).toBe(true);
    expect(eligible.batteries.find((battery) => battery.id === 'ver-batt-srne-5')?.isDemo).toBe(true);

    // Todas las baterías provisionales deben superar el filtro técnico con
    // eficiencias explícitamente hipotéticas, sin perder la marca DEMO.
    const provisionalBatteries = EXTRA_EQUIPMENT.filter((item) => item.kind === 'battery');
    for (const item of provisionalBatteries) {
      const battery = eligible.batteries.find((candidate) => candidate.id === item.id);
      expect(battery).toMatchObject({
        chargeEff: 0.95,
        dischargeEff: 0.95,
        isDemo: true,
      });
      expect(battery?.note).toContain('DATOS PROVISIONALES PARA PRUEBAS');
    }

    // Las fichas que recibieron hipótesis temporales se marcan isDemo y
    // se incluyen completas para probar el motor, nunca como verificadas.
    expect(eligible.inverters).toHaveLength(
      VERIFIED_INVERTERS.length + DEMO_INVERTERS.length + EXTRA_EQUIPMENT.filter((item) => item.kind === 'inverter').length,
    );
    expect(eligible.powerStations).toHaveLength(prepared.powerStations.length);
    expect(eligible.inverters.some((item) => item.id === 'post-inv-powmr-8')).toBe(true);
    expect(eligible.inverters.some((item) => item.id === 'ver-inv-srne-10')).toBe(true);
    expect(eligible.inverters.some((item) => item.id === 'ver-inv-deye-5')).toBe(true);
    expect(eligible.inverters.every((item) => item.isDemo === true)).toBe(true);
    expect(eligible.inverters.every((item) =>
      item.maxPvChargeA! > 0 &&
      ((item.gridChargerW ?? 0) > 0 || (item.gridChargerA ?? 0) > 0) &&
      item.mppt.length > 0 && Array.isArray(item.acVoltages),
    )).toBe(true);
    expect(eligible.inverters.find((item) => item.id === 'post-inv-powmr-8')?.acVoltages).toEqual([]);
  });

  it('actualiza campos vacíos de fichas de prueba ya guardadas sin borrar valores del usuario', () => {
    const base = createInitialState();
    base.inverters.unshift(
      {
        ...DEMO_INVERTERS[0],
        ratedW: 777,
        maxPvChargeA: undefined,
        gridChargerA: undefined,
        mppt: [],
        acVoltages: [],
      },
      {
        ...VERIFIED_INVERTERS.find((item) => item.id === 'ver-inv-deye-5')!,
        maxPvChargeA: undefined,
        gridChargerA: undefined,
        gridChargerW: undefined,
        mppt: [],
        acVoltages: [],
        isDemo: false,
        note: 'Ficha antigua guardada.',
      },
    );
    base.batteries.unshift({ ...VERIFIED_BATTERIES[0], maxDischargeA: undefined });

    const prepared = withCatalogEquipment(base);
    const inverter = prepared.inverters.find((item) => item.id === DEMO_INVERTERS[0].id)!;
    const battery = prepared.batteries.find((item) => item.id === VERIFIED_BATTERIES[0].id)!;

    expect(inverter.ratedW).toBe(777);
    expect(inverter.maxPvChargeA).toBe(DEMO_INVERTERS[0].maxPvChargeA);
    expect(inverter.gridChargerA).toBe(DEMO_INVERTERS[0].gridChargerA);
    expect(inverter.mppt.length).toBeGreaterThan(0);
    expect(inverter.acVoltages).toEqual([110, 220]);
    const oldDeye = prepared.inverters.find((item) => item.id === 'ver-inv-deye-5')!;
    expect(oldDeye.isDemo).toBe(true);
    expect(oldDeye.maxPvChargeA).toBeGreaterThan(0);
    expect(oldDeye.gridChargerW).toBeGreaterThan(0);
    expect(oldDeye.note).toContain('FICHA SINTÉTICA TEMPORAL');
    expect(battery.maxDischargeA).toBe(VERIFIED_BATTERIES[0].maxDischargeA);
  });

  it('conserva fichas editadas sin duplicarlas', () => {
    const base = createInitialState();
    const saved = { ...VERIFIED_PANELS[0], note: 'Nota de mi instalación' };
    base.panels.unshift(saved);
    const prepared = withCatalogEquipment(base);
    expect(prepared.panels.filter((panel) => panel.id === saved.id)).toEqual([saved]);
    expect(withCatalogEquipment(prepared).panels).toBe(prepared.panels);
  });
});