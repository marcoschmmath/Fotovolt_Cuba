import { describe, expect, it } from 'vitest';
import { batteryDischargeLimits } from '../domain/calculator/battery';
import { simulate } from '../domain/simulator/engine';
import { checkInverterBank } from '../domain/calculator/inverter';
import { appliance, battery, config, grid, inverter, params } from './fixtures';

const module = { ...battery({ nominalKwh: 15, nominalV: 51.2, maxDischargeW: 0, dischargeEff: 1 }), maxDischargeA: 100 };
const hybrid = inverter({ batteryVoltageV: 51.2, ratedW: 10000, surgeW: 10000, efficiency: 1, maxDischargeA: 120 });

function run(batteryCount: number, moduleSpec = module, inverterSpec = hybrid) {
  return simulate(config({
    battery: moduleSpec, inverter: inverterSpec, batteryCount, panelCount: 0,
    grid: grid({ maxPowerW: 0 }),
    appliances: ['a', 'b'].map((id) => appliance({ id, powerW: 3000, hoursPerDay: 24, startHour: 0, schedule: 'both' })),
  }), { startSoc: 1 }).intervals[0];
}

describe('descarga continua en un banco en paralelo', () => {
  it('deja carga sin atender con un módulo aunque quede SOC, y con dos atiende la carga', () => {
    const one = run(1);
    const two = run(2);
    expect(one.batteryDrawnDcW).toBeCloseTo(3000);
    expect(one.unservedW).toBeCloseTo(3000);
    expect(one.soc).toBeGreaterThan(0.8);
    expect(two.batteryDrawnDcW).toBeCloseTo(6000);
    expect(two.unservedW).toBe(0);
  });

  it('aplica el menor límite entre W, A y el inversor', () => {
    expect(batteryDischargeLimits(module, 2, hybrid)).toEqual({ moduleW: 5120, bankW: 10240, inverterW: 6144, effectiveW: 6144 });
    expect(batteryDischargeLimits({ ...module, maxDischargeW: 2500 }, 2, hybrid).effectiveW).toBe(5000);
    expect(batteryDischargeLimits({ ...module, maxDischargeA: undefined, maxDischargeW: 4000 }, 2, hybrid).effectiveW).toBe(6144);
    expect(run(2, { ...module, maxDischargeW: 2500 }).unservedW).toBeCloseTo(3000);
    expect(run(2, module, { ...hybrid, maxDischargeA: 110 }).unservedW).toBeCloseTo(3000);
  });

  it('no inventa descarga cuando no puede convertir A o falta el límite del inversor', () => {
    expect(run(2, { ...module, nominalV: 0 }).batteryDrawnDcW).toBe(0);
    expect(run(2, module, { ...hybrid, maxDischargeA: 0 }).batteryDrawnDcW).toBe(0);
  });

  it('no confunde el límite continuo declarado en A con una especificación de pico', () => {
    const diagnostics = checkInverterBank({ battery: module, inverter: hybrid, batteryCount: 1, continuousW: 3000, peakW: 6500, params: params() });
    expect(diagnostics.some(({ level }) => level === 'error')).toBe(false);
    expect(diagnostics.some(({ code }) => code === 'BATT_DISCHARGE_PEAK_UNVERIFIED')).toBe(true);
  });

  it('usa el mismo límite en la comprobación eléctrica del recomendador', () => {
    const input = { battery: module, inverter: hybrid, continuousW: 6000, peakW: 6000, params: params() };
    expect(checkInverterBank({ ...input, batteryCount: 1 }).some(({ code }) => code === 'BATT_DISCHARGE_W')).toBe(true);
    expect(checkInverterBank({ ...input, batteryCount: 2 }).some(({ code }) => code === 'BATT_DISCHARGE_W')).toBe(false);
  });
});
