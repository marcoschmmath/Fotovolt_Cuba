import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AppState, SimulationSnapshot } from '../domain/persistence/storage';
import type { KitCheckResult } from '../domain/recommender/kitCheckResult';
import type { CustomKitSelection } from '../domain/catalog/customKit';
import { createInitialState, loadState, saveState, uid } from '../domain/persistence/storage';

interface AppContextValue {
  state: AppState;
  persistenceError: boolean;
  equipmentReady: boolean;
  kitCheckResult: KitCheckResult | null;
  setKitCheckResult: (result: KitCheckResult | null) => void;
  customKitSelection: CustomKitSelection | null;
  setCustomKitSelection: (selection: CustomKitSelection | null) => void;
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
  // Resultado transitorio del último chequeo: no forma parte del catálogo persistente.
  const [kitCheckResult, setKitCheckResult] = useState<KitCheckResult | null>(null);
  // Mantiene la cesta al entrar en el editor de casa y volver al catálogo.
  const [customKitSelection, setCustomKitSelection] = useState<CustomKitSelection | null>(null);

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
      kitCheckResult,
      setKitCheckResult,
      customKitSelection,
      setCustomKitSelection,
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
        setKitCheckResult(null);
        setCustomKitSelection(null);
        setSession({ state: createInitialState(), equipmentReady: false });
      },
    }),
    [state, persistenceError, equipmentReady, kitCheckResult, customKitSelection],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp debe usarse dentro de AppProvider');
  return value;
}