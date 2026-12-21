import type { PowerStationSpec } from '../core/types';

/**
 * Estaciones portátiles con ficha técnica suficientemente completa para
 * verificar batería, salida AC y entrada FV. Se añaden aquí sólo modelos
 * contrastados; una cifra desconocida no se sustituye por una estimación.
 *
 * Actualmente no hay un SKU incluido: las fichas públicas consultadas no
 * aportan todavía todos los límites internos que exige el motor (BMS,
 * cargador, MPPT y tensiones AC normalizadas del catálogo).
 */
export const VERIFIED_POWER_STATIONS: PowerStationSpec[] = [];
