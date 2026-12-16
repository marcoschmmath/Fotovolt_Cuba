import type { Appliance } from './types';

/**
 * Tensión asumida para una estimación inicial de una vivienda cubana.
 * No representa una medición ni sustituye la comprobación de la instalación.
 */
export function estimatedApplianceVoltage(
  appliance: Pick<Appliance, 'name' | 'category' | 'btuPerHour'>,
): 110 | 220 {
  const identity = `${appliance.name} ${appliance.category}`.toLocaleLowerCase('es');
  const isAirConditioner =
    appliance.category === 'Climatización' ||
    (appliance.btuPerHour ?? 0) > 0 ||
    /aire acondicionado|\bsplit\b|climatizador/.test(identity);
  return isAirConditioner ? 220 : 110;
}
