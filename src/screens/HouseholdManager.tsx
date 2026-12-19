import { useState } from 'react';
import { copyName, MAX_NAME_LENGTH } from '../domain/core/names';
import { useApp } from '../app/AppContext';
import { Button, Note, plural } from '../ui/components';
import { Icon } from '../ui/icons';
import { uid } from '../domain/persistence/storage';

/** Gestión de viviendas accesible desde el menú lateral, fuera del scroll de Inicio. */
export function HouseholdManager() {
  const { state, patch } = useApp();
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const households = state.households;

  const duplicateHousehold = (id: string) => {
    const source = households.find((item) => item.id === id);
    if (!source) return;
    const idMap = new Map<string, string>();
    const appliances = source.appliances.map((item) => {
      const nextId = uid('app');
      idMap.set(item.id, nextId);
      return { ...item, id: nextId };
    });
    const created = {
      ...source,
      id: uid('hogar'),
      name: copyName(source.name),
      appliances,
      night: { essentialIds: source.night.essentialIds.map((itemId) => idMap.get(itemId)).filter((itemId): itemId is string => Boolean(itemId)) },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    patch((current) => ({ households: [...current.households, created], activeHouseholdId: created.id, activeInstallationId: null }));
  };

  const deleteHousehold = (id: string) => {
    patch((current) => ({
      households: current.households.filter((item) => item.id !== id),
      installations: current.installations.filter((item) => item.householdProfileId !== id),
      simulations: current.simulations.filter((item) => item.householdProfileId !== id),
      activeHouseholdId: current.households.find((item) => item.id !== id)?.id ?? '',
      activeInstallationId: null,
    }));
    setConfirmDelete(null);
  };

  const renameHousehold = (id: string, name: string) => {
    patch((current) => ({ households: current.households.map((item) => item.id === id ? { ...item, name, updatedAt: new Date().toISOString() } : item) }));
    setRenaming(null);
    setNameDraft('');
  };

  return (
    <section className="drawer-households" aria-label="Administrar viviendas">
      <div className="drawer-households__heading">
        <Icon name="house" size={19} />
        <strong>Administrar viviendas guardadas ({households.length})</strong>
      </div>
      {households.length === 0 ? (
        <p className="drawer-households__empty">Todavía no tienes viviendas guardadas.</p>
      ) : (
        <>
          <p className="drawer-households__hint">Reutiliza, duplica o cambia el nombre de tus viviendas guardadas.</p>
          {households.map((household) => {
            const installations = state.installations.filter((item) => item.householdProfileId === household.id);
            const simulations = state.simulations.filter((item) => item.householdProfileId === household.id);
            return (
              <div key={household.id} className="drawer-households__row">
                {renaming === household.id ? (
                  <div className="rename-row">
                    <input className="text-field" maxLength={MAX_NAME_LENGTH} value={nameDraft} onChange={(event) => setNameDraft(event.target.value)} aria-label="Nuevo nombre de la vivienda" />
                    <Button icon="check" onClick={() => renameHousehold(household.id, nameDraft.trim() || household.name)}>Guardar</Button>
                  </div>
                ) : <strong>{household.name}</strong>}
                {confirmDelete === household.id ? (
                  <Note level="warning" title={`¿Eliminar «${household.name}»?`}>
                    Se eliminarán sus {installations.length} {plural(installations.length, 'instalación', 'instalaciones')} y {simulations.length} resultados guardados.
                    <div className="chip-grid">
                      <Button variant="danger" icon="trash" onClick={() => deleteHousehold(household.id)}>Sí, eliminar</Button>
                      <Button variant="quiet" onClick={() => setConfirmDelete(null)}>Cancelar</Button>
                    </div>
                  </Note>
                ) : (
                  <div className="link-row">
                    <button type="button" className="linkish" onClick={() => duplicateHousehold(household.id)}>Duplicar</button>
                    <button type="button" className="linkish" onClick={() => { setRenaming(household.id); setNameDraft(household.name); }}>Renombrar</button>
                    <button type="button" className="linkish linkish--danger" onClick={() => setConfirmDelete(household.id)}>Eliminar</button>
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
