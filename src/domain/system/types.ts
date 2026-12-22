/**
 * Entidades de la instalación fotovoltaica propuesta. No contienen consumo:
 * apuntan a un HouseholdProfile que ya existe.
 */

import type { DesignParams } from '../core/types';
import { DEFAULT_PARAMS } from '../core/defaults';
import type { RecommendationTierId } from '../household/tiers';

export interface SystemConfiguration {
  id: string;
  /** Hogar al que pertenece esta instalación. */
  householdProfileId: string;
  name: string;
  panelId: string;
  panelCount: number;
  batteryId: string;
  batteryCount: number;
  inverterId: string;
  /** Estación todo-en-uno; cuando existe, sus componentes internos sustituyen batería e inversor independientes. */
  powerStationId?: string;
  /** Oferta de kit comercial cerrado seleccionada; no se descompone al generar alternativas. */
  commercialKitOfferId?: string;
  installationType: 'hybrid' | 'offgrid';
  /** Hipótesis de cálculo propias de la instalación (sol, eficiencias, DoD…). */
  params: DesignParams;
  /** Origen del dato: diseñado en la app o introducido desde una oferta. */
  origin: 'user' | 'offer';
  /** Nivel de cobertura recomendado: qué cargas se incluyen en la evaluación. */
  recommendationTier?: RecommendationTierId;
  /** Exige además superar 24 h continuas sin red. Por defecto sólo se exigen escenarios de retorno. */
  requireBlackout?: boolean;
  createdAt: string;
  updatedAt: string;
}

export function systemParams(): DesignParams {
  // Copia: dos instalaciones no comparten el objeto de parámetros.
  return { ...DEFAULT_PARAMS };
}

export function installedPowerW(panelPowerW: number, panelCount: number): number {
  return Math.max(0, panelCount) * Math.max(0, panelPowerW);
}