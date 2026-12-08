import { describe, expect, it } from 'vitest';
import { LESSONS } from './lessons';
import { LEARN_TOPICS } from '../../domain/learn/topics';
import { PERIOD_DAYS, convertConsumption, kwhFromCycles, wattsFromLabel, wattsFromVoltsAmps } from '../../domain/calculator/consumption';
import { batteryNominalWh, durationHours, energyWh, totalLoadW, INVERTER_LOADS, DEFAULT_INVERTER_SELECTION } from '../../domain/learn/examples';

describe('lecciones de «Aprender»', () => {
  it('tienen todos los campos con texto', () => {
    expect(LESSONS.length).toBeGreaterThanOrEqual(10);
    for (const lesson of LESSONS) {
      for (const field of ['topic', 'icon', 'title', 'question', 'explanation', 'example'] as const) {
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

  it('inversor: olla + hornilla + aire suman 4.000 W', () => {
    expect(totalLoadW(INVERTER_LOADS, DEFAULT_INVERTER_SELECTION)).toBe(4000);
    expect(example('Inversor: potencia')).toContain('4.000 W');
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

describe('temas de las lecciones', () => {
  it('cada lección pertenece a un tema conocido y cada tema tiene lecciones', () => {
    const ids = LEARN_TOPICS.map((topic) => topic.id);
    for (const lesson of LESSONS) expect(ids, lesson.title).toContain(lesson.topic);
    for (const id of ids) expect(LESSONS.filter((lesson) => lesson.topic === id).length, id).toBeGreaterThan(0);
  });

  it('la sección de etiquetas explica año/mes/día, vatios, ciclos, V×A, BTU/h y el consumo real', () => {
    const titles = LESSONS.filter((lesson) => lesson.topic === 'etiquetas').map((lesson) => lesson.title).join(' | ');
    for (const topic of ['año', 'vatios', 'ciclo', 'Voltios', 'BTU', 'real']) expect(titles, topic).toContain(topic);
    expect(LESSONS.filter((lesson) => lesson.topic === 'etiquetas').length).toBeGreaterThanOrEqual(6);
  });
});

/** Los números de la sección de etiquetas coinciden con las funciones que usa la app. */
describe('lección de potencia de la placa', () => {
  const lesson = LESSONS.find((item) => item.title.startsWith('Voltios × amperios'))!;

  it('explica dónde encontrar la potencia y cómo medirla', () => {
    for (const phrase of ['placa técnica', 'V × A', 'vatímetro', 'arranque']) expect(lesson.explanation, phrase).toContain(phrase);
  });

  it('pertenece a la sección de etiquetas, a la que enlaza el editor del equipo', () => {
    expect(lesson.topic).toBe('etiquetas');
  });
});

describe('ejemplos de la sección de etiquetas', () => {
  const example = (start: string) => LESSONS.find((lesson) => lesson.title.startsWith(start))!.example;

  it('año, mes y día: 365 kWh/año = 1 kWh/día; 60 kWh/mes = casi 2 kWh/día y 720 kWh/año', () => {
    expect(PERIOD_DAYS.year).toBe(365);
    expect(convertConsumption(365, 'year', 'day')).toBeCloseTo(1, 9);
    expect(convertConsumption(365, 'year', 'month')).toBeCloseTo(30.4, 1);
    expect(convertConsumption(60, 'month', 'day')).toBeCloseTo(1.97, 2);
    expect(convertConsumption(60, 'month', 'year')).toBeCloseTo(720, 9);
    const text = example('Consumo por año');
    for (const value of ['1 kWh al día', '30,4 kWh', '720 kWh']) expect(text).toContain(value);
  });

  it('de kWh a vatios: 146 kWh/año con 5 h son 80 W y con 8 h, 50 W', () => {
    expect(wattsFromLabel({ kwh: 146, per: 'year' }, 5)).toBeCloseTo(80, 6);
    expect(wattsFromLabel({ kwh: 146, per: 'year' }, 8)).toBeCloseTo(50, 6);
    const text = example('De kWh a vatios');
    for (const value of ['400 Wh', '80 W', '50 W']) expect(text).toContain(value);
  });

  it('por ciclo: 0,8 kWh × 3 por semana ≈ 125 kWh/año; 1,2 kWh/h × 8 h = 9,6 kWh', () => {
    expect(kwhFromCycles(0.8, 3 * 52)).toBeCloseTo(124.8, 9);
    expect(kwhFromCycles(1.2, 8)).toBeCloseTo(9.6, 9);
    const text = example('Consumo por ciclo');
    for (const value of ['125 kWh', '9,6 kWh']) expect(text).toContain(value);
  });

  it('voltios × amperios: 220 × 5 = 110 × 10 = 1.100 W', () => {
    expect(wattsFromVoltsAmps(220, 5)).toBe(1100);
    expect(wattsFromVoltsAmps(110, 10)).toBe(1100);
    expect(example('Voltios × amperios')).toContain('1.100 W');
  });

  it('BTU/h: 12.000 ÷ 10 = 1.200 W y 12.000 ÷ 16 = 750 W', () => {
    expect(12000 / 10).toBe(1200);
    expect(12000 / 16).toBe(750);
    const text = example('BTU/h');
    for (const value of ['1.200 W', '750 W', 'EER 16']) expect(text).toContain(value);
  });
});
