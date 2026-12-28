/**
 * «Se habilita cuando termine…» (27 Nov 2026). Mismo campo en «Nueva tarea» de Tareas y en «+ Tarea» del
 * proyecto. Se pueden elegir varias tareas abiertas del mismo proyecto. Siempre empieza como un enlace, en fee
 * y en proyecto único, y se puede quitar (23 Dic 2026, §41.4). Reglas en `taskDependencies.ts`.
 */
import React, { useState } from 'react';
import { Link2, X } from 'lucide-react';
import type { TaskItem } from '../types';
import { InfoTip } from '../ui/InfoTip';

interface DependsOnPickerProps {
  /** Tareas abiertas del mismo proyecto que se pueden esperar. */
  options: TaskItem[];
  value: string[];
  onChange: (ids: string[]) => void;
  idPrefix?: string;
}

const label = (t: TaskItem) =>
  `${t.title}${t.assignee?.name && t.assignee.name !== '-' ? ` · ${t.assignee.name.split(' ')[0]}` : ''}`;

export const DependsOnPicker: React.FC<DependsOnPickerProps> = ({ options, value, onChange, idPrefix = 'dep' }) => {
  const [open, setOpen] = useState(false);
  if (options.length === 0 && value.length === 0) return null;
  const shown = open || value.length > 0;
  if (!shown) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-[11px] font-bold text-[#501f92] hover:underline cursor-pointer inline-flex items-center gap-1"
      >
        <Link2 className="w-3.5 h-3.5" /> Se habilita cuando termine otra tarea
      </button>
    );
  }
  const selected = value.map((id) => options.find((t) => t.id === id)).filter((t): t is TaskItem => Boolean(t));
  const rest = options.filter((t) => !value.includes(t.id));
  return (
    <div className="text-xs">
      <div className="flex items-center gap-1 mb-1">
        <label htmlFor={`${idPrefix}-add`} className="font-bold text-[#0f172a]">
          Se habilita cuando termine… <span className="font-normal text-[#64748b]">(opcional)</span>
        </label>
        <InfoTip label="Se habilita cuando termine…" hover>
          Úsalo cuando esta tarea no pueda empezar hasta que terminen otras del mismo proyecto. Por ejemplo, «Prender pauta» espera a la landing y a los creativos de pauta. Cuando todas quedan terminadas, a quien la hace le llega «Ya puedes empezar». Mientras tanto queda «En espera» y la agenda no la pone antes.
        </InfoTip>
        <button
          type="button"
          onClick={() => { onChange([]); setOpen(false); }}
          className="ml-auto text-[11px] font-bold text-[#64748b] hover:text-[#0f172a] hover:underline cursor-pointer"
        >
          Quitar
        </button>
      </div>
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-1.5">
          {selected.map((t) => (
            <span key={t.id} className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full bg-[#f5f3ff] border border-[#e9d5ff] text-[#501f92] font-semibold text-[11px]">
              <Link2 className="w-3 h-3" />
              {label(t)}
              <button
                type="button"
                onClick={() => onChange(value.filter((id) => id !== t.id))}
                className="p-0.5 rounded-full hover:bg-[#ede9fe] cursor-pointer"
                aria-label={`Quitar ${t.title}`}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      {rest.length > 0 && (
        <select
          id={`${idPrefix}-add`}
          value=""
          onChange={(e) => { if (e.target.value) onChange([...value, e.target.value]); }}
          className="w-full bg-[#f8fafc] border border-[#cbd5e1] px-3 py-2 rounded-xl text-xs text-[#0f172a] focus:outline-none focus:border-[#8a4dff] cursor-pointer"
        >
          <option value="">{selected.length ? '+ Agregar otra tarea…' : 'Elige la tarea que debe terminar antes…'}</option>
          {rest.map((t) => (
            <option key={t.id} value={t.id}>
              {t.frente ? `${t.frente} · ` : ''}{label(t)}
            </option>
          ))}
        </select>
      )}
    </div>
  );
};
