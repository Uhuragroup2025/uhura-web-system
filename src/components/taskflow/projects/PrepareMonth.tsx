import React, { useMemo, useState } from 'react';
import { meetingWhen, type TeamMeeting } from '../meetings/teamMeetings';
import { CalendarPlus, X } from 'lucide-react';
import type { UserItem } from '../types';
import { useDiscardGuard } from '../ui/useDiscardGuard';
import { useSubmitOnce } from '../ui/useSubmitOnce';
import { formatDayMonth } from '../../../utils/formatters';
import { monthName, monthPlanProblem, rowHours, type MonthRef, type MonthRow } from '../schedule/monthPlan';

const field = 'w-full h-10 bg-white border border-[#cbd5e1] px-3 rounded-xl text-sm text-[#0f172a] focus:outline-none focus:border-[#501f92] focus:ring-1 focus:ring-[#501f92]';
const labelClass = 'block text-xs font-bold text-[#0f172a] mb-1.5';
const hoursText = (n: number) => `${n.toLocaleString('es-CO', { maximumFractionDigits: 1 })} h`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export type MonthEdits = Record<string, Partial<MonthRow>>;
/** Lo que propone ECO, con lo que ya cambió quien prepara el mes. */
export const applyMonthEdits = (rows: MonthRow[], edits: MonthEdits) => rows.map((r) => (edits[r.id] ? { ...r, ...edits[r.id] } : r));

/** Una tarea del mes: se marca, y con «Cambiar» se ajustan persona, horas y fechas. */
const MonthTaskRow: React.FC<{ row: MonthRow; target: MonthRef; users: UserItem[]; onPatch: (patch: Partial<MonthRow>) => void }> = ({ row, target, users, onPatch }) => {
  const [editing, setEditing] = useState(false);
  const person = users.find((u) => u.id === row.personId);
  const who = row.peopleLabel || person?.name || 'Sin responsable';
  const when = row.wholeMonth ? 'todo el mes' : !row.start || !row.due ? 'sin fechas' : row.start === row.due ? formatDayMonth(row.start) : `${formatDayMonth(row.start)} al ${formatDayMonth(row.due)}`;
  return (
    <li className="py-2">
      <div className="flex items-start gap-1">
        <label className="flex items-start gap-3 flex-1 min-w-0 py-1.5 cursor-pointer">
          <input type="checkbox" checked={row.selected} onChange={(e) => onPatch({ selected: e.target.checked })} className="mt-0.5 w-[18px] h-[18px] accent-[#501f92] shrink-0 cursor-pointer" />
          <span className="min-w-0">
            <span className={`block text-sm font-semibold ${row.selected ? 'text-[#0f172a]' : 'text-[#475569]'}`}>{row.title}</span>
            <span className="block text-xs text-[#475569]">{who} · {hoursText(row.hours)}{row.taskIds.length > 1 ? ' por persona' : ''} · {when}</span>
            {row.selected && row.personLeft && !row.personId && <span className="block text-xs font-semibold text-[#b45309]">{row.personLeft} ya no está en el equipo: elige quién la hace.</span>}
            {row.selected && row.leftOut && <span className="block text-xs font-semibold text-[#b45309]">Sin {row.leftOut.join(', ')}: ya no {row.leftOut.length === 1 ? 'está' : 'están'} en el equipo.</span>}
            {row.selected && row.unfinished && <span className="block text-xs text-[#b45309]">La del mes pasado sigue abierta. Esta es otra.</span>}
          </span>
        </label>
        {row.selected && (
          <button type="button" aria-expanded={editing} aria-label={`${editing ? 'Cerrar cambios de' : 'Cambiar'} ${row.title}`} onClick={() => setEditing((v) => !v)} className="min-h-10 px-2.5 rounded-lg text-sm font-semibold text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer shrink-0">{editing ? 'Listo' : 'Cambiar'}</button>
        )}
      </div>
      {editing && row.selected && (
        <div className="mt-1 mb-2 ml-[30px] grid grid-cols-2 gap-3">
          {!row.peopleLabel && (
            <label className="block col-span-2 sm:col-span-1">
              <span className={labelClass}>¿Quién?</span>
              <select value={row.personId} onChange={(e) => onPatch({ personId: e.target.value })} className={`${field} cursor-pointer`}>
                <option value="">Sin responsable</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </label>
          )}
          <label className="block col-span-2 sm:col-span-1">
            <span className={labelClass}>{row.taskIds.length > 1 ? 'Horas por persona' : 'Horas'}</span>
            <input type="number" inputMode="decimal" min={0.5} step={0.5} value={row.hours || ''} onChange={(e) => onPatch({ hours: parseFloat(e.target.value.replace(',', '.')) || 0 })} className={field} />
          </label>
          <label className="col-span-2 flex items-center gap-2.5 min-h-9 text-sm cursor-pointer">
            <input type="checkbox" checked={row.wholeMonth} onChange={(e) => onPatch({ wholeMonth: e.target.checked })} className="w-4 h-4 accent-[#501f92]" />
            Se trabaja todo el mes
          </label>
          {!row.wholeMonth && (
            <>
              <label className="block">
                <span className={labelClass}>Empieza</span>
                <input type="date" min={target.startDate} max={target.endDate} value={row.start} onChange={(e) => onPatch({ start: e.target.value, ...(row.due && e.target.value > row.due ? { due: e.target.value } : {}) })} className={field} />
              </label>
              <label className="block">
                <span className={labelClass}>Se entrega</span>
                <input type="date" min={row.start || target.startDate} max={target.endDate} value={row.due} onChange={(e) => onPatch({ due: e.target.value })} className={field} />
              </label>
            </>
          )}
        </div>
      )}
    </li>
  );
};

