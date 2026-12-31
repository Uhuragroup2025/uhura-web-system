import React, { useEffect, useRef, useState } from 'react';
import { Calendar, X } from 'lucide-react';
import { formatDate, formatDayMonth } from '../../../utils/formatters';
import { toBusinessDay } from '../schedule/scheduleEngine';
import { businessDaysAfter, type ChosenEnds, type DateMove, type ScheduleShift } from '../schedule/scheduleShift';

/** Una fecha que se puede cambiar: se lee como texto y al tocarla abre el calendario. */
const DateField: React.FC<{ label: string; value: string; min: string; big?: boolean; onPick: (iso: string) => void }> = ({ label, value, min, big, onPick }) => (
  <span
    className={`relative inline-flex items-center gap-2 rounded-lg border border-[#cbd5e1] bg-white text-[#0f172a] whitespace-nowrap hover:border-[#501f92] focus-within:border-[#501f92] focus-within:ring-2 focus-within:ring-[#501f92]/25 ${
      big ? 'h-11 px-3 text-base font-semibold' : 'h-9 px-2.5 text-sm font-medium'
    }`}
  >
    {big ? formatDate(value) : formatDayMonth(value)}
    <Calendar className="w-4 h-4 text-[#64748b]" aria-hidden="true" />
    <input
      type="date"
      aria-label={label}
      value={value}
      min={min}
      onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* el navegador abre su propio calendario */ } }}
      onChange={(e) => { if (e.target.value >= '2020') onPick(e.target.value); }}
      className="absolute inset-0 w-full h-full !opacity-0 cursor-pointer"
    />
  </span>
);

/**
 * Recalcular el cronograma (§52): qué se mueve y a qué fecha, antes de confirmar. Es la misma ventana para el insumo
 * que falta, el que llegó tarde y el cambio a mano (que además pide el motivo, en `children`).
 * Arriba, la nueva entrega. Debajo, cada entregable con sus tareas. Las fechas con recuadro se pueden cambiar.
 */
