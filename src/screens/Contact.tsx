import { useState } from 'react';
import { useApp } from '../app/AppContext';
import { ScreenHeading } from '../ui/ScreenHeading';
import { PUBLIC_INSTALLER_CONTACT, phoneConfigured, telHref, whatsappHref } from '../domain/config/installerContact';
import { Button, Note, Toast, useClipboard } from '../ui/components';
import { GRID_RETURN_WINDOW_HOURS } from '../domain/simulator/gridScenarios';

export function Contact({ installationId, gridHours, cookingMode }: { installationId?: string; gridHours?: number; cookingMode?: 'usual' | 'flexible' }) {
  const clipboard = useClipboard();
  const { state } = useApp();
  const [includeSimulationData, setIncludeSimulationData] = useState(true);
  const contact = PUBLIC_INSTALLER_CONTACT;
  const configured = phoneConfigured(contact.phone);

  const installation = state.installations.find((item) => item.id === (installationId ?? state.activeInstallationId)) ?? null;
  const household = installation
    ? state.households.find((item) => item.id === installation.householdProfileId) ?? null
    : null;
  const panel = installation ? state.panels.find((item) => item.id === installation.panelId) ?? null : null;
  const battery = installation ? state.batteries.find((item) => item.id === installation.batteryId) ?? null : null;
  const inverter = installation ? state.inverters.find((item) => item.id === installation.inverterId) ?? null : null;

  // Inputs are deliberately serialized rather than browser storage or private
  // state: the installer receives enough model data to reconstruct the setup.
  const simulationData = installation && household && panel && battery && inverter ? {
    formato: 'fotovolt-cuba-simulacion-v1',
    fecha_exportacion: new Date().toISOString(),
    escenario: {
      horas_de_red_al_dia: gridHours ?? GRID_RETURN_WINDOW_HOURS,
      comportamiento_cocina: cookingMode ?? 'usual',
    },
    vivienda: {
      nombre: household.name,
      equipos: household.appliances.map((item) => ({
        nombre: item.name,
        cantidad: item.quantity,
        potencia_w: item.powerW,
        tension_v: item.voltage,
        horas_dia: item.hoursPerDay,
        horario: item.schedule,
        hora_inicio: item.startHour,
        prioridad: item.priority,
        factor_arranque: item.surgeFactor,
        perfil: item.profile,
        consumo_declarado: item.consumption,
        uso: item.usage,
        potencia_estimada: item.powerIsEstimate,
        fuente_potencia: item.instantaneousPowerSource,
      })),
      cocina: household.cooking,
      actividades_cocina: household.activities,
      esenciales_noche: household.night.essentialIds,
    },
    kit: {
      nombre: installation.name,
      cantidad_paneles: installation.panelCount,
      panel: {
        marca: panel.brand, modelo: panel.model, potencia_w: panel.powerW,
        vmpp_v: panel.vmppV, impp_a: panel.imppA, voc_v: panel.vocV, isc_a: panel.iscA,
      },
      cantidad_baterias: installation.batteryCount,
      bateria: {
        marca: battery.brand, modelo: battery.model, capacidad_kwh: battery.nominalKwh,
        tension_v: battery.nominalV, capacidad_ah: battery.capacityAh,
        potencia_carga_max_w: battery.maxChargeW, potencia_descarga_max_w: battery.maxDischargeW,
        dod: battery.dod, eficiencia_carga: battery.chargeEff, eficiencia_descarga: battery.dischargeEff,
      },
      inversor: {
        marca: inverter.brand, modelo: inverter.model, potencia_nominal_w: inverter.ratedW,
        potencia_pico_w: inverter.surgeW, segundos_pico: inverter.surgeSeconds,
        eficiencia: inverter.efficiency, entrada_fv_max_w: inverter.maxPvInputW,
        tension_fv_max_v: inverter.maxPvVoltageV, mppt: inverter.mppt,
        tensiones_ac_v: inverter.acVoltages, tension_bateria_v: inverter.batteryVoltageV,
        corriente_carga_max_a: inverter.maxChargeA, corriente_descarga_max_a: inverter.maxDischargeA,
      },
      tipo_instalacion: installation.installationType,
      parametros_simulacion: installation.params,
      nivel_recomendado: installation.recommendationTier ?? null,
      evaluar_apagon_24h: installation.requireBlackout ?? false,
    },
    nota: 'Los valores estimados se identifican como tales en los campos de cada equipo. Confirmar fichas y datos reales antes de diseñar o instalar.',
  } : null;

  const whatsappMessage = [
    'Hola, quisiera información y asesoramiento sobre este kit fotovoltaico para mi vivienda.',
    includeSimulationData
      ? simulationData
        ? 'Te comparto también los datos de mi kit y de los equipos de mi casa en formato JSON para que puedas revisar y reproducir la simulación:'
        : 'Todavía no tengo un kit y una vivienda configurados en la aplicación; quisiera orientación para empezar.'
      : 'Por ahora prefiero no compartir los datos de mi kit ni los equipos de mi vivienda.',
    ...(includeSimulationData && simulationData ? [JSON.stringify(simulationData, null, 2)] : []),
  ].join('\\n\\n');

  function shareContact() {
    const text = [
      contact.businessName,
      contact.installerName,
      contact.services,
      configured ? `Teléfono y WhatsApp: ${contact.phone}` : 'Teléfono pendiente de configurar.',
    ].join('\\n');
    clipboard.copy(text);
  }

  return (
    <div className="stack contact-screen">
      <ScreenHeading label="Contacto · Instalador" icon="phone" title="Hablemos de tu instalación">
        {contact.services}
      </ScreenHeading>

      <section className="installer-card">
        <div className="brand">
          <img src={`${import.meta.env.BASE_URL}images/chavez-mark.webp`} width={256} height={112} alt="" />
          <div>
            <strong>{contact.businessName}</strong>
            <small>Energía limpia, vida mejor</small>
          </div>
        </div>
        <h2>{contact.installerName}</h2>
        <p>Instalador en {contact.zones}</p>
        <p className="installer-card__phone">
          {configured ? <a href={telHref(contact.phone)}>{contact.phone}</a> : 'Número pendiente de configurar'}
        </p>

        <label className="installer-data-consent">
          <input
            type="checkbox"
            checked={includeSimulationData}
            onChange={(event) => setIncludeSimulationData(event.target.checked)}
          />
          <span>
            <strong>Enviar información de mi kit y de los equipos de mi casa</strong>
            <small>Incluye un bloque JSON con las características del kit, los equipos, sus consumos y los parámetros usados para poder reproducir la simulación. Está marcado por defecto; puedes desmarcarlo.</small>
          </span>
        </label>
        <p className="field__hint">Al pulsar WhatsApp se abrirá un mensaje preparado. Los datos solo se compartirán si mantienes esta casilla marcada y pulsas Enviar dentro de WhatsApp; Fotovolt Cuba no los envía automáticamente a ningún servidor.</p>

        <div className="installer-card__actions">
          <Button
            icon="whatsapp"
            disabled={!configured}
            onClick={() => window.open(whatsappHref(contact.phone, whatsappMessage), '_blank', 'noopener,noreferrer')}
          >
            Escribir por WhatsApp
          </Button>
          <Button variant="quiet" icon="phone" disabled={!configured} onClick={() => { window.location.href = telHref(contact.phone); }}>
            Llamar
          </Button>
          <Button variant="quiet" icon="share" onClick={shareContact}>
            Copiar contacto
          </Button>
        </div>
        {!configured && (
          <Note level="warning" title="Falta configurar el teléfono">
            Sustituye el marcador por el número real en <code>src/domain/config/installerContact.ts</code>.
          </Note>
        )}
      </section>

      <Toast message={clipboard.message} tone={clipboard.error ? 'error' : 'info'} />
    </div>
  );
}
