import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../../ui/icons';

export function KitRail({ title, description, children, count }: {
  title: string;
  description: string;
  children: ReactNode;
  count: number;
}) {
  const heading = useId();
  const trackId = useId();
  const track = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ atStart: true, atEnd: true });
  const updateEdges = useCallback(() => {
    const list = track.current;
    if (!list) return;
    const atStart = list.scrollLeft <= 1;
    const atEnd = list.scrollLeft + list.clientWidth >= list.scrollWidth - 1;
    setEdges((current) => current.atStart === atStart && current.atEnd === atEnd ? current : { atStart, atEnd });
  }, []);
  useEffect(() => {
    updateEdges();
    const list = track.current;
    if (!list || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateEdges);
    observer.observe(list);
    return () => observer.disconnect();
  }, [count, updateEdges]);

  const move = (direction: number) => {
    const list = track.current;
    if (!list || list.children.length < 2) return;
    const step = (list.children[1] as HTMLElement).offsetLeft - (list.children[0] as HTMLElement).offsetLeft;
    list.scrollBy({ left: direction * step });
  };
  return (
    <section className="rec-rail" aria-labelledby={heading}>
      <header className="rec-rail__header">
        <div>
          <h2 id={heading}>{title}</h2>
          <p className="field__hint">{description}</p>
        </div>
        {count > 1 && (
          <div className="rec-rail__controls">
            <button type="button" aria-label={`Anterior: ${title}`} aria-controls={trackId} aria-disabled={edges.atStart} onClick={() => !edges.atStart && move(-1)}><Icon name="chevron" size={20} /></button>
            <button type="button" aria-label={`Siguiente: ${title}`} aria-controls={trackId} aria-disabled={edges.atEnd} onClick={() => !edges.atEnd && move(1)}><Icon name="chevron" size={20} /></button>
          </div>
        )}
      </header>
      {count > 0 && <ul id={trackId} ref={track} onScroll={updateEdges} aria-labelledby={heading} className="rec-rail__track">{children}</ul>}
    </section>
  );
}
