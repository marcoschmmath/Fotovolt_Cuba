/** Potencia AC máxima de las fuentes en un mismo instante, sin comprobar SOC. */
export function sourceCapacity(inverterW: number, pvAcW: number, batteryAcW: number, gridW: number) {
  const inverter = Math.max(0, inverterW);
  const pv = Math.min(inverter, Math.max(0, pvAcW));
  const grid = Math.max(0, gridW);
  const battery = Math.min(Math.max(0, batteryAcW), inverter - pv);
  return { pv, grid, battery, direct: grid + pv, total: grid + pv + battery };
}
