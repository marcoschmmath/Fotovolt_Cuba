import { describe, expect, it } from 'vitest';
import { buildOfferSpecs, checkOfferEquipmentCompatibility, offerToSystem, type OfferEquipmentForm } from './offerReport';

const base: OfferEquipmentForm = {
  panelCount: 8, panelW: 500, panelVocV: 40, panelVmppV: 33, panelIscA: 15, panelImppA: 14,
  panelTempCoeffVoc: -0.002, panelTempCoeffPmpp: -0.003, panelNoct: 43,
  batteryCount: 2, batteryKwhEach: 5.12, batteryV: 51.2, batteryCapacityAh: 100,
  batteryMaxDischargeW: 5120, batteryMaxDischargeA: 100, batteryMaxChargeW: 5120,
  batteryDod: 0.8, batteryChargeEff: 0.95, batteryDischargeEff: 0.95,
  inverterRatedW: 5000, inverterSurgeW: 10000, inverterSurgeSeconds: 5,
  inverterMaxPvInputW: 6500, inverterMaxPvVoltageV: 500, inverterEfficiency: 0.97,
  inverterMaxChargeA: 120, inverterMaxPvChargeA: 120, inverterGridChargerA: 60,
  inverterMaxDischargeA: 120, inverterBatteryVoltageV: 48, inverterAcVoltage: 'both',
  inverterGridChargerW: 2800, mpptMaxV: 425, mpptMinV: 125, mpptMaxA: 13, mpptMaxW: 3250,
  panelBrand: 'Trina Solar', panelModel: 'TSM test',
  batteryBrand: 'MUST', batteryModel: 'LP16 test', batteryChemistry: 'LiFePO₄',
  inverterBrand: 'Deye', inverterModel: 'SUN test',
  panelIsDemo: false, panelSourceUrl: 'https://manufacturer.example/panel',
  inverterMppt: [
    { maxVoltageV: 425, minVoltageV: 125, maxCurrentA: 13, maxPowerW: 3250 },
    { maxVoltageV: 425, minVoltageV: 125, maxCurrentA: 13, maxPowerW: 3250 },
  ],
};

describe('construcción de equipos desde una oferta', () => {
  it('conserva identidad, procedencia, duración de pico y todos los MPPT del catálogo', () => {
    const specs = buildOfferSpecs(base);
    expect(specs.panel).toMatchObject({
      brand: 'Trina Solar', model: 'TSM test', powerW: 500,
      sourceUrl: 'https://manufacturer.example/panel',
    });
    expect(specs.battery).toMatchObject({ brand: 'MUST', model: 'LP16 test', chemistry: 'LiFePO₄' });
    expect(specs.inverter).toMatchObject({
      brand: 'Deye', model: 'SUN test', surgeSeconds: 5, maxPvVoltageV: 500,
      mppt: [{ maxVoltageV: 425 }, { maxVoltageV: 425 }],
    });
  });

  it('guarda una estación ofertada como una unidad con bateríaCount uno', () => {
    const form = { ...base, powerStationId: 'station-offer-1', batteryCount: 4 };
    const system = offerToSystem(form, 'house-1', 'Oferta estación', {
      ...({
        stepMinutes: 15, nightStart: 22, nightEnd: 6, dayStart: 6, dayEnd: 22,
        hsp: 4.5, systemEfficiency: 0.75, inverterEfficiency: 0.92, safetyFactor: 1.2,
        autonomyDays: 1, dod: 0.8, batteryChargeEff: 0.95, batteryDischargeEff: 0.95,
        chargerEfficiency: 0.9, minSoc: 0.2, minAmbientC: 10, ambientC: 25, noct: 45,
        tempCoeffVoc: -0.003, tempCoeffPmpp: -0.004, tiltFactor: 1, shading: 0,
        acEer: 10, cyclicCycleMinutes: 30, gridMaxPowerW: 3000,
      }),
    } as never);
    expect(system.powerStationId).toBe('station-offer-1');
    expect(system.batteryCount).toBe(1);
  });

  it('mantiene compatibilidad con borradores antiguos de un solo MPPT', () => {
    const { inverterMppt: _mppt, inverterMaxPvVoltageV: _maxPvVoltage, inverterSurgeSeconds: _surgeSeconds, ...legacy } = base;
    const specs = buildOfferSpecs(legacy);
    expect(specs.inverter.mppt).toHaveLength(1);
    expect(specs.inverter.maxPvVoltageV).toBe(425);
    expect(specs.inverter.surgeSeconds).toBe(0);
  });
});

describe('compatibilidad eléctrica previa a la vivienda', () => {
  it('marca como incompatible una tensión de batería que no admite el inversor', () => {
    const form = { ...base, batteryV: 24 };
    const specs = buildOfferSpecs(form);
    const result = checkOfferEquipmentCompatibility({ form, ...specs });
    expect(result.status).toBe('incompatible');
    expect(result.diagnostics.some((item) => item.code === 'BATT_VOLTAGE' && item.level === 'error')).toBe(true);
  });

  it('permite continuar si faltan datos de MPPT y no hay contradicciones demostradas', () => {
    const form = {
      ...base,
      panelVocV: 0,
      panelVmppV: 0,
      panelIscA: 0,
      panelImppA: 0,
      inverterMaxPvVoltageV: 0,
      inverterMppt: [{ maxVoltageV: 0, minVoltageV: 0, maxCurrentA: 0, maxPowerW: 0 }],
      mpptMaxV: 0,
      mpptMinV: 0,
      mpptMaxA: 0,
      mpptMaxW: 0,
    };
    const specs = buildOfferSpecs(form);
    const result = checkOfferEquipmentCompatibility({ form, ...specs });
    expect(result.status).toBe('partial');
    expect(result.diagnostics.some((item) => item.level === 'error')).toBe(false);
  });
});
