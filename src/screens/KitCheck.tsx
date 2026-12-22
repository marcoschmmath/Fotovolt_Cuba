import { useEffect, useRef, useState } from 'react';
import { EquipmentBoundary } from '../app/EquipmentBoundary';
import { useApp } from '../app/AppContext';
import type { KitCheckWorkerRequest, KitCheckWorkerResponse } from '../domain/recommender/kitCheck.worker';
import type { KitCheckResult } from '../domain/recommender/kitCheckResult';
import { Button, Note, fmt, fmtW } from '../ui/components';
import { Icon } from '../ui/icons';
import { InfoTip } from '../ui/InfoTip';
import { ScreenHeading } from '../ui/ScreenHeading';
import { StepAppliances } from './wizard/StepAppliances';
import type { HouseholdProfile } from '../domain/household/types';
import type { Kit } from '../domain/recommender/meets';
import type { PowerStationSpec } from '../domain/core/types';
import { COMMERCIAL_KITS, type CommercialKit } from '../domain/catalog/commercialKits';
import { CommercialKitSummary } from './recommendations/CommercialKitSummary';
import type { CatalogInput } from '../domain/recommender/candidateGeneration';
import { equipmentIdsWithOffersInProvince, SHOWCASE } from '../domain/catalog/showcase';
import { EquipmentMedia, equipmentPath, KINDS } from './showcase/presentation';
import './kit-check.css';
import './recommendations/kits.css';

type CheckState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'searching'; reason: string };

