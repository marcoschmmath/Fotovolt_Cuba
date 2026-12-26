import { useState, type ComponentProps } from 'react';
import type { ShowcaseItem, ShowcaseKind } from '../../domain/catalog/showcase';
import { SHOWCASE_PHOTOS } from '../../domain/catalog/showcaseMerchandising';
import { PUBLIC_INSTALLER_CONTACT, whatsappHref } from '../../domain/config/installerContact';
import { Icon, type IconName } from '../../ui/icons';

export const KINDS: Record<ShowcaseKind, { label: string; singular: string; icon: IconName }> = {
  inverter: { label: 'Inversores', singular: 'Inversor', icon: 'inverter' },
  battery: { label: 'Baterías', singular: 'Batería', icon: 'battery' },
  panel: { label: 'Paneles', singular: 'Panel solar', icon: 'sun' },
  powerStation: { label: 'Estaciones', singular: 'Estación de energía', icon: 'battery' },
};

export const equipmentPath = (id: string, explain = false, fromResult?: string) => {
  const params = new URLSearchParams({ id });
  if (explain) params.set('vista', 'funciona');
  if (fromResult) {
    params.set('origen', 'kit');
    params.set('desde', fromResult);
  }
  return `/equipos?${params.toString()}`;
};
export const kitPath = (id: string) => `/equipos?kit=${encodeURIComponent(id)}`;

export function CatalogLink({ to, navigate, ...props }: Omit<ComponentProps<'a'>, 'href' | 'onClick'> & {
  to: string;
  navigate: (path: string) => void;
}) {
  return <a {...props} href={`#${to}`} onClick={(event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(to);
  }} />;
}

export function ContactLink({ message, children, variant = 'primary' }: {
  message: string;
  children: string;
  variant?: 'primary' | 'quiet';
}) {
  return <a className={`btn btn--${variant}`} href={whatsappHref(PUBLIC_INSTALLER_CONTACT.phone, message)} target="_blank" rel="noopener noreferrer">
    <Icon name="whatsapp" size={18} /> {children}
  </a>;
}

const drawings = {
  inverter: <><rect x="42" y="9" width="76" height="90" rx="12" /><rect x="59" y="24" width="42" height="26" rx="6" /><path d="M65 38h9l5-5 6 9 4-4h6M66 73h28M66 81h28M60 99v7m20-7v7m20-7v7" /></>,
  battery: <><rect x="22" y="25" width="116" height="62" rx="9" /><path d="M40 25v-8h18v8m43 0v-8h18v8M40 55h14m-7-7v14m59-7h14M83 43 72 58h11l-5 12" /></>,
  panel: <><path d="M41 15h78l23 73H18l23-73Zm-8 24h94M25 63h110M67 15 60 88m33-73 7 73M66 88l-4 13m32-13 4 13m-42 0h48" /></>,
  powerStation: <><rect x="34" y="23" width="92" height="76" rx="10" /><path d="M58 23v-8h44v8M49 40h62v34H49zM59 51h18v12H59zM88 52h13m-13 8h13M54 86h52m-44 13v7m36-7v7" /><circle cx="113" cy="84" r="3" /></>,
};

export function EquipmentMedia({ item, eager = false }: { item: ShowcaseItem; eager?: boolean }) {
  const photo = SHOWCASE_PHOTOS[item.id];
  const [failedSrc, setFailedSrc] = useState<string>();
  const showPhoto = photo && failedSrc !== photo.src;
  const assetBase = import.meta.env.MODE === 'android' ? '/app/' : import.meta.env.BASE_URL;

  return <div className={`equipment-media equipment-media--${item.kind} ${showPhoto ? 'equipment-media--photo' : ''}`}>
    {showPhoto ? (
      <img src={`${assetBase}${photo.src}`} alt={photo.alt} loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setFailedSrc(photo.src)} />
    ) : (
      <>
        <svg viewBox="0 0 160 114" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {drawings[item.kind]}
        </svg>
        <span>Ilustración genérica</span>
      </>
    )}
  </div>;
}
