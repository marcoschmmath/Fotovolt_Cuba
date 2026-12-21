import { describe, expect, it } from 'vitest';
import { COMMERCIAL_KITS } from './commercialKits';

describe('catálogo de kits comerciales', () => {
  it('mantiene los paquetes como registros cerrados y diferenciados', () => {
    expect(COMMERCIAL_KITS.length).toBeGreaterThanOrEqual(2);
    expect(new Set(COMMERCIAL_KITS.map((item) => item.id)).size).toBe(COMMERCIAL_KITS.length);
    for (const offer of COMMERCIAL_KITS) {
      expect(offer.type).toBe('commercial-kit');
      expect(offer.status).toBe('sample');
      expect(offer.provinces).toEqual([]);
      expect(offer.seller).toContain('prueba');
      expect(offer.kit.panelCount).toBeGreaterThan(0);
      expect(offer.kit.batteryCount).toBeGreaterThan(0);
      expect(offer.kit.inverter.id).toBeTruthy();
      expect(offer.kit.panel.id).toBeTruthy();
      expect(offer.kit.battery.id).toBeTruthy();
    }
  });

  it('no convierte los componentes de las ofertas en una lista de equipos sueltos', () => {
    for (const offer of COMMERCIAL_KITS) {
      expect(offer).not.toHaveProperty('panels');
      expect(offer).not.toHaveProperty('batteries');
      expect(offer).not.toHaveProperty('inverters');
      expect(offer.kit).toEqual(expect.objectContaining({
        panel: expect.any(Object),
        battery: expect.any(Object),
        inverter: expect.any(Object),
      }));
    }
  });
});
