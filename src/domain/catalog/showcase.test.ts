import { describe, expect, it } from 'vitest';
import { datasheet, offersFor, OFFERS, SHOWCASE } from './showcase';

describe('catálogo público', () => {
  it('marca lo que falta en una ficha incompleta', () => {
    const { rows, missing } = datasheet({ id: 'x', kind: 'inverter', brand: 'M', model: 'N', ratedW: 3000 });
    expect(rows).toEqual([{ label: 'Potencia continua', value: '3000 W' }]);
    expect(missing).toContain('Entradas MPPT');
    expect(missing).toContain('Ficha técnica del fabricante');
  });

  it('ordena los precios del más reciente al más antiguo', () => {
    const base = { equipmentId: 'a', seller: 's', price: 1, currency: 'USD' as const };
    expect(offersFor('a', [{ ...base, date: '2026-01-01' }, { ...base, date: '2026-02-01' }])[0].date).toBe('2026-02-01');
  });

  it('no tiene ids repetidos ni precios de equipos inexistentes', () => {
    const ids = SHOWCASE.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const offer of OFFERS) expect(ids).toContain(offer.equipmentId);
  });
});
