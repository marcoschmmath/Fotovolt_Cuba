import { useState } from 'react';
import type { Kit } from '../../domain/recommender/meets';
import { SHOWCASE_PHOTOS, STACKED_EQUIPMENT_PHOTOS, stackedEquipmentPhotoKey } from '../../domain/catalog/showcaseMerchandising';
import { Icon, type IconName } from '../../ui/icons';

interface PhotoItem {
  id: string;
  label: string;
  model: string;
  icon: IconName;
  photo?: { src: string; alt: string };
}

function ProductPhoto({ item }: { item: PhotoItem }) {
  const photo = item.photo ?? SHOWCASE_PHOTOS[item.id];
  const [failed, setFailed] = useState(false);
  const assetBase = import.meta.env.MODE === 'android' ? '/app/' : import.meta.env.BASE_URL;

  return (
    <div className="kit-photo-strip__item" role="listitem" title={item.model}>
      <div className="kit-photo-strip__media">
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

/**
 * Construye las fotos de un kit. Una pareja batería/inversor puede tener una
 * foto de conjunto propia cuando físicamente se monta como una torre.
 * La composición visual se basa en el número de fotografías: dos ocupan media
 * tarjeta cada una; tres conservan la distribución de tres columnas.
 */
export function getKitPhotoItems(
  kit: Kit,
  stackedPhotos: Record<string, { src: string; alt: string }> = STACKED_EQUIPMENT_PHOTOS,
): PhotoItem[] {
  const stackedPhotoKey = stackedEquipmentPhotoKey(kit.battery.id, kit.inverter.id);
  const stackedPhoto = stackedPhotos[stackedPhotoKey];

  if (kit.powerStation) {
    return [
      { id: kit.powerStation.id, label: 'Estación de energía', model: `${kit.powerStation.brand} · ${kit.powerStation.model}`, icon: 'power-station' },
      { id: kit.panel.id, label: 'Panel solar', model: `${kit.panel.brand} · ${kit.panel.powerW} W`, icon: 'solar-panel' },
    ];
  }

  if (stackedPhoto) {
    return [
      {
        id: stackedPhotoKey,
        label: 'Batería + inversor',
        model: `${kit.battery.brand} · ${kit.battery.model} + ${kit.inverter.brand} · ${kit.inverter.model}`,
        icon: 'battery',
        photo: stackedPhoto,
      },
      { id: kit.panel.id, label: 'Panel solar', model: `${kit.panel.brand} · ${kit.panel.powerW} W`, icon: 'solar-panel' },
    ];
  }

  return [
    { id: kit.battery.id, label: 'Batería', model: `${kit.battery.brand} · ${kit.battery.model}`, icon: 'battery' },
    { id: kit.inverter.id, label: 'Inversor', model: `${kit.inverter.brand} · ${kit.inverter.model}`, icon: 'inverter' },
    { id: kit.panel.id, label: 'Panel solar', model: `${kit.panel.brand} · ${kit.panel.powerW} W`, icon: 'solar-panel' },
  ];
}

/** Fotos de componentes concretos, asociadas por ID de catálogo. */
export function KitPhotoStrip({ kit }: { kit: Kit }) {
  const items = getKitPhotoItems(kit);

  return <div className="kit-photo-strip" data-photo-count={items.length} role="list" aria-label="Componentes del kit">
    {items.map((item) => <ProductPhoto item={item} key={item.id} />)}
  </div>;
}
