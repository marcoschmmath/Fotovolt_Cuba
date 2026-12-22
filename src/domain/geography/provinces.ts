/** Provincias cubanas usadas para orientar ofertas y recomendaciones. */
export const CUBAN_PROVINCES = [
  { id: 'pinar-del-rio', name: 'Pinar del Río' },
  { id: 'artemisa', name: 'Artemisa' },
  { id: 'la-habana', name: 'La Habana' },
  { id: 'mayabeque', name: 'Mayabeque' },
  { id: 'matanzas', name: 'Matanzas' },
  { id: 'cienfuegos', name: 'Cienfuegos' },
  { id: 'villa-clara', name: 'Villa Clara' },
  { id: 'sancti-spiritus', name: 'Sancti Spíritus' },
  { id: 'ciego-de-avila', name: 'Ciego de Ávila' },
  { id: 'camaguey', name: 'Camagüey' },
  { id: 'las-tunas', name: 'Las Tunas' },
  { id: 'holguin', name: 'Holguín' },
  { id: 'granma', name: 'Granma' },
  { id: 'santiago-de-cuba', name: 'Santiago de Cuba' },
  { id: 'guantanamo', name: 'Guantánamo' },
  { id: 'isla-de-la-juventud', name: 'Isla de la Juventud' },
] as const;

export type CubanProvince = (typeof CUBAN_PROVINCES)[number]['id'];

export function isCubanProvince(value: unknown): value is CubanProvince {
  return typeof value === 'string' && CUBAN_PROVINCES.some((province) => province.id === value);
}

export function provinceName(id: CubanProvince): string {
  return CUBAN_PROVINCES.find((province) => province.id === id)?.name ?? id;
}
