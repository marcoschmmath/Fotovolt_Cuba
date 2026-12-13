import { describe, expect, it } from 'vitest';
import { DEMO_BATTERIES, DEMO_INVERTERS, DEMO_PANELS } from '../catalog/demoEquipment';
import { VERIFIED_BATTERIES, VERIFIED_INVERTERS, VERIFIED_PANELS } from '../catalog/verifiedEquipment';
import { systemParams } from '../system/types';
import { DEFAULT_COOKING, defaultCookingActivities, type HouseholdProfile } from '../household/types';
import { TIER_IDS, householdForTier } from '../household/tiers';
import { evaluateSystem, hasUnservedEnergy } from '../simulator/scenarioGrid';
import { appliance } from '../../test/fixtures';
import { MIN_SIZE_STEP, RECOMMENDER_LIMITS, createRecommendationSequence, electricalCandidates, isLargerKit, kitSize, lastKit, recommend, recommendAll, type RecommendedKit } from './recommend';
import { groupRecommendations } from './groups';
import { createRequirement, type Kit } from './meets';

/**
 * Los tres niveles forman una escalera física: cada kit crece al menos un 10 %
 * en inversor, batería o paneles, sin reducir ninguna de las otras magnitudes.
 * Se puede reutilizar el modelo con más unidades; nunca se repite el mismo kit.
 */
const params = systemParams();
const catalog = {
  panels: [...DEMO_PANELS, ...VERIFIED_PANELS],
  batteries: [...DEMO_BATTERIES, ...VERIFIED_BATTERIES],
  inverters: [...DEMO_INVERTERS, ...VERIFIED_INVERTERS],
};

function house(change: Partial<HouseholdProfile> = {}): HouseholdProfile {
  return {
    id: 'h',
    name: 'Casa',
    appliances: [
      appliance({ id: 'nevera', powerW: 150, hoursPerDay: 24, schedule: 'both' }),
      appliance({ id: 'tv', powerW: 120, hoursPerDay: 4, schedule: 'night', priority: 'discretionary' }),
      appliance({ id: 'bomba', name: 'Bomba de agua', category: 'Bombeo', powerW: 500, hoursPerDay: 0.7, schedule: 'day', priority: 'important', surgeFactor: 3 }),
    ],
    cooking: { ...DEFAULT_COOKING },
    activities: defaultCookingActivities(),
    night: { essentialIds: ['nevera'] },
    createdAt: '',
    updatedAt: '',
    ...change,
  };
}
/** Una casa que sólo tiene una nevera: los tres niveles piden lo mismo. */
const fridgeOnly = () => house({ appliances: [appliance({ id: 'nevera', powerW: 150, hoursPerDay: 24, schedule: 'both' })] });

const key = (kit: Kit | null) =>
  kit ? [kit.panel.id, kit.panelCount, kit.battery.id, kit.batteryCount, kit.inverter.id].join('|') : 'sin kit';

let cache: ReturnType<typeof recommendAll> | null = null;
const ladder = () => (cache ??= recommendAll(house(), catalog, params));
const kits = () => ladder().map((result) => result.kit as RecommendedKit);

describe('secuencia incremental', () => {
  it('produce los mismos niveles que recommendAll y termina al completar los tres', () => {
    const sequence = createRecommendationSequence(house(), catalog, params);
    const incremental: ReturnType<typeof recommendAll> = [];
    let result = sequence.next();
    while (result) {
      incremental.push(result);
      result = sequence.next();
    }
    expect(incremental).toEqual(recommendAll(house(), catalog, params));
    expect(sequence.next()).toBeUndefined();
  });
});

