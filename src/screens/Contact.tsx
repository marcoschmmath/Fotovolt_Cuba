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
      equipos: household.appliances,
      cocina: household.cooking,
      actividades_cocina: household.activities,
      esenciales_noche: household.night.essentialIds,
    },
    kit: {
      nombre: installation.name,
      cantidad_paneles: installation.panelCount,
      panel,
      cantidad_baterias: installation.batteryCount,
      bateria: battery,
      inversor: inverter,
      configuracion_completa: installation,
      parametros_simulacion: installation.params,
      nivel_recomendado: installation.recommendationTier ?? null,
      evaluar_apagon_24h: installation.requireBlackout ?? false,
    },
    nota: 'Los valores estimados se identifican como tales en los campos de cada equipo. Confirmar fichas y datos reales antes de diseñar o instalar.',
  } : null;

  const whatsappMessage = [
    'Hola, quisiera información y asesoramiento sobre un kit fotovoltaico para mi vivienda.',
    includeSimulationData
      ? simulationData
        ? 'Te comparto el archivo JSON con los datos de mi vivienda, los equipos y la configuración del kit para que puedas revisar la simulación.'
        : 'Todavía no tengo un kit y una vivienda configurados en la aplicación; quisiera orientación para empezar.'
      : 'Por ahora prefiero no compartir los datos de mi kit ni los equipos de mi vivienda.',
  ].join('\n\n');

  function downloadSimulationFile(data: NonNullable<typeof simulationData>) {
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'fotovolt-cuba-simulacion.json';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function openWhatsApp() {
    const messageUrl = whatsappHref(contact.phone, whatsappMessage);

    if (!includeSimulationData || !simulationData) {
      window.open(messageUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    const file = new File(
      [JSON.stringify(simulationData, null, 2)],
      'fotovolt-cuba-simulacion.json',
      { type: 'application/json' },
    );

    // Web Share API can hand the actual JSON file to WhatsApp on supported
    // mobile browsers. The user still chooses the app and confirms sending.
    if (typeof navigator.share === 'function'
      && typeof navigator.canShare === 'function'
      && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: 'Datos de simulación · Fotovolt Cuba',
          text: whatsappMessage,
          files: [file],
        });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        // Fall through to download + short WhatsApp message if sharing fails.
      }
    }

    // Browsers without file sharing still provide the real JSON as a download.
    // WhatsApp opens with only the short text; the user can attach the file.
    downloadSimulationFile(simulationData);
    window.open(messageUrl, '_blank', 'noopener,noreferrer');
  }

  function shareContact() {
    const text = [
      contact.businessName,
      contact.installerName,
      contact.services,
      configured ? `Teléfono y WhatsApp: ${contact.phone}` : 'Teléfono pendiente de configurar.',
    ].join('\n');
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
            <small>Genera un archivo JSON con la configuración completa de la vivienda, los equipos, el kit y los parámetros de simulación. Está marcado por defecto; puedes desmarcarlo.</small>
          </span>
        </label>
        <p className="field__hint">
          Si tu navegador lo permite, podrás compartir el archivo directamente con WhatsApp. Si no, se descargará el JSON y se abrirá un mensaje breve para que puedas adjuntarlo manualmente. Nada se envía hasta que confirmes el envío en WhatsApp.
        </p>

        <div className="installer-card__actions">
          <Button
            icon="whatsapp"
            disabled={!configured}
            onClick={() => { void openWhatsApp(); }}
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
