import React, { useMemo, useState } from 'react';
import { CalendarClock, CheckSquare, ChevronDown, X } from 'lucide-react';
import type { ProjectSummaryItem, TaskItem, UserItem } from '../types';
import { isInternalProject } from '../types';
import { DropdownMenu } from '../../ui/DropdownMenu';
import { UserAvatar } from '../UserAvatar';
import { useDiscardGuard } from '../ui/useDiscardGuard';
import { useSubmitOnce } from '../ui/useSubmitOnce';
import { toBusinessDay, todayLocalIso } from '../schedule/scheduleEngine';
import { deliverablesInMonth, monthDeliverableName, runsByMonth } from '../schedule/monthPlan';
import { taskCycleKey } from '../schedule/feeCycles';
import {
  changeFrom, durationLabel, holidayShifts, isWeekendDay, longDay, meetingProblem, nextMeetingDate, nextPlannedDay, oneWithEach, repeatOptions,
  type MeetingDraft, type MeetingRepeat, type TeamMeeting
} from './teamMeetings';

const field = 'w-full bg-white border border-[#cbd5e1] px-3 py-2.5 rounded-xl text-sm text-[#0f172a] placeholder:text-[#64748b] focus:outline-none focus:border-[#501f92] focus:ring-1 focus:ring-[#501f92]';
const labelClass = 'block text-xs font-bold text-[#0f172a] mb-1.5';

/** «Tarea | Reunión»: lo primero que se elige al crear, en cualquier proyecto (§60.4). */
export const TaskOrMeetingSwitch: React.FC<{ value: 'task' | 'meeting'; onChange: (v: 'task' | 'meeting') => void }> = ({ value, onChange }) => (
  <div role="group" aria-label="Qué quieres crear" className="grid grid-cols-2 p-1 rounded-xl bg-[#f1f5f9]">
    {([['task', 'Tarea', CheckSquare], ['meeting', 'Reunión', CalendarClock]] as const).map(([key, text, Icon]) => (
      <button
        key={key}
        type="button"
        aria-pressed={value === key}
        onClick={() => { if (value !== key) onChange(key); }}
        className={`inline-flex items-center justify-center gap-2 min-h-10 rounded-lg text-sm font-semibold cursor-pointer transition-colors ${value === key ? 'bg-white text-[#501f92] shadow-2xs' : 'text-[#475569] hover:text-[#0f172a]'}`}
      >
        <Icon className="w-4 h-4" aria-hidden="true" />
        {text}
      </button>
    ))}
  </div>
);

const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240];
const durationText = (m: number) => (m < 60 ? `${m} minutos` : `${m / 60} ${m === 60 ? 'hora' : 'horas'}`.replace('.', ','));