/** Lista de tareas para elegir. La usan «Preparar febrero» y el arranque de un fee (primer mes). */
export const MonthTaskList: React.FC<{ rows: MonthRow[]; target: MonthRef; users: UserItem[]; onPatch: (id: string, patch: Partial<MonthRow>) => void }> = ({ rows, target, users, onPatch }) => {
  const people = useMemo(() => users.filter((u) => u.status !== 'Inactive').sort((a, b) => a.name.localeCompare(b.name, 'es')), [users]);
  const main = rows.filter((r) => !r.older);
  const older = rows.filter((r) => r.older);
  const [showOlder, setShowOlder] = useState(false);
  const groups = [...new Set(main.map((r) => r.deliverableName))].map((name) => ({ name, items: main.filter((r) => r.deliverableName === name) }));
  const all = main.length > 0 && main.every((r) => r.selected);
  const list = (items: MonthRow[]) => (
    <ul className="divide-y divide-[#e2e8f0]">
      {items.map((r) => <MonthTaskRow key={r.id} row={r} target={target} users={people} onPatch={(patch) => onPatch(r.id, patch)} />)}
    </ul>
  );
  return (
    <div className="space-y-5">
      {groups.map((g, i) => (
        <section key={g.name} aria-label={g.name}>
          <div className="flex items-center justify-between gap-3">
            <h4 className="text-sm font-bold text-[#0f172a]">{g.name}</h4>
            {i === 0 && main.length > 1 && (
              <button type="button" onClick={() => main.forEach((r) => onPatch(r.id, { selected: !all }))} className="min-h-10 px-2 rounded-lg text-xs font-semibold text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer shrink-0">{all ? 'Quitar todas' : 'Marcar todas'}</button>
            )}
          </div>
          {list(g.items)}
        </section>
      ))}
      {older.length > 0 && (
        <section aria-label="Otras del proyecto">
          <button type="button" aria-expanded={showOlder} onClick={() => setShowOlder((v) => !v)} className="min-h-10 px-2.5 -ml-2.5 rounded-lg text-sm font-semibold text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer">
            {showOlder ? 'Ocultar las de otros meses' : `Ver ${older.length} de otros meses`}
          </button>
          {showOlder && list(older)}
        </section>
      )}
    </div>
  );
};

/** «6 tareas · 26 h de 42 h vendidas». Avisa si se pasa; nunca frena. */
export const MonthTotal: React.FC<{ rows: MonthRow[]; budget: number; internal: boolean; already?: { count: number; hours: number } }> = ({ rows, budget, internal, already }) => {
  const chosen = rows.filter((r) => r.selected);
  const hours = chosen.reduce((s, r) => s + rowHours(r), 0) + (already?.hours || 0);
  const count = chosen.reduce((s, r) => s + r.taskIds.length, 0);
  const over = budget > 0 ? hours - budget : 0;
  return (
    <div className="text-sm text-[#0f172a]" aria-live="polite">
      <p><strong>{count} {count === 1 ? 'tarea' : 'tareas'}</strong> · {hoursText(hours)}{budget > 0 && ` de ${hoursText(budget)} ${internal ? 'estimadas' : 'vendidas'}`}</p>
      {Boolean(already?.count) && <p className="text-xs text-[#475569]">Cuenta {already!.count === 1 ? 'una tarea que ya está' : `${already!.count} tareas que ya están`} en ese mes.</p>}
      {over > 0.05 && <p className="text-xs font-semibold text-[#b45309]">Pasa por {hoursText(over)}. Puedes crearlo así o bajar horas.</p>}
    </div>
  );
};

