import { electricalCandidates, recommendAll } from '../src/domain/recommender/recommend';
import { systemParams } from '../src/domain/system/types';
import { expandedCatalog, recommenderCatalog, recommenderHouse } from '../src/test/recommenderFixtures';

const params = systemParams();
const catalogs = { verified: recommenderCatalog, expanded: expandedCatalog() };

export function benchmark(iterations = 15) {
  return Object.entries(catalogs).map(([name, catalog]) => {
    const generate = () => electricalCandidates(recommenderHouse, catalog, params, (kit) => kit.panelCount + kit.batteryCount);
    const run = () => recommendAll(recommenderHouse, catalog, params);
    const timings = (fn: () => unknown) => {
      fn(); // calentamiento
      const elapsed = Array.from({ length: iterations }, () => {
        const start = performance.now();
        fn();
        return performance.now() - start;
      }).sort((a, b) => a - b);
      const percentile = (p: number) => Number(elapsed[Math.ceil(p * elapsed.length) - 1].toFixed(2));
      return { medianMs: percentile(0.5), p95Ms: percentile(0.95) };
    };
    const candidates = generate();
    // El catálogo ampliado mide sólo generación; no simula cientos de miles de diseños.
    const results = name === 'verified' ? run() : null;
    return {
      name, iterations,
      catalog: [catalog.panels.length, catalog.batteries.length, catalog.inverters.length],
      groups: candidates.length,
      candidates: candidates.reduce((sum, candidate) => sum + candidate.panelCounts.length, 0),
      generation: timings(generate),
      recommendation: results ? timings(run) : null,
      outcomes: results?.map(({ tier, kit, reason, simulations }) => ({
        tier, kit: kit && [kit.inverter.id, kit.battery.id, kit.batteryCount, kit.panel.id, kit.panelCount, kit.status], reason, simulations,
      })),
    };
  });
}

if (import.meta.main) console.log(JSON.stringify(benchmark(), null, 2));
