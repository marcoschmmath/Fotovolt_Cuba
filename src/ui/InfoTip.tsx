import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './icons';

/** Botón pequeño (i) con una explicación que se muestra al pulsarlo. */
export function InfoTip({ children, label = 'Más información', align = 'start' }: {
  children: ReactNode;
  label?: string;
  align?: 'start' | 'end';
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const id = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const anchor = rootRef.current?.getBoundingClientRect();
      const panel = panelRef.current;
      if (!anchor || !panel) return;
      const margin = 12;
      const gap = 8;
      const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      const navHeight = document.querySelector('.bottom-nav')?.getBoundingClientRect().height ?? 0;
      const visibleBottom = Math.max(margin * 2, viewportHeight - navHeight - margin);
      // Set the width before measuring: on narrow WebViews the first measurement
      // can otherwise reflect the intrinsic width and place the panel off-screen.
      panel.style.width = `${Math.max(0, viewportWidth - margin * 2)}px`;
      panel.style.maxWidth = '22rem';
      panel.style.maxHeight = `${Math.max(120, visibleBottom - margin)}px`;
      const width = panel.getBoundingClientRect().width;
      const height = panel.getBoundingClientRect().height;
      const desiredLeft = align === 'end' ? anchor.right - width : anchor.left;
      const left = Math.max(margin, Math.min(viewportWidth - width - margin, desiredLeft));
      const fitsBelow = anchor.bottom + height + gap <= visibleBottom;
      const fitsAbove = anchor.top - height - gap >= margin;
      const desiredTop = fitsBelow
        ? anchor.bottom + gap
        : fitsAbove
          ? anchor.top - height - gap
          : Math.min(anchor.bottom + gap, visibleBottom - height);
      const top = Math.max(margin, Math.min(visibleBottom - height, desiredTop));
      setPosition({ left, top });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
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
    <span className="info-tip" ref={rootRef}>
      <button
        type="button"
        className="info-tip__btn"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOpen((value) => !value);
        }}
      >
        <Icon name="info" size={15} />
      </button>
      <span className="info-tip__panel" id={id} role="note" ref={panelRef} style={position ?? undefined} hidden={!open}>
        {children}
      </span>
    </span>
  );
}
