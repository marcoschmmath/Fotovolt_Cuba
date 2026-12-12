import { useId } from 'react';
import type { RecommendedKit } from '../../domain/recommender/recommend';
import { Button, fmt, fmtW, Note } from '../../ui/components';
import { Icon, type IconName } from '../../ui/icons';

interface KitCardProps {
  kit: RecommendedKit;
  title: string;
  description: string;
  excluded?: string[];
  feature?: boolean;
  onSelect: () => void;
}

const equipmentName = ({ brand, model }: { brand: string; model: string }) => `${brand} ${model}`;

export function KitCard({ kit, title, description, excluded, feature = false, onSelect }: KitCardProps) {
  const heading = useId();
  const { inverter, battery, batteryCount, panel, panelCount, price, batteryBalance, blackoutAssessment } = kit;
  const specs: { label: string; icon: IconName; capacity: string; equipment: string }[] = [
    { label: 'Inversor nominal', icon: 'inverter', capacity: fmtW(inverter.ratedW), equipment: equipmentName(inverter) },
    {
      label: 'Batería nominal', icon: 'battery', capacity: `${fmt(batteryCount * battery.nominalKwh, 2)} kWh`,
      equipment: `${batteryCount} × ${equipmentName(battery)} · ${fmt(battery.nominalKwh, 2)} kWh/u`,
    },
    {
      label: 'Potencia solar', icon: 'solar-panel', capacity: `${fmt(panelCount * panel.powerW / 1000, 2)} kWp`,
      equipment: `${panelCount} × ${equipmentName(panel)} · ${panel.powerW} W/u`,
    },
  ];
  const Heading = feature ? 'h2' : 'h3';
  return (
    <article className={`rec-kit${feature ? ' rec-kit--featured' : ''}`} aria-labelledby={heading}>
      <header className="rec-kit__header">
        {feature && <span className="rec-kit__badge"><Icon name="sun" size={16} /> Recomendación principal</span>}
        <Heading id={heading}>{title}</Heading>
        <p>{description}</p>
      </header>
      <dl className="rec-kit__specs">
        {specs.map(({ label, icon, capacity, equipment }) => (
          <div className="rec-kit__spec" key={label}>
            <dt><Icon name={icon} size={19} /> {label}</dt>
            <dd><strong>{capacity}</strong><span>{equipment}</span></dd>
          </div>
        ))}
      </dl>
      {!!excluded?.length && <p className="field__hint">No incluye: {excluded.join(', ')}.</p>}
      {kit.equivalentBatteries.length > 0 && (
        <details className="rec-kit__batteries">
          <summary>Baterías equivalentes</summary>
          <p className="field__hint">{kit.equivalentBatteries.map(equipmentName).join('; ')}.</p>
        </details>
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
      <footer className="rec-kit__footer">
        {price && <p>Equipos <strong>{price.currency} {fmt(price.amount, Number.isInteger(price.amount) ? 0 : 2)}</strong></p>}
        <Button variant={feature ? 'primary' : 'outline'} full onClick={onSelect} aria-describedby={heading}>
          Ver cómo funciona
        </Button>
      </footer>
    </article>
  );
}
