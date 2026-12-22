import type { ChangeEvent } from 'react';
import { CUBAN_PROVINCES, isCubanProvince, type CubanProvince } from '../domain/geography/provinces';
import './province-selector.css';

export function ProvinceSelector({
  value,
  onChange,
  id,
  label = 'Provincia',
  compact = false,
}: {
  value: CubanProvince | null;
  onChange: (province: CubanProvince | null) => void;
  id: string;
  label?: string;
  compact?: boolean;
}) {
  const handleChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const next = event.target.value;
    onChange(isCubanProvince(next) ? next : null);
  };

  return (
    <label className={`province-selector${compact ? ' province-selector--compact' : ''}`} htmlFor={id}>
      <span className="province-selector__label">{label}</span>
      <select id={id} value={value ?? ''} onChange={handleChange} required>
        <option value="">Selecciona tu provincia</option>
        {CUBAN_PROVINCES.map((province) => (
          <option key={province.id} value={province.id}>{province.name}</option>
        ))}
      </select>
    </label>
  );
}
