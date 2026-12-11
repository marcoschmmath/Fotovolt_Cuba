import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';

export function ScreenHeading({ label, icon, title, children }: {
  label: string;
  icon: IconName;
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="screen-head screen-heading">
      <div className="screen-heading__label eyebrow"><Icon name={icon} size={18} />{label}</div>
      <h1>{title}</h1>
      {children && <p>{children}</p>}
    </header>
  );
}
