import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../domain/persistence/storage';
import type { Kit } from '../../domain/recommender/meets';
import { stackedEquipmentPhotoKey } from '../../domain/catalog/showcaseMerchandising';
import { getKitPhotoItems } from './KitPhotoStrip';

describe('composición fotográfica de las tarjetas de kit', () => {
  const initial = createInitialState();
  const kit: Kit = {
    panel: initial.panels[0],
    panelCount: 4,
    battery: initial.batteries[0],
    batteryCount: 1,
    inverter: initial.inverters[0],
  };

  it('mantiene tres fotos cuando batería e inversor se presentan por separado', () => {
    const photos = getKitPhotoItems(kit, {});
    expect(photos.map(({ label }) => label)).toEqual(['Batería', 'Inversor', 'Panel solar']);
  });

  it('usa dos fotos cuando existe una foto del conjunto apilado batería-inversor', () => {
    const key = stackedEquipmentPhotoKey(kit.battery.id, kit.inverter.id);
    const stackedPhoto = {
      src: 'images/equipos/conjunto-bateria-inversor.webp',
      alt: 'Batería y su inversor montados en torre',
    };
    const photos = getKitPhotoItems(kit, { [key]: stackedPhoto });

    expect(photos).toHaveLength(2);
    expect(photos.map(({ label }) => label)).toEqual(['Batería + inversor', 'Panel solar']);
    expect(photos[0].photo).toEqual(stackedPhoto);
  });

  it('mantiene dos fotos para una estación integrada y sus paneles', () => {
    const station = initial.powerStations[0];
    const stationKit: Kit = {
      ...kit,
      battery: station.battery,
      inverter: station.inverter,
      powerStation: station,
    };
    const photos = getKitPhotoItems(stationKit);
    expect(photos).toHaveLength(2);
    expect(photos.map(({ label }) => label)).toEqual(['Estación de energía', 'Panel solar']);
  });
});
