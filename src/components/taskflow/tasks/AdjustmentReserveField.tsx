import React, { useId } from 'react';
import { MIN_MAKE_HOURS } from './taskEngine';
import { formatWorkedTime } from '../../../utils/formatters';

/** Lo que impide guardar: sin horas para hacerla no hay qué poner en la agenda. */
export const reserveProblem = (total: number, reserve: number): string | null =>
  reserve > 0 && total - reserve < MIN_MAKE_HOURS ? 'Las horas de ajustes no pueden ser todas las de la tarea.' : null;

/**
 * «Apartar horas para ajustes» (§64.1): opcional y cerrado, porque la mayoría de tareas no lo necesita.
 * Las horas salen de las de la tarea: no suman a lo vendido.
 */
export const AdjustmentReserveField: React.FC<{
  total: number;
  /** Texto del campo; `null` = cerrado. */
  value: string | null;
  onChange: (value: string | null) => void;
}> = ({ total, value, onChange }) => {
  const id = useId();
  if (value === null) {
    return (
      <button type="button" onClick={() => onChange('')} className="mt-1 min-h-8 text-xs font-medium text-[#501f92] hover:underline cursor-pointer">
        Apartar horas para ajustes
      </button>
    );
  }
  const reserve = parseFloat(value.replace(',', '.')) || 0;
  const problem = reserveProblem(total, reserve);
  return (
    <div className="mt-2 space-y-1">
      <div className="flex items-center gap-2 text-xs text-[#334155]">
        <label htmlFor={id}>De esas, para ajustes</label>
        <input
          id={id}
          autoFocus={value === ''}
          type="number"
          min="0"
          step="0.5"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(problem)}
          aria-describedby={`${id}-help`}
          className={`w-16 h-9 px-2 rounded-lg border bg-white font-semibold text-[#0f172a] focus:outline-none focus:border-[#501f92] ${problem ? 'border-[#ef4444]' : 'border-[#cbd5e1]'}`}
        />
        <span>h</span>
        <button type="button" onClick={() => onChange(null)} className="ml-auto min-h-8 font-medium text-[#501f92] hover:underline cursor-pointer">Quitar</button>
      </div>
      <p id={`${id}-help`} role={problem ? 'alert' : undefined} className={`text-xs leading-snug ${problem ? 'text-[#b91c1c]' : 'text-[#475569]'}`}>
        {problem || (reserve > 0
          ? `${formatWorkedTime(total - reserve)} para hacerla. El resto (${formatWorkedTime(reserve)}) entra a la agenda solo si piden un ajuste.`
          : 'Entran a la agenda solo si piden un ajuste.')}
      </p>
    </div>
  );
};
