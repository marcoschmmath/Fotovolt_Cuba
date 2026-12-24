import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';
import { InfoTip } from './InfoTip';

export function ScreenHeading({ label, icon, title, info, infoLabel, children, className }: {
  label: string;
  icon: IconName;
  title: string;
  info?: ReactNode;
  infoLabel?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`screen-head screen-heading${className ? ` ${className}` : ''}`}>
      <div className="screen-heading__label eyebrow"><Icon name={icon} size={18} />{label}</div>
      <div className="screen-heading__title">
        <h1>{title}</h1>
        {info && <InfoTip label={infoLabel ?? 'Más información'}>{info}</InfoTip>}
      </div>
      {children && <p>{children}</p>}
    </header>
  );
}