/** «Preparar febrero» (§56.6): elegir qué tareas se hacen otra vez y crearlas con sus fechas. */
export const PrepareMonthModal: React.FC<{
  projectName: string;
  target: MonthRef;
  base: MonthRef | null;
  rows: MonthRow[];
  already: { count: number; hours: number };
  budget: number;
  internal: boolean;
  users: UserItem[];
  /** Reuniones que se repiten y siguen en ese mes. */
  meetings?: TeamMeeting[];
  onConfirm: (rows: MonthRow[], stoppedMeetings: string[]) => void;
  onClose: () => void;
}> = ({ projectName, target, base, rows: proposed, already, budget, internal, users, meetings = [], onConfirm, onClose }) => {
  const [stopped, setStopped] = useState<string[]>([]);
  const [edits, setEdits] = useState<MonthEdits>({});
  const [error, setError] = useState('');
  const rows = applyMonthEdits(proposed, edits);
  const month = monthName(target);
  const { busy, claim } = useSubmitOnce();
  const guard = useDiscardGuard({ isOpen: true, onClose, title: `¿Salir sin preparar ${month}?`, discardLabel: 'Salir' });
  const patch = (id: string, p: Partial<MonthRow>) => {
    setEdits((prev) => ({ ...prev, [id]: { ...prev[id], ...p } }));
    setError('');
    guard.markDirty();
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    // Un mes puede quedar solo con reuniones
    const problem = count === 0 && meetings.length > stopped.length ? '' : monthPlanProblem(rows, target);
    setError(problem);
    if (problem || !claim()) return;
    onConfirm(rows, stopped);
  };
  const count = rows.filter((r) => r.selected).reduce((s, r) => s + r.taskIds.length, 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="prepare-month-title"
      onClick={(e) => { if (e.target === e.currentTarget) guard.requestClose(); }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#090513]/70 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <form onSubmit={submit} noValidate className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[94vh] flex flex-col overflow-hidden text-[#0f172a]">
        <div className="p-5 bg-gradient-to-r from-[#140b24] via-[#2a134a] to-[#501f92] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="p-2.5 rounded-xl bg-white text-[#501f92] flex items-center justify-center shrink-0"><CalendarPlus className="w-5 h-5" aria-hidden="true" /></span>
            <div className="min-w-0">
              <h3 id="prepare-month-title" className="text-base font-extrabold tracking-tight">Preparar {month}</h3>
              <p className="text-xs text-white/80 truncate">{projectName}</p>
            </div>
          </div>
          <button type="button" onClick={guard.requestClose} aria-label="Cerrar" className="w-10 h-10 inline-flex items-center justify-center rounded-lg text-white/70 hover:text-white cursor-pointer shrink-0"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto custom-scrollbar flex-1">
          <p className="text-sm text-[#475569]">
            {base ? `Estas son las tareas de ${monthName(base)}. Deja marcadas las que se hacen otra vez en ${month}.` : `Marca las tareas de ${month}.`}
            {' '}Solo se crea lo que marques.
          </p>
          <MonthTaskList rows={rows} target={target} users={users} onPatch={patch} />
          {meetings.length > 0 && (
            <section aria-label="Reuniones">
              <h4 className="text-sm font-bold text-[#0f172a]">Reuniones</h4>
              <p className="text-xs text-[#475569]">Ya están creadas y se repiten solas. Quita la marca de las que no siguen desde {month}.</p>
              <ul className="divide-y divide-[#e2e8f0]">
                {meetings.map((m) => (
                  <li key={m.id}>
                    <label className="py-2.5 flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!stopped.includes(m.id)}
                        onChange={(e) => { setStopped((prev) => (e.target.checked ? prev.filter((id) => id !== m.id) : [...prev, m.id])); guard.markDirty(); }}
                        className="mt-0.5 w-[18px] h-[18px] accent-[#501f92] shrink-0"
                      />
                      <span className="min-w-0">
                        <span className={`block text-sm font-semibold ${stopped.includes(m.id) ? 'text-[#475569]' : 'text-[#0f172a]'}`}>{m.title}</span>
                        <span className="block text-xs text-[#475569]">{meetingWhen(m)}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <div className="px-5 sm:px-6 py-4 border-t border-[#e2e8f0] shrink-0 space-y-3">
          {error && <p role="alert" className="text-sm font-semibold text-[#b91c1c]">{error}</p>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <MonthTotal rows={rows} budget={budget} internal={internal} already={already} />
            <div className="flex items-center gap-2 ml-auto">
              <button type="button" onClick={guard.requestClose} className="min-h-10 px-4 rounded-xl text-sm font-semibold text-[#475569] hover:bg-[#f1f5f9] cursor-pointer">Cancelar</button>
              <button type="submit" disabled={busy} className="min-h-10 px-5 rounded-xl bg-[#501f92] hover:bg-[#381566] disabled:opacity-60 text-white text-sm font-bold cursor-pointer">{count > 0 ? `Crear ${count} ${count === 1 ? 'tarea' : 'tareas'}` : meetings.length > stopped.length ? 'Dejar sin tareas' : 'Crear tareas'}</button>
            </div>
          </div>
          {target.status === 'upcoming' && <p className="text-xs text-[#475569]">{cap(month)} empieza el {formatDayMonth(target.startDate!)}. Si nadie lo prepara, ese día ECO crea las que se repiten.</p>}
        </div>
      </form>
      {guard.dialog}
    </div>
  );
};
