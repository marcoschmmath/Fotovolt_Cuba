import { describe, expect, it } from 'vitest';
import { LESSONS } from './lessons';
import { batteryNominalWh, durationHours, energyWh, totalLoadW, INVERTER_LOADS, DEFAULT_INVERTER_SELECTION } from '../../domain/learn/examples';

describe('lecciones de «Aprender»', () => {
  it('tienen todos los campos con texto', () => {
    expect(LESSONS.length).toBeGreaterThanOrEqual(10);
    for (const lesson of LESSONS) {
      for (const field of ['icon', 'title', 'question', 'explanation', 'example'] as const) {
        expect(lesson[field].trim().length, `${lesson.title}: ${field}`).toBeGreaterThan(0);
      }
    }
  });

  it('los títulos son únicos (se usan como clave de React)', () => {
    const titles = LESSONS.map((lesson) => lesson.title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('las preguntas son preguntas', () => {
    for (const lesson of LESSONS) expect(lesson.question.trim().startsWith('¿'), lesson.title).toBe(true);
  });

  it('cubren los conceptos que necesita quien compara ofertas', () => {
    const text = LESSONS.map((lesson) => lesson.title).join(' | ');
    for (const topic of ['Potencia', 'Energía', 'Batería', 'Inversor', 'Voltios', 'Amperios', 'Paneles', 'BMS', 'Autonomía', 'Pico']) {
      expect(text, topic).toContain(topic);
    }
  });

  it('explica cómo encontrar y medir la potencia de un equipo', () => {
    const topic = LESSONS.find((lesson) => lesson.title.startsWith('Potencia'))!;
    expect(topic.explanation).toContain('placa técnica');
    expect(topic.explanation).toContain('vatímetro');
    expect(topic.explanation).toContain('V × A');
  });

  it('incluye el tema técnico de etiquetas energéticas', () => {
    const topic = LESSONS.find((lesson) => lesson.title.startsWith('Etiquetas'))!;
    expect(topic.example).toContain('365 kWh/año');
    expect(topic.example).toContain('30 kWh/mes');
    expect(topic.explanation).toContain('potencia instantánea');
  });

  it('no usan términos de otra región', () => {
    const all = LESSONS.map((lesson) => `${lesson.explanation} ${lesson.example}`).join(' ');
    expect(all).not.toMatch(/frigor[ií]fico|congelador|bombilla\b/i);
  });
});

/** Los números de los ejemplos escritos deben coincidir con las funciones que los calculan. */
describe('ejemplos numéricos de las lecciones', () => {
  const example = (start: string) => LESSONS.find((lesson) => lesson.title.startsWith(start))!.example;

  it('energía: 50 W durante 10 h son 500 Wh y 1.000 W durante 6 min son 100 Wh', () => {
    expect(energyWh(50, 10)).toBe(500);
    expect(energyWh(1000, 6 / 60)).toBeCloseTo(100, 9);
    expect(example('Energía')).toContain('500 Wh');
    expect(example('Energía')).toContain('100 Wh');
  });

  it('batería: 5.120 Wh a 100 W duran 51,2 h', () => {
    expect(durationHours(5.12, 100)).toBeCloseTo(51.2, 9);
    expect(example('Batería')).toContain('51,2 horas');
    expect(Math.round(5120 * 0.8 * 0.9)).toBe(3686);
    expect(example('Batería')).toContain('3.686');
    expect(example('Batería')).toContain('36,9');
  });

  it('inversor: olla + hornilla + aire suman 3.700 W', () => {
    expect(totalLoadW(INVERTER_LOADS, DEFAULT_INVERTER_SELECTION)).toBe(3700);
    expect(example('Inversor: potencia')).toContain('3.700 W');
  });

  it('amperios-hora: 100 Ah valen 1.280, 2.560 y 5.120 Wh según el voltaje', () => {
    expect(batteryNominalWh(12.8, 100)).toBeCloseTo(1280, 9);
    expect(batteryNominalWh(25.6, 100)).toBeCloseTo(2560, 9);
    expect(batteryNominalWh(51.2, 100)).toBeCloseTo(5120, 9);
    for (const value of ['1.280 Wh', '2.560 Wh', '5.120 Wh']) expect(example('Amperios-hora')).toContain(value);
  });

  it('corriente: 1.200 W son 100 A a 12 V, 50 A a 24 V y 25 A a 48 V', () => {
    expect(1200 / 12).toBe(100);
    expect(1200 / 24).toBe(50);
    expect(1200 / 48).toBe(25);
    const text = example('Amperios (A)');
    for (const value of ['100 A', '50 A', '25 A']) expect(text).toContain(value);
  });

  it('autonomía: 1.000 Wh con dos ventiladores de 50 W duran 10 h; con cuatro, 5 h', () => {
    expect(durationHours(1, 2 * 50)).toBe(10);
    expect(durationHours(1, 4 * 50)).toBe(5);
    expect(example('Autonomía')).toContain('10 horas');
    expect(example('Autonomía')).toContain('5 horas');
  });
});