describe('escalera de kits', () => {
  it('devuelve los tres niveles en orden y con kit', () => {
    expect(ladder().map((result) => result.tier)).toEqual(TIER_IDS);
    for (const result of ladder()) expect(result.kit, result.tier).not.toBeNull();
  });

  it('cada kit es mayor que el anterior en al menos una magnitud física', () => {
    const [first, second, third] = kits();
    expect(isLargerKit(kitSize(second), kitSize(first))).toBe(true);
    expect(isLargerKit(kitSize(third), kitSize(second))).toBe(true);
    for (let index = 1; index < 3; index += 1) {
      const before = kitSize(kits()[index - 1]);
      const now = kitSize(kits()[index]);
      expect(now.inverterW > before.inverterW || now.batteryKwh > before.batteryKwh || now.pvW > before.pvW).toBe(true);
    }
  });

  it('el aumento no es cosmético: al menos un 10 % más de inversor, batería o paneles', () => {
    expect(MIN_SIZE_STEP).toBeGreaterThanOrEqual(0.1);
    for (let index = 1; index < 3; index += 1) {
      const before = kitSize(kits()[index - 1]);
      const now = kitSize(kits()[index]);
      const grew = Math.max(now.inverterW / before.inverterW, now.batteryKwh / before.batteryKwh, now.pvW / before.pvW);
      expect(grew).toBeGreaterThanOrEqual(1 + MIN_SIZE_STEP - 1e-9);
    }
  });

  it('ningún nivel tiene menos inversor, batería ni paneles que el anterior', () => {
    for (let index = 1; index < 3; index += 1) {
      const before = kitSize(kits()[index - 1]);
      const now = kitSize(kits()[index]);
      expect(now.inverterW).toBeGreaterThanOrEqual(before.inverterW);
      expect(now.batteryKwh).toBeGreaterThanOrEqual(before.batteryKwh - 1e-9);
      expect(now.pvW).toBeGreaterThanOrEqual(before.pvW);
    }
  });

  it('el último kit es el mayor de los tres en las tres magnitudes', () => {
    const sizes = kits().map(kitSize);
    const last = sizes[2];
    for (const size of sizes) {
      expect(last.inverterW).toBeGreaterThanOrEqual(size.inverterW);
      expect(last.batteryKwh).toBeGreaterThanOrEqual(size.batteryKwh - 1e-9);
      expect(last.pvW).toBeGreaterThanOrEqual(size.pvW);
    }
  });

  it('los tres kits tienen configuraciones físicas distintas, aunque reutilicen modelos', () => {
    expect(new Set(kits().map(key)).size).toBe(3);
    expect(groupRecommendations(ladder())).toHaveLength(3);
  });

  it('cada kit cumple de verdad el nivel para el que se propone', () => {
    for (const result of ladder()) {
      const kit = result.kit!;
      const evaluation = evaluateSystem({
        household: householdForTier(house(), result.tier),
        system: {
          id: 's', householdProfileId: 'h', name: '', panelId: kit.panel.id, panelCount: kit.panelCount,
          batteryId: kit.battery.id, batteryCount: kit.batteryCount, inverterId: kit.inverter.id,
          installationType: 'hybrid', params, origin: 'user', createdAt: '', updatedAt: '',
        },
        panel: kit.panel, battery: kit.battery, inverter: kit.inverter,
      });
      const usual = evaluation.behaviors.usual;
      const blackout = usual.blackout;
      expect(kit.blackoutAssessment, `${result.tier} siempre evalúa 24 h sin red`).toBeDefined();
      expect(kit.blackoutAssessment!.passed, `${result.tier} informa su prueba de apagón`).toBe(
        blackout.balanceValid && !hasUnservedEnergy(blackout.unservedKwh) && blackout.cookingMealsUnmet === 0,
      );
      if (result.tier === 'blackout') {
        expect(kit.blackoutAssessment!.passed, 'el nivel de 24 h sin red exige superar el apagón').toBe(true);
      }
      expect(usual.scenarios, result.tier).toHaveLength(24);
      expect(usual.balanceValid, result.tier).toBe(true);
      expect(usual.energySustainable, result.tier).toBe(true);
      expect(usual.cookingMealsUnmetWorst, result.tier).toBe(0);
      for (const scenario of usual.scenarios) {
        expect(hasUnservedEnergy(scenario.unservedKwh), `${result.tier}: ${scenario.label}`).toBe(false);
        expect(scenario.cookingMealsUnmet, `${result.tier}: ${scenario.label}`).toBe(0);
        expect(scenario.finalSoc, `${result.tier}: ${scenario.label}`).toBeGreaterThanOrEqual(usual.initialSoc - 1e-9);
      }
    }
  }, 60_000);

  it('los paneles se ajustan al kit mayor: son los mínimos válidos que cumplen', () => {
    ladder().forEach((result, index) => {
      const kit = result.kit!;
      const profile = householdForTier(house(), result.tier);
      const { meets } = createRequirement(profile, params, result.tier === 'blackout');
      expect(meets(kit), `${result.tier} cumple su nivel`).toBe(true);
      // Conteos de paneles eléctricamente válidos para este inversor y esta batería.
      const candidate = electricalCandidates(profile, catalog, params, () => 0).find(
        ({ base }) =>
          base.panel.id === kit.panel.id && base.battery.id === kit.battery.id &&
          base.inverter.id === kit.inverter.id && base.batteryCount === kit.batteryCount,
      );
      expect(candidate, `${result.tier} está entre los candidatos`).toBeDefined();
      const floorW = index > 0 ? kitSize(kits()[index - 1]).pvW : 0;
      for (const count of candidate!.panelCounts.filter((n) => n < kit.panelCount && n * kit.panel.powerW >= floorW)) {
        expect(meets({ ...kit, panelCount: count }), `${result.tier} con ${count} paneles`).toBe(false);
      }
    });
  }, 60_000);

  it('el primer nivel es el mismo kit que da el recomendador sin escalera', () => {
    expect(key(ladder()[0].kit)).toBe(key(recommend(house(), catalog, params, 'essential').kit));
  });

  it('con kit previo nunca devuelve algo menor', () => {
    const essential = kits()[0];
    const again = recommend(house(), catalog, params, 'normal', { previous: essential }).kit!;
    expect(isLargerKit(kitSize(again), kitSize(essential), 0)).toBe(true);
    expect(again.inverter.ratedW).toBeLessThanOrEqual(5000);
  }, 60_000);

  it('no recomienda un kit con menos potencia fotovoltaica si no puede conservar el nivel anterior', () => {
    const previous: Kit = {
      panel: VERIFIED_PANELS[0],
      panelCount: 8,
      battery: VERIFIED_BATTERIES.find((item) => item.nominalKwh >= 10) ?? VERIFIED_BATTERIES[0],
      batteryCount: 4,
      inverter: VERIFIED_INVERTERS.find((item) => item.ratedW >= 10_000)!,
    };
    const result = recommend(fridgeOnly(), {
      panels: [VERIFIED_PANELS[0]],
      batteries: [VERIFIED_BATTERIES[0]],
      inverters: VERIFIED_INVERTERS.filter((item) => item.id === 'ver-inv-growatt-5'),
    }, params, 'normal', { previous });

    expect(result.kit).toBeNull();
    expect(result.reason).toContain('mantenga o aumente el tamaño del kit anterior');
  }, 60_000);

  it('lastKit devuelve el último kit encontrado y undefined si no hay ninguno', () => {
    expect(lastKit([])).toBeUndefined();
    expect(key(lastKit(ladder())!)).toBe(key(kits()[2]));
    expect(key(lastKit(ladder().slice(0, 1))!)).toBe(key(kits()[0]));
  });
});

