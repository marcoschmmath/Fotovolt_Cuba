import type { Offer } from '../catalog/offers';
import type { Kit } from './meets';

export interface KitPriceComponent {
  equipmentId: string;
  quantity: number;
  unitPrice: number;
  seller: string;
  date?: string;
}

export interface KitPriceOption {
  amount: number;
  currency: 'USD' | 'CUP';
  components: KitPriceComponent[];
  sellers: string[];
}

/** Calcula costes por moneda desde ofertas locales; no lee ni mezcla precios de fichas técnicas. */
export function kitPrices(kit: Kit, offers: readonly Offer[]): KitPriceOption[] {
  const components = [
    { equipmentId: kit.panel.id, quantity: kit.panelCount },
    ...(kit.powerStation
      ? [{ equipmentId: kit.powerStation.id, quantity: 1 }]
      : [
          { equipmentId: kit.battery.id, quantity: kit.batteryCount },
          { equipmentId: kit.inverter.id, quantity: 1 },
        ]),
  ].filter((component) => component.quantity > 0);

  const results: KitPriceOption[] = [];
  for (const currency of ['USD', 'CUP'] as const) {
    const selected: KitPriceComponent[] = [];
    let complete = true;
    for (const component of components) {
      const available = offers
        .filter((offer) => offer.equipmentId === component.equipmentId &&
          offer.currency === currency && typeof offer.price === 'number' &&
          Number.isFinite(offer.price) && offer.price > 0)
        .sort((a, b) => (a.price! - b.price!) || (b.date ?? '').localeCompare(a.date ?? ''));
      const best = available[0];
      if (!best) { complete = false; break; }
      selected.push({
        equipmentId: component.equipmentId,
        quantity: component.quantity,
        unitPrice: best.price!,
        seller: best.seller,
        date: best.date,
      });
    }
    if (!complete || selected.length !== components.length) continue;
    const amount = selected.reduce((sum, component) => sum + component.quantity * component.unitPrice, 0);
    if (Number.isFinite(amount) && amount > 0) {
      results.push({
        amount, currency, components: selected,
        sellers: [...new Set(selected.map(({ seller }) => seller))],
      });
    }
  }
  return results;
}
