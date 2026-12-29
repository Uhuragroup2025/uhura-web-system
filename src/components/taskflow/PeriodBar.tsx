import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CapacityView } from './schedule/capacityPeriod';

/** Pestaña: en celular, 44 px de alto para tocarla bien. */
const tab = (on: boolean) =>
  `flex-1 sm:flex-none justify-center inline-flex items-center min-h-11 md:min-h-9 px-3 rounded-lg text-sm font-semibold whitespace-nowrap cursor-pointer ${on ? 'bg-white text-[#0f172a] shadow-xs' : 'text-[#475569] hover:text-[#0f172a]'}`;

/** Un grupo de opciones: una sola elegida. */
export function Tabs<K extends string>({ label, value, options, onChange }: { label: string; value: K; options: Array<{ key: K; label: string; hint?: string }>; onChange: (key: K) => void }) {
  return (
    <div className="flex items-center gap-1 bg-[#eef2f7] p-1 rounded-xl" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.key} type="button" aria-pressed={value === o.key} title={o.hint} onClick={() => onChange(o.key)} className={tab(value === o.key)}>{o.label}</button>
      ))}
    </div>
  );
}

const arrow = 'w-11 h-11 md:w-9 md:h-9 inline-flex items-center justify-center rounded-lg text-[#475569] hover:bg-[#f1f5f9] hover:text-[#0f172a] cursor-pointer disabled:opacity-30 disabled:cursor-default disabled:hover:bg-transparent';

/**
 * Qué periodo se está viendo y cómo cambiarlo, en una línea y encima de lo que cambia (§50.7).
 * Las flechas van antes del título para que no se muevan cuando el nombre es más largo.
 */
export const PeriodBar: React.FC<{
  view: CapacityView;
  title: string;
  dates?: string;
  offset: number;
  onOffset: (next: number) => void;
  onView: (view: CapacityView) => void;
  /** Lo que hace «Hoy», si no es solo cambiar la vista. */
  todayHint?: string;
  showToday?: boolean;
}> = ({ view, title, dates, offset, onOffset, onView, todayHint, showToday = true }) => {
  const unit = view === 'month' ? 'Mes' : 'Semana';
  return (
    <div data-tour="capacidad-controles" data-testid="period-bar" className="flex flex-col md:flex-row md:items-center justify-between gap-x-4 gap-y-3">
      <div className="flex items-center gap-2 min-w-0">
        {view !== 'today' && (
          <div className="flex shrink-0 -ml-2">
            <button type="button" className={arrow} disabled={offset === 0} onClick={() => onOffset(offset - 1)} aria-label={`${unit} anterior`} title={offset === 0 ? 'Lo pasado está en Tiempos' : `${unit} anterior`}><ChevronLeft className="w-5 h-5" aria-hidden="true" /></button>
            <button type="button" className={arrow} onClick={() => onOffset(offset + 1)} aria-label={`${unit} siguiente`} title={`${unit} siguiente`}><ChevronRight className="w-5 h-5" aria-hidden="true" /></button>
          </div>
        )}
        <h3 className="min-w-0 flex flex-wrap items-baseline gap-x-2 text-lg font-semibold leading-snug text-[#0f172a]" aria-live="polite">
          {title}
          {dates && <span className="text-sm font-medium text-[#475569]">{dates}</span>}
        </h3>
        {offset > 0 && (
          <button type="button" onClick={() => onOffset(0)} className="shrink-0 min-h-11 md:min-h-9 px-1 text-sm font-semibold text-[#501f92] hover:underline cursor-pointer">
            Volver<span className="max-sm:sr-only"> a {view === 'month' ? 'este mes' : 'esta semana'}</span>
          </button>
        )}
      </div>
      <Tabs
        label="De cuándo"
        value={view}
        onChange={onView}
        options={[...(showToday ? [{ key: 'today' as const, label: 'Hoy', hint: todayHint }] : []), { key: 'week' as const, label: 'Semana' }, { key: 'month' as const, label: 'Mes' }]}
      />
    </div>
  );
};
