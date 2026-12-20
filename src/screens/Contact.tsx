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
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const contact = PUBLIC_INSTALLER_CONTACT;
  const configured = phoneConfigured(contact.phone);

  const installation = state.installations.find((item) => item.id === (installationId ?? state.activeInstallationId)) ?? null;
  const household = installation
    ? state.households.find((item) => item.id === installation.householdProfileId) ?? null
    : null;
  const panel = installation ? state.panels.find((item) => item.id === installation.panelId) ?? null : null;
  const battery = installation ? state.batteries.find((item) => item.id === installation.batteryId) ?? null : null;
  const inverter = installation ? state.inverters.find((item) => item.id === installation.inverterId) ?? null : null;

  // Serialize only the selected installation snapshot and its linked household.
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
        ? 'Te comparto un enlace temporal con los datos de mi vivienda, los equipos y la configuración del kit para que puedas revisar la simulación:'
        : 'Todavía no tengo un kit y una vivienda configurados en la aplicación; quisiera orientación para empezar.'
      : 'Por ahora prefiero no compartir los datos de mi kit ni los equipos de mi vivienda.',
  ].join('\n\n');

  async function openWhatsApp() {
    setShareError(null);
    const messageUrl = whatsappHref(contact.phone, whatsappMessage);

    if (!includeSimulationData || !simulationData) {
      window.location.assign(messageUrl);
      return;
    }

    setSharing(true);
    try {
      const apiOrigin = import.meta.env.MODE === 'android' ? 'https://fotovolt-cuba.pages.dev' : window.location.origin;
      const response = await fetch(new URL('/api/simulations', apiOrigin).toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(simulationData),
        cache: 'no-store',
        credentials: 'same-origin',
      });
      if (!response.ok) {
        const detail = response.status === 503
          ? 'El servicio de enlaces temporales aún no está configurado. Puedes desmarcar el envío de datos y contactar por WhatsApp.'
          : 'No se pudo preparar el enlace temporal. Inténtalo de nuevo o contacta sin adjuntar los datos.';
        throw new Error(detail);
      }
      const result = await response.json() as { url?: unknown };
      if (typeof result.url !== 'string' || !result.url.startsWith(apiOrigin + '/api/simulations/')) {
        throw new Error('El servidor devolvió un enlace no válido. No se abrió WhatsApp.');
      }
      const messageWithLink = [
        whatsappMessage,
        result.url,
        'El enlace caduca automáticamente en 24 horas.',
      ].join('\n\n');
      window.location.assign(whatsappHref(contact.phone, messageWithLink));
    } catch (error) {
      setShareError(error instanceof Error ? error.message : 'No se pudo crear el enlace temporal.');
    } finally {
      setSharing(false);
    }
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
          <img src="/app/images/chavez-mark.webp" width={256} height={112} alt="Chávez Electrical" />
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
            <small>Genera un enlace privado y temporal para consultar la configuración completa de la vivienda, los equipos, el kit y los parámetros de simulación. Caduca en 24 horas. Puedes desmarcarlo.</small>
          </span>
        </label>
        <p className="field__hint">
          Al continuar se guardará una copia temporal para crear el enlace. Solo quien tenga ese enlace podrá consultar los datos durante 24 horas; no se envían a WhatsApp como archivo adjunto.
        </p>
        {shareError && <Note level="warning" title="No se pudo compartir la simulación">{shareError}</Note>}

        <div className="installer-card__actions">
          <Button
            icon="whatsapp"
            disabled={!configured || sharing}
            onClick={() => { void openWhatsApp(); }}
          >
            {sharing ? 'Preparando enlace…' : 'Escribir por WhatsApp'}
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
