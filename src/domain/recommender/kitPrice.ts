import type { Kit } from './meets';

/** Importe de los tres componentes del kit, sin mano de obra ni accesorios. */
export function kitPrice({ panel, panelCount, battery, batteryCount, inverter }: Kit) {
  const currency = panel.currency;
  if (currency !== 'USD' && currency !== 'CUP') return undefined;
  if (![panel, battery, inverter].every(({ price, currency: unitCurrency }) =>
    unitCurrency === currency && price !== undefined && Number.isFinite(price) && price > 0,
  )) return undefined;
  const amount = panelCount * panel.price! + batteryCount * battery.price! + inverter.price!;
  return Number.isFinite(amount) ? { amount, currency } : undefined;
}
