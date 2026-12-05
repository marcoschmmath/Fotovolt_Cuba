import { learnTopic, type LearnTopicId } from '../domain/learn/topics';
import { Icon } from './icons';

/**
 * Enlace rápido a la parte de «Aprender» de esta zona. La pantalla que lo usa
 * decide a dónde se vuelve (ver `learnPath`): aquí sólo se pide abrir el tema.
 */
export function LearnLink({ topic, label, onOpen }: { topic: LearnTopicId; label?: string; onOpen: (topic: LearnTopicId) => void }) {
  return (
    <button type="button" className="learn-link" onClick={() => onOpen(topic)}>
      <Icon name="info" size={16} />
      <span>{label ?? `Aprender: ${learnTopic(topic).title.toLowerCase()}`}</span>
    </button>
  );
}
