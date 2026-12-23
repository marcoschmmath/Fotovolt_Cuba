import { useState } from 'react';
import type { Kit } from '../../domain/recommender/meets';
import { SHOWCASE_PHOTOS, STACKED_EQUIPMENT_PHOTOS, stackedEquipmentPhotoKey } from '../../domain/catalog/showcaseMerchandising';
import { Icon, type IconName } from '../../ui/icons';

interface PhotoItem {
  id: string;
  label: string;
  model: string;
  icon: IconName;
}

function ProductPhoto({ item }: { item: PhotoItem }) {
  const photo = SHOWCASE_PHOTOS[item.id];
  const [failed, setFailed] = useState(false);
  const assetBase = import.meta.env.MODE === 'android' ? '/app/' : import.meta.env.BASE_URL;

  return (
    <div className="kit-photo-strip__item" role="listitem" title={item.model}>
      <div className={'kit-photo-strip__media' + (item.wide ? ' kit-photo-strip__media--wide' : '')}>
        {photo && !failed ? (
          <img src={`${assetBase}${photo.src}`} alt={photo.alt} loading="lazy" decoding="async" onError={() => setFailed(true)} />
        ) : (
          <span className="kit-photo-strip__placeholder" aria-label={`Foto pendiente de ${item.label.toLocaleLowerCase('es')}`}>
            <Icon name={item.icon} size={42} data-icon={item.icon} />
          </span>
        )}
      </div>
      <strong className="kit-photo-strip__label">{item.label}</strong>
      <span className="kit-photo-strip__model">{item.model}</span>
    </div>
  );
}

/** Fotos de componentes concretos, asociadas por ID de catálogo. */
export function KitPhotoStrip({ kit }: { kit: Kit }) {
  const stackedPhotoKey = stackedEquipmentPhotoKey(kit.battery.id, kit.inverter.id);
  const stackedPhoto = STACKED_EQUIPMENT_PHOTOS[stackedPhotoKey];
  const items: PhotoItem[] = kit.powerStation
    ? [
        { id: kit.powerStation.id, label: 'Estación de energía', model: `${kit.powerStation.brand} · ${kit.powerStation.model}`, icon: 'power-station' },
        { id: kit.panel.id, label: 'Panel solar', model: `${kit.panel.brand} · ${kit.panel.powerW} W`, icon: 'solar-panel' },
      ]
    : stackedPhoto
      ? [
          {
            id: stackedPhotoKey,
            label: 'Batería + inversor',
            model: `${kit.battery.brand} · ${kit.battery.model} + ${kit.inverter.brand} · ${kit.inverter.model}`,
            icon: 'battery',
          },
          { id: kit.panel.id, label: 'Panel solar', model: `${kit.panel.brand} · ${kit.panel.powerW} W`, icon: 'solar-panel' },
        ]
      : [
          { id: kit.battery.id, label: 'Batería', model: `${kit.battery.brand} · ${kit.battery.model}`, icon: 'battery' },
          { id: kit.inverter.id, label: 'Inversor', model: `${kit.inverter.brand} · ${kit.inverter.model}`, icon: 'inverter' },
          { id: kit.panel.id, label: 'Panel solar', model: `${kit.panel.brand} · ${kit.panel.powerW} W`, icon: 'solar-panel' },
        ];

  return <div className="kit-photo-strip" data-photo-count={items.length} role="list" aria-label="Componentes del kit">
    {items.map((item) => <ProductPhoto item={item} key={item.id} />)}
  </div>;
}
