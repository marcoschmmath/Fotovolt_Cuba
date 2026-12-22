import { describe, expect, it } from 'vitest';
import { availableProvincesForItem, datasheet, equipmentIdsWithOffersInProvince, equipmentIdsWithTestOffersInProvince, filterEquipmentByProvince, offersFor, OFFERS, SHOWCASE, EXTRA_EQUIPMENT } from './showcase';

describe('catálogo público', () => {
  it('marca lo que falta en una ficha incompleta', () => {
    const { rows, missing } = datasheet({ id: 'x', kind: 'inverter', brand: 'M', model: 'N', ratedW: 3000 });
    expect(rows).toEqual([{ label: 'Potencia continua', value: '3000 W' }]);
    expect(missing).toContain('Entradas MPPT');
    expect(missing).toContain('Ficha técnica del fabricante');
  });

  it('completa las fichas del escaparate para pruebas sin presentarlas como verificadas', () => {
    expect(EXTRA_EQUIPMENT).toHaveLength(21);
    for (const item of EXTRA_EQUIPMENT) {
      expect(item.provisionalSpecs).toBe(true);
      expect(datasheet(item).missing).toEqual([]);
    }

    const powmr = datasheet(SHOWCASE.find((item) => item.id === 'post-inv-powmr-8')!);
    expect(powmr.rows.find((row) => row.label === 'Tensiones de salida')?.value).toContain('230/400 V AC trifásica');

    const felicity = datasheet(SHOWCASE.find((item) => item.id === 'post-inv-felicity-8')!);
    expect(felicity.rows.find((row) => row.label === 'Tensiones de salida')?.value).toContain('120/240 V split-phase');
  });

  it('ordena los precios del más reciente al más antiguo', () => {
    const base = { equipmentId: 'a', seller: 's', price: 1, currency: 'USD' as const, provinces: [] as Array<'camaguey' | 'santiago-de-cuba'> };
    expect(offersFor('a', [{ ...base, date: '2026-01-01' }, { ...base, date: '2026-02-01' }])[0].date).toBe('2026-02-01');
  });


  it('mantiene un único equipo aunque tenga varias ofertas en una misma provincia', () => {
    const offers = [
      { equipmentId: 'panel-a', seller: 'Vendedor A', price: 100, currency: 'USD' as const, date: '2026-12-01', provinces: ['camaguey' as const] },
      { equipmentId: 'panel-a', seller: 'Vendedor B', price: 120, currency: 'USD' as const, date: '2026-12-02', provinces: ['camaguey' as const, 'santiago-de-cuba' as const] },
    ];
    expect(availableProvincesForItem('panel-a', offers)).toEqual(['camaguey', 'santiago-de-cuba']);
    expect(equipmentIdsWithOffersInProvince('camaguey', offers)).toEqual(new Set(['panel-a']));
  });


  it('admite precios provinciales distintos del mismo vendedor sin crear otro equipo', () => {
    const offers = [
      { equipmentId: 'battery-a', seller: 'Vendedor A', price: 400, currency: 'USD' as const, date: '2026-12-01', provinces: ['camaguey' as const] },
      { equipmentId: 'battery-a', seller: 'Vendedor A', price: 430, currency: 'USD' as const, date: '2026-12-02', provinces: ['la-habana' as const] },
    ];
    expect(availableProvincesForItem('battery-a', offers)).toEqual(['la-habana', 'camaguey']);
    expect(offersFor('battery-a', offers).map((item) => item.price)).toEqual([430, 400]);
  });

  it('no considera elegible en una provincia un equipo ofrecido únicamente en otra', () => {
    const offers = [
      { equipmentId: 'panel-a', seller: 'Vendedor A', price: 100, currency: 'USD' as const, date: '2026-12-01', provinces: ['camaguey' as const] },
      { equipmentId: 'battery-b', seller: 'Vendedor B', price: 400, currency: 'USD' as const, date: '2026-12-02', provinces: ['santiago-de-cuba' as const] },
    ];
    const camaguey = equipmentIdsWithOffersInProvince('camaguey', offers);
    expect(camaguey.has('panel-a')).toBe(true);
    expect(camaguey.has('battery-b')).toBe(false);
  });

  it('filtra equipos de compatibilidad por la provincia seleccionada', () => {
    const items = [{ id: 'panel-habana' }, { id: 'panel-artemisa' }];
    const offers = [
      { equipmentId: 'panel-habana', seller: 'A', currency: 'USD' as const, date: '2026-12-01', provinces: ['la-habana' as const] },
      { equipmentId: 'panel-artemisa', seller: 'B', currency: 'USD' as const, date: '2026-12-01', provinces: ['artemisa' as const] },
    ];
    expect(filterEquipmentByProvince(items, 'la-habana', offers)).toEqual([{ id: 'panel-habana' }]);
    expect(filterEquipmentByProvince(items, 'artemisa', offers)).toEqual([{ id: 'panel-artemisa' }]);
    expect(filterEquipmentByProvince(items, null, offers)).toEqual([]);
  });

  it('no tiene ids repetidos ni precios de equipos inexistentes', () => {
    const ids = SHOWCASE.map((item) => item.id);
    const internalDemoIds = new Set(['demo-panel-200', 'demo-panel-300', 'demo-panel-500-ecoflow', 'demo-batt-1-2', 'demo-batt-2-4', 'demo-inv-1000', 'demo-inv-1000-enerlab', 'ver-inv-growatt-5', 'ver-inv-srne-10']);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of OFFERS) {
      if (internalDemoIds.has(entry.equipmentId)) continue;
      expect(ids).toContain(entry.equipmentId);
    }
  });

  it('incorpora los equipos y precios de la publicación, sin inventar fichas completas', () => {
    expect(SHOWCASE.some((item) => item.id === 'post-batt-must-25v-200ah')).toBe(true);
    expect(SHOWCASE.some((item) => item.id === 'post-batt-felicity-23-5')).toBe(true);
    expect(SHOWCASE.some((item) => item.id === 'post-inv-powmr-12')).toBe(true);
    const sellerOffers = OFFERS.filter((entry) => entry.seller.includes('Energía Solar Cuba'));
    expect(sellerOffers).toHaveLength(22);
    for (const entry of sellerOffers) {
      expect(entry.currency).toBe('USD');
      expect(entry.date).toBe('2026-12-11');
      expect(entry.provinces).toEqual(['la-habana']);
      expect(entry.isTestData).toBe(true);
      expect(entry.phone).toBeUndefined();
    }

    const powmr = SHOWCASE.find((item) => item.id === 'post-inv-powmr-8');
    expect(powmr?.kind).toBe('inverter');
    expect(powmr).not.toHaveProperty('acVoltages');
    expect(powmr?.note).toContain('modelo');
  });

  it('registra los valores coincidentes con fichas de fabricante y deja las variantes sin SKU como pendientes', () => {
    expect(SHOWCASE.find((item) => item.id === 'post-batt-must-25v-200ah')).toMatchObject({
      nominalKwh: 5.12, nominalV: 25.6, capacityAh: 200, maxDischargeW: 3500,
    });
    expect(SHOWCASE.find((item) => item.id === 'post-batt-felicity-11-7')).toMatchObject({
      nominalKwh: 11.7, nominalV: 51.2, capacityAh: 230, chemistry: 'LiFePO₄', dod: 0.95,
    });
    expect(SHOWCASE.find((item) => item.id === 'post-batt-felicity-16')).toMatchObject({
      nominalKwh: 16, nominalV: 51.2, capacityAh: 314, maxDischargeW: 8192,
    });
    expect(SHOWCASE.find((item) => item.id === 'post-inv-felicity-5-110')).toMatchObject({
      ratedW: 5000, acVoltages: [110],
    });
    expect(SHOWCASE.find((item) => item.id === 'post-inv-felicity-8')).not.toHaveProperty('acVoltages');
  });

  it('muestra una estación todo-en-uno sin desglosarla como batería e inversor sueltos', () => {
    const station = {
      id: 'test-station',
      kind: 'powerStation' as const,
      brand: 'Marca de prueba',
      model: 'Modelo integrado',
      sourceUrl: 'https://example.invalid/datasheet',
      battery: {
        id: 'test-station-battery',
        brand: 'Marca de prueba',
        model: 'Batería interna',
        nominalKwh: 2.048,
        nominalV: 51.2,
        capacityAh: 40,
        maxChargeW: 1000,
        maxDischargeW: 2000,
        dod: 0.9,
        chargeEff: 0.95,
        dischargeEff: 0.95,
        chemistry: 'LiFePO₄',
      },
      inverter: {
        id: 'test-station-inverter',
        brand: 'Marca de prueba',
        model: 'Inversor interno',
        ratedW: 1800,
        surgeW: 2700,
        surgeSeconds: 5,
        efficiency: 0.9,
        maxPvInputW: 700,
        maxPvVoltageV: 60,
        mppt: [{ minVoltageV: 12, maxVoltageV: 60, maxCurrentA: 11.6, maxPowerW: 700 }],
        batteryVoltageV: 51.2,
        maxChargeA: 20,
        maxPvChargeA: 14,
        gridChargerA: 10,
        gridChargerW: 500,
        maxDischargeA: 40,
        acVoltages: [110, 220] as Array<110 | 220>,
      },
    };
    const sheet = datasheet(station);
    expect(sheet.rows.map(({ label }) => label)).toContain('Capacidad de batería integrada');
    expect(sheet.rows.map(({ label }) => label)).toContain('Potencia AC continua');
    expect(sheet.rows.map(({ label }) => label)).toContain('Entrada solar máxima');
    expect(sheet.missing).toEqual([]);
  });


  it('asigna La Habana a la mayoría del catálogo y deja una terna exclusiva en Artemisa', () => {
    const habana = equipmentIdsWithOffersInProvince('la-habana');
    const artemisa = equipmentIdsWithOffersInProvince('artemisa');
    const habanaTest = equipmentIdsWithTestOffersInProvince('la-habana');

    expect(habana.has('ver-panel-ja-420')).toBe(true);
    expect(habana.has('demo-panel-500-ecoflow')).toBe(true);
    expect(habana.has('ver-batt-must-5')).toBe(true);
    expect(habana.has('ecoflow-delta-2-us')).toBe(true);
    expect(habana.has('ecoflow-delta-2-max-us')).toBe(true);
    expect(artemisa).toEqual(new Set(['demo-panel-300', 'demo-batt-2-4', 'demo-inv-1000-enerlab']));
    expect(artemisa.has('ecoflow-delta-2-max-us')).toBe(false);
    expect(habanaTest.has('ecoflow-delta-2-max-us')).toBe(true);
    expect(availableProvincesForItem('ecoflow-delta-2-max-us')).toEqual(['la-habana']);
  });

  it('incluye DELTA 2 y DELTA 2 Max en estaciones con precio por consultar y datos parciales', () => {
    const delta2 = SHOWCASE.find((item) => item.id === 'ecoflow-delta-2-us')!;
    const delta2Max = SHOWCASE.find((item) => item.id === 'ecoflow-delta-2-max-us')!;
    expect(delta2.kind).toBe('powerStation');
    expect(delta2.provisionalSpecs).toBe(true);
    expect(datasheet(delta2).rows).toContainEqual({ label: 'Entrada solar máxima', value: '500 W' });
    expect(datasheet(delta2).rows.find(({ label }) => label === 'Tensiones de salida AC')?.value).toContain('120 V');
    expect(datasheet(delta2).missing).toContain('Duración de la sobrecarga del inversor');

    expect(delta2Max.kind).toBe('powerStation');
    expect(delta2Max.provisionalSpecs).toBe(true);
    expect(datasheet(delta2Max).rows).toContainEqual({ label: 'Entradas MPPT', value: '2' });
    const maxSolar = datasheet(delta2Max).rows.find(({ label }) => label === 'Entrada solar máxima')?.value ?? '';
    expect(maxSolar.replaceAll(',', '').replaceAll(' ', '').replace('W', '')).toBe('1000');
  });

});
