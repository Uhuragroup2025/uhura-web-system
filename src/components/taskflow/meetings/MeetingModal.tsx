import React, { useMemo, useState } from 'react';
import { CalendarClock, CalendarPlus, CheckCircle2, ChevronRight, Circle, Plus, Video, X } from 'lucide-react';
import type { TaskItem, UserItem } from '../types';
import { UserAvatar } from '../UserAvatar';
import { todayLocalIso } from '../schedule/scheduleEngine';
import { timeLogDateError } from '../schedule/timeLogWindow';
import { formatNearDate } from '../../../utils/formatters';
import { changeFrom, durationLabel, googleCalendarUrl, holidayShifts, isParticipant, isWeekendDay, lastMeetingDate, longDay, meetingWhen, moveOnce, nextMeetingDate, type TeamMeeting } from './teamMeetings';

const field = 'w-full bg-white border border-[#cbd5e1] px-3 py-2.5 rounded-xl text-sm text-[#0f172a] placeholder:text-[#64748b] focus:outline-none focus:border-[#501f92] focus:ring-1 focus:ring-[#501f92]';
const labelClass = 'block text-xs font-bold text-[#0f172a] mb-1.5';
const isDone = (t: TaskItem) => Boolean(t.completed) || t.status === 'Done' || t.status === 'completed';
const firstName = (name?: string) => (name || '').split(' ')[0];

