import { useState } from 'react';
import { useApp } from '../app/AppContext';
import { householdPath } from '../app/selection';
import {
  DEFAULT_INVERTER_SELECTION,
  INVERTER_LIMIT_W,
  INVERTER_LOADS,
  NOMINAL_VOLTAGES,
  batteryNominalWh,
  batteryUsableAcWh,
  durationHours,
  energyWh,
  exceedsInverter,
  totalLoadW,
} from '../domain/learn/examples';
import { PERIOD_LABELS, convertConsumption, labelDailyWh, wattsFromDailyWh } from '../domain/calculator/consumption';
import { LEARN_TOPICS, returnZoneName, type LearnTopicId } from '../domain/learn/topics';
import type { ConsumptionPeriod } from '../domain/core/types';
import { Button, NumberField, Segmented, fmt, fmtW } from '../ui/components';
import { Icon, type IconName } from '../ui/icons';
import { LESSONS, type Lesson } from './learn/lessons';

/** Valor de un control: sin decimales si es entero, con uno si no. */
const num = (value: number) => fmt(value, Number.isInteger(value) ? 0 : 1);

function Range({ label, value, unit, min, max, step, onChange }: {
  label: string; value: number; unit: string; min: number; max: number; step: number; onChange: (value: number) => void;
}) {
  return (
    <label className="learn-range">
      <span><strong>{label}</strong><strong>{num(value)} {unit}</strong></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

function Outcome({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="learn-result">
      <small>{label}</small>
      <strong>{value}</strong>
      {detail && <span>{detail}</span>}
    </div>
  );
}

const CHAIN: Array<{ icon: IconName; name: string; hint: string }> = [
  { icon: 'sun', name: 'Paneles', hint: 'Captan luz' },
  { icon: 'battery', name: 'Batería', hint: 'Guarda energía' },
  { icon: 'inverter', name: 'Inversor', hint: 'De DC a AC' },
  { icon: 'house', name: 'Casa', hint: 'Usa energía' },
];

function Chain() {
  return (
    <section className="block" aria-labelledby="como-llega">
      <h2 id="como-llega">¿Cómo llega la energía a casa?</h2>
      <ol className="learn-chain">
        {CHAIN.map((step) => (
          <li key={step.name}>
            <Icon name={step.icon} size={26} />
            <strong>{step.name}</strong>
            <small>{step.hint}</small>
          </li>
        ))}
      </ol>
      <p>
        Los paneles convierten la luz en electricidad. El inversor permite alimentar los equipos de la casa y la batería
        guarda energía para más tarde. También puedes usar el sol directamente si el sistema lo permite.
      </p>
    </section>
  );
}

function EnergyOfAppliance() {
  const [watts, setWatts] = useState(100);
  const [hours, setHours] = useState(5);
  const wh = energyWh(watts, hours);
  return (
    <section className="block" aria-labelledby="calc-energia">
      <h2 id="calc-energia">¿Cuánta energía gasta un equipo?</h2>
      <Range label="Potencia" value={watts} unit="W" min={10} max={2000} step={10} onChange={setWatts} />
      <Range label="Tiempo encendido" value={hours} unit="h" min={0} max={24} step={0.5} onChange={setHours} />
      <Outcome label="Energía que gastarías" value={`${fmt(wh / 1000, 2)} kWh`} detail={`${fmt(wh, 0)} Wh`} />
      <p className="field__hint">Más potencia o más tiempo significa más energía. Este ejemplo supone un consumo constante.</p>
    </section>
  );
}

function BatteryDuration() {
  const [kwh, setKwh] = useState(1);
  const [watts, setWatts] = useState(100);
  return (
    <section className="block" aria-labelledby="calc-duracion">
      <h2 id="calc-duracion">¿Cuánto dura una batería?</h2>
      <Range label="Energía disponible" value={kwh} unit="kWh" min={0.5} max={10} step={0.5} onChange={setKwh} />
      <Range label="Equipos encendidos" value={watts} unit="W" min={10} max={2000} step={10} onChange={setWatts} />
      <Outcome label="Duración aproximada sin recarga" value={`${fmt(durationHours(kwh, watts), 1)} h`} />
      <p className="field__hint">Aquí usamos la energía que realmente puedes aprovechar, no la capacidad total anunciada.</p>
    </section>
  );
}

function AmpHours() {
  const [volts, setVolts] = useState<number>(NOMINAL_VOLTAGES[2].value);
  const [ah, setAh] = useState(100);
  return (
    <section className="block" aria-labelledby="calc-ah">
      <h2 id="calc-ah">Mismos Ah, distinta energía</h2>
      <p className="field__hint">Elige el voltaje nominal. Aunque los Ah sean iguales, la energía almacenada cambia.</p>
      <label className="field">
        <span className="field__label">Voltaje nominal de batería</span>
        <select value={volts} onChange={(event) => setVolts(Number(event.target.value))}>
          {NOMINAL_VOLTAGES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      <Range label="Capacidad" value={ah} unit="Ah" min={50} max={300} step={10} onChange={setAh} />
      <Outcome
        label="Energía nominal almacenada"
        value={`${fmt(batteryNominalWh(volts, ah) / 1000, 2)} kWh`}
        detail={`${fmt(batteryUsableAcWh(volts, ah) / 1000, 2)} kWh útiles estimados en AC`}
      />
      <p className="field__hint">Ejemplo: 80 % de descarga y 90 % de eficiencia. No mide la potencia máxima de la batería.</p>
    </section>
  );
}

function InverterLimit() {
  const [on, setOn] = useState<string[]>(DEFAULT_INVERTER_SELECTION);
  const total = totalLoadW(INVERTER_LOADS, on);
  const over = exceedsInverter(total);
  return (
    <section className="block" aria-labelledby="calc-inversor">
      <h2 id="calc-inversor">¿Qué puedo conectar a un inversor de 5 kW?</h2>
      <p className="field__hint">Marca los equipos que usarías al mismo tiempo. Comparamos sus potencias nominales, no su consumo diario.</p>
      <div className="check-list">
        {INVERTER_LOADS.map((load) => (
          <label key={load.name} className={`list-row list-row--selectable ${on.includes(load.name) ? 'is-on' : ''}`}>
            <input
              type="checkbox"
              checked={on.includes(load.name)}
              onChange={() => setOn(on.includes(load.name) ? on.filter((name) => name !== load.name) : [...on, load.name])}
            />
            <span className="list-row__body"><strong>{load.name}</strong><span className="field__hint">{fmtW(load.watts)}</span></span>
          </label>
        ))}
      </div>
      <Outcome
        label="Potencia simultánea"
        value={`${fmtW(total)} / ${fmtW(INVERTER_LIMIT_W)}`}
        detail={over ? 'Supera el límite nominal del inversor' : 'Dentro del límite nominal; falta verificar los picos'}
      />
      <p className="field__hint">No incluye picos de arranque ni límites de la batería. No garantiza compatibilidad.</p>
    </section>
  );
}


const LABEL_PERIODS: Array<{ value: ConsumptionPeriod; label: string }> = [
  { value: 'year', label: 'Por año' },
  { value: 'month', label: 'Por mes' },
  { value: 'day', label: 'Por día' },
];

/** Convierte el consumo de una etiqueta (kWh por año, mes o día) a otros periodos y a vatios. */
function LabelConverter() {
  const [kwh, setKwh] = useState(146);
  const [per, setPer] = useState<ConsumptionPeriod>('year');
  const [hours, setHours] = useState(5);
  const dailyWh = labelDailyWh({ kwh, per });
  const watts = wattsFromDailyWh(dailyWh, hours);
  return (
    <section className="block" aria-labelledby="calc-etiqueta">
      <h2 id="calc-etiqueta">Convierte el consumo de una etiqueta</h2>
      <NumberField label="Consumo de la etiqueta" value={kwh} min={0} step={1} unit="kWh" onChange={setKwh} />
      <div>
        <span className="field__label">¿A qué periodo se refiere?</span>
        <Segmented value={per} options={LABEL_PERIODS} label="Periodo del consumo" onChange={setPer} />
      </div>
      <Range label="Horas de uso al día" value={hours} unit="h" min={0.5} max={24} step={0.5} onChange={setHours} />
      <Outcome
        label="Potencia media mientras funciona"
        value={watts > 0 ? fmtW(watts) : '—'}
        detail={`${fmt(convertConsumption(kwh, per, 'day'), 2)} kWh al día · ${fmt(convertConsumption(kwh, per, 'month'), 1)} kWh al mes · ${fmt(convertConsumption(kwh, per, 'year'), 0)} kWh al año`}
      />
      <p className="field__hint">
        {PERIOD_LABELS[per][0].toUpperCase() + PERIOD_LABELS[per].slice(1)}: {fmt(kwh, Number.isInteger(kwh) ? 0 : 2)} kWh = {fmt(dailyWh, 0)} Wh al día de un equipo.
        Con {fmt(hours, Number.isInteger(hours) ? 0 : 1)} h de uso, {fmt(dailyWh, 0)} Wh ÷ {fmt(hours, Number.isInteger(hours) ? 0 : 1)} h = {fmtW(watts)}.
      </p>
    </section>
  );
}

function LessonList({ lessons, open }: { lessons: Lesson[]; open: boolean }) {
  return (
    <div className="learn-lessons">
      {lessons.map((lesson) => (
        <details key={lesson.title} className="lesson" open={open}>
          <summary>
            <span className="icon-tile"><Icon name={lesson.icon} size={20} /></span>
            <span><strong>{lesson.title}</strong><small>{lesson.question}</small></span>
            <Icon name="chevron" size={18} />
          </summary>
          <div className="lesson__body">
            <p>{lesson.explanation}</p>
            <div className="learn-example"><strong>Por ejemplo</strong><p>{lesson.example}</p></div>
          </div>
        </details>
      ))}
    </div>
  );
}

/**
 * `topic`: tema pedido desde otra zona (se muestra primero y con las lecciones
 * abiertas). `from`: ruta de esa zona; con ella, salir de aquí devuelve allí.
 */
export function Learn({ navigate, topic, from }: { navigate: (path: string) => void; topic?: LearnTopicId; from?: string }) {
  const { state } = useApp();

  const renderTopic = (id: LearnTopicId) => {
    const info = LEARN_TOPICS.find((item) => item.id === id)!;
    const target = id === topic;
    return (
      <section key={id} id={`tema-${id}`} className={`stack learn-topic ${target ? 'is-target' : ''}`} aria-labelledby={`titulo-${id}`}>
        <h2 id={`titulo-${id}`} className="learn__group">{info.title}</h2>
        <p className="field__hint">{info.summary}</p>
        {id === 'etiquetas' && <LabelConverter />}
        <LessonList lessons={LESSONS.filter((lesson) => lesson.topic === id)} open={target} />
      </section>
    );
  };

  // El tema pedido va primero: no hay que buscarlo.
  const order = LEARN_TOPICS.map((item) => item.id);
  const featured = topic ? [topic] : [];
  const rest = order.filter((id) => id !== topic);

  return (
    <div className="stack learn">
      <header className="screen-head">
        <h1>La electricidad, sin complicaciones</h1>
        <p>Aprende lo esencial con ejemplos de todos los días. No necesitas saber de electricidad.</p>
      </header>

      {from && (
        <div className="learn-return">
          <p>Estás aprendiendo desde <strong>{returnZoneName(from)}</strong>.</p>
          <Button variant="quiet" onClick={() => navigate(from)}>Volver a {returnZoneName(from)}</Button>
        </div>
      )}

      {featured.map(renderTopic)}

      <Chain />

      <h2 className="learn__group">Pruébalo tú mismo</h2>
      <div className="learn-demos">
        <EnergyOfAppliance />
        <BatteryDuration />
        <AmpHours />
        <InverterLimit />
      </div>

      {rest.map(renderTopic)}

      <section className="check check--warn">
        <h2>La seguridad es lo primero</h2>
        <p>No conectes paneles, baterías ni inversores sin comprobar sus límites. Pide ayuda a un instalador cualificado.</p>
      </section>

      {from ? (
        <Button full icon="chevron" trailing onClick={() => navigate(from)}>Volver a {returnZoneName(from)}</Button>
      ) : (
        /* Mismo destino que «Mi casa» de la barra inferior: continúa la casa guardada, no crea otra. */
        <Button full icon="chevron" trailing onClick={() => navigate(householdPath(state))}>Diseñar mi sistema</Button>
      )}
    </div>
  );
}
