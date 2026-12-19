import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './icons';

/** Botón pequeño (i) con una explicación que se muestra al pulsarlo. */
export function InfoTip({ children, label = 'Más información', align = 'start' }: {
  children: ReactNode;
  label?: string;
  align?: 'start' | 'end';
}) {
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<'start' | 'end'>(align);
  const [vertical, setVertical] = useState<'top' | 'bottom'>('bottom');
  const id = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const anchor = rootRef.current?.getBoundingClientRect();
      const panel = panelRef.current;
      if (!anchor || !panel) return;
      const width = panel.offsetWidth;
      const height = panel.offsetHeight;
      const margin = 12;
      const navHeight = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 0;
      const visibleBottom = window.innerHeight - navHeight - margin;
      const fitsBelow = anchor.bottom + height + margin <= visibleBottom;
      const fitsAbove = anchor.top - height - margin >= margin;
      setVertical(!fitsBelow && fitsAbove ? 'top' : 'bottom');
      const fitsStart = anchor.left + width <= window.innerWidth - margin;
      const fitsEnd = anchor.right - width >= margin;
      let next: 'start' | 'end' = align;
      if (next === 'start' && !fitsStart && fitsEnd) next = 'end';
      else if (next === 'end' && !fitsEnd && fitsStart) next = 'start';
      else if (!fitsStart && !fitsEnd) next = anchor.left > window.innerWidth / 2 ? 'end' : 'start';
      setSide(next);
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeEscape);
    };
  }, [open]);

  return (
    <span className={`info-tip info-tip--${side} info-tip--${vertical}`} ref={rootRef}>
      <button
        type="button"
        className="info-tip__btn"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setSide(align);
          setVertical('bottom');
          setOpen((value) => !value);
        }}
      >
        <Icon name="info" size={15} />
      </button>
      <span className="info-tip__panel" id={id} role="note" ref={panelRef} hidden={!open}>
        {children}
      </span>
    </span>
  );
}
