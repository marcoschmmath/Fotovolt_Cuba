// @vitest-environment happy-dom
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { InfoTip } from './InfoTip';

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

let root: Root | null = null;
let host: HTMLElement | null = null;

function mount(): HTMLElement {
  if (root) act(() => root!.unmount());
  host?.remove();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(createElement(InfoTip, { label: 'Ayuda', children: createElement('p', null, 'Explicación') })));
  return host;
}

afterAll(() => {
  if (root) act(() => root!.unmount());
  host?.remove();
  root = null;
  host = null;
});

describe('InfoTip', () => {
  it('abre y cierra la explicación al pulsar el botón', () => {
    const el = mount();
    const button = el.querySelector<HTMLButtonElement>('button')!;
    const panel = el.querySelector<HTMLElement>('[role="note"]')!;
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(panel.hidden).toBe(true);
    act(() => button.click());
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(panel.hidden).toBe(false);
    expect(panel.textContent).toContain('Explicación');
    expect(Number.parseFloat(panel.style.left)).toBeGreaterThanOrEqual(12);
    expect(Number.parseFloat(panel.style.top)).toBeGreaterThanOrEqual(12);
    act(() => button.click());
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(panel.hidden).toBe(true);
  });

  it('cierra con Escape', () => {
    const el = mount();
    const button = el.querySelector<HTMLButtonElement>('button')!;
    act(() => button.click());
    act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('cierra al pulsar fuera del componente', () => {
    const el = mount();
    const button = el.querySelector<HTMLButtonElement>('button')!;
    act(() => button.click());
    act(() => document.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });
});
