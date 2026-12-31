import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { formatDate } from '../../../utils/formatters';
import type { ProjectDependency } from '../types';
import { businessDaysAfter, type ScheduleShift } from '../schedule/scheduleShift';
import { todayLocalIso } from '../schedule/scheduleEngine';
import { followUpsOf } from './clientInputs';

const Dialog: React.FC<{ title: React.ReactNode; onClose: () => void; testId: string; children: React.ReactNode }> = ({ title, onClose, testId, children }) => {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!box.current?.contains(document.activeElement)) box.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close.current(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  return (
    <div className="fixed inset-0 z-[90] bg-[#0f172a]/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby={`${testId}-title`}>
      <div ref={box} tabIndex={-1} data-testid={testId} className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto shadow-2xl p-5 sm:p-6 space-y-4 focus:outline-none">
        <div className="flex items-start justify-between gap-3">
          <h3 id={`${testId}-title`} className="text-lg font-semibold text-[#0f172a]">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="-mt-2 -mr-2 w-11 h-11 shrink-0 rounded-xl flex items-center justify-center text-[#475569] hover:bg-[#f1f5f9] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

/** Las notas de un insumo, con quién y cuándo. */
export const FollowUpList: React.FC<{ dep: ProjectDependency; max?: number }> = ({ dep, max = 2 }) => {
  const [all, setAll] = useState(false);
  const notes = followUpsOf(dep);
  if (notes.length === 0) return null;
  const shown = all ? notes : notes.slice(0, max);
  return (
    <div data-testid="input-notes" className="space-y-1.5 text-sm text-[#475569]">
      <ul className="space-y-1.5 border-l-2 border-[#e2e8f0] pl-3">
        {shown.map((n) => (
          <li key={n.id}>
            <span className="text-[#0f172a]">{n.note}</span>
            <span className="block text-[#64748b]">{[n.byName, n.at && formatDate(n.at)].filter(Boolean).join(' · ')}</span>
          </li>
        ))}
      </ul>
      {notes.length > max && (
        <button type="button" onClick={() => setAll(!all)} className="text-[#501f92] hover:underline cursor-pointer min-h-9">
          {all ? 'Ver menos' : `Ver ${notes.length - max} ${notes.length - max === 1 ? 'nota anterior' : 'notas anteriores'}`}
        </button>
      )}
    </div>
  );
};

/** «Agregar nota»: qué se habló con el cliente. Se suma a las anteriores. */
export const FollowUpDialog: React.FC<{ dep: ProjectDependency; onSave: (note: string) => void; onClose: () => void }> = ({ dep, onSave, onClose }) => {
  const [note, setNote] = useState('');
  return (
    <Dialog title={`Seguimiento de «${dep.title}»`} onClose={onClose} testId="follow-up">
      <FollowUpList dep={dep} max={3} />
      <label className="block text-sm text-[#475569]">
        ¿Qué pasó con el cliente?
        <textarea
          autoFocus
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ej.: le escribí por WhatsApp y lo envía mañana"
          className="mt-1 w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-white text-[#0f172a] placeholder:text-[#64748b] focus:outline-none focus:border-[#501f92]"
        />
      </label>
      <p className="text-sm text-[#475569]">Queda en este insumo, con tu nombre y la fecha. La ven quienes están en el proyecto.</p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="h-11 px-4 rounded-xl text-sm font-medium text-[#475569] hover:bg-[#f1f5f9] cursor-pointer">Cancelar</button>
        <button type="button" disabled={!note.trim()} onClick={() => onSave(note)} className="h-11 px-5 rounded-xl bg-[#501f92] hover:bg-[#3d1572] disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-medium cursor-pointer">Guardar nota</button>
      </div>
    </Dialog>
  );
};

/**
 * El insumo llegó tarde y la entrega puede correrse. Una sola pregunta con dos respuestas; el detalle de fechas
 * (ScheduleShiftModal) se abre solo si se pide.
 */
export const LateInputDialog: React.FC<{
  title: string;
  daysLate: number;
  shift: ScheduleShift;
  onMove: () => void;
  onKeep: () => void;
  onSeeDates: () => void;
}> = ({ title, daysLate, shift, onMove, onKeep, onSeeDates }) => {
  const later = businessDaysAfter(shift.deliveryFrom, shift.deliveryTo);
  const past = shift.deliveryFrom < todayLocalIso();
  const n = shift.tasks.length;
  const option = 'w-full text-left rounded-xl border px-4 py-3 cursor-pointer';
  return (
    <Dialog title="¿Movemos la entrega del proyecto?" onClose={onKeep} testId="late-received">
      <p className="flex items-start gap-2 text-sm text-[#334155]">
        <CheckCircle2 className="w-5 h-5 shrink-0 text-[#047857]" aria-hidden="true" />
        <span>«{title}» ya quedó como recibido. Llegó {daysLate} {daysLate === 1 ? 'día hábil' : 'días hábiles'} tarde.</span>
      </p>
      <div className="space-y-2">
        <button type="button" onClick={onMove} className={`${option} border-[#501f92] bg-[#f5f3ff] hover:bg-[#ede9fe]`}>
          <span className="block text-sm font-semibold text-[#501f92]">Sí, pasarla al {formatDate(shift.deliveryTo)}</span>
          <span className="block text-sm text-[#475569]">
            {later} {later === 1 ? 'día hábil' : 'días hábiles'} más{n > 0 ? `. También ${n === 1 ? 'se mueve 1 tarea pendiente' : `se mueven ${n} tareas pendientes`}` : ''}.
          </span>
        </button>
        <button type="button" onClick={onKeep} className={`${option} border-[#cbd5e1] bg-white hover:bg-[#f8fafc]`}>
          <span className="block text-sm font-semibold text-[#0f172a]">No, dejarla el {formatDate(shift.deliveryFrom)}</span>
          <span className="block text-sm text-[#475569]">{past ? 'Esa fecha ya pasó: el proyecto seguirá en atención.' : 'Ninguna fecha cambia y el equipo tiene menos tiempo.'}</span>
        </button>
      </div>
      <button type="button" onClick={onSeeDates} className="min-h-11 text-sm font-medium text-[#501f92] hover:underline cursor-pointer">Ver qué fechas cambian, o elegir otra</button>
    </Dialog>
  );
};
