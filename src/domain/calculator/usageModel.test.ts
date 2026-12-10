import { describe, expect, it } from 'vitest';
import { APPLIANCE_TEMPLATES, templateToAppliance } from '../catalog/appliances';
import { defaultCookingActivities, type CookingActivity } from '../household/types';
import { startLabelInput, startPowerInput } from './applianceInput';
import { eventDurationH, resolveCookingEquipment, usageDailyKwh, usageEvent } from './consumption';
import { analyzeEnergy, buildDailyDemand, effectivePowerW } from './energy';
import { appliance, params } from '../../test/fixtures';
import type { Appliance } from '../core/types';

const template = (name: string, over: Partial<Appliance> = {}): Appliance => ({
  ...templateToAppliance(APPLIANCE_TEMPLATES.find((item) => item.name === name)!, name),
  ...over,
});
const meal = (id: CookingActivity['id'], applianceIds: string[]): CookingActivity => ({
  ...defaultCookingActivities().find((item) => item.id === id)!,
  applianceIds,
});

describe('la demanda integra el modelo de uso con los márgenes de diseño', () => {
  it.each([
    'Nevera', 'Televisión', 'Bombillas LED', 'Ventilador',
    'Lavadora', 'Cafetera', 'Hervidor de agua', 'Arrocera familiar', 'Microondas', 'Bomba de agua',
    'Plancha de ropa', 'Carga de teléfonos móviles',
  ])('%s', (name) => {
    const item = template(name);
    const modelKwh = usageDailyKwh(item, effectivePowerW(item, params()));
    expect(analyzeEnergy([item], params()).dailyKwh).toBeCloseTo(modelKwh * 1.15, 3);
  });

  it.each([
    ['Aire acondicionado convencional', 6.12, 7.55735],
    ['Split inverter', 3.15, 4.02723],
  ])('%s: la modulación eleva el ciclo por encima de su mínimo sin superar el 100 %%', (name, nominalKwh, designKwh) => {
    const item = template(name);
    expect(usageDailyKwh(item, effectivePowerW(item, params()))).toBeCloseTo(nominalKwh, 3);
    // Integración en pasos de 15 min: ciclo de plantilla como piso,
    // crestas de modulación limitadas al 100 % y 15 % de margen energético.
    expect(analyzeEnergy([item], params()).dailyKwh).toBeCloseTo(designKwh, 4);
  });

  it('cambiar los BTU/h estimados cambia la potencia que se usa en el cálculo', () => {
    const ac = template('Aire acondicionado convencional', { btuPerHour: 18000, powerIsEstimate: true });
    expect(effectivePowerW(ac, params())).toBe(1800); // 18.000 BTU/h ÷ EER 10
    const originalKwh = analyzeEnergy([template('Aire acondicionado convencional')], params()).dailyKwh;
    expect(analyzeEnergy([ac], params()).dailyKwh).toBeCloseTo(originalKwh * (1800 / 1200), 6);
  });

  it('una potencia corregida con la placa manda sobre los BTU/h', () => {
    const ac = template('Aire acondicionado convencional', { btuPerHour: 18000, powerIsEstimate: false, powerW: 1500 });
    expect(effectivePowerW(ac, params())).toBe(1500);
  });
});

describe('un evento nunca pide menos tiempo que energía ÷ potencia', () => {
  it('la duración declarada se amplía si no cabe la energía a la potencia máxima', () => {
    expect(eventDurationH(5, 900, 0.1)).toBeCloseTo(0.1 / 0.9, 9); // 6,67 min mínimos
    expect(eventDurationH(60, 2100, 0.6)).toBe(1); // la declarada ya es mayor
  });

  it('la potencia media del evento no supera la máxima en ninguna plantilla', () => {
    for (const item of APPLIANCE_TEMPLATES.map((entry) => templateToAppliance(entry, entry.name))) {
      const event = usageEvent(item);
      if (!event || event.energyKwh <= 0 || event.powerW <= 0) continue;
      expect((event.energyKwh * 1000) / event.durationH, item.name).toBeLessThanOrEqual(event.powerW + 1e-6);
    }
  });
});

describe('el consumo de etiqueta manda en todos los modelos', () => {
  const rice = (over: Partial<Appliance> = {}) =>
    template('Arrocera familiar', { id: 'rice', ...over });
  const label = (kwh: number, per: 'day' | 'year' = 'day') => ({ consumption: { kwh, per } });

  it('por uso: 0,40 kWh/día de etiqueta sustituyen a los 0,50 que daba el modelo, en pantalla y en el motor', () => {
    const item = rice(label(0.4));
    expect(usageDailyKwh(item)).toBeCloseTo(0.4, 6);
    expect(analyzeEnergy([item], params()).dailyKwh).toBeCloseTo(0.4, 3);
  });

  it('ciclo semanal: 0,30 kWh/día de etiqueta, reflejados en el motor', () => {
    const item = template('Lavadora', label(0.3));
    expect(usageDailyKwh(item)).toBeCloseTo(0.3, 6);
    expect(analyzeEnergy([item], params()).dailyKwh).toBeCloseTo(0.3, 3);
  });

  it('continuo: 365 kWh/año conservan 1 kWh/día', () => {
    const item = template('Nevera', label(365, 'year'));
    expect(usageDailyKwh(item)).toBeCloseTo(1, 6);
    expect(analyzeEnergy([item], params()).dailyKwh).toBeCloseTo(1, 3);
  });

  it('ventana horaria: la etiqueta reparte su energía dentro de la ventana', () => {
    const item = template('Ventilador', label(0.3));
    expect(analyzeEnergy([item], params()).dailyKwh).toBeCloseTo(0.3, 3);
  });

  it('la etiqueta no cambia la potencia máxima de un equipo por uso', () => {
    const item = rice({ ...label(0.4), instantaneousPowerSource: 'known' });
    expect(effectivePowerW(item, params())).toBe(700);
    const peak = Math.max(...buildDailyDemand([item], params()).map((i) => i.instantaneousW ?? 0));
    expect(peak).toBe(700);
  });
});

