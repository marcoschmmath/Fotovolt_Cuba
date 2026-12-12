import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { InverterPowerChart } from './charts';

const interval = (servedW: number, gridToLoadW: number) => ({
  servedW,
  gridToLoadW,
  gridW: gridToLoadW + 2000,
  pvAcW: 4000,
});

describe('InverterPowerChart', () => {
  it('muestra únicamente la potencia de FV y batería que llega a los consumos', () => {
    const html = renderToStaticMarkup(<InverterPowerChart
      intervals={[interval(3000, 2000), interval(1750, 250), interval(499, 500)]}
      ratedW={2500}
    />);

    expect(html).toMatch(/role="img" aria-label="[^\"]*desde 08:00 hasta 08:00 del día siguiente"/);
    const summaryId = html.match(/aria-describedby="([^"]+)"/)?.[1];
    expect(summaryId).toBeTruthy();
    expect(html).toContain(`id="${summaryId}"`);
    expect(html).toContain('Límite nominal: 2,5 kW');
    expect(html).toContain('Pico: 1,5 kW a las 16:00');
    expect(html).toContain('>02:00</text>');
  });

  it('dibuja escalones hasta el fin del día, incluso sobre el límite nominal', () => {
    const html = renderToStaticMarkup(<InverterPowerChart
      intervals={[interval(199, 200), interval(3500, 0)]}
      ratedW={2500}
      startHour={6}
    />);

    const path = html.match(/<path d="([^"]+)" class="chart__line chart__line--pv"/)?.[1];
    const coordinates = path?.match(/[ML][\d.]+,[\d.]+/g)?.map((point) => point.slice(1).split(',').map(Number));
    expect(coordinates).toHaveLength(4);
    const [first, beforeChange, afterChange, last] = coordinates!;
    const limit = html.match(/<line x1="([^"]+)" x2="([^"]+)" y1="([^"]+)"[^>]*class="chart__limit"/);
    expect(first[0]).toBe(Number(limit?.[1]));
    expect(last[0]).toBe(Number(limit?.[2]));
    expect(beforeChange).toEqual([(first[0] + last[0]) / 2, first[1]]);
    expect(afterChange).toEqual([beforeChange[0], last[1]]);
    expect(last[1]).toBeLessThan(Number(limit?.[3]));
    expect(html).toContain('Pico: 3,5 kW a las 18:00');
    expect(html).toContain('>0 kW</text>');
  });

  it('distingue un día sin potencia propia de la ausencia de datos', () => {
    const withZero = renderToStaticMarkup(<InverterPowerChart intervals={[interval(500, 500)]} ratedW={0} />);
    const empty = renderToStaticMarkup(<InverterPowerChart intervals={[]} ratedW={0} />);

    expect(withZero).toContain('Pico: 0 kW');
    expect(empty).toContain('Sin datos de potencia');
    expect(empty).not.toContain('Pico:');
    expect(`${withZero}${empty}`).not.toMatch(/NaN|Infinity/);
  });
});
