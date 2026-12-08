import { describe, expect, it } from 'vitest';
import { APPLIANCE_TEMPLATES, templateToAppliance } from '../catalog/appliances';
import { buildDailyDemand, maxSimultaneousW, shedBeyondCapacity, type DemandSpan } from './energy';
import { params } from '../../test/fixtures';
import type { Appliance, Priority } from '../core/types';

const span = (powerW: number, from: number, to: number, priority: Priority = 'important', id = 'x'): DemandSpan => ({
  id, name: id, priority, powerW, known: true, energyKwh: (powerW * (to - from)) / 1000, from, to,
});
const template = (name: string, over: Partial<Appliance> = {}): Appliance => ({
  ...templateToAppliance(APPLIANCE_TEMPLATES.find((item) => item.name === name)!, name),
  ...over,
});

describe('potencia simultánea real dentro de un intervalo', () => {
  it('suma sólo lo que coincide en el tiempo', () => {
    expect(maxSimultaneousW([span(900, 8, 8.1), span(1500, 8.2, 8.24)])).toBe(1500);
    expect(maxSimultaneousW([span(900, 8, 8.1), span(1500, 8.05, 8.2)])).toBe(2400);
  });

  it('un tramo que acaba cuando empieza otro no coincide con él', () => {
    expect(maxSimultaneousW([span(900, 8, 8.1), span(1500, 8.1, 8.2)])).toBe(1500);
  });

  it('sin tramos no hay potencia; con uno, la suya', () => {
    expect(maxSimultaneousW([])).toBe(0);
    expect(maxSimultaneousW([span(300, 0, 1)])).toBe(300);
  });

  it('buildDailyDemand: cafetera y hervidor separados 12 min no se suman, aunque compartan el intervalo de 15', () => {
    const coffee = template('Cafetera', { id: 'cafe', startHour: 8 });
    const kettle = template('Hervidor de agua', { id: 'kettle', startHour: 8.2 });
    const interval = buildDailyDemand([coffee, kettle], params()).find((item) => item.hour > 8 && item.hour < 8.25)!;
    expect(interval.instantaneousW).toBe(1500);
    expect(interval.totalW).toBeLessThan(900); // la media del intervalo es mucho menor
  });

  it('buildDailyDemand: si coinciden, sí se suman', () => {
    const coffee = template('Cafetera', { id: 'cafe', startHour: 8 });
    const kettle = template('Hervidor de agua', { id: 'kettle', startHour: 8.05 });
    const interval = buildDailyDemand([coffee, kettle], params()).find((item) => item.hour > 8 && item.hour < 8.25)!;
    expect(interval.instantaneousW).toBe(2400);
  });

  it('la energía de los tramos de un intervalo es la que da su media', () => {
    const coffee = template('Cafetera', { id: 'cafe', startHour: 8 });
    const interval = buildDailyDemand([coffee], params()).find((item) => item.hour > 8 && item.hour < 8.25)!;
    const kwh = (interval.spans ?? []).reduce((sum, item) => sum + item.energyKwh, 0);
    expect((interval.totalW * 0.25) / 1000).toBeCloseTo(kwh, 9);
  });

  it('un equipo cuya potencia sólo se conoce por etiqueta no se cuenta como pico conocido', () => {
    const fridge = { ...template('Nevera'), consumption: { kwh: 365, per: 'year' as const }, instantaneousPowerSource: 'unknown' as const };
    const interval = buildDailyDemand([fridge], params())[10];
    expect(interval.instantaneousW).toBe(0);
    expect(interval.totalW).toBeGreaterThan(0);
  });
});

describe('qué cabe en la capacidad de entrega', () => {
  it('si todo cabe, no se deja de atender nada', () => {
    expect(shedBeyondCapacity([span(500, 8, 9), span(400, 8, 9)], 1000)).toEqual([0, 0]);
  });

  it('un equipo que no cabe no recibe «media potencia»: no se atiende entero', () => {
    const [shed] = shedBeyondCapacity([span(900, 8, 8.1)], 500);
    expect(shed).toBeCloseTo(0.09, 6);
  });

  it('se atiende primero lo crítico y luego lo prescindible', () => {
    const spans = [span(800, 8, 9, 'discretionary', 'tv'), span(800, 8, 9, 'critical', 'fridge')];
    const shed = shedBeyondCapacity(spans, 1000);
    expect(shed[1]).toBe(0);
    expect(shed[0]).toBeCloseTo(0.8, 6);
  });

  it('a igual prioridad caben primero los de menos potencia', () => {
    const spans = [span(900, 8, 9, 'important', 'big'), span(300, 8, 9, 'important', 'small'), span(600, 8, 9, 'important', 'mid')];
    const shed = shedBeyondCapacity(spans, 1000);
    expect(shed[1]).toBe(0);
    expect(shed[2]).toBe(0);
    expect(shed[0]).toBeCloseTo(0.9, 6);
  });

  it('sólo se deja de atender el tramo en que coinciden', () => {
    const spans = [span(800, 8, 9, 'critical', 'a'), span(800, 8.5, 9.5, 'important', 'b')];
    const shed = shedBeyondCapacity(spans, 1000);
    expect(shed[0]).toBe(0);
    expect(shed[1]).toBeCloseTo(0.8 * 0.5, 6); // medio tramo de b, el que coincide con a
  });

  it('sin tramos no hay nada que dejar de atender', () => {
    expect(shedBeyondCapacity([], 1000)).toEqual([]);
  });
});
