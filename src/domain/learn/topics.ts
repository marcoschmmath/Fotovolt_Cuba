/**
 * Temas de «Aprender» y enlaces rápidos desde las demás pantallas.
 *
 * Una pantalla abre `/aprender?tema=<tema>&desde=<ruta>`: «Aprender» muestra el
 * tema pedido y, al salir (flecha de volver o botón), devuelve a `desde`.
 * La ruta de vuelta se valida aquí: sólo se aceptan zonas internas conocidas.
 */
export type LearnTopicId = 'etiquetas' | 'basico' | 'sistema' | 'uso';

export interface LearnTopic {
  id: LearnTopicId;
  title: string;
  summary: string;
}

/** Orden en que se muestran en «Aprender». */
export const LEARN_TOPICS: LearnTopic[] = [
  { id: 'etiquetas', title: 'Conoce el consumo de tu vivienda', summary: 'Aprende a leer las etiquetas y estimar cuánto gastan tus equipos.' },
  { id: 'basico', title: 'Entiende la electricidad', summary: 'Distingue potencia, energía, voltaje y corriente con ejemplos cotidianos.' },
  { id: 'sistema', title: 'Conoce tu kit solar', summary: 'Qué hacen los paneles, la batería y el inversor, y cómo se relacionan.' },
  { id: 'uso', title: 'Interpreta el funcionamiento', summary: 'Autonomía, picos de arranque, consumo de la nevera y uso de la energía.' },
];

export const isLearnTopic = (value: string | null | undefined): value is LearnTopicId =>
  LEARN_TOPICS.some((topic) => topic.id === value);

export const learnTopic = (id: LearnTopicId): LearnTopic => LEARN_TOPICS.find((topic) => topic.id === id)!;

/** Zonas a las que se puede volver desde «Aprender» y cómo se llaman. */
export const RETURN_ZONES: Record<string, string> = {
  '/': 'Inicio',
  '/hogar': 'Mi casa',
  '/instalacion': 'Mi sistema',
  '/recomendar': 'Kits recomendados',
  '/resultado-kit': 'Resultado del kit',
  '/resultado': 'Resultado',
  '/simulacion': 'Un día con tu sistema',
  '/oferta': 'Revisar una oferta',
  '/catalogo': 'Mis equipos',
  '/equipos': 'Catálogo de equipos',
  '/contacto': 'Instalador',
};

/**
 * Ruta de vuelta segura o null: empieza por «/», es una zona conocida (no
 * «Aprender» mismo) y su consulta sólo tiene caracteres de identificadores.
 */
export function safeReturnPath(raw: string | null | undefined): string | null {
  if (!raw || raw.length > 200 || !raw.startsWith('/') || raw.startsWith('//')) return null;
  const [path, query = ''] = raw.split('?');
  if (!Object.prototype.hasOwnProperty.call(RETURN_ZONES, path)) return null;
  if (!/^[\w\-.=&%]*$/.test(query)) return null;
  return raw;
}

/** Nombre de la zona de una ruta de vuelta, p. ej. «Mi casa». */
export function returnZoneName(path: string): string {
  return RETURN_ZONES[path.split('?')[0]] ?? 'la pantalla anterior';
}

/** Ruta del índice de Aprender; conserva el origen al salir de un tema contextual. */
export function learnIndexPath(from?: string): string {
  const safe = safeReturnPath(from);
  return safe ? `/aprender?desde=${encodeURIComponent(safe)}` : '/aprender';
}

/** Ruta de «Aprender» para un tema; con `from` recuerda desde dónde se llamó. */
export function learnPath(topic: LearnTopicId, from?: string): string {
  const safe = safeReturnPath(from);
  return `/aprender?tema=${topic}${safe ? `&desde=${encodeURIComponent(safe)}` : ''}`;
}
