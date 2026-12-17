import { describe, expect, it } from 'vitest';
import { buildOfferSpecs, type OfferEquipmentForm } from './offerReport';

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

  it('mantiene compatibilidad con borradores antiguos de un solo MPPT', () => {
    const { inverterMppt: _mppt, inverterMaxPvVoltageV: _maxPvVoltage, inverterSurgeSeconds: _surgeSeconds, ...legacy } = base;
    const specs = buildOfferSpecs(legacy);
    expect(specs.inverter.mppt).toHaveLength(1);
    expect(specs.inverter.maxPvVoltageV).toBe(425);
    expect(specs.inverter.surgeSeconds).toBe(0);
  });
});
