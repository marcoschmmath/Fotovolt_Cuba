import type {
  CookingPlacement,
  CookingPlanSummary,
  Diagnostic,
  EnergySystemConfig,
  IntervalResult,
  Priority,
  SimulationResult,
  SimulationTotals,
} from '../core/types';
import {
  buildDailyDemand,
  emptyPriorityRecord,
  hasKnownInstantaneousPower,
  intervalCount,
  PRIORITIES,
  stepHours,
  type DemandSpan,
} from '../calculator/energy';
import { eventSegments } from '../core/time';
import { maxSimultaneousWithStartSurgesDetails, ordinaryAppliances } from '../calculator/loads';
import { resolveCookingEquipment, usageDailyKwh } from '../calculator/consumption';
import { batteryDischargeLimits, batteryPack } from '../calculator/battery';
import { conservativePvDcPowerBetween } from '../calculator/pv';
import { sourceCapacity } from './sourceCapacity';
import { planCooking, type CookingMode } from './cooking';
import type { CookingActivity, CookingSubstitution } from '../household/types';

/** Datos de cocción que la simulación necesita (la política viene del hogar). */
export interface CookingRuntimeInput {
  activities: CookingActivity[];
  mode: CookingMode;
  substitution: CookingSubstitution;
  hasFuel: boolean;
}

export interface SimulationOptions {
  days?: number;
  startSoc?: number;
  /** Hora civil de inicio (0–24). La salida se ordena desde esta hora. */
  startHour?: number;
  /** Cocción declarada por el perfil del hogar. */
  cooking?: CookingRuntimeInput;
  /**
   * Suelo de SOC por intervalo: de día protege la reserva de la noche; de
   * noche baja al suelo mínimo permitido. Sin él se usa el suelo del banco.
   */
  socFloorByInterval?: number[];
}

/**
 * Tolerancia de desprecio (kWh) para decidir si algo «no se ha servido».
 * 1e-9 kWh = 3,6 mJ: por encima del ruido de coma flotante y muy por debajo
 * de cualquier carga real (15 W durante 15 min ya son 0,0375 kWh). No es un
 * umbral comercial: no oculta interrupciones genuinas.
 */
export const UNSERVED_EPSILON_KWH = 1e-9;

/**
 * Simulación discreta con conservación del balance energético en cada
 * intervalo. La interfaz sólo consume estos resultados.
 *
 * ═══ Convención de energía ═══
 *
 * Dos barreras físicas, dos conjuntos de eficiencias:
 *
 *   Bus DC                     Bus AC
 *   ──────                     ──────
 *   array ──η_inv──→           carga AC
 *   array ──η_carga─→ batería                 (acoplamiento DC por el MPPT;
 *                                              el inversor NO interviene)
 *   red ──η_rectificador──→ batería            (η = params.chargerEfficiency)
 *   red ────────────────→ carga AC             (sin pérdida de inversor)
 *   batería ──η_descarga·η_inv──→ carga AC
 *
 * Los límites del banco (`pack.maxChargeW`/`maxDischargeW`) y del inversor
 * (`maxChargeA·V`/`maxDischargeA·V`) están expresados en el LADO DE LA
 * BATERÍA y actúan sobre la energía DC que entra o sale del almacén:
 *
 *   - Descarga: UN presupuesto por subtramo, compartido entre las tres
 *     prioridades (antes cada prioridad recibía el presupuesto completo y en
 *     un solo intervalo se podían extraer hasta 3× la potencia nominal).
 *   - Carga: PV y red pueden cargar SIMULTÁNEAMENTE. Cada fuente respeta su
 *     límite propio y ambas comparten un único presupuesto DC combinado,
 *     limitado por el máximo mixto del inversor y el BMS del banco.
 *
 * `dt` es el paso en HORAS. `kwhPerWatt = dt/1000` es el factor de conversión
 * `kWh = potencia[W] × kwhPerWatt` (no es ni el paso en horas ni un energía).
 */
export function simulate(config: EnergySystemConfig, options: SimulationOptions = {}): SimulationResult {
  const failed = new Set<string>();
  const primary = dispatch(config, options, undefined, failed);
  if (!options.cooking?.hasFuel || options.cooking.substitution === 'never' || failed.size === 0 || !primary.valid) return primary;
  // Se sustituye cada evento completo. Se vuelve a ejecutar desde el mismo
  // estado inicial; el intento eléctrico no aporta energía al resultado final.
  return dispatch(config, options, failed);
}