/** La reunión: cuándo es, quiénes van, mi tiempo y las tareas que salieron de ella (§56.7). */
export const MeetingModal: React.FC<{
  meeting: TeamMeeting;
  users: UserItem[];
  currentUser: UserItem;
  /** Las que salieron de esta reunión. */
  tasks: TaskItem[];
  /** ¿Ya registró su tiempo de esa fecha? */
  isLogged: (iso: string) => boolean;
  canManage: boolean;
  canCreateTasks: boolean;
  onLogTime: (seconds: number, iso: string) => void;
  /** Pulsó «Unirse» a la de hoy (§63.8). */
  onJoin: () => void;
  /** Abre «Nueva tarea», con el proyecto y el entregable de la reunión. */
  onCreateTask: () => void;
  /** La que se acaba de crear: la reunión vuelve y lo dice. */
  createdTaskId?: string | null;
  onOpenTask: (t: TaskItem) => void;
  /** Se eligió mal el proyecto o el entregable. Solo las de Google Calendar: las de ECO se cambian en «Editar». */
  onChangeProject?: () => void;
  /** Capacidad › Organización, para mover lo que ya está planeado. */
  onOpenTeamWeek?: () => void;
  onChange: (m: TeamMeeting) => void;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}> = ({ meeting, users, currentUser, tasks, isLogged, canManage, canCreateTasks, onLogTime, onJoin, onCreateTask, createdTaskId, onOpenTask, onChangeProject, onOpenTeamWeek, onChange, onEdit, onDelete, onClose }) => {
  const today = todayLocalIso();
  const next = nextMeetingDate(meeting, today);
  const last = lastMeetingDate(meeting, today);
  const shifts = holidayShifts(meeting, today);
  const participants = useMemo(() => users.filter((u) => meeting.participantIds.includes(u.id)), [users, meeting.participantIds]);
  const goes = isParticipant(meeting, currentUser.id);

  const [minutes, setMinutes] = useState(String(meeting.durationMinutes));
  const [askingDelete, setAskingDelete] = useState(false);
  // Cambiar de día la próxima, o esa y las que siguen
  const [newDay, setNewDay] = useState<string | null>(null);
  const [allAfter, setAllAfter] = useState(false);
  const repeats = meeting.repeat !== 'once';
  const dayError = newDay === null ? '' : !newDay ? 'Elige el día.' : newDay < today ? 'Ese día ya pasó.' : newDay === next ? 'Es el mismo día.' : '';
  // Si el día nuevo pasa la fecha final, no quedaría ninguna: primero se elige hasta cuándo sigue
  const [newUntil, setNewUntil] = useState('');
  const shifted = (until?: string) => changeFrom(meeting, next, { startDate: newDay!, repeat: meeting.repeat, until });
  const needsUntil = Boolean(allAfter && repeats && meeting.until && newDay && !dayError && !nextMeetingDate(shifted(meeting.until), today));
  const untilError = needsUntil && newUntil && !nextMeetingDate(shifted(newUntil), today) ? 'Elige una fecha final después de ese día.' : '';
  const closeDay = () => { setNewDay(null); setAllAfter(false); setNewUntil(''); };
  const saveDay = () => {
    if (!next || !newDay || dayError || (needsUntil && (!newUntil || untilError))) return;
    onChange(allAfter && repeats ? shifted(needsUntil ? newUntil : meeting.until) : moveOnce(meeting, next, newDay));
    closeDay();
  };
  const created = tasks.find((t) => t.id === createdTaskId);
  const logMinutes = Number(minutes) || 0;
  const canLog = goes && last && !timeLogDateError(last);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="meeting-title"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#090513]/70 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[94vh] flex flex-col overflow-hidden text-[#0f172a]">
        <div className="p-5 sm:px-6 flex items-start gap-3 border-b border-[#e2e8f0] shrink-0">
          <span className="w-10 h-10 rounded-xl bg-[#f5f3ff] text-[#501f92] flex items-center justify-center shrink-0"><CalendarClock className="w-5 h-5" aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <h3 id="meeting-title" className="text-lg font-bold leading-snug">{meeting.title}</h3>
            <p className="text-sm text-[#475569]">{meetingWhen(meeting)}</p>
            <p className="text-xs text-[#475569]">
              {[meeting.clientName, meeting.projectName, meeting.deliverableName].filter(Boolean).join(' › ')}
              {onChangeProject && <> · <button type="button" onClick={onChangeProject} className="relative font-bold text-[#501f92] hover:underline cursor-pointer before:absolute before:-inset-x-2 before:-inset-y-3">Cambiar proyecto</button></>}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="w-10 h-10 -mr-2 -mt-1 inline-flex items-center justify-center rounded-lg text-[#64748b] hover:bg-[#f1f5f9] cursor-pointer shrink-0"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-5 sm:p-6 space-y-6 overflow-y-auto custom-scrollbar">
          <section className="space-y-3">
            <div className="text-sm">
              <div className="flex flex-wrap items-center gap-x-2">
                <p>{next ? <>{next === today ? 'Hoy es la reunión' : <>Próxima: <strong>{longDay(next)}</strong></>}.</> : 'No quedan reuniones por venir.'}</p>
                {canManage && next && newDay === null && (
                  <button type="button" onClick={() => setNewDay(next)} className="min-h-10 px-2 rounded-lg text-sm font-bold text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer">Cambiar día</button>
                )}
              </div>
              {shifts.map((x) => <p key={x.from} className="text-[#475569]">El {longDay(x.from)} es festivo: pasa al {longDay(x.to)}.</p>)}
            </div>
            {newDay !== null && next && (
              <form onSubmit={(e) => { e.preventDefault(); saveDay(); }} noValidate className="rounded-2xl border border-[#ddd6fe] p-4 space-y-3">
                <label className="block">
                  <span className={labelClass}>Pasa al</span>
                  <input type="date" autoFocus min={today} value={newDay} onChange={(e) => setNewDay(e.target.value)} className={field} />
                </label>
                {repeats && (
                  <div role="radiogroup" aria-label="Qué reuniones cambian" className="space-y-1">
                    {([[false, 'Solo esta vez'], [true, 'Esta y las que siguen']] as const).map(([value, text]) => (
                      <label key={String(value)} className="flex items-center gap-2.5 min-h-9 text-sm cursor-pointer">
                        <input type="radio" name="meeting-day-scope" checked={allAfter === value} onChange={() => setAllAfter(value)} className="w-4 h-4 accent-[#501f92]" />
                        {text}
                      </label>
                    ))}
                  </div>
                )}
                {needsUntil && (
                  <label className="block">
                    <span className="block text-sm mb-1.5">La reunión termina el {longDay(meeting.until!)}. ¿Hasta cuándo sigue?</span>
                    <input type="date" min={newDay} value={newUntil} onChange={(e) => setNewUntil(e.target.value)} className={field} />
                  </label>
                )}
                {untilError && <p role="alert" className="text-sm font-semibold text-[#b91c1c]">{untilError}</p>}
                {newDay && !dayError && isWeekendDay(newDay) && <p className="text-xs text-[#475569]">Ojo: ese día es fin de semana.</p>}
                {dayError && newDay !== next && <p role="alert" className="text-sm font-semibold text-[#b91c1c]">{dayError}</p>}
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {repeats && <button type="button" onClick={() => { onChange(moveOnce(meeting, next, '')); closeDay(); }} className="min-h-10 px-3 -ml-3 mr-auto rounded-xl text-sm font-semibold text-[#475569] hover:bg-[#f1f5f9] cursor-pointer">Esta vez no se hace</button>}
                  <button type="button" onClick={closeDay} className="min-h-10 px-3 rounded-xl text-sm font-semibold text-[#475569] hover:bg-[#f1f5f9] cursor-pointer">Cancelar</button>
                  <button type="submit" disabled={Boolean(dayError) || (needsUntil && (!newUntil || Boolean(untilError)))} className="min-h-10 px-4 rounded-xl bg-[#501f92] hover:bg-[#381566] disabled:opacity-50 text-white text-sm font-bold cursor-pointer">Cambiar</button>
                </div>
              </form>
            )}
            <div className="flex flex-wrap items-center gap-1.5" aria-label={`Participan ${participants.map((u) => u.name).join(', ')}`}>
              {participants.slice(0, 10).map((u) => <span key={u.id} title={u.name} className="inline-flex"><UserAvatar user={u} size="custom" className="w-8 h-8 rounded-full text-[11px]" /></span>)}
              {participants.length > 10 && <span className="text-xs font-semibold text-[#475569]">+{participants.length - 10}</span>}
              {participants.length <= 3 && <span className="text-sm text-[#475569] ml-1">{participants.map((u) => firstName(u.name)).join(' y ')}</span>}
            </div>
            {next && meeting.meetUrl && goes && (
              <a href={meeting.meetUrl} target="_blank" rel="noopener noreferrer" onClick={() => { if (next === today) onJoin(); }} className="min-h-10 px-3 -ml-3 inline-flex items-center gap-2 rounded-xl text-sm font-bold text-[#501f92] hover:bg-[#f5f3ff]">
                <Video className="w-4 h-4" aria-hidden="true" /> Unirse
              </a>
            )}
            {meeting.fromCalendar && <p className="text-sm text-[#475569]">Viene de Google Calendar: el día, la hora y los invitados se cambian allá.</p>}
            {/* Creada en ECO: abre Google con todo escrito y la persona lo guarda allá (§60.4) */}
            {next && !meeting.fromCalendar && (
              <div className="flex flex-wrap items-center gap-x-1">
                <span role="status">
                  {meeting.addedToCalendar && <span className="flex items-center gap-2 mr-2 text-sm text-[#047857]"><CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" /> Agregado a Google Calendar</span>}
                </span>
                {/* El mismo enlace después: ECO no sabe si la persona alcanzó a pulsar «Guardar» en Google */}
                <a
                  href={googleCalendarUrl(meeting, participants.filter((u) => u.id !== currentUser.id), today)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => { if (!meeting.addedToCalendar) onChange({ ...meeting, addedToCalendar: true }); }}
                  className={`min-h-10 inline-flex items-center gap-2 rounded-xl text-sm hover:bg-[#f5f3ff] ${meeting.addedToCalendar ? 'px-2 font-semibold text-[#475569]' : 'px-3 -ml-3 font-bold text-[#501f92]'}`}
                >
                  {meeting.addedToCalendar ? 'Abrir otra vez' : <><CalendarPlus className="w-4 h-4" aria-hidden="true" /> Agregar a Google Calendar</>}
                </a>
              </div>
            )}
          </section>

          {canLog && (
            isLogged(last!) ? (
              <p className="flex items-center gap-2 text-sm text-[#047857]"><CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" /> Ya cargaste tu tiempo del {longDay(last!)}.</p>
            ) : (
              <section className="rounded-xl bg-[#f8fafc] p-3.5 flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sm flex-1 min-w-52">
                  <span>{last === today ? 'Hoy' : `El ${longDay(last!)}`} estuve</span>
                  <input type="number" inputMode="numeric" min={5} max={480} step={5} value={minutes} onChange={(e) => setMinutes(e.target.value)} aria-label="Minutos que estuviste" className="w-16 bg-white border border-[#cbd5e1] px-2 py-1.5 rounded-lg text-sm font-semibold text-center focus:outline-none focus:border-[#501f92]" />
                  <span>min</span>
                </label>
                <button type="button" disabled={logMinutes <= 0 || logMinutes > 480} onClick={() => onLogTime(logMinutes * 60, last!)} className="min-h-10 px-4 rounded-xl bg-white border border-[#c4b5fd] text-sm font-bold text-[#501f92] hover:bg-[#f5f3ff] disabled:opacity-50 cursor-pointer">
                  Cargar{logMinutes > 0 ? ` ${durationLabel(logMinutes)}` : ''}
                </button>
              </section>
            )
          )}

          <section className="space-y-3">
            <h4 className="text-base font-bold">Tareas que salieron de la reunión</h4>
            {tasks.length > 0 && (
              <ul className="divide-y divide-[#e2e8f0]">
                {tasks.map((t) => (
                  <li key={t.id}>
                    <button type="button" onClick={() => onOpenTask(t)} className="w-full py-2.5 flex items-center gap-3 text-left cursor-pointer group">
                      {isDone(t) ? <CheckCircle2 className="w-5 h-5 text-[#047857] shrink-0" aria-label="Hecho" /> : <Circle className="w-5 h-5 text-[#94a3b8] shrink-0" aria-label="Pendiente" />}
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm font-semibold ${isDone(t) ? 'text-[#64748b] line-through' : 'group-hover:text-[#501f92]'}`}>{t.title}</span>
                        <span className="block text-xs text-[#475569]">
                          {[firstName(t.assignee?.name), t.dueDate && (t.dueDate === today ? 'hoy' : formatNearDate(t.dueDate, today)), t.projectId !== meeting.projectId && t.projectName].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <ChevronRight className="w-4 h-4 text-[#94a3b8] shrink-0" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {tasks.length === 0 && (
              <p className="text-sm text-[#475569]">{canCreateTasks ? 'Todavía no hay.' : 'Todavía no hay. Las crea quien lidera la reunión.'}</p>
            )}

            {created && (
              <p role="status" data-testid="meeting-task-created" className="flex items-center gap-2 text-sm font-semibold text-[#047857]">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" /> Tarea creada{created.assignee?.name && created.assignee.name !== currentUser.name ? `. A ${firstName(created.assignee.name)} ya le llegó.` : '.'}
              </p>
            )}
            {canCreateTasks && (
              <button type="button" onClick={onCreateTask} className="min-h-10 px-3 -ml-3 inline-flex items-center gap-1.5 rounded-xl text-sm font-bold text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer">
                <Plus className="w-4 h-4" aria-hidden="true" /> {tasks.length > 0 ? 'Crear otra tarea' : 'Crear tarea'}
              </button>
            )}
          </section>

          {onOpenTeamWeek && !meeting.forClient && participants.length > 2 && (
            <section className="space-y-1">
              <h4 className="text-base font-bold">Organizar la semana</h4>
              <p className="text-sm text-[#475569]">Mueve las tareas que ya existen: de día, de persona o de fecha de entrega.</p>
              <button type="button" onClick={onOpenTeamWeek} className="min-h-10 px-3 -ml-3 inline-flex items-center gap-1.5 rounded-xl text-sm font-bold text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer">
                Abrir la semana del equipo <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </section>
          )}
        </div>

        {canManage && (
          <div className="px-5 sm:px-6 py-3 border-t border-[#e2e8f0] flex flex-wrap items-center justify-end gap-2 shrink-0">
            {askingDelete ? (
              <>
                <p className="text-sm flex-1 min-w-52">¿Eliminar la reunión? El tiempo cargado y las tareas se quedan.</p>
                <button type="button" onClick={() => setAskingDelete(false)} className="min-h-10 px-3 rounded-xl text-sm font-semibold text-[#475569] hover:bg-[#f1f5f9] cursor-pointer">No</button>
                <button type="button" onClick={onDelete} className="min-h-10 px-3 rounded-xl text-sm font-bold text-[#b91c1c] hover:bg-[#fef2f2] cursor-pointer">Sí, eliminar</button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => setAskingDelete(true)} className="min-h-10 px-3 rounded-xl text-sm font-semibold text-[#475569] hover:bg-[#f1f5f9] cursor-pointer">Eliminar</button>
                <button type="button" onClick={onEdit} className="min-h-10 px-3 rounded-xl text-sm font-bold text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer">Editar</button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