function SelectedKit({ kit, navigate, commercialOffer }: {
  kit: Kit;
  navigate: (path: string) => void;
  commercialOffer: CommercialKit | null;
}) {
  type DetailKind = 'inverter' | 'battery' | 'panel' | 'powerStation';
  type DetailSpec = Kit['inverter'] | Kit['battery'] | Kit['panel'] | PowerStationSpec;
  const [detail, setDetail] = useState<{ spec: DetailSpec; kind: DetailKind; count: string } | null>(null);
  const parts = kit.powerStation
    ? [
        { spec: kit.powerStation, kind: 'powerStation' as const, count: '1 estación', value: `${fmt(kit.powerStation.battery.nominalKwh, 2)} kWh · ${fmtW(kit.powerStation.inverter.ratedW)}`, caption: 'Batería e inversor integrados' },
        { spec: kit.panel, kind: 'panel' as const, count: `${kit.panelCount} ${kit.panelCount === 1 ? 'panel' : 'paneles'}`, value: `${fmt(kit.panelCount * kit.panel.powerW / 1000, 2)} kWp`, caption: `${fmtW(kit.panel.powerW)} por panel` },
      ]
    : [
        { spec: kit.inverter, kind: 'inverter' as const, count: '1 unidad', value: fmtW(kit.inverter.ratedW), caption: 'Potencia nominal' },
        { spec: kit.battery, kind: 'battery' as const, count: `${kit.batteryCount} ${kit.batteryCount === 1 ? 'unidad' : 'unidades'}`, value: `${fmt(kit.batteryCount * kit.battery.nominalKwh, 2)} kWh`, caption: 'Almacenamiento total' },
        { spec: kit.panel, kind: 'panel' as const, count: `${kit.panelCount} ${kit.panelCount === 1 ? 'panel' : 'paneles'}`, value: `${fmt(kit.panelCount * kit.panel.powerW / 1000, 2)} kWp`, caption: `${fmtW(kit.panel.powerW)} por panel` },
      ];
  const labels: Record<string, string> = {
    brand: 'Marca', model: 'Modelo', ratedW: 'Potencia nominal', nominalKwh: 'Capacidad nominal',
    nominalV: 'Tensión nominal', capacityAh: 'Capacidad', chemistry: 'Química', dod: 'Profundidad de descarga',
    maxChargeW: 'Potencia máxima de carga', maxDischargeW: 'Potencia máxima de descarga',
    powerW: 'Potencia por panel', voc: 'Tensión de circuito abierto', vmp: 'Tensión a máxima potencia',
    imp: 'Corriente a máxima potencia', isc: 'Corriente de cortocircuito', efficiency: 'Eficiencia',
    maxSeries: 'Máximo en serie', acVoltages: 'Tensiones AC compatibles', phases: 'Fases',
    mpptCount: 'Cantidad de MPPT', maxPvW: 'Potencia FV máxima', maxPvV: 'Tensión FV máxima',
    maxPvA: 'Corriente FV máxima', maxChargeA: 'Corriente máxima de carga', sourceUrl: 'Ficha del fabricante',
    note: 'Notas y límites de la ficha',
  };
  if (detail) {
    const item = SHOWCASE.find((entry) => entry.id === detail.spec.id);
    return (
      <section className="kit-check-product-detail stack" aria-label={`Ficha de ${detail.kind === 'powerStation' ? 'la estación de energía' : KINDS[detail.kind].singular.toLowerCase()}`}>
        <button type="button" className="linkish kit-check-product-detail__back" onClick={() => setDetail(null)}>
          <Icon name="chevron" size={16} /> Volver a comprobar mi kit
        </button>
        <header className="kit-check-product-detail__heading">
          <span className="eyebrow">Ficha del producto · {detail.kind === 'powerStation' ? 'Estación de energía' : KINDS[detail.kind].singular}</span>
          <h2>{detail.spec.brand} {detail.spec.model}</h2>
          <span className="kit-check-equipment__quantity">{detail.count}</span>
        </header>
        <article className="kit-check-product-detail__card">
          {item ? <EquipmentMedia item={item} eager /> : <span className="kit-check-equipment__icon"><Icon name={detail.kind === 'powerStation' ? 'layers' : KINDS[detail.kind].icon} size={32} /></span>}
          <strong>{detail.spec.brand} {detail.spec.model}</strong>
          <span>{detail.kind === 'powerStation'
            ? `${fmt(kit.battery.nominalKwh, 2)} kWh · ${fmtW(kit.inverter.ratedW)} salida AC`
            : detail.kind === 'inverter' ? fmtW(kit.inverter.ratedW) : detail.kind === 'battery' ? `${fmt(kit.battery.nominalKwh, 2)} kWh` : `${fmtW(kit.panel.powerW)} por panel`}</span>
        </article>
        <section className="block kit-check-product-detail__specs">
          <h3>Características disponibles</h3>
          <dl className="spec-list">
            {Object.entries(detail.spec).filter(([key, value]) => key !== 'id' && value !== undefined && value !== null).map(([key, value]) => (
              <div key={key}>
                <dt>{labels[key] ?? key}</dt>
                <dd>{Array.isArray(value) ? value.join(' / ') : typeof value === 'object' ? JSON.stringify(value) : typeof value === 'number' ? (key === 'dod' || key === 'efficiency' ? `${fmt(value * 100, 1)} %` : String(value)) : String(value)}</dd>
              </div>
            ))}
          </dl>
          {item?.sourceUrl && <a className="source-link" href={item.sourceUrl} target="_blank" rel="noreferrer">Consultar ficha del fabricante</a>}
          {item?.note && <p className="field__hint">{item.note}</p>}
        </section>
      </section>
    );
  }
  return (
    <section className="kit-check-selected" aria-label={commercialOffer ? 'Paquete comercial que vas a comprobar' : 'Kit que vas a comprobar'}>
      <CommercialKitSummary offer={commercialOffer} />
      <div className="kit-check-selected__head">
        <span className="eyebrow">Kit que vas a comprobar</span>
        <strong>{fmt(kit.batteryCount * kit.battery.nominalKwh, 2)} kWh de almacenamiento</strong>
      </div>
      <div className="kit-check-selected__items">
        {parts.map(({ spec, kind, count, value, caption }) => {
          const item = kind === 'powerStation' ? undefined : SHOWCASE.find((entry) => entry.id === spec.id);
          const kindLabel = kind === 'powerStation' ? 'Estación de energía' : KINDS[kind].singular;
          const kindIcon = kind === 'powerStation' ? 'layers' : KINDS[kind].icon;
          return (
            <article className={`kit-check-equipment kit-check-equipment--${kind === 'powerStation' ? 'battery' : kind}`} key={kind}>
              <div className="kit-check-equipment__media">
                {item ? <EquipmentMedia item={item} /> : <span className="kit-check-equipment__icon"><Icon name={kindIcon} size={23} /></span>}
              </div>
              <div className="kit-check-equipment__details">
                <small>{kindLabel} · {count}</small>
                <strong>{spec.brand} {spec.model}</strong>
                <span className="kit-check-equipment__value">{value}</span>
                <span className="kit-check-equipment__caption">{caption}</span>
                <button type="button" className="kit-check-equipment__link" onClick={() => {
                  if (item) navigate(equipmentPath(item.id));
                  else setDetail({ spec, kind, count });
                }}>
                  Ver características <Icon name="chevron" size={14} />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
function KitCheckScreen({ navigate, installationId, returnPath }: { navigate: (path: string) => void; installationId?: string; returnPath?: string }) {
  const { state, patch, setKitCheckResult } = useApp();
  const system = state.installations.find((item) => item.id === installationId) ?? null;
  const commercialOffer = system?.commercialKitOfferId
    ? COMMERCIAL_KITS.find((offer) => offer.id === system.commercialKitOfferId) ?? null
    : null;
  const household = system
    ? state.households.find((item) => item.id === system.householdProfileId) ?? null
    : null;
  const panel = system ? state.panels.find((item) => item.id === system.panelId) ?? null : null;
  const powerStation = system?.powerStationId
    ? state.powerStations.find((item) => item.id === system.powerStationId) ?? null
    : null;
  const battery = powerStation?.battery ??
    (system ? state.batteries.find((item) => item.id === system.batteryId) ?? null : null);
  const inverter = powerStation?.inverter ??
    (system ? state.inverters.find((item) => item.id === system.inverterId) ?? null : null);
  const [appliances, setAppliances] = useState(() => household?.appliances ?? []);
  const [activities, setActivities] = useState(() => household?.activities ?? []);
  const [requireBlackout, setRequireBlackout] = useState(() =>
    system?.recommendationTier === 'blackout' || system?.requireBlackout === true,
  );
  const [check, setCheck] = useState<CheckState>({ kind: 'idle' });
  const workerRef = useRef<Worker | null>(null);

  useEffect(() => () => {
    workerRef.current?.terminate();
    workerRef.current = null;
  }, []);

  if (!system || !household || !panel || !battery || !inverter) {
    return (
      <div className="stack wizard-page">
        <Note level="warning" title="No encontramos el kit o la vivienda">
          Vuelve a las recomendaciones y selecciona un kit para continuar.
        </Note>
        <Button full onClick={() => navigate('/necesidades')}>Buscar un kit</Button>
      </div>
    );
  }

  const selectedKit: Kit = { panel, panelCount: system.panelCount, battery, batteryCount: system.batteryCount, inverter, ...(powerStation ? { powerStation } : {}) };
  const blackoutTier = system.recommendationTier === 'blackout';
  const blackoutRequired = blackoutTier || requireBlackout;

  function saveHouseholdAndSystem(fullHousehold: HouseholdProfile) {
    const fullSystem = { ...system!, requireBlackout: blackoutRequired, updatedAt: new Date().toISOString() };
    patch((current) => ({
      households: current.households.map((item) => item.id === fullHousehold.id ? fullHousehold : item),
      installations: current.installations.map((item) => item.id === fullSystem.id ? fullSystem : item),
      activeHouseholdId: fullHousehold.id,
      activeInstallationId: fullSystem.id,
    }));
    return fullSystem;
  }

  function showResult(result: KitCheckResult) {
    setKitCheckResult(result);
    navigate(`/resultado-kit?id=${encodeURIComponent(system!.id)}&desde=${encodeURIComponent(returnPath ?? '/necesidades')}`);
  }

  function checkSelectedKit() {
    // Un segundo clic no inicia un cálculo duplicado. Los cambios de equipos
    // cancelan el worker anterior antes de permitir otra comprobación.
    if (workerRef.current) return;

    setKitCheckResult(null);
    const fullHousehold: HouseholdProfile = {
      ...household!,
      appliances,
      activities,
      updatedAt: new Date().toISOString(),
    };
    const fullSystem = saveHouseholdAndSystem(fullHousehold);
    const eligibleIds = state.province ? equipmentIdsWithOffersInProvince(state.province) : new Set<string>();
    const catalog: CatalogInput = {
      panels: state.panels.filter((item) => eligibleIds.has(item.id)),
      batteries: state.batteries.filter((item) => eligibleIds.has(item.id)),
      inverters: state.inverters.filter((item) => eligibleIds.has(item.id)),
      powerStations: state.powerStations.filter((item) => eligibleIds.has(item.id)),
    };
    const request: KitCheckWorkerRequest = {
      household: fullHousehold,
      system: fullSystem,
      panel: panel!,
      battery: battery!,
      inverter: inverter!,
      catalog,
      province: state.province,
    };
    setCheck({ kind: 'checking' });

    try {
      const worker = new Worker(
        new URL('../domain/recommender/kitCheck.worker.ts', import.meta.url),
        { type: 'module' },
      );
      workerRef.current = worker;
      worker.onmessage = (event: MessageEvent<KitCheckWorkerResponse>) => {
        if (workerRef.current !== worker) return;
        const message = event.data;
        if (message.type === 'searching') {
          setCheck({ kind: 'searching', reason: message.reason });
          return;
        }

        workerRef.current = null;
        worker.terminate();
        if (message.type === 'passed') {
          showResult({
            kind: 'passed',
            dailyKwh: message.dailyKwh,
            continuousW: message.continuousW,
            peakW: message.peakW,
            blackoutPassed: message.blackoutPassed,
            blackoutRequired: message.blackoutRequired,
          });
        } else if (message.type === 'failed') {
          showResult({
            kind: 'failed',
            reason: message.reason,
            recommendations: message.recommendations,
          });
        } else {
          showResult({ kind: 'error', message: message.message });
        }
      };
      worker.onerror = () => {
        if (workerRef.current !== worker) return;
        workerRef.current = null;
        worker.terminate();
        showResult({
          kind: 'error',
          message: 'El proceso de comprobación se interrumpió. Vuelve a intentarlo; tus equipos seleccionados se han guardado.',
        });
      };
      worker.postMessage(request);
    } catch (error) {
      workerRef.current = null;
      showResult({
        kind: 'error',
        message: error instanceof Error
          ? error.message
          : 'Este navegador no pudo iniciar el proceso de comprobación.',
      });
    }
  }

  return (
    <div className="stack wizard-page kit-check">
      <ScreenHeading
        label="05 / Comprobar kit"
        icon="check-circle"
        title="Ajusta los equipos de tu casa"
        infoLabel="Más información sobre los equipos"
        info={(
          <>
            <p>Esta es una lista estimada para empezar. Añade los equipos que tienes y quita los que no utilizas.</p>
            <p>Usamos consumos medios y asumimos 110 V en los equipos habituales y 220 V en los aires acondicionados. El instalador debe confirmar los datos reales antes de instalar.</p>
          </>
        )}
      />

      <SelectedKit kit={selectedKit} navigate={navigate} commercialOffer={commercialOffer} />

      <section className="kit-check-autonomy">
        <label>
          <input type="checkbox" checked={blackoutRequired}
            disabled={blackoutTier || check.kind === 'checking' || check.kind === 'searching'}
            onChange={(event) => {
              setRequireBlackout(event.currentTarget.checked);
              setKitCheckResult(null);
              setCheck({ kind: 'idle' });
            }} />
          <strong>{blackoutTier ? 'Este nivel exige 24 horas sin red' : 'Exigir 24 horas continuas sin red'}</strong>
        </label>
        <InfoTip label="Más información sobre las 24 horas sin red" align="end">
          <p>{blackoutTier
            ? 'Este nivel solo es válido si mantiene todos los equipos seleccionados durante 24 horas continuas sin conexión a la red.'
            : 'Desactivado por defecto: se comprueban los horarios habituales de retorno de la corriente. Actívalo si necesitas mantener las cargas seleccionadas durante un día completo sin red.'}</p>
        </InfoTip>
      </section>

      <StepAppliances
        household={{ ...household, appliances, activities }}
        appliances={appliances}
        onActivitiesChange={setActivities}
        params={system.params}
        simpleMode
        startOpen
        hideHeading
        onChange={(change) => {
          workerRef.current?.terminate();
          workerRef.current = null;
          setAppliances((current) => typeof change === 'function' ? change(current) : change);
          setKitCheckResult(null);
          setCheck({ kind: 'idle' });
        }}
        nextDisabled={Boolean(workerRef.current) || check.kind === 'checking' || check.kind === 'searching'}
        onNext={checkSelectedKit}
      />

      {check.kind === 'checking' && (
        <div className="kit-check-status" role="status">
          <strong>Comprobando tu kit…</strong>
          <span>Estamos evaluando el consumo estimado de los equipos seleccionados.</span>
        </div>
      )}

      {check.kind === 'searching' && (
        <div className="kit-check-status" role="status">
          <strong>Buscando una configuración que se ajuste mejor…</strong>
          <span>{check.reason} Estamos comparando el kit con otras opciones del catálogo.</span>
        </div>
      )}
    </div>
  );
}


export function KitCheck(props: Parameters<typeof KitCheckScreen>[0]) {
  return <EquipmentBoundary><KitCheckScreen {...props} /></EquipmentBoundary>;
}
