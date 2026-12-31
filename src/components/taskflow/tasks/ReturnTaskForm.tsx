import React, { useState } from 'react';
import type { ReworkOrigin, TaskItem } from '../types';
import { formatWorkedTime } from '../../../utils/formatters';
import { reserveLeft } from './taskEngine';
import { isQuotedRound, nextClientRound } from './rework';

export interface ReturnTaskData { origin: ReworkOrigin; reason: string; hours: number }

interface Props {
  task: TaskItem;
  /** Proyecto interno: no hay cliente que pida cambios. */
  isInternal?: boolean;
  /** Rondas del cliente incluidas en el contrato. */
  includedRounds?: number;
  /** Fee mensual: sin rondas, el ajuste sale de la bolsa del mes. */
  isFee?: boolean;
  /** Ya viene elegido quién pide el cambio («El cliente pidió cambios», §70). */
  initialOrigin?: ReworkOrigin;
  onCancel: () => void;
  onSubmit: (data: ReturnTaskData) => void;
  /** Tarea ya completada que se cerró por error: se reabre sin contar retrabajo. */
  onJustReopen?: () => void;
}

const toNumber = (text: string) => parseFloat(text.replace(',', '.')) || 0;

const Choice: React.FC<{ label: string; options: { value: string; text: string }[]; value: string | null; onChange: (v: string) => void; columns?: boolean }> = ({ label, options, value, onChange, columns }) => (
  <div role="group" aria-label={label}>
    <p className="text-xs font-semibold text-[#334155] mb-1">{label}</p>
    <div className={columns ? 'grid grid-cols-2 gap-1.5' : 'space-y-1.5'}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`w-full min-h-9 py-1.5 px-2.5 rounded-lg text-xs font-semibold cursor-pointer ${columns ? 'text-center' : 'text-left'} ${value === o.value ? 'bg-[#f5f3ff] text-[#501f92] ring-1 ring-inset ring-[#501f92]' : 'bg-white text-[#475569] ring-1 ring-inset ring-[#e2e8f0] hover:bg-[#f8fafc]'}`}
        >
          {o.text}
        </button>
      ))}
    </div>
  </div>
);

/** «Devolver»: la única entrada a «Ajustes» (§65). */
export const ReturnTaskForm: React.FC<Props> = ({ task, isInternal, isFee, includedRounds = 2, initialOrigin, onCancel, onSubmit, onJustReopen }) => {
  const reserve = Math.floor(reserveLeft(task) * 4) / 4;
  const [origin, setOrigin] = useState<ReworkOrigin | null>(isInternal ? 'internal' : initialOrigin || null);
  const [reason, setReason] = useState('');
  const [hours, setHours] = useState(String(reserve >= 0.25 ? reserve : 1));
  const [problem, setProblem] = useState('');
  const clear = () => setProblem('');

  const submit = () => {
    if (!origin) return setProblem('Elige quién pide el cambio.');
    if (reason.trim().length < 5) return setProblem('Escribe qué hay que ajustar.');
    if (!(toNumber(hours) > 0)) return setProblem('Escribe las horas del ajuste.');
    onSubmit({ origin, reason: reason.trim(), hours: toNumber(hours) });
  };

  const round = nextClientRound(task.reworks);
  const consequence = !origin ? null
    : origin === 'internal' ? (isInternal || isFee ? null : 'No gasta rondas del cliente.')
    : isFee ? 'Sale de la bolsa de horas del mes.'
    : `Será la ronda ${round} del cliente en esta tarea.${isQuotedRound(round, includedRounds) ? ' ECO le avisa a Comercial para cotizarla.' : ''}`;

  return (
    <div role="dialog" aria-label="Devolver la tarea" data-testid="return-task" className="absolute right-0 top-full mt-2 z-40 w-80 max-w-[calc(100vw-2rem)] max-h-[65vh] overflow-y-auto rounded-2xl border border-[#e2e8f0] bg-white p-4 shadow-xl space-y-3 text-left">
      {!isInternal && (
        <Choice
          label="¿Quién pide el cambio?"
          columns
          options={[{ value: 'internal', text: 'Interno' }, { value: 'client', text: 'Cliente' }]}
          value={origin}
          onChange={(v) => { setOrigin(v as ReworkOrigin); clear(); }}
        />
      )}
      <div>
        <label htmlFor="return-reason" className="block text-xs font-semibold text-[#334155] mb-1">¿Qué hay que ajustar?</label>
        <textarea
          id="return-reason"
          rows={3}
          value={reason}
          onChange={(e) => { setReason(e.target.value); clear(); }}
          placeholder="Ej.: el botón de compra debe ir arriba en celular"
          className="w-full rounded-lg border border-[#cbd5e1] px-2.5 py-1.5 text-xs text-[#0f172a] placeholder:text-[#64748b] focus:outline-none focus:border-[#501f92] resize-none"
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="return-hours" className="text-xs font-semibold text-[#334155]">
          Horas para el ajuste
          {reserve >= 0.25 && <span className="block font-normal text-[#475569]">{formatWorkedTime(reserve)} apartadas</span>}
        </label>
        <input id="return-hours" type="number" min="0.25" step="0.25" inputMode="decimal" value={hours} onChange={(e) => { setHours(e.target.value); clear(); }} className="w-20 h-9 px-2 rounded-lg border border-[#cbd5e1] bg-white text-xs text-[#0f172a] focus:outline-none focus:border-[#501f92]" />
      </div>
      {consequence && <p className="text-xs text-[#475569] leading-snug">{consequence}</p>}
      {problem && <p role="alert" className="text-xs text-[#b91c1c]">{problem}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="min-h-9 px-3 rounded-lg text-xs font-semibold text-[#475569] hover:bg-[#f1f5f9] cursor-pointer">Cancelar</button>
        <button type="button" onClick={submit} className="min-h-9 px-3 rounded-lg bg-[#501f92] hover:bg-[#381566] text-white text-xs font-semibold cursor-pointer">Devolver</button>
      </div>
      {onJustReopen && (
        <button type="button" onClick={onJustReopen} className="w-full min-h-9 pt-2 border-t border-[#f1f5f9] text-xs font-semibold text-[#501f92] hover:underline cursor-pointer">
          Se completó por error: solo reabrirla
        </button>
      )}
    </div>
  );
};
