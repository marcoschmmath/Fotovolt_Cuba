import { useId } from 'react';
import type { RecommendedKit } from '../../domain/recommender/recommend';
import { Button, fmt, fmtW, Note } from '../../ui/components';
import { Icon } from '../../ui/icons';

interface KitCardProps {
  kit: RecommendedKit;
  title: string;
  description: string;
  excluded?: string[];
  feature?: boolean;
  onSelect: () => void;
}

const equipmentName = ({ brand, model }: { brand: string; model: string }) => [brand, model].filter(Boolean).join(' ');

function inverterCapacity(watts: number): string {
  return watts >= 1000
    ? `${fmt(watts / 1000, watts % 1000 === 0 ? 0 : 2)} kW`
    : fmtW(watts);
}

function solarCapacity(watts: number): string {
  return watts >= 1000
    ? `${fmt(watts / 1000, 2)} kWp`
    : `${fmt(watts, 0)} W`;
}

export function KitCard({ kit, title, description, excluded, feature = false, onSelect }: KitCardProps) {
  const heading = useId();
  const { inverter, battery, batteryCount, panel, panelCount, price, batteryBalance, blackoutAssessment } = kit;
  const demo = Boolean(inverter.isDemo || battery.isDemo || panel.isDemo);
  const specs = [
    {
      key: 'battery',
      label: 'Batería',
      value: `${fmt(batteryCount * battery.nominalKwh, 2)} kWh`,
      detail: `${batteryCount} × ${equipmentName(battery)}`,
      icon: 'battery' as const,
    },
    {
      key: 'inverter',
      label: 'Inversor',
      value: inverterCapacity(inverter.ratedW),
      detail: equipmentName(inverter),
      icon: 'inverter' as const,
    },
    {
      key: 'solar',
      label: 'Solar',
      value: solarCapacity(panelCount * panel.powerW),
      detail: `${panelCount} × ${equipmentName(panel)}`,
      icon: 'solar-panel' as const,
    },
  ];
  const Heading = feature ? 'h2' : 'h3';

  return (
    <article className={`rec-kit${feature ? ' rec-kit--featured' : ''}`} aria-labelledby={heading}>
      <div className="rec-kit__visual" aria-hidden="true">
        <div className="rec-kit__visual-panel"><Icon name="solar-panel" size={34} /></div>
        <div className="rec-kit__visual-equipment">
          <span><Icon name="battery" size={27} /></span>
          <span><Icon name="inverter" size={27} /></span>
        </div>
        <span className="rec-kit__visual-caption">SISTEMA SOLAR</span>
      </div>

      <div className="rec-kit__main">
        <header className="rec-kit__header">
          <div className="rec-kit__eyebrows">
            {feature && <span className="rec-kit__badge"><Icon name="check" size={13} /> Recomendación principal</span>}
            {demo && <span className="rec-kit__demo-badge">Equipo de prueba</span>}
          </div>
          <Heading id={heading}>{title}</Heading>
          <p>{description}</p>
          {demo && <p className="rec-kit__demo-note">Configuración simulada para probar el recomendador. No representa equipos a la venta.</p>}
        </header>

        <dl className="rec-kit__specs">
          {specs.map(({ key, label, value, detail, icon }) => (
            <div className="rec-kit__spec" key={key}>
              <dt><Icon name={icon} size={15} /> {label}</dt>
              <dd><strong>{value}</strong><span>{detail}</span></dd>
            </div>
          ))}
        </dl>

        {!!excluded?.length && <p className="rec-kit__excluded">No incluye: {excluded.join(', ')}.</p>}

        <details className="rec-kit__details">
          <summary>Ver detalles y comprobaciones</summary>
          {kit.equivalentBatteries.length > 0 && (
            <p className="field__hint">Baterías equivalentes: {kit.equivalentBatteries.map(equipmentName).join('; ')}.</p>
          )}
          {kit.status !== 'verified' && (
            <Note level="warning">Faltan datos para confirmar la conexión eléctrica. Que lo revise un instalador.</Note>
          )}
          {blackoutAssessment && (
            <Note
              level={blackoutAssessment.passed ? 'info' : 'warning'}
              title={`Prueba de 24 h sin corriente: ${blackoutAssessment.passed ? 'superada' : 'no superada'}`}
            >
              <p>La prueba se realiza con las cargas incluidas en este nivel de recomendación.</p>
              <p>
                Cobertura en un apagón continuo: {fmt(blackoutAssessment.coverage * 100, 0)} %.
                {' '}Energía no servida: {fmt(blackoutAssessment.unservedKwh, 3)} kWh.
              </p>
              {blackoutAssessment.cookingMealsUnmet > 0 && (
                <p>Comidas obligatorias sin preparar: {blackoutAssessment.cookingMealsUnmet}.</p>
              )}
              {!blackoutAssessment.passed && (
                <p>Este kit puede cubrir los escenarios con retorno diario de red, pero no garantiza alimentar la vivienda durante 24 horas seguidas sin corriente. Esta prueba no invalida los niveles inferiores; sí es obligatoria para «Todo, aun sin corriente».</p>
              )}
              {blackoutAssessment.passed && (
                <p>El sistema cubre las cargas modeladas durante las 24 horas sin red, incluidas las comidas eléctricamente obligatorias.</p>
              )}
            </Note>
          )}
          {batteryBalance && !batteryBalance.preferred && (
            <Note level="warning" title="Equilibrio energético por revisar">
              {!batteryBalance.withinStorageReference && batteryBalance.nightStorageRatio !== null && (
                <p>
                  El almacenamiento útil equivale a {fmt(batteryBalance.nightStorageRatio, 2)} veces la demanda nocturna de referencia.
                  El rango orientativo de búsqueda es entre un tercio y dos veces esa demanda.
                </p>
              )}
              {!batteryBalance.enoughEstimatedDailyPv && batteryBalance.dailyPvRatio !== null && (
                <p>
                  Tras contar hasta {fmt(batteryBalance.estimatedGridChargeDailyKwh, 2)} kWh/día de aporte del cargador de red,
                  la generación solar estimada cubre aproximadamente el {fmt(batteryBalance.dailyPvRatio * 100, 0)} %
                  de la energía diurna y de la reposición nocturna restantes.
                </p>
              )}
              <p>Este aviso no sustituye la simulación: el kit sólo se recomienda si supera todos los horarios de retorno de red y las comidas que deban cubrirse.</p>
            </Note>
          )}
        </details>

        <footer className="rec-kit__footer">
          {price && <p>Equipos <strong>{price.currency} {fmt(price.amount, Number.isInteger(price.amount) ? 0 : 2)}</strong></p>}
          <Button variant={feature ? 'primary' : 'outline'} full onClick={onSelect} aria-describedby={heading}>
            Ver detalles del kit
          </Button>
        </footer>
      </div>
    </article>
  );
}
