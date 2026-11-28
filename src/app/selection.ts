import type { AppState } from '../domain/persistence/storage';

/**
 * Casa e instalación «actuales»: a ellas apuntan la navegación y la portada.
 * La instalación siempre pertenece a la casa actual.
 */
export function currentSelection(state: AppState) {
  const household = state.households.find((h) => h.id === state.activeHouseholdId) ?? state.households[0] ?? null;
  const own = household ? state.installations.filter((i) => i.householdProfileId === household.id) : [];
  const installation = own.find((i) => i.id === state.activeInstallationId) ?? own[0] ?? null;
  return { household, installation, installations: own };
}

export function householdPath(state: AppState): string {
  const { household } = currentSelection(state);
  return household ? `/hogar?id=${household.id}` : '/hogar';
}

export function systemPath(state: AppState): string {
  const { household, installation } = currentSelection(state);
  if (installation) return `/instalacion?id=${installation.id}`;
  return household ? `/instalacion?hogar=${household.id}` : '/instalacion';
}

export function resultPath(state: AppState): string {
  const { installation } = currentSelection(state);
  return installation ? `/resultado?id=${installation.id}` : '/resultado';
}