function dispatch(
  config: EnergySystemConfig,
  options: SimulationOptions,
  forceFuelIds?: ReadonlySet<string>,
  failed?: Set<string>,
): SimulationResult {
  const { params, inverter, panel, battery, grid, solar } = config;
  const days = Math.max(1, Math.floor(options.days ?? 1));
  const count = intervalCount(params);
  const dtHours = stepHours(params);
  const kwhPerWatt = dtHours / 1000;

  const ordinary = ordinaryAppliances(config.appliances, options.cooking?.activities ?? []);
  const dailyDemand = ordinary.length
    ? buildDailyDemand(ordinary, config.params)
    : Array.from({ length: count }, (_, index) => ({
        index,
        hour: (index + 0.5) * dtHours,
        byPriority: emptyPriorityRecord(),
        totalW: 0,
        spans: [] as DemandSpan[],
        activeLoads: [] as Array<{ id: string; name: string; powerW: number }>,
      }));
  const baseDemand = dailyDemand.map((d) => ({ ...d.byPriority }));

  const pack = batteryPack(battery, config.batteryCount, params);
  const nominalKwh = Math.max(0, pack.nominalKwh);
  const socOf = (kwh: number) => nominalKwh > 0 ? kwh / nominalKwh : 0;

  const etaInverter = eff(inverter.efficiency) || eff(params.inverterEfficiency) || 0.92;
  const etaCharge = eff(pack.chargeEff);
  const etaDischarge = eff(pack.dischargeEff);
  const etaCharger = eff(params.chargerEfficiency) || 0.95;
  const acPerStoreKwh = etaDischarge * etaInverter;

  // Límites de carga expresados en el bus DC de batería. `maxChargeA` es
  // el límite MIXTO total (PV + AC); los campos específicos limitan cada
  // fuente individualmente. El BMS del banco también limita la suma.
  const batteryChargeVoltageV = Math.max(0, battery.nominalV);
  const maxCombinedChargePowerW = Math.min(
    Math.max(0, pack.maxChargeW),
    Math.max(0, inverter.maxChargeA) * batteryChargeVoltageV,
  );
  const maxPvChargePowerW = inverter.maxPvChargeA && inverter.maxPvChargeA > 0
    ? Math.min(maxCombinedChargePowerW, inverter.maxPvChargeA * batteryChargeVoltageV)
    : maxCombinedChargePowerW;
  const { effectiveW: maxDischargePowerW } = batteryDischargeLimits(battery, config.batteryCount, inverter);
  // La batería sólo se carga desde la red si el inversor declara cargador AC.
  // `gridChargerW` es un límite legado del consumo AC del cargador.
  // `gridChargerA` expresa directamente su salida DC a batería (dato típico
  // de ficha técnica). Si ambos existen se aplica el más restrictivo.
  const gridChargerW = Math.max(0, inverter.gridChargerW ?? 0);
  const gridChargerA = Math.max(0, inverter.gridChargerA ?? 0);
  const gridChargerInputLimitW = gridChargerW > 0 || gridChargerA > 0
    ? Math.min(
        gridChargerW > 0 ? gridChargerW : Number.POSITIVE_INFINITY,
        gridChargerA > 0 ? (gridChargerA * batteryChargeVoltageV) / etaCharger : Number.POSITIVE_INFINITY,
      )
    : 0;
  const gridImportW = Math.max(0, grid.maxPowerW);
  const ratedW = Math.max(0, inverter.ratedW);
  const installedW = Math.max(0, config.panelCount) * Math.max(0, panel.powerW);

  const pvByInterval = Array.from({ length: count }, (_, index) => {
    const rawW = conservativePvDcPowerBetween(index * dtHours, (index + 1) * dtHours, installedW, solar);
    const dcW = Math.min(rawW, Math.max(0, inverter.maxPvInputW));
    return { rawW, dcW, acW: Math.min(ratedW, dcW * etaInverter) };
  });

  const demand = baseDemand;
  const floorSoc = options.socFloorByInterval
    ? options.socFloorByInterval.map((soc) => Math.min(1, Math.max(pack.minSoc, soc)))
    : new Array<number>(count).fill(pack.minSoc);

  // La hora de inicio sólo cambia el orden de reproducción. Las series de
  // demanda, PV, red y reserva siguen indexadas por hora civil 00:00–24:00.
  const requestedStartHour = Number.isFinite(options.startHour) ? (options.startHour ?? 0) : 0;
  const startClockIndex = ((Math.round((requestedStartHour * 60) / params.stepMinutes) % count) + count) % count;
  const startSoc = Math.min(1, Math.max(pack.minSoc, options.startSoc ?? 1));
  let storedKwh = nominalKwh * startSoc;
  // Una vez alcanzada la reserva diaria, una carga obligatoria puede consumirla,
  // pero eso no desbloquea su uso para otras cargas en intervalos posteriores.
  // Si el ciclo comienza por debajo de la reserva, las cargas ordinarias pueden
  // usar la energía disponible hasta recuperarla; después queda protegida.
  const reserveRecoveryTargetKwh = Math.max(...floorSoc) * nominalKwh;
  let reserveRecovered = storedKwh >= reserveRecoveryTargetKwh - 1e-12;
  const intervals: IntervalResult[] = [];
  const diagnostics: Diagnostic[] = [];
  let maxBalanceErrorKwh = 0;
  const shedByAppliance = new Map<string, number>();
  const placementUnservedKwh = new Map<CookingPlacement, number>();
  let firstCriticalFailure: number | null = null;
  let hitMinSoc = false;
  let hitFullSoc = false;
  let assistedGrid = false;

  const totals: SimulationTotals = {
    demandKwh: 0,
    servedKwh: 0,
    unservedKwh: 0,
    pvProducedKwh: 0,
    pvUsedKwh: 0,
    pvToLoadKwh: 0,
    pvClippedKwh: 0,
    gridKwh: 0,
    batteryChargeKwh: 0,
    batteryDischargeKwh: 0,
    curtailedKwh: 0,
    unservedByPriorityKwh: emptyPriorityRecord(),
    cookingMealsTotal: 0,
    cookingMealsSubstituted: 0,
    cookingMealsUnmet: 0,
    cookingEnergyAvoidedKwh: 0,
    coverage: 0,
    solarFraction: 0,
    maxDemandW: 0,
    finalSoc: 0,
    minSoc: 1,
    peakSurgeW: 0,
  };

  // Tramos de las comidas colocadas, por intervalo civil: junto con los de los
  // demás equipos permiten comprobar la potencia simultánea que se pide.
  const cookingSpans: Array<Array<{ placement: CookingPlacement; span: DemandSpan }>> = Array.from({ length: count }, () => []);

  // ── Cocción del hogar (comidas) ──
  // Se planifica ANTES del bucle: es una decisión de rutina, no de estado.
  // La cocción esencial sube a prioridad crítica; el resto queda como
  // «importante». Cubierta con carbón/gas no añade demanda eléctrica.
  const cooking: CookingPlanSummary | undefined = options.cooking
    ? (() => {
        const baseDemandW = baseDemand.map((d) => PRIORITIES.reduce((sum, p) => sum + d[p], 0));
        const plan = planCooking({
          activities: options.cooking!.activities,
          forceFuelIds,
          appliances: config.appliances,
          baseDemandW,
          baseDemandSpans: dailyDemand.map((interval) => interval.spans ?? []),
          pvAvailableAcW: pvByInterval.map(({ acW }) => acW),
          gridAvailable: grid.available,
          inverterAcLimitW: Math.max(0, inverter.ratedW),
          batteryAcLimitW: maxDischargePowerW * acPerStoreKwh,
          gridImportLimitW: Math.max(0, grid.maxPowerW),
          params,
          mode: options.cooking!.mode,
          substitution: options.cooking!.substitution,
          hasFuel: options.cooking!.hasFuel,
        });
        const allocationActivities = options.cooking!.hasFuel
          ? options.cooking!.activities.filter((activity) => activity.enabled)
          : options.cooking!.activities;
        const essentialIds = new Set<string>(
          allocationActivities
            .filter((activity) => activity.essential)
            .filter((activity) => resolveCookingEquipment(activity, config.appliances, allocationActivities).powerW > 0)
            .map((activity) => activity.id),
        );
        for (const placement of plan.placements) {
          if (placement.coveredByFuel) continue;
        // Si no hay combustible alternativo, cocinar es una necesidad básica:
        // no puede quedar relegada para conservar una reserva nocturna.
        const mustCookElectrically: boolean = options.cooking!.hasFuel === false;
        const priority = mustCookElectrically || essentialIds.has(placement.activityId) ? 'critical' : 'important';
          // La energía de la comida se reparte por el tiempo real que ocupa en cada
          // intervalo; la potencia máxima viaja aparte, en el tramo.
          for (let k = 0; k < placement.intervals; k += 1) {
            const index = (placement.startIndex + k) % count;
            for (const [from, to] of eventSegments(placement.startIndex * dtHours, placement.durationHours, index * dtHours, (index + 1) * dtHours)) {
              const energyKwh = (placement.energyKwh * (to - from)) / placement.durationHours;
              baseDemand[index][priority] += energyKwh / kwhPerWatt;
              cookingSpans[index].push({
                placement,
                span: { id: `meal-${placement.activityId}`, name: placement.label, priority, powerW: placement.powerW, known: placement.powerKnown === true, energyKwh, from, to },
              });
            }
          }
        }
        totals.cookingMealsTotal = plan.placements.length;
        totals.cookingMealsSubstituted = plan.mealsCoveredByFuel;
        totals.cookingEnergyAvoidedKwh += plan.avoidedDemandKwh;
        return plan;
      })()
    : undefined;

  // Indexa cada comida en los intervalos civiles donde exige electricidad.
  // Se usa tanto para explicar las cargas activas como para liberar la reserva
  // nocturna durante una cocción que no tiene sustituto de combustible.
  const cookingByClockIndex: CookingPlanSummary['placements'][] = Array.from({ length: count }, () => []);
  for (const placement of cooking?.placements ?? []) {
    if (placement.coveredByFuel) continue;
    for (let k = 0; k < placement.intervals; k += 1) {
      cookingByClockIndex[(placement.startIndex + k) % count].push(placement);
    }
  }

  for (let i = 0; i < count * days; i += 1) {
    const clockIndex = (startClockIndex + (i % count)) % count;
    // Punto medio del intervalo, igual que buildDailyDemand: PV y demanda se
    // muestrean en el mismo instante (evita medio paso de desfase).
    const hour = (clockIndex + 0.5) * dtHours;
    const gridOn = grid.available[clockIndex] === true;
    const demandStep = demand[clockIndex];
    const previousStoredKwh = storedKwh;

    const demandKwh = PRIORITIES.reduce((sum, p) => sum + demandStep[p], 0) * kwhPerWatt;
    const demandTotalW = PRIORITIES.reduce((sum, p) => sum + demandStep[p], 0);
    // Suelo de este intervalo: de día protege la reserva de la noche; de noche
    // baja al mínimo del banco (DoD/manufacturero).
    const reserveTargetKwh = floorSoc[clockIndex] * nominalKwh;
    const physicalFloorKwh = pack.minSoc * nominalKwh;
    const activeLoads = [
      ...dailyDemand[clockIndex].activeLoads.map((load) => ({ ...load, kind: 'appliance' as const })),
      ...cookingByClockIndex[clockIndex].map((meal) => ({
        id: `meal-${meal.activityId}`,
        name: meal.label,
        powerW: meal.powerW,
        kind: 'cooking' as const,
      })),
    ];

    const { rawW, dcW, acW } = pvByInterval[clockIndex];
    const { grid: gridW, direct: directW, total: capacityW } = sourceCapacity(
      ratedW, acW, maxDischargePowerW * acPerStoreKwh, gridOn ? gridImportW : 0,
    );
    const pvDcRawKwh = rawW * kwhPerWatt;
    const clippedDcKwh = (rawW - dcW) * kwhPerWatt;
    const meals = cookingSpans[clockIndex];
    const spans = [...(dailyDemand[clockIndex].spans ?? []), ...meals.map(({ span }) => span)];
    const mealBySpan = new Map(meals.map(({ placement, span }) => [span, placement]));
    const servedByPriorityKwh = emptyPriorityRecord();
    const unservedByPriorityKwh = emptyPriorityRecord();
    let shedTotalKwh = 0;
    let pvAcProducedKwh = 0;
    let pvToLoadKwh = 0;
    let gridToLoadKwh = 0;
    let gridChargeAcKwh = 0;
    let battAcKwh = 0;
    let battDrawnDcKwh = 0;
    let chargedFromPvKwh = 0;
    let chargedFromGridKwh = 0;
    let curtailedDcKwh = 0;
    let inverterLossKwh = 0;
    let batteryLossKwh = 0;
    let intervalPeakDemandW = 0;
    let intervalPeakDemandAtHour = hour;
    let intervalPeakDemandLoads: Array<{ id: string; name: string; powerW: number; kind: 'appliance' | 'cooking' }> = [];

    const fromHour = clockIndex * dtHours;
    const toHour = (clockIndex + 1) * dtHours;
    const cuts = [...new Set([fromHour, toHour, ...spans.flatMap(({ from, to }) => [from, to])])].sort((a, b) => a - b);
    for (let cut = 1; cut < cuts.length; cut += 1) {
      const from = cuts[cut - 1];
      const to = cuts[cut];
      const scale = (to - from) / 1000;
      if (scale < 1e-13) continue;
      const midpoint = (from + to) / 2;
      const active = spans.filter((span) => span.from <= midpoint && midpoint < span.to)
        .sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) || a.powerW - b.powerW);

      // El pico de demanda se mide con las potencias instantáneas de los tramos
      // activos, no con los kWh repartidos sobre los 15 minutos del intervalo.
      const instantaneousDemandW = active.reduce((sum, span) => sum + Math.max(0, span.powerW), 0);
      if (instantaneousDemandW > intervalPeakDemandW + 1e-6) {
        intervalPeakDemandW = instantaneousDemandW;
        intervalPeakDemandAtHour = from;
        const loadById = new Map<string, { id: string; name: string; powerW: number; kind: 'appliance' | 'cooking' }>();
        for (const span of active) {
          const meal = mealBySpan.get(span);
          const linkedAppliances = meal
            ? (options.cooking?.activities.find((activity) => activity.id === meal.activityId)?.applianceIds ?? [])
                .map((id) => config.appliances.find((appliance) => appliance.id === id)?.name)
                .filter((name): name is string => Boolean(name))
            : [];
          const id = span.id;
          const kind = meal ? 'cooking' as const : 'appliance' as const;
          const name = meal && linkedAppliances.length > 0 ? linkedAppliances.join(' + ') : span.name;
          const previous = loadById.get(id);
          loadById.set(id, {
            id,
            name,
            kind,
            powerW: (previous?.powerW ?? 0) + Math.max(0, span.powerW),
          });
        }
        intervalPeakDemandLoads = [...loadById.values()];
      }

      let reservedW = 0;
      let pvRemaining = acW * scale;
      let gridRemaining = gridW * scale;
      let outputRemaining = ratedW * scale;
      let dischargeRemaining = maxDischargePowerW * scale;
      const storeBefore = storedKwh;
      let segmentDraw = 0;
      let segmentGridLoad = 0;
      let segmentPv = 0;
      let segmentBatteryAc = 0;
      for (const span of active) {
        const expected = span.energyKwh * (to - from) / (span.to - span.from);
        const meal = mealBySpan.get(span);
        const mandatoryMeal = meal && options.cooking && (!options.cooking.hasFuel || options.cooking.substitution === 'never');
        // La reserva protege las cargas ordinarias una vez recuperada. La
        // excepción de una comida obligatoria no debe desbloquearla para otras
        // cargas cuando el SOC cae por debajo del objetivo.
        const floor = mandatoryMeal
          ? physicalFloorKwh
          : reserveRecovered ? reserveTargetKwh : physicalFloorKwh;
        // El pico se comprueba aunque su energía media sea menor. No se
        // admite asistencia de batería cuando no hay SOC utilizable para la carga.
        const availableW = storedKwh > floor + 1e-12 ? capacityW : directW;
        let missing = expected;
        if (reservedW + span.powerW <= availableW + 1e-6) {
          reservedW += span.powerW;
          const pv = Math.min(missing, pvRemaining, outputRemaining);
          missing -= pv;
          pvRemaining -= pv;
          outputRemaining -= pv;
          segmentPv += pv;
          const gridAc = Math.min(missing, gridRemaining);
          missing -= gridAc;
          gridRemaining -= gridAc;
          segmentGridLoad += gridAc;
          const draw = acPerStoreKwh > 0 ? Math.min(
            Math.max(0, storedKwh - floor), dischargeRemaining,
            outputRemaining / acPerStoreKwh, missing / acPerStoreKwh,
          ) : 0;
          const batteryAc = draw * acPerStoreKwh;
          missing = Math.max(0, missing - batteryAc);
          storedKwh -= draw;
          dischargeRemaining -= draw;
          outputRemaining = Math.max(0, outputRemaining - batteryAc);
          segmentDraw += draw;
          segmentBatteryAc += batteryAc;
        } else {
          shedTotalKwh += expected;
          shedByAppliance.set(span.name, (shedByAppliance.get(span.name) ?? 0) + expected);
        }
        servedByPriorityKwh[span.priority] += expected - missing;
        unservedByPriorityKwh[span.priority] += missing;
        if (missing > 0 && meal) {
          placementUnservedKwh.set(meal, (placementUnservedKwh.get(meal) ?? 0) + missing);
        }
        if (missing > UNSERVED_EPSILON_KWH && span.priority === 'critical' && firstCriticalFailure === null) {
          firstCriticalFailure = from;
        }
      }

      // La importación junto a salida AC del inversor se modela, pero no
      // acredita que un equipo concreto soporte ese modo de funcionamiento.
      assistedGrid ||= gridW > 0 && (
        (segmentGridLoad > 1e-9 && segmentPv + segmentBatteryAc > 1e-9) ||
        reservedW > ratedW + 1e-6 || reservedW > Math.max(gridW, Math.min(ratedW, acW + maxDischargePowerW * acPerStoreKwh)) + 1e-6
      );
      const pvDcForLoad = segmentPv / etaInverter;
      const unusedPv = Math.max(0, dcW * scale - pvDcForLoad);
      // Carga híbrida simultánea: PV excedente y cargador AC pueden aportar
      // en el mismo subtramo. Los límites se aplican ANTES de la eficiencia
      // de batería para no superar ni el BMS ni la corriente mixta del inversor.
      // No se presume carga y descarga simultáneas del mismo banco.
      const room = segmentDraw > 0 ? 0 : Math.max(0, nominalKwh - storedKwh);
      const roomAtDcInput = etaCharge > 0 ? room / etaCharge : 0;
      const combinedChargeBudget = maxCombinedChargePowerW * scale;
      const pvChargeInput = Math.max(0, Math.min(
        unusedPv,
        maxPvChargePowerW * scale,
        combinedChargeBudget,
        roomAtDcInput,
      ));
      const remainingCombinedBudget = Math.max(0, combinedChargeBudget - pvChargeInput);
      const remainingRoomAtDcInput = Math.max(0, roomAtDcInput - pvChargeInput);
      const gridEfficiency = etaCharger * etaCharge;
      const gridInput = gridEfficiency > 0 && gridChargerInputLimitW > 0 ? Math.max(0, Math.min(
        gridRemaining,
        gridChargerInputLimitW * scale,
        remainingRoomAtDcInput / etaCharger,
        remainingCombinedBudget / etaCharger,
      )) : 0;
      const gridChargeInputDc = gridInput * etaCharger;
      const pvStored = pvChargeInput * etaCharge;
      const gridStored = gridChargeInputDc * etaCharge;
      storedKwh += pvStored + gridStored;
      const spilled = Math.max(0, unusedPv - pvChargeInput);
      curtailedDcKwh += spilled;
      pvAcProducedKwh += segmentPv;
      pvToLoadKwh += segmentPv;
      gridToLoadKwh += segmentGridLoad;
      gridChargeAcKwh += gridInput;
      battDrawnDcKwh += segmentDraw;
      battAcKwh += segmentBatteryAc;
      chargedFromPvKwh += pvStored;
      chargedFromGridKwh += gridStored;
      inverterLossKwh += pvDcForLoad - segmentPv + gridInput * (1 - etaCharger)
        + segmentDraw * etaDischarge * (1 - etaInverter);
      batteryLossKwh += segmentDraw * (1 - etaDischarge) + pvChargeInput - pvStored + gridChargeInputDc - gridStored;
      maxBalanceErrorKwh = Math.max(maxBalanceErrorKwh,
        Math.abs(storedKwh - storeBefore - (pvStored + gridStored - segmentDraw)),
        Math.abs(dcW * scale - pvDcForLoad - pvChargeInput - spilled),
        segmentGridLoad + gridInput - gridW * scale,
        segmentPv + segmentBatteryAc - ratedW * scale,
        segmentDraw - maxDischargePowerW * scale,
        pvChargeInput + gridChargeInputDc - combinedChargeBudget,
        pvChargeInput - maxPvChargePowerW * scale,
        gridChargeInputDc - (gridChargerA > 0 ? gridChargerA * batteryChargeVoltageV * scale : Number.POSITIVE_INFINITY),
        pvStored + gridStored - room,
      );
      if (storedKwh <= physicalFloorKwh + 1e-9) hitMinSoc = true;
      if (storedKwh >= nominalKwh - 1e-9) hitFullSoc = true;
      totals.minSoc = Math.min(totals.minSoc, socOf(storedKwh));
    }

    if (storedKwh >= reserveRecoveryTargetKwh - 1e-12) reserveRecovered = true;

    const gridUsedKwh = gridToLoadKwh + gridChargeAcKwh;
    const storedNowKwh = chargedFromPvKwh + chargedFromGridKwh;
    const dcForAcKwh = pvToLoadKwh / etaInverter;
    const soc = socOf(storedKwh);
    const servedKwh = PRIORITIES.reduce((sum, p) => sum + servedByPriorityKwh[p], 0);
    const unservedKwh = PRIORITIES.reduce((sum, p) => sum + unservedByPriorityKwh[p], 0);
    totals.demandKwh += demandKwh;
    maxBalanceErrorKwh = Math.max(maxBalanceErrorKwh,
      Math.abs(servedKwh + unservedKwh - demandKwh),
      Math.abs(servedKwh - pvToLoadKwh - gridToLoadKwh - battAcKwh),
      Math.abs(storedKwh - previousStoredKwh - (storedNowKwh - battDrawnDcKwh)),
    );

    totals.pvProducedKwh += pvDcRawKwh;
    totals.pvUsedKwh += dcForAcKwh + (etaCharge > 0 ? chargedFromPvKwh / etaCharge : 0);
    totals.pvClippedKwh += clippedDcKwh;
    totals.pvToLoadKwh += pvToLoadKwh;
    totals.gridKwh += gridUsedKwh;
    totals.batteryChargeKwh += storedNowKwh;
    totals.batteryDischargeKwh += battDrawnDcKwh;
    totals.curtailedKwh += curtailedDcKwh;
    totals.servedKwh += servedKwh;
    totals.unservedKwh += unservedKwh;
    for (const p of PRIORITIES) totals.unservedByPriorityKwh[p] += unservedByPriorityKwh[p];
    totals.maxDemandW = Math.max(totals.maxDemandW, demandTotalW);

    intervals.push({
      index: i,
      clockIndex,
      hour,
      activeLoads,
      peakDemandW: intervalPeakDemandW,
      peakDemandAtHour: intervalPeakDemandAtHour,
      peakDemandLoads: intervalPeakDemandLoads,
      pvDcW: pvDcRawKwh / kwhPerWatt,
      pvAcW: pvAcProducedKwh / kwhPerWatt,
      pvClippedW: clippedDcKwh / kwhPerWatt,
      demandW: demandTotalW,
      demandByPriorityW: { ...demandStep },
      servedW: servedKwh / kwhPerWatt,
      unservedW: unservedKwh / kwhPerWatt,
      shedW: shedTotalKwh / kwhPerWatt,
      servedByPriorityKwh,
      unservedByPriorityKwh,
      gridW: gridUsedKwh / kwhPerWatt,
      gridToLoadW: gridToLoadKwh / kwhPerWatt,
      gridChargeW: gridChargeAcKwh / kwhPerWatt,
      batteryChargeW: storedNowKwh / kwhPerWatt,
      batteryChargePvW: chargedFromPvKwh / kwhPerWatt,
      batteryChargeGridW: chargedFromGridKwh / kwhPerWatt,
      batteryDischargeAcW: battAcKwh / kwhPerWatt,
      batteryDrawnDcW: battDrawnDcKwh / kwhPerWatt,
      curtailedW: curtailedDcKwh / kwhPerWatt,
      soc,
      inverterLossW: inverterLossKwh / kwhPerWatt,
      batteryLossW: batteryLossKwh / kwhPerWatt,
    });
  }

  // ── Comidas que el sistema no pudo servir eléctricamente ──
  // Cualquier déficit material cuenta como comida no cubierta: no usamos un
  // umbral del 50 % que pudiera ocultar una interrupción parcial real.
  const cookingUnmetMeals: string[] = [];
  if (cooking) {
    for (const placement of cooking.placements) {
      if (placement.coveredByFuel || placement.energyKwh <= 0) continue;
      const unservedKwh = placementUnservedKwh.get(placement) ?? 0;
      if (unservedKwh > UNSERVED_EPSILON_KWH) {
        cookingUnmetMeals.push(placement.label);
        failed?.add(placement.activityId);
      }
    }
    const runtime = options.cooking!;
    for (const activity of runtime.activities) {
      if ((!runtime.hasFuel || runtime.substitution === 'never' || activity.enabled) && !cooking.placements.some((p) => p.activityId === activity.id)) {
        cookingUnmetMeals.push(activity.label);
      }
    }
    totals.cookingMealsUnmet = cookingUnmetMeals.length;
  }

  totals.coverage = totals.demandKwh > 0 ? totals.servedKwh / totals.demandKwh : 0;
  // Fracción solar = energía servida DIRECTAMENTE por los paneles sobre la
  // demanda. La energía PV que sólo recarga la batería no cuenta como servida:
  // con la política híbrida esa batería puede no llegar a usarse nunca.
  totals.solarFraction = totals.demandKwh > 0 ? totals.pvToLoadKwh / totals.demandKwh : 0;
  totals.finalSoc = socOfLast(intervals, 1);
  const designPeak = peakDesignFromConfig(config, cooking, options.cooking?.activities ?? []);
  totals.peakSurgeW = designPeak.peakW;
  totals.peakSurgeAtHour = designPeak.atHour;
  totals.peakSurgeLoads = designPeak.loads;

  const unverifiedApplianceNames = config.appliances
    .filter((appliance) => {
      if (appliance.quantity <= 0 || hasKnownInstantaneousPower(appliance, params)) return false;
      const hasDeclaredEnergy = usageDailyKwh(appliance) > 0 ||
        (appliance.hoursPerDay > 0 && appliance.powerW > 0) ||
        Boolean(appliance.consumption && appliance.consumption.kwh > 0);
      return hasDeclaredEnergy;
    })
    .map((appliance) => appliance.name);
  for (const interval of dailyDemand) {
    for (const span of interval.spans ?? []) {
      if (!span.known) unverifiedApplianceNames.push(span.name);
    }
  }
  const unverifiedMealNames = (cooking?.placements ?? [])
    .filter((placement) => !placement.coveredByFuel && placement.powerKnown !== true)
    .map((placement) => `${placement.label} (cocción)`);
  const unverifiedPowerNames = [...new Set([...unverifiedApplianceNames, ...unverifiedMealNames])];
  if (assistedGrid) {
    diagnostics.push({
      level: 'warning',
      code: 'GRID_ASSIST_UNVERIFIED',
      message: 'La simulación requiere paso de red por encima de la potencia nominal o combinar red y salida del inversor. Confirma que el equipo y la instalación admiten el modo y la potencia necesarios.',
    });
  }
  if (unverifiedPowerNames.length > 0) {
    diagnostics.push({
      level: 'warning',
      code: 'POWER_ESTIMATE_UNVERIFIED',
      message: `La potencia instantánea no está confirmada para: ${unverifiedPowerNames.slice(0, 5).join(', ')}${unverifiedPowerNames.length > 5 ? ', …' : ''}. Se aplica un margen de diseño del 25 % a la potencia de referencia y del 15 % a la energía estimada; si no existe una potencia de referencia, la simulación no puede garantizar el pico real. Comprueba las placas antes de dar por compatible el inversor.`,
    });
  }

  if (totals.unservedByPriorityKwh.critical > UNSERVED_EPSILON_KWH) {
    diagnostics.push({
      level: 'warning',
      code: 'CRITICAL_UNSERVED',
      message: `La simulación no cubre toda la carga crítica${firstCriticalFailure !== null ? ` (primera vez a las ${formatHour(firstCriticalFailure)})` : ''}. Aumenta batería o producción, o revisa los equipos marcados como imprescindibles.`,
    });
  }
  if (hitMinSoc) {
    diagnostics.push({
      level: 'info',
      code: 'SOC_MIN',
      message: 'La batería alcanzó su estado de carga mínimo durante la simulación.',
    });
  }
  if (hitFullSoc && totals.curtailedKwh > 0.05) {
    diagnostics.push({
      level: 'info',
      code: 'PV_CURTAILED',
      message: 'Existió excedente fotovoltaico que no se pudo almacenar. La batería se llenó antes del final del día.',
    });
  }
  if (totals.pvClippedKwh > 0.05) {
    diagnostics.push({
      level: 'warning',
      code: 'PV_CLIPPED',
      message: 'El inversor limitó parte de la producción PV. Revisa la entrada máxima y los MPPT.',
    });
  }
  const shedTotal = [...shedByAppliance.values()].reduce((sum, kwh) => sum + kwh, 0);
  if (shedTotal > UNSERVED_EPSILON_KWH) {
    const names = [...shedByAppliance.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name);
    diagnostics.push({
      level: 'warning',
      code: 'POWER_LIMIT',
      message: `Algunos equipos (${names.join(', ')}) piden a la vez más potencia de la que el sistema puede entregar en ese momento: ${shedTotal.toFixed(2)} kWh quedaron sin atender aunque hubiera energía. Un inversor con más potencia o no usarlos a la vez lo evita.`,
    });
  }
  const extendedCookingWindows = (cooking?.placements ?? [])
    .filter((placement) => placement.windowExceeded && !placement.coveredByFuel)
    .map((placement) => placement.label);
  if (extendedCookingWindows.length > 0) {
    diagnostics.push({
      level: 'warning',
      code: 'COOKING_WINDOW_EXTENDED',
      message: `La preparación no cabe en el horario declarado con el paso actual. La demanda se conservó y se extendió fuera de la ventana para no subestimar el consumo: ${[...new Set(extendedCookingWindows)].join(', ')}. Revisa los horarios de comida.`,
    });
  }
  if (cookingUnmetMeals.length > 0) {
    diagnostics.push({
      level: 'warning',
      code: 'COOKING_UNMET',
      message: `La cocina no se pudo hacer con electricidad en: ${cookingUnmetMeals.join(', ')}. Revisa la potencia del inversor, la batería o el combustible alternativo.`,
    });
  }
  if (cooking && totals.cookingEnergyAvoidedKwh > 0) {
    diagnostics.push({
      level: 'info',
      code: 'COOKING_FUEL',
      message: `${totals.cookingMealsSubstituted > 0 ? `${totals.cookingMealsSubstituted} comida(s) se prepararon con el combustible alternativo` : 'Sin comidas sustituidas'}; se evitaron ${totals.cookingEnergyAvoidedKwh.toFixed(2)} kWh de demanda eléctrica.`,
    });
  }

  return {
    intervals,
    totals,
    diagnostics,
    cooking,
    maxBalanceErrorKwh,
    valid: maxBalanceErrorKwh < 1e-6,
  };
}

