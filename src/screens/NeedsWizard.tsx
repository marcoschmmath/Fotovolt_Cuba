import { useState } from 'react';
import { QUICK_PROFILES, type QuickProfileId } from '../domain/household/quickProfiles';
import { Button } from '../ui/components';
import { Icon } from '../ui/icons';
import { InfoTip } from '../ui/InfoTip';
import { useApp } from '../app/AppContext';
import { ProvinceSelector } from '../ui/ProvinceSelector';
import './needs.css';

export function NeedsWizard({ navigate, initialProfile }: { navigate: (path: string) => void; initialProfile?: string }) {
  const { state, patch } = useApp();
  const [selected, setSelected] = useState<QuickProfileId>(() =>
    initialProfile && ['essential', 'comfort', 'whole'].includes(initialProfile)
      ? initialProfile as QuickProfileId
      : 'essential',
  );

  return (
    <div className="needs-page">
      <header className="needs-page__intro">
        <h1>¿En qué provincia necesitas conseguir los equipos?</h1>
        <p>Primero selecciona tu provincia. Así las recomendaciones podrán combinar equipos de vendedores de una misma zona.</p>
      </header>

      <section className="needs-page__province" aria-label="Provincia de compra">
        <ProvinceSelector
          id="needs-province"
          value={state.province}
          onChange={(province) => patch({ province })}
          label="Provincia o territorio"
        />
      </section>

      {state.province ? (
        <>
          <div className="needs-page__title">
            <h2>¿Qué necesitas mantener funcionando durante los apagones?</h2>
            <InfoTip label="Más información">
              <p>Elige la opción que más se parece a tu hogar. Primero verás kits orientativos; después podrás comprobar uno con los equipos de tu casa.</p>
              <p>No necesitas conocer los watts ni los datos técnicos. Usamos consumos medios para la primera selección.</p>
            </InfoTip>
          </div>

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
              {selected === profile.id && <Icon name="check-circle" size={21} />}
            </span>
          </button>
        ))}
          </div>
        </>
      ) : (
        <p className="needs-page__province-hint" role="status">Selecciona una provincia para continuar con los niveles de consumo.</p>
      )}

      <div className="needs-page__footer">
        <Button full disabled={!state.province} onClick={() => navigate(`/recomendar?perfil=${selected}`)} icon="chevron" trailing>
          Ver kits recomendados
        </Button>
        <button
          type="button"
          className="linkish"
          disabled={!state.province}
          onClick={() => navigate(`/hogar?perfil=${selected}`)}
        >
          Personalizar los equipos (por ejemplo, solo la nevera)
        </button>
      </div>
    </div>
  );
}
