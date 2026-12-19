import { useState } from 'react';
import { QUICK_PROFILES, type QuickProfileId } from '../domain/household/quickProfiles';
import { Button } from '../ui/components';
import { Icon } from '../ui/icons';
import { InfoTip } from '../ui/InfoTip';
import './needs.css';

export function NeedsWizard({ navigate, initialProfile }: { navigate: (path: string) => void; initialProfile?: string }) {
  const [selected, setSelected] = useState<QuickProfileId>(() =>
    initialProfile && ['essential', 'comfort', 'whole'].includes(initialProfile)
      ? initialProfile as QuickProfileId
      : 'essential',
  );

  return (
    <div className="needs-page">
      <header className="needs-page__intro">
        <div className="needs-page__title">
          <h1>¿Qué necesitas mantener funcionando durante los apagones?</h1>
          <InfoTip label="Más información">
            <p>Elige la opción que más se parece a tu hogar. Primero verás kits orientativos; después podrás comprobar uno con los equipos de tu casa.</p>
            <p>No necesitas conocer los watts ni los datos técnicos. Usamos consumos medios para la primera selección.</p>
          </InfoTip>
        </div>
      </header>

      <div className="needs-options" role="group" aria-label="Necesidades de energía">
        {QUICK_PROFILES.map((profile, index) => (
          <button
            type="button"
            key={profile.id}
            className={`needs-option ${selected === profile.id ? 'is-selected' : ''}`}
            aria-pressed={selected === profile.id}
            onClick={() => setSelected(profile.id)}
          >
            <span className="needs-option__icon" aria-hidden="true">
              <Icon name={index === 0 ? 'house' : index === 1 ? 'layers' : 'solar-panel'} size={25} />
            </span>
            <span className="needs-option__copy">
              <strong>{profile.title}</strong>
              <span>{profile.description}</span>
              <small>{profile.examples}</small>
            </span>
            <span className="needs-option__choice" aria-hidden="true">
              <Icon name={selected === profile.id ? 'check-circle' : 'info'} size={21} />
            </span>
          </button>
        ))}
      </div>

      <div className="needs-page__footer">
        <Button full onClick={() => navigate(`/recomendar?perfil=${selected}`)} icon="chevron" trailing>
          Ver kits recomendados
        </Button>
      </div>
    </div>
  );
}
