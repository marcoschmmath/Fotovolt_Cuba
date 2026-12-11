import { ScreenHeading } from '../ui/ScreenHeading';
import { PUBLIC_INSTALLER_CONTACT, phoneConfigured, telHref, whatsappHref } from '../domain/config/installerContact';
import { Button, Note, Toast, useClipboard } from '../ui/components';

/** Página pública de contacto: los datos se editan en installerContact.ts
 * y se despliegan con una nueva versión de la aplicación.
 */
export function Contact() {
  const clipboard = useClipboard();
  const contact = PUBLIC_INSTALLER_CONTACT;
  const configured = phoneConfigured(contact.phone);
  const whatsappMessage = 'Hola, quisiera información sobre una instalación fotovoltaica para mi vivienda.';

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

      <p className="field__hint">No necesitas crear una cuenta. Para WhatsApp y llamadas hace falta conexión o cobertura.</p>
      <Toast message={clipboard.message} tone={clipboard.error ? 'error' : 'info'} />
    </div>
  );
}
