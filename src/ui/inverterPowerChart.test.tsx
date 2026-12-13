import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { InverterPowerChart } from './charts';

const interval = (
  servedW: number,
  gridToLoadW: number,
  peakDemandW?: number,
  peakDemandAtHour?: number,
) => ({
  servedW,
  gridToLoadW,
  gridW: gridToLoadW + 2000,
  pvAcW: 4000,
  ...(peakDemandW !== undefined ? { peakDemandW } : {}),
  ...(peakDemandAtHour !== undefined ? { peakDemandAtHour } : {}),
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
    expect(html).toContain('Pico medio FV + batería: 1,5 kW a las 16:00');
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
    expect(html).toContain('Pico medio FV + batería: 3,5 kW a las 18:00');
    expect(html).toContain('>0 kW</text>');
  });

  it('compara el pico de diseño con los límites continuo y transitorio de la ficha', () => {
    const html = renderToStaticMarkup(<InverterPowerChart
      intervals={[interval(800, 0, 1200, 12)]}
      ratedW={1000}
      surgeW={2000}
      surgeSeconds={5}
      designPeakW={1800}
      designPeakAtHour={12}
      startHour={8}
    />);

    expect(html).toContain('Potencia continua: 1 kW');
    expect(html).toContain('Sobrecarga ficha: 2 kW durante 5 s');
    expect(html).toContain('Pico de diseño con arranques: 1,8 kW a las 12:00');
    expect(html).toMatch(/class="chart__limit chart__limit--surge"/);
  });

  it('distingue un día sin potencia propia de la ausencia de datos', () => {
    const withZero = renderToStaticMarkup(<InverterPowerChart intervals={[interval(500, 500)]} ratedW={0} />);
    const empty = renderToStaticMarkup(<InverterPowerChart intervals={[]} ratedW={0} />);

    expect(withZero).toContain('Pico medio FV + batería: 0 kW');
    expect(empty).toContain('Sin datos de potencia');
    expect(empty).not.toContain('Pico:');
    expect(`${withZero}${empty}`).not.toMatch(/NaN|Infinity/);
  });
  
  it('dibuja y etiqueta el pico instantáneo de demanda aunque sea mayor que la media suministrada', () => {
    const html = renderToStaticMarkup(<InverterPowerChart
      intervals={[
        interval(300, 0, 875, 12.25),
        interval(250, 0, 1450, 20.5),
      ]}
      ratedW={1000}
      startHour={8}
    />);

    expect(html).toContain('Demanda simultánea (pico de funcionamiento)');
    expect(html).toContain('Pico instantáneo de demanda: 1,45 kW a las 20:30');
    expect(html).toMatch(/class="chart__line chart__line--demand"/);
  });

});
