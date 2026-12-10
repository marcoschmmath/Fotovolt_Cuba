/** Borradores por pestaña: sobreviven a la recarga y caducan tras 30 min. */
const MAX_AGE_MS = 30 * 60 * 1000;
const PREFIX = 'fotovolt:draft:v1:';
type Entry = { draft: unknown; at: number };
const memory = new Map<string, Entry>();

export function stashDraft<T>(key: string, draft: T): void {
  const entry = { draft, at: Date.now() };
  try {
    sessionStorage.setItem(PREFIX + key, JSON.stringify(entry));
    memory.delete(key);
  } catch {
    memory.set(key, entry);
  }
}

/** Lee sin consumir: StrictMode puede inicializar un componente dos veces. */
export function peekDraft<T>(key: string): T | undefined {
  let entry = memory.get(key);
  if (!entry) {
    try {
      entry = JSON.parse(sessionStorage.getItem(PREFIX + key) ?? 'null') ?? undefined;
    } catch { return undefined; }
  }
  if (!entry) return undefined;
  if (!Number.isFinite(entry.at) || Date.now() - entry.at > MAX_AGE_MS) {
    clearDraft(key);
    return undefined;
  }
  return entry.draft as T;
}

export function clearDraft(key: string): void {
  memory.delete(key);
  try { sessionStorage.removeItem(PREFIX + key); } catch { /* Puede estar bloqueado. */ }
}
