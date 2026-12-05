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
import { LEARN_TOPICS, learnIndexPath, learnPath, returnZoneName, type LearnTopicId } from '../domain/learn/topics';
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
      <h3 id="como-llega">¿Cómo llega la energía a casa?</h3>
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
      <h3 id="calc-energia" className="sr-only">¿Cuánta energía gasta un equipo?</h3>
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
      <h3 id="calc-duracion" className="sr-only">¿Cuánto dura una batería?</h3>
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
      <h3 id="calc-ah" className="sr-only">Mismos Ah, distinta energía</h3>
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
      <h3 id="calc-inversor" className="sr-only">¿Qué puedo conectar a un inversor de 5 kW?</h3>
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
      <h3 id="calc-etiqueta" className="sr-only">Convierte el consumo de una etiqueta</h3>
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

function LessonList({ lessons }: { lessons: Lesson[] }) {
  return (
    <div className="learn-articles">
      {lessons.map((lesson) => (
        <article key={lesson.title} className="learn-article">
          <div className="learn-article__heading">
            <span className="icon-tile"><Icon name={lesson.icon} size={20} /></span>
            <div>
              <h3>{lesson.title}</h3>
              <p className="learn-article__question">{lesson.question}</p>
            </div>
          </div>
          <p>{lesson.explanation}</p>
          <div className="learn-example">
            <strong>Por ejemplo</strong>
            <p>{lesson.example}</p>
          </div>
        </article>
      ))}
    </div>
  );
}

/**
 * Aprender acompaña el flujo principal: cada bloque reúne explicaciones breves
 * y ejemplos. Los controles se mantienen junto al concepto al que pertenecen.
 */
/**
 * Aprender tiene un índice breve y vistas individuales por tema. Los enlaces
 * contextuales abren directamente el tema necesario y conservan el retorno.
 */
export function Learn({ navigate, topic, from }: { navigate: (path: string) => void; topic?: LearnTopicId; from?: string }) {
  const { state } = useApp();

  const renderTopic = (id: LearnTopicId) => {
    const info = LEARN_TOPICS.find((item) => item.id === id)!;
    const lessons = LESSONS.filter((lesson) => lesson.topic === id);
    return (
      <section key={id} id={`tema-${id}`} className="learn-topic stack is-target" aria-labelledby={`titulo-${id}`}>
        <div className="learn-topic__intro">
          <span className="learn-topic__eyebrow">GUÍA PRÁCTICA</span>
          <h2 id={`titulo-${id}`}>{info.title}</h2>
          <p>{info.summary}</p>
        </div>
        {id === 'etiquetas' && (
          <>
            <LessonList lessons={lessons} />
            <div className="learn-tool">
              <div><span className="learn-topic__eyebrow">PRUÉBALO</span><h3>Convierte el consumo de una etiqueta</h3><p>Introduce los kWh que aparecen en la etiqueta y el periodo al que corresponden.</p></div>
              <LabelConverter />
            </div>
          </>
        )}
        {id === 'basico' && (
          <>
            <LessonList lessons={lessons} />
            <div className="learn-tool">
              <div><span className="learn-topic__eyebrow">PRUÉBALO</span><h3>Calcula la energía que consume un equipo</h3><p>Cambia la potencia y las horas de uso para ver cuánta energía utiliza.</p></div>
              <EnergyOfAppliance />
            </div>
          </>
        )}
        {id === 'sistema' && (
          <>
            <Chain />
            <LessonList lessons={lessons} />
            <div className="learn-tool">
              <div><span className="learn-topic__eyebrow">PRUÉBALO</span><h3>Compara baterías</h3><p>Los amperios-hora no bastan: el voltaje también determina la energía almacenada.</p></div>
              <AmpHours />
            </div>
            <div className="learn-tool">
              <div><span className="learn-topic__eyebrow">PRUÉBALO</span><h3>Comprueba la potencia simultánea</h3><p>Selecciona los equipos que funcionarían a la vez y compáralos con un inversor de 5 kW.</p></div>
              <InverterLimit />
            </div>
          </>
        )}
        {id === 'uso' && (
          <>
            <LessonList lessons={lessons} />
            <div className="learn-tool">
              <div><span className="learn-topic__eyebrow">PRUÉBALO</span><h3>Estima la autonomía</h3><p>Modifica la energía disponible y la potencia de los equipos para estimar cuánto duraría la batería.</p></div>
              <BatteryDuration />
            </div>
          </>
        )}
      </section>
    );
  };

  return (
    <div className="stack learn learn-redesign">
      <header className="learn-hero">
        <span className="learn-topic__eyebrow">FOTOVOLT CUBA · GUÍA</span>
        <h1>Entiende tu sistema solar, paso a paso</h1>
        <p>Explicaciones sencillas y ejemplos para conocer tu consumo, elegir los componentes y entender los resultados.</p>
      </header>

      {from && (
        <div className="learn-return">
          <p>Estás aprendiendo desde <strong>{returnZoneName(from)}</strong>.</p>
          <Button variant="quiet" onClick={() => navigate(from)}>Volver a {returnZoneName(from)}</Button>
        </div>
      )}

      {topic ? (
        <>
          <Button variant="quiet" icon="chevron" onClick={() => navigate(learnIndexPath(from))}>Todos los temas</Button>
          {renderTopic(topic)}
        </>
      ) : (
        <>
          <nav className="learn-index" aria-label="Temas de aprendizaje">
            <span className="learn-topic__eyebrow">ELIGE QUÉ NECESITAS ENTENDER</span>
            {LEARN_TOPICS.map((item, index) => (
              <button
                key={item.id}
                type="button"
                className="learn-index__item"
                onClick={() => navigate(learnPath(item.id, from))}
                aria-describedby={`tema-resumen-${item.id}`}
              >
                <span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <span>
                  <strong>{item.title}</strong>
                  <small id={`tema-resumen-${item.id}`}>{item.summary}</small>
                </span>
                <Icon name="chevron" size={18} />
              </button>
            ))}
          </nav>

          <section className="learn-next-step" aria-labelledby="learn-next-step-title">
            <div className="learn-topic__intro">
              <span className="learn-topic__eyebrow">DESPUÉS DE APRENDER</span>
              <h2 id="learn-next-step-title">Guarda, compara y decide</h2>
              <p>Conserva una vivienda y distintas instalaciones para revisar sus resultados sin empezar de nuevo.</p>
            </div>
            <div className="learn-next-step__articles">
              <article className="learn-article">
                <h3>Compara con las mismas condiciones</h3>
                <p>Mantén iguales los equipos y hábitos de consumo. Cambia la instalación y observa qué mejora: autonomía, cobertura y comportamiento durante los apagones.</p>
              </article>
              <article className="learn-article">
                <h3>Consulta antes de comprar</h3>
                <p>Una recomendación orienta, pero no garantiza compatibilidad. Pide que confirmen tensiones, corrientes, protecciones, cableado y límites del fabricante.</p>
              </article>
            </div>
          </section>
        </>
      )}

      <section className="check check--warn learn-safety" aria-labelledby="learn-safety-title">
        <h2 id="learn-safety-title">La seguridad es lo primero</h2>
        <p>No conectes paneles, baterías ni inversores sin comprobar sus límites. La instalación y sus protecciones deben revisarse con una persona cualificada.</p>
      </section>

      {from ? (
        <Button full icon="chevron" trailing onClick={() => navigate(from)}>Volver a {returnZoneName(from)}</Button>
      ) : (
        <Button full icon="chevron" trailing onClick={() => navigate(householdPath(state))}>Diseñar mi sistema</Button>
      )}
    </div>
  );
}
