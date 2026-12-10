import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AppState, SimulationSnapshot } from '../domain/persistence/storage';
import { createInitialState, loadState, saveState, uid } from '../domain/persistence/storage';

interface AppContextValue {
  state: AppState;
  persistenceError: boolean;
  equipmentReady: boolean;
  prepareEquipment: (addDefaults: (current: AppState) => AppState) => void;
  patch: (value: Partial<AppState> | ((current: AppState) => Partial<AppState>)) => void;
  /** Guarda una foto del resultado actual (nunca se recalcula sola). */
  saveSnapshot: (snapshot: Omit<SimulationSnapshot, 'id' | 'createdAt'>) => void;
  reset: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState(() => ({ state: loadState(), equipmentReady: false }));
  const { state, equipmentReady } = session;
  const [persistenceError, setPersistenceError] = useState(false);

  // Persistencia con debounce: antes se serializaba TODO el estado en cada
  // tecla. 350 ms es imperceptible al escribir y evita escribir por pulsación.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPersistenceError(!saveState(state));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [state]);

  const value = useMemo<AppContextValue>(
    () => ({
      state,
      persistenceError,
      equipmentReady,
      prepareEquipment: (addDefaults) => setSession((current) => current.equipmentReady ? current : {
        state: addDefaults(current.state), equipmentReady: true,
      }),
      patch: (next) =>
        setSession((current) => {
          const change = typeof next === 'function' ? next(current.state) : next;
          return { ...current, state: { ...current.state, ...change } };
        }),
      saveSnapshot: (snapshot) =>
        setSession((current) => ({
          ...current,
          state: {
            ...current.state,
            simulations: [{ ...snapshot, id: uid('sim'), createdAt: new Date().toISOString() }, ...current.state.simulations].slice(0, 50),
          },
        })),
      reset: () => {
        setSession({ state: createInitialState(), equipmentReady: false });
      },
    }),
    [state, persistenceError, equipmentReady],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp debe usarse dentro de AppProvider');
  return value;
}