/** Crear o editar una reunión: qué, quiénes y cuándo, como en un calendario. */
export const MeetingFormModal: React.FC<{
  /** Proyectos abiertos donde se puede crear. */
  projects: ProjectSummaryItem[];
  /** El que ya viene elegido. */
  projectId?: string;
  deliverableId?: string;
  /** De ahí sale qué entregables tiene el mes. */
  tasks: TaskItem[];
  users: UserItem[];
  meeting?: TeamMeeting;
  /** Lo que ya se había escrito como tarea. */
  initialTitle?: string;
  currentUserId?: string;
  /** Primer día del mes que se está viendo, si aún no empieza. */
  startFrom?: string;
  /** Una, o varias si se eligió «Una con cada persona». */
  onSave: (list: TeamMeeting[]) => void;
  onClose: () => void;
  /** Volver a «Nueva tarea». Al editar no llega. */
  onSwitchToTask?: (title: string, projectId: string) => void;
}> = ({ projects, projectId: initialProjectId = '', deliverableId: initialDeliverableId = '', tasks, users, meeting, initialTitle = '', currentUserId, startFrom, onSave, onClose, onSwitchToTask }) => {
  const today = todayLocalIso();
  const people = useMemo(() => users.filter((u) => u.status !== 'Inactive'), [users]);
  // Al editar se ve la próxima, no la primera de hace meses
  const [initialDay] = useState(() => (meeting ? nextPlannedDay(meeting, today) : ''));
  const [draft, setDraft] = useState<MeetingDraft>(() => meeting
    ? { title: meeting.title, participantIds: meeting.participantIds, startDate: initialDay, time: meeting.time || '', durationMinutes: meeting.durationMinutes, repeat: meeting.repeat, until: meeting.until || '' }
    : { title: initialTitle, participantIds: [], startDate: toBusinessDay(startFrom && startFrom > today ? startFrom : today), time: '', durationMinutes: 60, repeat: 'once', until: '' });
  const [error, setError] = useState('');
  const [projectId, setProjectId] = useState(meeting?.projectId || initialProjectId);
  const [deliverableId, setDeliverableId] = useState(meeting?.deliverableId || initialDeliverableId);
  const project = projects.find((p) => p.id === projectId);
  const internal = isInternalProject(project);
  const byClient = useMemo(() => {
    const map = new Map<string, ProjectSummaryItem[]>();
    projects.forEach((p) => map.set(p.clientName, [...(map.get(p.clientName) || []), p]));
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b, 'es'));
  }, [projects]);
  // Entregables del mes en que empieza. Si el equipo lleva uno por mes («Enero 2027»), la que se repite cambia sola
  const monthKey = project && runsByMonth(project) && draft.startDate ? taskCycleKey({ scheduledDate: draft.startDate }, project.contractStartDate) : '';
  const deliverables = project ? deliverablesInMonth(project, monthKey, tasks.filter((t) => t.projectId === project.id)) : [];
  const monthName = project && monthKey ? monthDeliverableName(project.deliverables || [], monthKey) : '';
  const byMonth = Boolean(monthName) && deliverables.every((d) => d.name === monthName);
  const deliverable = byMonth ? undefined : deliverables.length === 1 ? deliverables[0] : deliverables.find((d) => d.id === deliverableId);
  // 1 a 1 con varias personas: una reunión por persona, no una sola para todas
  const [apart, setApart] = useState(false);
  const me = people.find((u) => u.id === currentUserId);
  const others = people.filter((u) => draft.participantIds.includes(u.id) && u.id !== currentUserId);
  const canSplit = !meeting && internal && Boolean(me) && others.length > 1;
  const each = apart && canSplit;
  const set = (patch: Partial<MeetingDraft>) => { setDraft((d) => ({ ...d, ...patch })); setError(''); };
  const { busy, claim } = useSubmitOnce();
  const guard = useDiscardGuard({ isOpen: true, onClose, title: meeting ? '¿Salir sin guardar los cambios?' : '¿Salir sin crear la reunión?', discardLabel: meeting ? 'Salir sin guardar' : 'Salir sin crear' });

  const all = draft.participantIds.length === people.length;
  const dayChanged = Boolean(meeting) && (draft.startDate !== initialDay || draft.repeat !== meeting!.repeat);
  const until = draft.repeat !== 'once' && draft.until ? draft.until : undefined;
  const build = (): TeamMeeting => ({
    ...(meeting && (dayChanged
      ? changeFrom(meeting, nextMeetingDate(meeting, today), { startDate: draft.startDate, repeat: draft.repeat })
      : meeting)),
    id: meeting?.id || `mtg-${Date.now()}`,
    title: draft.title.trim(),
    projectId: project?.id || '',
    projectName: project?.name || '',
    clientName: project?.clientName || '',
    deliverableId: deliverable?.id,
    deliverableName: deliverable?.name,
    forClient: project && !internal ? true : undefined,
    participantIds: draft.participantIds,
    startDate: meeting && !dayChanged ? meeting.startDate : draft.startDate,
    time: draft.time || undefined,
    durationMinutes: draft.durationMinutes,
    repeat: draft.repeat,
    until,
    createdByUserId: meeting?.createdByUserId || currentUserId
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const missingPlace = !project ? 'Falta el proyecto.' : !byMonth && deliverables.length > 1 && !deliverable ? 'Falta el entregable.' : '';
    const problem = missingPlace || meetingProblem(draft) || (dayChanged && draft.startDate < today ? 'Ese día ya pasó. Elige desde cuándo cambia.' : '');
    setError(problem);
    if (problem || !claim()) return;
    onSave(each ? oneWithEach(build(), me!, others) : [build()]);
  };

  const preview = draft.startDate ? build() : null;
  const next = preview && nextMeetingDate(preview, today);
  const shifts = preview ? holidayShifts(preview, today) : [];
  const names = people.filter((u) => draft.participantIds.includes(u.id)).map((u) => u.name.split(' ')[0]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="meeting-form-title"
      onClick={(e) => { if (e.target === e.currentTarget) guard.requestClose(); }}
      className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-5 bg-[#090513]/70 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-[#e2e8f0] w-full max-w-lg max-h-[94vh] flex flex-col overflow-hidden text-[#0f172a]">
        <div className="p-5 bg-gradient-to-r from-[#140b24] via-[#2a134a] to-[#501f92] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="p-2.5 rounded-xl bg-white text-[#501f92] flex items-center justify-center shrink-0"><CalendarClock className="w-5 h-5" aria-hidden="true" /></span>
            <div className="min-w-0">
              <h3 id="meeting-form-title" className="text-base font-extrabold tracking-tight">{meeting ? 'Editar reunión' : 'Nueva reunión'}</h3>
              <p className="text-xs text-white/80 truncate">{project ? project.name : 'Reunión, capacitación o taller'}</p>
            </div>
          </div>
          <button type="button" onClick={guard.requestClose} aria-label="Cerrar" className="w-10 h-10 inline-flex items-center justify-center rounded-lg text-white/70 hover:text-white cursor-pointer shrink-0"><X className="w-5 h-5" /></button>
        </div>

        <form onSubmit={submit} onChangeCapture={guard.markDirty} noValidate className="p-5 sm:p-6 space-y-5 overflow-y-auto custom-scrollbar">
          {!meeting && onSwitchToTask && <TaskOrMeetingSwitch value="meeting" onChange={() => onSwitchToTask(draft.title.trim(), projectId)} />}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className={`block ${project && !byMonth && deliverables.length > 1 ? '' : 'sm:col-span-2'}`}>
              <span className={labelClass}>Proyecto *</span>
              <select value={projectId} disabled={Boolean(meeting)} onChange={(e) => { setProjectId(e.target.value); setDeliverableId(''); setError(''); }} className={`${field} ${meeting ? 'opacity-80' : 'cursor-pointer'}`}>
                <option value="">Elige el proyecto</option>
                {byClient.map(([client, list]) => <optgroup key={client} label={client}>{list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>)}
              </select>
            </label>
            {project && !byMonth && deliverables.length > 1 && (
              <label className="block">
                <span className={labelClass}>Entregable *</span>
                <select value={deliverable?.id || ''} onChange={(e) => { setDeliverableId(e.target.value); setError(''); }} className={`${field} cursor-pointer`}>
                  <option value="">Elige el entregable</option>
                  {deliverables.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </label>
            )}
            {project && (byMonth || deliverables.length === 1) && (
              <p className="sm:col-span-2 -mt-1 text-xs text-[#475569]">
                {byMonth ? (draft.repeat === 'once' ? `Va en el entregable «${monthName}».` : `Va en el entregable de cada mes, empezando por «${monthName}».`) : `Va en el entregable «${deliverables[0].name}».`}
              </p>
            )}
          </div>

          <label className="block">
            <span className={labelClass}>Nombre *</span>
            <input type="text" autoFocus value={draft.title} onChange={(e) => set({ title: e.target.value })} placeholder={project && !internal ? 'Ej.: Revisión con el cliente' : 'Ej.: Weekly planning, capacitación de SST'} className={field} />
          </label>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-bold">Participantes *</span>
              <button type="button" onClick={() => { set({ participantIds: all ? [] : people.map((u) => u.id) }); guard.markDirty(); }} className="min-h-8 px-2 rounded-lg text-xs font-bold text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer">
                {all ? 'Quitar a todos' : 'Todo el equipo'}
              </button>
            </div>
            <DropdownMenu
              multiple
              value={draft.participantIds}
              onChange={() => {}}
              onMultiChange={(ids) => { set({ participantIds: ids }); guard.markDirty(); }}
              options={people.map((u) => ({ id: u.id, label: u.name, icon: <UserAvatar user={u} size="custom" className="w-6 h-6 rounded-full text-[10px]" /> }))}
              trigger={
                <div className={`${field} flex items-center justify-between gap-2 cursor-pointer`}>
                  <span className={`truncate ${names.length ? 'font-semibold' : 'text-[#64748b]'}`}>
                    {!names.length ? 'Elige quiénes van' : all ? `Todo el equipo (${names.length})` : names.length > 4 ? `${names.length} personas` : names.join(', ')}
                  </span>
                  <ChevronDown className="w-4 h-4 text-[#64748b] shrink-0" aria-hidden="true" />
                </div>
              }
              className="w-full"
              menuClassName="w-full z-40 max-h-56"
            />
          </div>

          {canSplit && (
            <label className="flex items-start gap-3 cursor-pointer -mt-2">
              <input type="checkbox" checked={apart} onChange={(e) => setApart(e.target.checked)} className="mt-0.5 w-[18px] h-[18px] accent-[#501f92] shrink-0" />
              <span className="text-sm">
                <span className="block font-semibold">Una con cada persona</span>
                <span className="block text-xs text-[#475569]">Para los 1 a 1: crea {others.length} reuniones, cada una con su día y sus tareas. Solo la ven tú y esa persona.</span>
              </span>
            </label>
          )}

          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-[1.4fr_1fr_1fr] gap-3">
              <label className="block col-span-2 sm:col-span-1">
                <span className={labelClass}>{meeting && meeting.repeat !== 'once' ? 'Próximo día *' : '¿Cuándo? *'}</span>
                <input type="date" value={draft.startDate} onChange={(e) => set({ startDate: e.target.value })} className={field} />
              </label>
              <label className="block">
                <span className={labelClass}>Hora</span>
                <input type="time" value={draft.time} onChange={(e) => set({ time: e.target.value })} className={field} />
              </label>
              <label className="block">
                <span className={labelClass}>Dura *</span>
                <select value={draft.durationMinutes} onChange={(e) => set({ durationMinutes: Number(e.target.value) })} className={`${field} cursor-pointer`}>
                  {DURATIONS.map((m) => <option key={m} value={m}>{durationText(m)}</option>)}
                </select>
              </label>
            </div>
            {draft.startDate && (
              <div className={`grid grid-cols-1 gap-3 ${draft.repeat !== 'once' ? 'sm:grid-cols-2' : ''}`}>
                <label className="block">
                  <span className={labelClass}>¿Se repite?</span>
                  <select value={draft.repeat} onChange={(e) => set({ repeat: e.target.value as MeetingRepeat })} className={`${field} cursor-pointer`}>
                    {repeatOptions(draft.startDate).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </label>
                {draft.repeat !== 'once' && (
                  <label className="block">
                    <span className={labelClass}>Hasta (opcional)</span>
                    <input type="date" min={draft.startDate} value={draft.until} onChange={(e) => set({ until: e.target.value })} className={field} />
                  </label>
                )}
              </div>
            )}
          </div>

          {preview && (
            <div className="rounded-xl bg-[#f5f3ff] p-3 text-sm text-[#3b1a6e] space-y-1">
              <p>{next ? <>{draft.repeat === 'once' ? 'Será el' : 'La próxima es el'} <strong>{longDay(next)}</strong>.</> : 'Con estas fechas no queda ninguna reunión por venir.'}</p>
              {shifts.map((x) => <p key={x.from}>El {longDay(x.from)} es festivo: pasa al {longDay(x.to)}.</p>)}
              {dayChanged && <p>Cambia de ahí en adelante. Las que ya pasaron quedan igual.</p>}
              {isWeekendDay(draft.startDate) && <p>Ojo: ese día es fin de semana.</p>}
              <p className="text-xs text-[#475569]">
                Sale en Mi Día de quien conectó su calendario. Cada persona carga su tiempo.
                {project && !internal && names.length > 0 && ` Sale de las horas vendidas: ${names.length} ${names.length === 1 ? 'persona' : 'personas'} por ${durationLabel(draft.durationMinutes)} son ${durationLabel(names.length * draft.durationMinutes)} cada vez.`}
              </p>
            </div>
          )}

          {error && <p role="alert" className="text-sm font-semibold text-[#b91c1c]">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button type="button" onClick={guard.requestClose} className="min-h-10 px-4 rounded-xl text-sm font-semibold text-[#475569] hover:bg-[#f1f5f9] cursor-pointer">Cancelar</button>
            <button type="submit" disabled={busy} className="min-h-10 px-5 rounded-xl bg-[#501f92] hover:bg-[#381566] disabled:opacity-60 text-white text-sm font-bold cursor-pointer">{meeting ? 'Guardar' : each ? `Crear ${others.length} reuniones` : 'Crear reunión'}</button>
          </div>
        </form>
      </div>
      {guard.dialog}
    </div>
  );
};
