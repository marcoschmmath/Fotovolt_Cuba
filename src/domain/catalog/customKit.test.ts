import { describe, expect, it } from 'vitest';
import { sampleKits } from '../../test/recommenderFixtures';
import { createCustomKitInstallation } from './customKit';

describe('construcción de kits personalizados', () => {
  it('crea una instalación modular con las cantidades elegidas', () => {
    const kit = sampleKits(71, 1)[0];
    const system = createCustomKitInstallation({
      panels: [kit.panel],
      batteries: [kit.battery],
      inverters: [kit.inverter],
      powerStations: [],
    }, 'house-1', {
      panelId: kit.panel.id,
      panelCount: 4,
      batteryId: kit.battery.id,
      batteryCount: 2,
      inverterId: kit.inverter.id,
    }, '2026-12-23T12:00:00.000Z');

    expect(system).not.toBeNull();
    expect(system).toMatchObject({
      householdProfileId: 'house-1',
      name: 'Kit personalizado',
      panelId: kit.panel.id,
      panelCount: 4,
      batteryId: kit.battery.id,
      batteryCount: 2,
      inverterId: kit.inverter.id,
      origin: 'user',
      requireBlackout: false,
      createdAt: '2026-12-23T12:00:00.000Z',
    });
  });

  it('trata una estación de energía como unidad integrada, no como piezas independientes', () => {
    const kit = sampleKits(72, 1)[0];
    const station = {
      id: 'station-integrated-test',
      brand: 'Station',
      model: 'Integrated',
      battery: { ...kit.battery, id: 'station-battery' },
      inverter: { ...kit.inverter, id: 'station-inverter' },
    };
    const system = createCustomKitInstallation({
      panels: [kit.panel],
      batteries: [],
      inverters: [],
      powerStations: [station],
    }, 'house-2', {
      panelId: kit.panel.id,
      panelCount: 2,
      powerStationId: station.id,
    });

    expect(system).toMatchObject({
      powerStationId: station.id,
      batteryId: station.battery.id,
      inverterId: station.inverter.id,
      batteryCount: 1,
    });
  });

  it('rechaza modelos ausentes, cantidades inválidas y estaciones mezcladas con piezas sueltas', () => {
    const kit = sampleKits(73, 1)[0];
    const catalog = {
      panels: [kit.panel],
      batteries: [kit.battery],
      inverters: [kit.inverter],
      powerStations: [],
    };
    expect(createCustomKitInstallation(catalog, 'house-1', {
      panelId: 'missing-panel', panelCount: 1, batteryId: kit.battery.id, inverterId: kit.inverter.id,
    })).toBeNull();
    expect(createCustomKitInstallation(catalog, 'house-1', {
      panelId: kit.panel.id, panelCount: 31, batteryId: kit.battery.id, inverterId: kit.inverter.id,
    })).toBeNull();
    expect(createCustomKitInstallation(catalog, 'house-1', {
      panelId: kit.panel.id, panelCount: 1, batteryId: kit.battery.id, batteryCount: 6, inverterId: kit.inverter.id,
    })).toBeNull();
  });
});
