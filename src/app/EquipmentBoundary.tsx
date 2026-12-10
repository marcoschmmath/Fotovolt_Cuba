import { useLayoutEffect, type ReactNode } from 'react';
import { useApp } from './AppContext';
import { withVerifiedEquipment } from '../domain/catalog/equipmentDefaults';

/** Completa el catálogo sólo al entrar en una pantalla que lo utiliza. */
export function EquipmentBoundary({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  const { equipmentReady, prepareEquipment } = useApp();
  useLayoutEffect(() => {
    if (!equipmentReady) prepareEquipment(withVerifiedEquipment);
  }, [equipmentReady, prepareEquipment]);
  return equipmentReady ? children : fallback;
}
