/** No redondear un déficit real al 100 %. */
export function coveragePercent(coverage: number, incomplete = coverage < 1 - 1e-12): string {
  const rounded = Math.round(coverage * 100);
  return rounded >= 100 && incomplete ? '< 100 %' : `${rounded} %`;
}