export const ScheduleShiftModal: React.FC<{
  title: string;
  description?: React.ReactNode;
  shift: ScheduleShift | null;
  /** Fechas elegidas a mano. Con `onChangeEnds`, la entrega se puede cambiar. */
  ends?: ChosenEnds;
  onChangeEnds?: (ends: ChosenEnds) => void;
  /** La fecha más próxima que se puede elegir: la que calculó ECO. */
  minEnds?: ChosenEnds;
  /** También se puede cambiar la fecha de cada entregable (el proyecto tiene pasos). */
  editPhases?: boolean;
  /** Falso en un fee: no hay una entrega del proyecto que mover. */
  showDelivery?: boolean;
  children?: React.ReactNode;
  hint?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  /** El botón secundario: cancelar, o «Mantener fechas». */
  onCancel: () => void;
  /** Cerrar sin decidir (X y Escape). Por defecto, lo mismo que cancelar. */
  onClose?: () => void;
}> = ({ title, description, shift, ends = {}, onChangeEnds, minEnds = {}, editPhases, showDelivery = true, children, hint, confirmLabel, cancelLabel, onConfirm, onCancel, onClose }) => {
  const close = onClose || onCancel;
  const closeRef = useRef(close);
  closeRef.current = close;
  const boxRef = useRef<HTMLDivElement>(null);
  const [asked, setAsked] = useState<{ key: string; value: string } | null>(null);
  useEffect(() => {
    boxRef.current?.focus();
    // Escape cierra solo esta ventana, no la tarea que está detrás
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeRef.current(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const pick = (key: string, value: string) => {
    const min = minEnds[key];
    const next = { ...ends };
    if (min && value <= min) delete next[key]; else next[key] = value;
    setAsked({ key, value });
    onChangeEnds?.(next);
  };

  // Se pidió una fecha en la que no cabe el trabajo: queda la más próxima posible y se dice cuál es
  const got = asked && shift ? (asked.key === 'delivery' ? shift.deliveryTo : shift.milestones.find((m) => m.phaseId === asked.key && m.kind !== 'approval')?.to) : undefined;
  const tooSoon = asked && got && toBusinessDay(asked.value) < got ? got : null;

  const later = shift ? businessDaysAfter(shift.deliveryFrom, shift.deliveryTo) : 0;
  const lastPhase = shift?.phases[shift.phases.length - 1]?.id;
  const byDate = (a: DateMove, b: DateMove) => a.to.localeCompare(b.to);
  const groups = shift
    ? [...shift.phases, { id: '', name: 'Otras tareas' }].map((p) => ({
        ...p,
        end: shift.milestones.find((m) => m.phaseId === p.id && m.kind !== 'approval'),
        rows: [...shift.milestones.filter((m) => m.phaseId === p.id && m.kind === 'approval'), ...(shift.moved?.phaseId === p.id ? [shift.moved] : []), ...shift.tasks.filter((t) => t.phaseId === p.id)].sort(byDate)
      })).filter((g) => g.end || g.rows.length > 0)
    : [];

  // La última columna es ancha solo si trae el calendario para cambiar la fecha
  const GRID = `grid ${editPhases && onChangeEnds ? 'grid-cols-[minmax(0,1fr)_3.5rem_6.25rem]' : 'grid-cols-[minmax(0,1fr)_3.5rem_3.5rem]'} items-center gap-x-3`;
  const delivery = shift && showDelivery && (
      <div data-testid="shift-delivery" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <p className="text-sm font-medium text-[#0f172a]">{shift.deliveryFrom === shift.deliveryTo ? 'Entrega del proyecto' : 'Nueva entrega del proyecto'}</p>
          <p className="text-sm text-[#475569]">
            {later > 0 ? `Antes ${formatDate(shift.deliveryFrom)} · ${later} ${later === 1 ? 'día hábil' : 'días hábiles'} más` : shift.deliveryFrom === shift.deliveryTo ? 'No cambia' : `Antes ${formatDate(shift.deliveryFrom)}`}
          </p>
        </div>
        {onChangeEnds
          ? <DateField big label="Nueva entrega del proyecto" value={shift.deliveryTo} min={minEnds.delivery || shift.deliveryFrom} onPick={(v) => pick('delivery', v)} />
          : <span className="text-base font-semibold text-[#0f172a]">{formatDate(shift.deliveryTo)}</span>}
        {tooSoon && <p role="alert" className="w-full text-sm text-[#b45309]">Lo más pronto es el {formatDate(tooSoon)}: antes no cabe lo que falta.</p>}
        {!tooSoon && Object.keys(ends).length > 0 && Object.keys(minEnds).length > 0 && (
          <button type="button" onClick={() => { setAsked(null); onChangeEnds?.({}); }} className="text-sm text-[#501f92] underline underline-offset-2 cursor-pointer">Volver a las fechas que calculó ECO</button>
        )}
      </div>
  );

  return (
    <div className="fixed inset-0 z-[90] bg-[#0f172a]/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="schedule-shift-title">
      <div ref={boxRef} tabIndex={-1} data-testid="schedule-shift" className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] flex flex-col shadow-2xl focus:outline-none">
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 pt-5">
          <div>
            <h3 id="schedule-shift-title" className="font-semibold text-lg text-[#0f172a]">{title}</h3>
            {description && <p className="text-sm text-[#475569] mt-1">{description}</p>}
          </div>
          <button type="button" onClick={close} aria-label="Cerrar" className="-mt-1.5 -mr-2 w-11 h-11 shrink-0 rounded-xl flex items-center justify-center text-[#475569] hover:bg-[#f1f5f9] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 sm:px-6 py-5 space-y-6 overflow-y-auto">
          {!shift?.moved && delivery}

          {children}

          {groups.length > 0 && (
            <div>
              <div className={`${GRID} pb-2 text-sm text-[#64748b]`}>
                <span>Qué se mueve</span>
                <span className="text-right">Antes</span>
                <span className="text-right">Nueva</span>
              </div>
              <div className="border-t border-[#e2e8f0] divide-y divide-[#e2e8f0]">
                {groups.map((g) => (
                  <section key={g.id || 'otras'} className="py-3">
                    <div className={`${GRID} text-sm`} data-move={g.end?.id}>
                      <h4 className="font-medium text-[#0f172a]">{g.name}</h4>
                      <span className="text-right text-[#64748b] whitespace-nowrap">{g.end && formatDayMonth(g.end.from)}</span>
                      <span className="text-right">
                        {g.end && (editPhases && onChangeEnds && g.id !== lastPhase
                          ? <DateField label={`Nueva fecha de ${g.name}`} value={g.end.to} min={minEnds[g.id] || g.end.from} onPick={(v) => pick(g.id, v)} />
                          : <span className="font-medium text-[#0f172a] whitespace-nowrap">{formatDayMonth(g.end.to)}</span>)}
                      </span>
                    </div>
                    {g.rows.length > 0 && (
                      <ul className="mt-1.5 space-y-1.5">
                        {g.rows.map((r) => (
                          <li
                            key={r.id}
                            data-move={r.id}
                            data-moved={r === shift?.moved || undefined}
                            className={`${GRID} text-sm ${r === shift?.moved ? '-mx-3 px-3 py-2 rounded-xl bg-[#f5f3ff] text-[#0f172a] font-medium' : 'text-[#475569]'}`}
                          >
                            <span>
                              {r.kind === 'approval' ? 'Aprobación del cliente' : r.label}{r.from === r.to && ' (cambia el inicio)'}
                              {r === shift?.moved && <span className="block font-normal text-[#501f92]">La que moviste</span>}
                              {r.waitsFor && <span className="block text-[#64748b]">Empieza cuando termina «{r.waitsFor}»</span>}
                            </span>
                            <span className="text-right font-normal text-[#64748b] whitespace-nowrap">{r.from ? formatDayMonth(r.from) : 'Sin fecha'}</span>
                            <span className="text-right whitespace-nowrap">{formatDayMonth(r.to)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                ))}
              </div>
            </div>
          )}
          {/* Si alguien movió una tarea, se cuenta en orden: qué movió, qué sigue y cómo queda la entrega (§52.6) */}
          {shift?.moved && delivery}
          {hint && <p className="text-sm text-[#475569]">{hint}</p>}
        </div>

        <div className="px-5 sm:px-6 py-4 border-t border-[#e2e8f0] flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={onCancel} className="h-11 px-4 rounded-xl text-sm font-medium text-[#475569] hover:bg-[#f1f5f9] cursor-pointer">{cancelLabel || 'Cancelar'}</button>
          <button type="button" disabled={!shift?.changes} onClick={onConfirm} className="h-11 px-5 rounded-xl bg-[#501f92] hover:bg-[#3d1572] disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-medium cursor-pointer">{confirmLabel || 'Guardar ajuste'}</button>
        </div>
      </div>
    </div>
  );
};
