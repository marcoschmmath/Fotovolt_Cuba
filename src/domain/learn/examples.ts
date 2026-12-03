/**
 * Cálculos de los ejemplos interactivos de «Aprender». Son funciones puras
 * para que la pantalla solo presente resultados y se puedan probar sin DOM.
 * Son ejemplos didácticos con supuestos simples, no el motor de simulación.
 */
import { APPLIANCE_TEMPLATES } from '../catalog/appliances';

/** Potencia continua del inversor del ejemplo «¿Qué puedo conectar?». */
export const INVERTER_LIMIT_W = 5000;
/** Parte de la batería que se deja usable (se reserva el 20 %). */
export const BATTERY_USABLE_DOD = 0.8;
/** Rendimiento supuesto del inversor al pasar de DC a AC. */
export const INVERTER_EFFICIENCY = 0.9;

/** Voltajes nominales habituales de baterías LiFePO₄. */
export const NOMINAL_VOLTAGES = [
  { value: 12.8, label: '12,8 V · sistema de 12 V' },
  { value: 25.6, label: '25,6 V · sistema de 24 V' },
  { value: 51.2, label: '51,2 V · sistema de 48 V' },
] as const;

/** Energía (Wh) que gasta un equipo a potencia constante. */
export function energyWh(watts: number, hours: number): number {
  return Math.max(0, watts) * Math.max(0, hours);
}

/** Horas que dura una energía disponible alimentando una potencia constante. */
export function durationHours(availableKwh: number, watts: number): number {
  if (watts <= 0) return 0;
  return (Math.max(0, availableKwh) * 1000) / watts;
}

/** Energía nominal (Wh) de una batería: Wh = V × Ah. */
export function batteryNominalWh(volts: number, ah: number): number {
  return Math.max(0, volts) * Math.max(0, ah);
}

/** Energía útil estimada en AC (Wh): descarga permitida × rendimiento del inversor. */
export function batteryUsableAcWh(volts: number, ah: number): number {
  return batteryNominalWh(volts, ah) * BATTERY_USABLE_DOD * INVERTER_EFFICIENCY;
}

export interface DemoLoad {
  /** Nombre corto que ve la persona; también es el identificador. */
  name: string;
  watts: number;
}

/** Plantillas del catálogo usadas en el ejemplo del inversor. */
const INVERTER_DEMO: Array<{ template: string; label: string }> = [
  { template: 'Olla Reina / presión eléctrica', label: 'Olla Reina' },
  { template: 'Hornilla eléctrica', label: 'Hornilla eléctrica' },
  { template: 'Aire acondicionado convencional', label: 'Aire acondicionado' },
  { template: 'Calentador de agua eléctrico', label: 'Calentador de agua' },
  { template: 'Nevera', label: 'Nevera' },
  { template: 'Ventilador', label: 'Ventilador' },
];

/**
 * Cargas del ejemplo del inversor. La potencia sale del catálogo de equipos
 * para que la lección y la calculadora nunca se contradigan.
 */
export const INVERTER_LOADS: DemoLoad[] = INVERTER_DEMO.flatMap(({ template, label }) => {
  const found = APPLIANCE_TEMPLATES.find((item) => item.name === template);
  return found ? [{ name: label, watts: found.powerW }] : [];
});

/** Equipos marcados al abrir el ejemplo del inversor (suman 3,7 kW). */
export const DEFAULT_INVERTER_SELECTION = ['Olla Reina', 'Hornilla eléctrica', 'Aire acondicionado'];

/** Suma las potencias nominales de los equipos marcados. */
export function totalLoadW(loads: DemoLoad[], selected: string[]): number {
  return loads.filter((load) => selected.includes(load.name)).reduce((sum, load) => sum + load.watts, 0);
}

/** ¿Supera la potencia simultánea el límite nominal del inversor? */
export function exceedsInverter(totalW: number, limitW: number = INVERTER_LIMIT_W): boolean {
  return totalW > limitW;
}
