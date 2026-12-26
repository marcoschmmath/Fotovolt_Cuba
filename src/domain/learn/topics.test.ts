import { describe, expect, it } from 'vitest';
import { LEARN_TOPICS, RETURN_ZONES, isLearnTopic, learnIndexPath, learnPath, learnTopic, returnZoneName, safeReturnPath } from './topics';

describe('temas de Aprender', () => {
  it('hay cuatro temas con identificador único, título y resumen', () => {
    expect(LEARN_TOPICS.map((topic) => topic.id)).toEqual(['etiquetas', 'basico', 'sistema', 'uso']);
    for (const topic of LEARN_TOPICS) {
      expect(topic.title.length).toBeGreaterThan(5);
      expect(topic.summary.length).toBeGreaterThan(5);
    }
  });

  it('la sección de etiquetas es la primera', () => {
    expect(LEARN_TOPICS[0].id).toBe('etiquetas');
    expect(learnTopic('etiquetas').title).toBe('Conoce el consumo de tu vivienda');
  });

  it('isLearnTopic sólo acepta temas conocidos', () => {
    expect(isLearnTopic('etiquetas')).toBe(true);
    expect(isLearnTopic('uso')).toBe(true);
    expect(isLearnTopic('otro')).toBe(false);
    expect(isLearnTopic(null)).toBe(false);
    expect(isLearnTopic(undefined)).toBe(false);
  });
});

describe('ruta de vuelta', () => {
  it('acepta las zonas conocidas, con su consulta', () => {
    for (const path of Object.keys(RETURN_ZONES)) expect(safeReturnPath(path)).toBe(path);
    expect(safeReturnPath('/hogar?id=hogar-abc123&paso=1')).toBe('/hogar?id=hogar-abc123&paso=1');
    expect(safeReturnPath('/resultado-kit?id=inst-abc123')).toBe('/resultado-kit?id=inst-abc123');
    expect(safeReturnPath('/recomendar?hogar=h1')).toBe('/recomendar?hogar=h1');
  });

  it('rechaza lo que no es una zona interna conocida', () => {
    for (const bad of ['', null, undefined, 'hogar', '//evil.example', 'https://evil.example', 'javascript:alert(1)', '/desconocida', '/aprender', '/aprender?tema=uso']) {
      expect(safeReturnPath(bad as string | null | undefined), String(bad)).toBeNull();
    }
  });

  it('rechaza caracteres raros en la consulta y rutas larguísimas', () => {
    expect(safeReturnPath('/hogar?id=<script>')).toBeNull();
    expect(safeReturnPath('/hogar?id=a b')).toBeNull();
    expect(safeReturnPath('/hogar?id=' + 'a'.repeat(300))).toBeNull();
  });

  it('nombra la zona de vuelta', () => {
    expect(returnZoneName('/hogar?id=h1&paso=2')).toBe('Mi casa');
    expect(returnZoneName('/recomendar?hogar=h1')).toBe('Kits recomendados');
    expect(returnZoneName('/')).toBe('Inicio');
    expect(returnZoneName('/otra')).toBe('la pantalla anterior');
  });
});

describe('learnPath', () => {
  it('sin origen sólo lleva el tema', () => {
    expect(learnPath('etiquetas')).toBe('/aprender?tema=etiquetas');
  });

  it('con origen lo codifica y se recupera tal cual al leerlo', () => {
    const from = '/hogar?id=hogar-abc123&paso=1';
    const path = learnPath('etiquetas', from);
    expect(path).toBe(`/aprender?tema=etiquetas&desde=${encodeURIComponent(from)}`);
    const query = new URLSearchParams(path.split('?')[1]);
    expect(query.get('tema')).toBe('etiquetas');
    expect(query.get('desde')).toBe(from);
    expect(safeReturnPath(query.get('desde'))).toBe(from);
  });

  it('la consulta codificada no añade «?» extra a la ruta (el router parte por «?»)', () => {
    expect(learnPath('uso', '/hogar?id=h1&paso=2').split('?')).toHaveLength(2);
  });

  it('un origen no válido se ignora en vez de enlazarse', () => {
    expect(learnPath('uso', 'https://evil.example')).toBe('/aprender?tema=uso');
    expect(learnPath('uso', '/aprender')).toBe('/aprender?tema=uso');
  });

  it('el índice conserva el origen y descarta rutas externas', () => {
    const from = '/hogar?id=h1&paso=2';
    expect(learnIndexPath(from)).toBe(`/aprender?desde=${encodeURIComponent(from)}`);
    expect(learnIndexPath('https://evil.example')).toBe('/aprender');
    expect(learnIndexPath()).toBe('/aprender');
  });
});