describe('cuando sólo hay un modelo pero se puede ampliar el campo solar', () => {
  const single = {
    panels: VERIFIED_PANELS.filter((panel) => panel.imppA < 18).slice(0, 1),
    batteries: VERIFIED_BATTERIES.filter((battery) => battery.id === 'ver-batt-must-10'),
    inverters: VERIFIED_INVERTERS.filter((inverter) => inverter.id === 'ver-inv-growatt-5'),
  };
  /** Un único modelo por componente: el crecimiento sólo puede venir de más paneles. */
  const withoutRoomToGrow = <T,>(run: () => T): T => {
    const saved = RECOMMENDER_LIMITS.maxBatteries;
    RECOMMENDER_LIMITS.maxBatteries = 1;
    try {
      return run();
    } finally {
      RECOMMENDER_LIMITS.maxBatteries = saved;
    }
  };

  it('permite reutilizar el mismo inversor y batería cuando aumenta el campo solar', () => {
    const results = withoutRoomToGrow(() => recommendAll(fridgeOnly(), single, params));
    expect(results.map(({ tier, kit }) => [tier, kit !== null])).toEqual([
      ['essential', false], ['normal', true], ['blackout', true],
    ]);
    const normal = results[1].kit!;
    const blackout = results[2].kit!;
    expect(blackout.inverter.id).toBe(normal.inverter.id);
    expect(blackout.battery.id).toBe(normal.battery.id);
    expect(blackout.panel.id).toBe(normal.panel.id);
    expect(blackout.panelCount).toBeGreaterThan(normal.panelCount);
    expect(isLargerKit(kitSize(blackout), kitSize(normal))).toBe(true);
    const groups = groupRecommendations(results);
    expect(groups).toHaveLength(3);
    expect(groups.map((group) => group.tiers)).toEqual([['essential'], ['normal'], ['blackout']]);
  }, 60_000);

  it('mantiene la restricción esencial y amplía físicamente el nivel superior', () => {
    const profile = fridgeOnly();
    const results = withoutRoomToGrow(() => recommendAll({
      ...profile,
      appliances: [...profile.appliances, appliance({ id: 'equipo-diurno', powerW: 450, hoursPerDay: 4, startHour: 10, priority: 'discretionary' })],
    }, single, params));
    expect(results[0].kit).toBeNull();
    expect(results[1].kit).not.toBeNull();
    expect(results[2].kit).not.toBeNull();
    expect(isLargerKit(kitSize(results[2].kit!), kitSize(results[1].kit!))).toBe(true);
    expect(results[2].kit!.inverter.id).toBe(results[1].kit!.inverter.id);
    const groups = groupRecommendations(results);
    expect(groups.map((group) => group.tiers)).toEqual([['essential'], ['normal'], ['blackout']]);
  }, 60_000);
});

