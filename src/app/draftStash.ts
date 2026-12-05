/**
 * Guarda un borrador sin guardar mientras la persona visita otra pantalla
 * (por ejemplo «Aprender») y vuelve. Vive en memoria: no se persiste y caduca,
 * así un borrador antiguo no reaparece por sorpresa.
 */
const MAX_AGE_MS = 30 * 60 * 1000;

const stash = new Map<string, { draft: unknown; at: number }>();

export function stashDraft<T>(key: string, draft: T): void {
  stash.set(key, { draft, at: Date.now() });
}

/** Lee sin consumir: React puede inicializar un componente dos veces (StrictMode). */
export function peekDraft<T>(key: string): T | undefined {
  const entry = stash.get(key);
  return entry && Date.now() - entry.at <= MAX_AGE_MS ? (entry.draft as T) : undefined;
}

export function clearDraft(key: string): void {
  stash.delete(key);
}