function eff(value: number): number {
  return Number.isFinite(value) && value > 0 && value <= 1 ? value : 0;
}

function socOfLast(intervals: IntervalResult[], fallback: number): number {
  return intervals.length ? intervals[intervals.length - 1].soc : fallback;
}

function formatHour(hour: number): string {
  const totalMinutes = Math.round(hour * 60);
  const h = Math.floor(totalMinutes / 60) % 24;
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function peakDesignFromConfig(
  config: EnergySystemConfig,
  cooking?: CookingPlanSummary,
  cookingActivities: CookingActivity[] = [],
): { peakW: number; atHour?: number; loads: NonNullable<SimulationTotals['peakSurgeLoads']> } {
  const ordinary = ordinaryAppliances(config.appliances, cookingActivities);
  // Construimos intervalos vacíos también cuando sólo hay comidas: así se
  // puede evaluar la simultaneidad de cada placement sin depender de otras
  // cargas ordinarias.
  const demand = buildDailyDemand(ordinary, config.params);
  const energy = analyzeEnergy(config.appliances, config.params, demand);
  const surgeExtraById = new Map(energy.peaks.map((item) => [item.applianceId, item.extraW]));

  // Los equipos vinculados a comidas aparecen en el simulador como un único
  // tramo meal-*. Trasladamos su margen de arranque a ese tramo para mantener
  // el mismo cálculo temporal que usa el dimensionamiento del hogar.
  for (const activity of cookingActivities) {
    const extraW = [...new Set(activity.applianceIds)]
      .reduce((sum, id) => sum + (surgeExtraById.get(id) ?? 0), 0);
    if (extraW > 0) surgeExtraById.set(`meal-${activity.id}`, extraW);
  }

  const activityById = new Map<string, CookingActivity>(cookingActivities.map((activity) => [activity.id, activity]));
  const dt = stepHours(config.params);
  const count = intervalCount(config.params);
  let peak: ReturnType<typeof maxSimultaneousWithStartSurgesDetails> = { peakW: 0, loads: [], profiles: [] };
  for (let index = 0; index < count; index += 1) {
    const from = index * dt;
    const to = (index + 1) * dt;
    const mealSpans = (cooking?.placements ?? [])
      .filter((placement) => !placement.coveredByFuel)
      .flatMap((placement) => {
        const activity = activityById.get(placement.activityId);
        const applianceNames = [...new Set(activity?.applianceIds ?? [])]
          .map((id) => config.appliances.find((appliance) => appliance.id === id)?.name)
          .filter((name): name is string => Boolean(name));
        const name = applianceNames.length > 0
          ? `${applianceNames.join(' + ')} (${placement.label.toLowerCase()})`
          : placement.label;
        return eventSegments(placement.startIndex * dt, placement.durationHours, from, to)
          .map(([start, end]) => ({
            id: `meal-${placement.activityId}`,
            name,
            kind: 'cooking' as const,
            powerW: placement.powerW,
            from: start,
            to: end,
          }));
      });
    const spans = [...(demand[index]?.spans ?? []), ...mealSpans];
    const current = maxSimultaneousWithStartSurgesDetails(spans, surgeExtraById);
    if (current.peakW > peak.peakW + 1e-6) peak = current;
  }
  return peak;
}

export function unservedEvents(
  result: SimulationResult,
  stepMinutes: number,
): Array<{ hour: number; kwh: number; cause: string }> {
  const kwhPerWatt = stepMinutes / 60 / 1000;
  const events: Array<{ hour: number; kwh: number; cause: string; lastIndex: number }> = [];
  for (const interval of result.intervals) {
    if (interval.unservedW * kwhPerWatt <= UNSERVED_EPSILON_KWH) continue;
    const cause =
      (interval.shedW ?? 0) >= interval.unservedW - 1e-9
        ? 'La potencia simultánea supera la que entrega el sistema'
        : priorityCause(interval.unservedByPriorityKwh);
    const last = events[events.length - 1];
    // Se compara por índice de intervalo: la hora vuelve a 0 al cruzar la
    // medianoche y por hora los eventos de días distintos se fusionarían.
    if (last && last.cause === cause && interval.index === last.lastIndex + 1) {
      last.kwh += interval.unservedW * kwhPerWatt;
      last.lastIndex = interval.index;
    } else {
      events.push({
        hour: interval.hour,
        kwh: interval.unservedW * kwhPerWatt,
        cause,
        lastIndex: interval.index,
      });
    }
  }
  return events.map(({ hour, kwh, cause }) => ({ hour, kwh, cause }));
}

function priorityCause(unserved: Record<Priority, number>): string {
  if (unserved.critical > UNSERVED_EPSILON_KWH) return 'Falta de energía para equipos imprescindibles';
  if (unserved.important > UNSERVED_EPSILON_KWH) return 'Se desconectaron equipos importantes';
  return 'Se desconectaron equipos prescindibles';
}

// Se importa aquí para evitar un ciclo entre los módulos de carga y simulación.
import { analyzeEnergy } from '../calculator/energy';

export { PRIORITIES };