describe('niveles sin kit', () => {
  const onlyOptional = () =>
    house({
      appliances: [appliance({ id: 'tv', powerW: 120, hoursPerDay: 4, schedule: 'night', priority: 'discretionary' })],
      night: { essentialIds: [] },
    });

  it('un nivel vacío no impide calcular los siguientes ni rompe la escalera', () => {
    const results = recommendAll(onlyOptional(), catalog, params);
    expect(results.map((result) => result.kit === null)).toEqual([true, true, false]);
    expect(lastKit(results.slice(0, 2))).toBeUndefined();
  }, 60_000);

  it('los niveles vacíos con el mismo motivo se muestran juntos', () => {
    const groups = groupRecommendations(recommendAll(onlyOptional(), catalog, params));
    expect(groups.map((group) => group.tiers)).toEqual([['essential', 'normal'], ['blackout']]);
  }, 60_000);
});

describe('isLargerKit', () => {
  const base = { inverterW: 5000, batteryKwh: 5.12, pvW: 2000 };

  it('el mismo kit no es mayor', () => {
    expect(isLargerKit(base, base)).toBe(false);
  });

  it('más inversor o más batería, sin perder paneles, sí es mayor', () => {
    expect(isLargerKit({ ...base, inverterW: 8000 }, base)).toBe(true);
    expect(isLargerKit({ ...base, batteryKwh: 10.24 }, base)).toBe(true);
  });

  it('un aumento menor que el escalón mínimo no cuenta', () => {
    expect(isLargerKit({ ...base, inverterW: 5200 }, base)).toBe(false); // +4 %
    expect(isLargerKit({ ...base, batteryKwh: 5.374 }, base)).toBe(false); // +5 %
    expect(isLargerKit({ ...base, inverterW: 5500 }, base)).toBe(true); // +10 %
    expect(isLargerKit({ ...base, inverterW: 5200 }, base, 0)).toBe(true);
  });

  it('perder batería, inversor o paneles lo descarta aunque otra magnitud crezca', () => {
    expect(isLargerKit({ ...base, inverterW: 10000, batteryKwh: 2.56 }, base)).toBe(false);
    expect(isLargerKit({ ...base, batteryKwh: 10.24, inverterW: 3000 }, base)).toBe(false);
    expect(isLargerKit({ ...base, inverterW: 8000, pvW: 1500 }, base)).toBe(false);
  });

  it('kitSize suma baterías y paneles', () => {
    const kit = { panel: VERIFIED_PANELS[0], panelCount: 4, battery: VERIFIED_BATTERIES[0], batteryCount: 2, inverter: VERIFIED_INVERTERS[0] };
    expect(kitSize(kit)).toEqual({
      inverterW: VERIFIED_INVERTERS[0].ratedW,
      batteryKwh: 2 * VERIFIED_BATTERIES[0].nominalKwh,
      pvW: 4 * VERIFIED_PANELS[0].powerW,
    });
  });
});
