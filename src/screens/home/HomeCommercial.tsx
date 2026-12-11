import { PUBLIC_INSTALLER_CONTACT, phoneConfigured, telHref, whatsappHref } from '../../domain/config/installerContact';
import { Button } from '../../ui/components';
import { Icon } from '../../ui/icons';

const resources = [
  {
    title: 'Catálogo de equipos', description: 'Consulta equipos solares, características técnicas y precios publicados.',
    action: 'Explorar catálogo', path: '/equipos', tone: 'solar',
    topics: [{ icon: 'sun', label: 'Paneles' }, { icon: 'battery', label: 'Baterías' }, { icon: 'inverter', label: 'Inversores' }],
  },
  {
    title: 'Aprende', description: 'Entiende vatios, kWh, baterías, inversores y autonomía con ejemplos.',
    action: 'Aprender lo básico', path: '/aprender', tone: 'cyan',
    topics: [{ icon: 'bolt', label: 'Potencia' }, { icon: 'plug', label: 'Consumo' }, { icon: 'clock', label: 'Autonomía' }],
  },
] as const;

export function HomeCommercial({ navigate }: { navigate: (path: string) => void }) {
  const contact = PUBLIC_INSTALLER_CONTACT;
  return (
    <section className="home-commercial" aria-labelledby="home-commercial-title">
      <h2 id="home-commercial-title">Equipos y servicios</h2>
      <div className="home-resources">
        {resources.map(({ title, description, action, path, tone, topics }) => (
          <article className={`home-resource home-resource--${tone}`} key={path}>
            <ul className="home-resource__topics">
              {topics.map(({ icon, label }) => (
                <li key={label}><Icon name={icon} size={24} /><span>{label}</span></li>
              ))}
            </ul>
            <h3>{title}</h3>
            <p>{description}</p>
            <Button variant="quiet" icon="chevron" trailing onClick={() => navigate(path)}>{action}</Button>
          </article>
        ))}
      </div>
      <section className="home-installer" aria-labelledby="home-installer-title">
        <img src={`${import.meta.env.BASE_URL}images/chavez-mark.webp`} width={256} height={112} alt="" loading="lazy" decoding="async" />
        <div className="home-installer__copy">
          <h3 id="home-installer-title">Instalación y asesoramiento</h3>
          <p>{contact.businessName} · {contact.zones}</p>
          <p>{contact.services}</p>
        </div>
        <div className="home-installer__actions">
          <Button variant="quiet" className="home-solar-action" icon="chevron" trailing onClick={() => navigate('/contacto')}>Contactar al instalador</Button>
          {phoneConfigured(contact.phone) && (
            <div className="home-installer__channels">
              <a href={telHref(contact.phone)}>{contact.phone}</a>
              <a href={whatsappHref(contact.phone)}>WhatsApp</a>
            </div>
          )}
        </div>
      </section>
    </section>
  );
}
