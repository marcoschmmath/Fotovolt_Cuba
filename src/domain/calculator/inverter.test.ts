import { describe, expect, it } from 'vitest';
import { checkInverterCompatibility, selectInverter } from './inverter';
import { battery, inverter, panel, params } from '../../test/fixtures';

const base = {
  inverter: inverter(),
  battery: battery(),
  panel: panel(),
  panelCount: 4,
  continuousW: 2000,
  peakW: 3500,
  requiredVoltages: [110, 220] as const,
  params: params(),
};

const inverterBattery51 = () => battery({ nominalV: 51.2, capacityAh: 100 });

describe('compatibilidad del inversor', () => {
  it('acepta un inversor compatible', () => {
    const check = checkInverterCompatibility({ ...base, inverter: inverter() });
    expect(check.compatible).toBe(true);
    expect(check.status).toBe('verified');
  });

  it('rechaza equipos de 220 V cuando el inversor solo ofrece 110 V', () => {
    const check = checkInverterCompatibility({
      ...base,
      inverter: inverter({ acVoltages: [110] }),
      requiredVoltages: [220],
    });
    expect(check.compatible).toBe(false);
    expect(check.diagnostics.some((d) => d.code === 'AC_OUTPUT_220_MISSING' && d.message.includes('no tiene salida de 220 V'))).toBe(true);
  });

  it('rechaza una ficha que declara salida trifásica fuera del esquema doméstico', () => {
    const check = checkInverterCompatibility({
      ...base,
      inverter: inverter({
        acVoltages: [],
        acOutputDescription: '230/400 V AC trifásica',
      }),
    });
    expect(check.compatible).toBe(false);
    expect(check.diagnostics.some((item) => item.code === 'AC_PHASE_UNSUPPORTED' && item.level === 'error')).toBe(true);
  });

  it('rechaza potencia continua y arranque insuficientes', () => {
    const check = checkInverterCompatibility({
      ...base,
      inverter: inverter({ ratedW: 1500, surgeW: 2000 }),
    });
    expect(check.diagnostics.some((d) => d.code === 'INV_RATED')).toBe(true);
    expect(check.diagnostics.some((d) => d.code === 'INV_SURGE')).toBe(true);
  });

  it('comprueba la duración del pico cuando la carga supera la potencia continua', () => {
    const surgeProfiles = [{ runningW: 1500, surges: [
      { id: 'pump', extraW: 3000, durationSeconds: 2 },
      { id: 'blender', extraW: 1200, durationSeconds: 0.5 },
    ] }];
    const tooShort = checkInverterCompatibility({ ...base, continuousW: 1500, peakW: 5700, surgeProfiles, inverter: inverter({ ratedW: 3000, surgeW: 6000, surgeSeconds: 1.5 }) });
    const enoughTime = checkInverterCompatibility({ ...base, continuousW: 1500, peakW: 5700, surgeProfiles, inverter: inverter({ ratedW: 3000, surgeW: 6000, surgeSeconds: 2.5 }) });
    expect(tooShort.diagnostics.some((item) => item.code === 'INV_SURGE_DURATION' && item.level === 'error')).toBe(true);
    expect(enoughTime.diagnostics.some((item) => item.code === 'INV_SURGE_DURATION')).toBe(false);

    // Si la bomba sola no supera ratedW, la sobrecarga dura sólo mientras
    // coincide con la licuadora (0,5 s), no los 2 s de la bomba.
    const overlapOnly = checkInverterCompatibility({
      ...base,
      continuousW: 1500,
      peakW: 5700,
      surgeProfiles,
      inverter: inverter({ ratedW: 5000, surgeW: 6000, surgeSeconds: 0.75 }),
    });
    const overlapTooShort = checkInverterCompatibility({
      ...base,
      continuousW: 1500,
      peakW: 5700,
      surgeProfiles,
      inverter: inverter({ ratedW: 5000, surgeW: 6000, surgeSeconds: 0.25 }),
    });
    expect(overlapOnly.diagnostics.some((item) => item.code === 'INV_SURGE_DURATION')).toBe(false);
    expect(overlapTooShort.diagnostics.some((item) => item.code === 'INV_SURGE_DURATION' && item.level === 'error')).toBe(true);
  });

  it('separa la reserva heurística del límite físico de potencia continua', () => {
    const atBoundary = checkInverterCompatibility({
      ...base,
      continuousW: 2000,
      inverter: inverter({ ratedW: 2500, surgeW: 4000 }),
    });
    const aboveReserve = checkInverterCompatibility({
      ...base,
      continuousW: 2001,
      inverter: inverter({ ratedW: 2500, surgeW: 4000 }),
    });
    const physicalOverload = checkInverterCompatibility({
      ...base,
      continuousW: 2501,
      inverter: inverter({ ratedW: 2500, surgeW: 4000 }),
    });

    expect(atBoundary.diagnostics.some((item) => item.code === 'INV_CONTINUOUS_RESERVE')).toBe(false);
    expect(aboveReserve.compatible).toBe(true);
    // El aviso es una heurística de recomendación; la ficha sigue verificada.
    expect(aboveReserve.status).toBe('verified');
    expect(aboveReserve.diagnostics.some((item) => item.code === 'INV_CONTINUOUS_RESERVE' && item.level === 'warning')).toBe(true);
    expect(aboveReserve.diagnostics.some((item) => item.code === 'INV_RATED')).toBe(false);
    expect(physicalOverload.compatible).toBe(false);
    expect(physicalOverload.diagnostics.some((item) => item.code === 'INV_RATED' && item.level === 'error')).toBe(true);
  });

  it('acepta un banco LiFePO₄ de 51,2 V en un inversor de 48 V', () => {
    const check = checkInverterCompatibility({ ...base, battery: inverterBattery51() });
    expect(check.diagnostics.some((d) => d.code === 'BATT_VOLTAGE')).toBe(false);
  });

  it('rechaza batería de tensión distinta', () => {
    const check = checkInverterCompatibility({
      ...base,
      battery: battery({ nominalV: 12 }),
    });
    expect(check.diagnostics.some((d) => d.code === 'BATT_VOLTAGE')).toBe(true);
    expect(check.status).toBe('incompatible');
  });


  it('permite simular con datos básicos aunque falten MPPT y parámetros opcionales', () => {
    const check = checkInverterCompatibility({
      ...base,
      inverter: inverter({
        surgeW: 0,
        efficiency: 0,
        maxPvVoltageV: 0,
        mppt: [],
        maxChargeA: 0,
        maxDischargeA: 0,
        acVoltages: [],
      }),
      battery: battery({ dod: 0, chargeEff: 0, dischargeEff: 0, maxChargeW: 0, maxDischargeW: 0 }),
    });
    expect(check.compatible).toBe(true);
    expect(check.status).toBe('partial');
    expect(check.diagnostics.some((item) => item.code === 'PV_STRINGS_UNVERIFIED')).toBe(true);
    expect(check.diagnostics.some((item) => item.code === 'INV_SURGE_UNKNOWN')).toBe(true);
  });

  it('marca como verificación parcial la tensión de batería desconocida', () => {
    const check = checkInverterCompatibility({
      ...base,
      battery: battery({ nominalV: 0 }),
    });
    expect(check.compatible).toBe(true);
    expect(check.status).toBe('partial');
    expect(check.diagnostics.some((item) => item.code === 'BATT_VOLTAGE_UNKNOWN')).toBe(true);
  });

  it('rechaza equipos de 110 V cuando el inversor solo ofrece 220 V', () => {
    const check = checkInverterCompatibility({ ...base, inverter: inverter({ acVoltages: [220] }), requiredVoltages: [110] });
    expect(check.compatible).toBe(false);
    expect(check.diagnostics.some((d) => d.code === 'AC_OUTPUT_110_MISSING')).toBe(true);
  });

  it('marca como parcial un equipo cuyo voltaje aún no se ha seleccionado', () => {
    const check = checkInverterCompatibility({ ...base, unassignedVoltageCount: 1 });
    expect(check.compatible).toBe(true);
    expect(check.status).toBe('partial');
    expect(check.diagnostics.some((d) => d.code === 'APPLIANCE_VOLTAGE_UNKNOWN')).toBe(true);
  });

  it('selecciona el inversor compatible más pequeño', () => {
    const small = inverter({ id: 'small', ratedW: 5000, surgeW: 10000, model: '5 kW' });
    const big = inverter({ id: 'big', ratedW: 8000, surgeW: 2000, model: '8 kW' });
    const selected = selectInverter({ ...base, inverters: [big, small] });
    expect(selected.inverter?.id).toBe('small');
    expect(selected.rejected).toHaveLength(1);
  });

  it('escala el límite de descarga del banco con la cantidad de baterías', () => {
    const limitedBattery = battery({ maxDischargeW: 3000 });
    const one = checkInverterCompatibility({ ...base, battery: limitedBattery, batteryCount: 1 });
    const two = checkInverterCompatibility({ ...base, battery: limitedBattery, batteryCount: 2 });

    expect(one.diagnostics.some((item) => item.code === 'BATT_DISCHARGE_W')).toBe(true);
    expect(two.diagnostics.some((item) => item.code === 'BATT_DISCHARGE_W')).toBe(false);
  });

  it('no recomienda ningún inversor si todos fallan el arranque', () => {
    const weak = inverter({ ratedW: 8000, surgeW: 1000 });
    const selected = selectInverter({ ...base, inverters: [weak], peakW: 6000 });
    expect(selected.inverter).toBeNull();
  });
});