describe('volver a «potencia» tras editar la etiqueta', () => {
  it('por uso: la energía editada pasa al modelo y no reaparece la anterior', () => {
    const edited = { ...template('Arrocera familiar', { id: 'rice' }), consumption: { kwh: 0.4, per: 'day' as const } };
    const back = { ...edited, ...startPowerInput(edited, params()) };
    expect(back.consumption).toBeUndefined();
    expect(usageDailyKwh(back)).toBeCloseTo(0.4, 6); // y no los 0,50 de antes
  });

  it('ciclo semanal y continuo igual', () => {
    const wash = { ...template('Lavadora'), consumption: { kwh: 0.3, per: 'day' as const } };
    expect(usageDailyKwh({ ...wash, ...startPowerInput(wash, params()) })).toBeCloseTo(0.3, 6);
    const fridge = { ...template('Nevera'), consumption: { kwh: 365, per: 'year' as const } };
    expect(usageDailyKwh({ ...fridge, ...startPowerInput(fridge, params()) })).toBeCloseTo(1, 6);
  });

  it('ir a etiqueta y volver sin editar conserva la energía', () => {
    const rice = template('Arrocera familiar', { id: 'rice' });
    const there = { ...rice, ...startLabelInput(rice, params()) };
    const back = { ...there, ...startPowerInput(there, params()) };
    expect(usageDailyKwh(back)).toBeCloseTo(usageDailyKwh(rice), 1);
  });
});

describe('equipos con ciclo semanal asociados a comidas', () => {
  const weekly = (name: string, id: string) => template(name, { id });
  const dailyOf = (item: Appliance) => usageDailyKwh(item);

  it.each([
    ['Horno eléctrico', 1, 0.9 / 7],
    ['Sartén eléctrico', 2, 0.3 * 2 / 7],
    ['Freidora de aire', 3, 0.2 * 3 / 7],
  ])('«%s» asociado a una comida no se convierte en 7 ciclos por semana', (name, cycles, expectedDaily) => {
    const item = weekly(name, 'eq');
    const sameCycles = item.usage?.kind === 'weekly-cycle' ? item.usage.cyclesPerWeek : cycles;
    const activities = [meal('lunch', ['eq'])];
    const resolved = resolveCookingEquipment(activities[0], [item], activities);
    expect(resolved.energyPerEventKwh).toBeCloseTo(expectedDaily * 1.15, 6);
    expect(dailyOf(item)).toBeCloseTo(expectedDaily, 3);
    expect(sameCycles).toBe(cycles);
  });

  it('con varias comidas, el consumo medio del día se reparte entre ellas (no se multiplica)', () => {
    const fryer = weekly('Freidora de aire', 'fryer');
    const activities = [meal('lunch', ['fryer']), meal('dinner', ['fryer'])];
    const perMeal = activities.map((activity) => resolveCookingEquipment(activity, [fryer], activities).energyPerEventKwh);
    expect(perMeal[0]).toBeCloseTo((3 * 0.2 * 1.15) / (7 * 2), 6);
    expect(perMeal[1]).toBeCloseTo(perMeal[0], 6);
    expect((perMeal[0] + perMeal[1]) * 7).toBeCloseTo(0.6 * 1.15, 6);
  });

  it('la potencia de diseño de la comida aplica margen al equipo no verificado', () => {
    const fryer = weekly('Freidora de aire', 'fryer');
    const activities = [meal('lunch', ['fryer']), meal('dinner', ['fryer'])];
    expect(resolveCookingEquipment(activities[0], [fryer], activities).powerW).toBe(1500 * 1.25);
  });

  it('un equipo por uso conserva la energía de un uso con margen en cada comida asociada', () => {
    const rice = template('Arrocera familiar', { id: 'rice', usage: { kind: 'per-use', usesPerDay: 2, energyPerUseKwh: 0.25, durationMinutes: 21.43, powerW: 700 } });
    const activities = [meal('lunch', ['rice']), meal('dinner', ['rice'])];
    expect(resolveCookingEquipment(activities[0], [rice], activities).energyPerEventKwh).toBeCloseTo(0.25 * 1.15, 6);
  });

  it('con consumo de etiqueta la energía diaria de la etiqueta se reparte entre las comidas', () => {
    const rice = template('Arrocera familiar', { id: 'rice', consumption: { kwh: 0.4, per: 'day' } });
    const activities = [meal('lunch', ['rice']), meal('dinner', ['rice'])];
    const total = activities.reduce((sum, activity) => sum + resolveCookingEquipment(activity, [rice], activities).energyPerEventKwh, 0);
    expect(total).toBeCloseTo(0.4, 6);
  });

  it('un equipo sin modelo por evento trabaja lo que dura la comida', () => {
    const plain = appliance({ id: 'plain', category: 'Cocina', powerW: 1000, quantity: 1 });
    const lunch = meal('lunch', ['plain']);
    const resolved = resolveCookingEquipment(lunch, [plain], [lunch]);
    expect(resolved.powerW).toBe(1000);
    expect(resolved.durationMinutes).toBe(lunch.durationMinutes);
  });
});

it('una etiqueta conserva sus kWh aunque el Split sea modulado', () => {
  const split = template('Split inverter', { consumption: { kwh: 3, per: 'day' } });
  expect(analyzeEnergy([split], params()).dailyKwh).toBeCloseTo(3, 8);
});
