import { describe, expect, it } from 'vitest';
import { sampleKits } from '../../test/recommenderFixtures';
import { kitPrice } from './kitPrice';

describe('precio de kits con estación portátil', () => {
  it('suma la estación como producto único y no duplica sus componentes internos', () => {
    const base = sampleKits(42, 1)[0];
    const panel = { ...base.panel, price: 125, currency: 'USD' as const };
    const station = {
      id: 'station-price-test',
      brand: 'Demo',
      model: 'All-in-one',
      battery: {
        ...base.battery,
        id: 'station-price-test-battery',
        price: 700,
        currency: 'USD' as const,
      },
      inverter: {
        ...base.inverter,
        id: 'station-price-test-inverter',
        price: 450,
        currency: 'USD' as const,
        mppt: base.inverter.mppt.map((mppt) => ({ ...mppt })),
      },
      price: 1200,
      currency: 'USD' as const,
    };
    const kit = { ...base, panel, powerStation: station };
    const result = kitPrice(kit);
    expect(result).toEqual({
      amount: panel.price! * kit.panelCount + station.price,
      currency: 'USD',
    });
    expect(result?.amount).not.toBe(
      panel.price! * kit.panelCount + station.price + station.battery.price! + station.inverter.price!,
    );
  });

  it('no calcula el precio si la estación y los paneles están en monedas distintas', () => {
    const base = sampleKits(43, 1)[0];
    const kit = {
      ...base,
      panel: { ...base.panel, price: 100, currency: 'CUP' as const },
      powerStation: {
        id: 'station-price-currency',
        brand: 'Demo',
        model: 'Currency mismatch',
        battery: base.battery,
        inverter: base.inverter,
        price: 500,
        currency: 'USD' as const,
      },
    };
    expect(kitPrice(kit)).toBeUndefined();
  });
});
