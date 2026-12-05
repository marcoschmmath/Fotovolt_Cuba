import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDraft, peekDraft, stashDraft } from './draftStash';

describe('borrador en memoria durante una visita a otra pantalla', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
  });
  afterEach(() => {
    clearDraft('a');
    clearDraft('b');
    vi.useRealTimers();
  });

  it('devuelve lo guardado y no lo consume al leerlo (StrictMode lee dos veces)', () => {
    stashDraft('a', { panelCount: 6 });
    expect(peekDraft('a')).toEqual({ panelCount: 6 });
    expect(peekDraft('a')).toEqual({ panelCount: 6 });
  });

  it('cada clave guarda lo suyo', () => {
    stashDraft('a', 1);
    stashDraft('b', 2);
    expect(peekDraft('a')).toBe(1);
    expect(peekDraft('b')).toBe(2);
  });

  it('clearDraft lo olvida', () => {
    stashDraft('a', 1);
    clearDraft('a');
    expect(peekDraft('a')).toBeUndefined();
  });

  it('sin nada guardado no devuelve nada', () => {
    expect(peekDraft('a')).toBeUndefined();
  });

  it('caduca a los 30 minutos', () => {
    stashDraft('a', 1);
    vi.setSystemTime(new Date('2026-01-01T10:29:59Z'));
    expect(peekDraft('a')).toBe(1);
    vi.setSystemTime(new Date('2026-01-01T10:30:01Z'));
    expect(peekDraft('a')).toBeUndefined();
  });
});
