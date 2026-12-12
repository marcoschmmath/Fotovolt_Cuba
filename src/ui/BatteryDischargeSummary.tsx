import { batteryDischargeLimits } from '../domain/calculator/battery';
import type { BatterySpec, InverterSpec } from '../domain/core/types';
import { fmt, fmtW } from './components';

export function BatteryDischargeSummary({ battery, count, inverter }: {
  battery: BatterySpec;
  count: number;
  inverter?: InverterSpec | null;
}) {
  if (!(count > 0)) return null;
  const { moduleW, bankW, inverterW, effectiveW } = batteryDischargeLimits(battery, count, inverter ?? { maxDischargeA: 0 });
  const limit = (watts: number) => {
    if (!(watts > 0)) return 'sin verificar';
    return battery.nominalV > 0
      ? `${fmt(watts / battery.nominalV)} A · ${fmtW(watts)}`
      : fmtW(watts);
  };
  const bottleneck = bankW === inverterW ? 'banco e inversor' : bankW < inverterW ? 'banco' : 'inversor';
  return (
    <p className="field__hint">
      <strong>Descarga continua DC:</strong> módulo {limit(moduleW)} · banco en paralelo {limit(bankW)}.
      {inverter && (
        <> Inversor {limit(inverterW)}. {effectiveW > 0
          ? <>Límite efectivo: <strong>{limit(effectiveW)}</strong> ({bottleneck}).</>
          : 'La simulación no cuenta con descarga de la batería.'}</>
      )}
      {' Conversión de A a W a tensión nominal; no modela caídas de tensión ni pérdidas de conversión en estos límites.'}
    </p>
  );
}
