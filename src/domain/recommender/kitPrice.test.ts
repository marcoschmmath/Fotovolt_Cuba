import { describe, expect, it } from 'vitest';
import { sampleKits } from '../../test/recommenderFixtures';
import { kitPrices } from './kitPrice';

describe('precios comerciales de kits', () => {
  it('combina la oferta más barata de cada componente aunque proceda de vendedores distintos', () => {
    const kit = sampleKits(42, 1)[0];
    const offers = [
      { equipmentId: kit.panel.id, seller: 'Paneles A', price: 125, currency: 'USD' as const, date: '2026-12-01', provinces: ['camaguey' as const] },
      { equipmentId: kit.panel.id, seller: 'Paneles B', price: 110, currency: 'USD' as const, date: '2026-12-05', provinces: ['camaguey' as const] },
      { equipmentId: kit.battery.id, seller: 'Baterías C', price: 500, currency: 'USD' as const, date: '2026-12-02', provinces: ['camaguey' as const] },
      { equipmentId: kit.inverter.id, seller: 'Inversores D', price: 300, currency: 'USD' as const, date: '2026-12-03', provinces: ['camaguey' as const] },
    ];
    const [price] = kitPrices(kit, offers);
    expect(price.amount).toBe(kit.panelCount * 110 + kit.batteryCount * 500 + 300);
    expect(price.sellers).toEqual(['Paneles B', 'Baterías C', 'Inversores D']);
    expect(price.components.map(({ equipmentId, quantity }) => ({ equipmentId, quantity }))).toEqual([
      { equipmentId: kit.panel.id, quantity: kit.panelCount },
      { equipmentId: kit.battery.id, quantity: kit.batteryCount },
      { equipmentId: kit.inverter.id, quantity: 1 },
    ]);
  });

  it('calcula USD y CUP por separado sin conversiones implícitas', () => {
    const kit = sampleKits(43, 1)[0];
    const offers = (currency: 'USD' | 'CUP', factor: number) => [
      { equipmentId: kit.panel.id, seller: 'A', price: 100 * factor, currency, date: '2026-12-01', provinces: ['camaguey' as const] },
      { equipmentId: kit.battery.id, seller: 'B', price: 400 * factor, currency, date: '2026-12-01', provinces: ['camaguey' as const] },
      { equipmentId: kit.inverter.id, seller: 'C', price: 600 * factor, currency, date: '2026-12-01', provinces: ['camaguey' as const] },
    ];
    const prices = kitPrices(kit, [...offers('USD', 1), ...offers('CUP', 10)]);
    expect(prices.map(({ currency }) => currency)).toEqual(['USD', 'CUP']);
    expect(prices[1].amount).toBe(prices[0].amount * 10);
  });

  it('una estación se cobra como una unidad y no suma de nuevo sus piezas internas', () => {
    const base = sampleKits(44, 1)[0];
    const station = {
      id: 'station-price-test', brand: 'Power', model: 'All-in-one',
      battery: { ...base.battery, id: 'station-price-test-battery' },
      inverter: { ...base.inverter, id: 'station-price-test-inverter' },
    };
    const kit = { ...base, powerStation: station };
    const offers = [
      { equipmentId: kit.panel.id, seller: 'Paneles A', price: 125, currency: 'USD' as const, date: '2026-12-01', provinces: ['camaguey' as const] },
      { equipmentId: station.id, seller: 'Estaciones B', price: 1200, currency: 'USD' as const, date: '2026-12-01', provinces: ['camaguey' as const] },
    ];
    const [price] = kitPrices(kit, offers);
    expect(price.amount).toBe(kit.panelCount * 125 + 1200);
    expect(price.components.map(({ equipmentId }) => equipmentId)).toEqual([kit.panel.id, station.id]);
  });

  it('no muestra un total cuando falta el precio de un componente', () => {
    const kit = sampleKits(45, 1)[0];
    const offers = [
      { equipmentId: kit.panel.id, seller: 'Paneles A', price: 125, currency: 'USD' as const, date: '2026-12-01', provinces: ['camaguey' as const] },
      { equipmentId: kit.battery.id, seller: 'Baterías B', price: 500, currency: 'USD' as const, date: '2026-12-01', provinces: ['camaguey' as const] },
    ];
    expect(kitPrices(kit, offers)).toEqual([]);
  });
});
