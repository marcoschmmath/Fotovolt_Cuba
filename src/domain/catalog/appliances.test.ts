import { describe, expect, it } from 'vitest';
import { APPLIANCE_TEMPLATES, CATEGORIES, hasCookingAppliances, templateToAppliance } from './appliances';
import { effectivePowerW } from '../calculator/energy';
import { DEFAULT_PARAMS } from '../core/defaults';

/**
 * La potencia que se MUESTRA en la tarjeta y el editor tiene que ser la misma
 * que consume el motor: si no, la app promete 900 W y simula 1200 W
 * (estimación engañosa en los aires acondicionados).
 */
describe('plantillas de electrodomésticos', () => {
  it('ninguna plantilla muestra una potencia distinta de la que se simula', () => {
    for (const template of APPLIANCE_TEMPLATES) {
      const appliance = templateToAppliance(template, 'app');
      expect(effectivePowerW(appliance, DEFAULT_PARAMS)).toBeCloseTo(template.powerW, 6);
    }
  });

  it('la plantilla de split inverter declara su EER para poder estimarse', () => {
    const split = APPLIANCE_TEMPLATES.find((t) => t.name === 'Split inverter');
    expect(split?.eer).toBeGreaterThan(0);
    expect(split?.btuPerHour).toBeGreaterThan(0);
  });

  it('incluye una carga editable para teléfonos móviles', () => {
    const template = APPLIANCE_TEMPLATES.find((item) => item.name === 'Carga de teléfonos móviles');
    expect(template).toBeDefined();
    expect(template?.category).toBe('Comunicaciones');
    expect(template?.quantity).toBe(2);
    expect(template?.powerW).toBe(10);
    expect(template?.hoursPerDay).toBe(2);
    const phones = templateToAppliance(template!, 'phones');
    expect(phones.quantity).toBe(2);
    expect(phones.schedule).toBe('custom');
    expect(phones.voltage).toBe(110);
  });

  it('asigna 220 V por defecto a la climatización y 110 V al resto', () => {
    const ac = APPLIANCE_TEMPLATES.find((item) => item.name === 'Split inverter')!;
    const fridge = APPLIANCE_TEMPLATES.find((item) => item.name === 'Nevera')!;
    expect(templateToAppliance(ac, 'ac').voltage).toBe(220);
    expect(templateToAppliance(fridge, 'fridge').voltage).toBe(110);
  });

  it('crea identificadores únicos por equipo añadido', () => {
    const template = APPLIANCE_TEMPLATES[0];
    const first = templateToAppliance(template, 'app-1');
    const second = templateToAppliance(template, 'app-2');
    expect(first.id).toBe('app-1');
    expect(second.id).toBe('app-2');
    expect(first.name).toBe(template.name);
  });
});

describe('lista de equipos', () => {
  const names = APPLIANCE_TEMPLATES.map((template) => template.name);
  const byName = (name: string) => APPLIANCE_TEMPLATES.find((template) => template.name === name)!;

  it('usa «Nevera» y no tiene «Congelador», «Frigorífico» ni «Refrigerador» duplicado', () => {
    expect(names).toContain('Nevera');
    expect(names).not.toContain('Refrigerador');
    expect(names).not.toContain('Congelador');
    expect(names).not.toContain('Frigorífico');
  });

  it('no repite nombres y todas las categorías existen', () => {
    expect(new Set(names).size).toBe(names.length);
    for (const template of APPLIANCE_TEMPLATES) expect(CATEGORIES).toContain(template.category);
  });

  it('incluye hornos y otros equipos de cocina menos comunes', () => {
    const cooking = APPLIANCE_TEMPLATES.filter((template) => template.category === 'Cocina').map((template) => template.name);
    expect(cooking).toEqual(expect.arrayContaining(['Horno eléctrico', 'Olla Reina / presión eléctrica', 'Hornilla eléctrica']));
  });

  it('todas las plantillas tienen datos físicamente razonables', () => {
    for (const template of APPLIANCE_TEMPLATES) {
      expect(template.powerW, template.name).toBeGreaterThan(0);
      expect(template.hoursPerDay, template.name).toBeGreaterThan(0);
      expect(template.hoursPerDay, template.name).toBeLessThanOrEqual(24);
      expect(template.dutyCycle, template.name).toBeGreaterThan(0);
      expect(template.dutyCycle, template.name).toBeLessThanOrEqual(1);
      expect(template.surgeFactor, template.name).toBeGreaterThanOrEqual(1);
    }
  });

  it('los equipos de calor de alta potencia están declarados con su potencia real', () => {
    expect(byName('Calentador de agua eléctrico').powerW).toBeGreaterThanOrEqual(1000);
    expect(byName('Hornilla eléctrica').powerW).toBeGreaterThanOrEqual(1000);
    expect(byName('Olla Reina / presión eléctrica').powerW).toBeGreaterThanOrEqual(800);
  });
});

/**
 * La categoría «Cocina» activa las comidas eléctricas del simulador. Solo
 * debe usarse en equipos con los que se cocina: un hervidor o una licuadora
 * no pueden obligar a configurar desayuno, almuerzo y cena.
 */
describe('equipos pequeños de cocina y comidas eléctricas', () => {
  const only = (name: string) => [templateToAppliance(APPLIANCE_TEMPLATES.find((t) => t.name === name)!, 'x')];

  it.each(['Licuadora', 'Cafetera', 'Hervidor de agua', 'Calentador de agua eléctrico', 'Plancha de ropa', 'Secador de pelo', 'Microondas'])(
    '«%s» por sí solo no activa las comidas eléctricas',
    (name) => {
      expect(hasCookingAppliances(only(name))).toBe(false);
    },
  );

  it.each(['Olla Reina / presión eléctrica', 'Hornilla eléctrica', 'Hornilla de inducción', 'Horno eléctrico', 'Sartén eléctrico', 'Freidora de aire', 'Arrocera familiar', 'Arrocera pequeña'])(
    '«%s» sí activa las comidas eléctricas',
    (name) => {
      expect(hasCookingAppliances(only(name))).toBe(true);
    },
  );
});
