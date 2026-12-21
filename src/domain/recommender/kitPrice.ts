import type { Kit } from './meets';

/** Importe de los tres componentes del kit, sin mano de obra ni accesorios. */
export function kitPrice({ panel, panelCount, battery, batteryCount, inverter, powerStation }: Kit) {
  const currency = panel.currency;
  if (currency !== 'USD' && currency !== 'CUP') return undefined;
  if (powerStation) {
    if (powerStation.currency !== currency || powerStation.price === undefined ||
        !Number.isFinite(powerStation.price) || powerStation.price <= 0) return undefined;
    if (panel.currency !== currency || panel.price === undefined ||
        !Number.isFinite(panel.price) || panel.price <= 0) return undefined;
    // El coste de una estación ya incluye batería e inversor. No sumar sus
    // componentes internos por segunda vez.
    const amount = panelCount * panel.price + powerStation.price;
    return Number.isFinite(amount) ? { amount, currency } : undefined;
  }
  if (![panel, battery, inverter].every(({ price, currency: unitCurrency }) =>
    unitCurrency === currency && price !== undefined && Number.isFinite(price) && price > 0,
  )) return undefined;
  const amount = panelCount * panel.price! + batteryCount * battery.price! + inverter.price!;
  return Number.isFinite(amount) ? { amount, currency } : undefined;
}
