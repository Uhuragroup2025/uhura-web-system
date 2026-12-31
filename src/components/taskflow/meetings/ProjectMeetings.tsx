import React from 'react';
import { CalendarClock, ChevronRight, Plus } from 'lucide-react';
import type { ProjectDeliverable, TaskItem, UserItem } from '../types';
import { UserAvatar } from '../UserAvatar';
import { todayLocalIso } from '../schedule/scheduleEngine';
import { formatNearDate } from '../../../utils/formatters';
import { isOneOnOne, meetingTasks, meetingWhen, nextMeetingDate, type TeamMeeting } from './teamMeetings';

/** Reuniones y sus acciones, para el proyecto. */
export interface ProjectMeetingsApi {
  meetings: TeamMeeting[];
  /** También las eliminadas: su tiempo sigue contando. */
  withHours: TeamMeeting[];
  /** Horas registradas en las reuniones del proyecto: suman a sus horas cargadas. Con mes, solo las de ese mes. */
  loggedHours: (projectId: string, monthKey?: string) => number;
  /** Horas registradas en una reunión. */
  meetingHours: (meetingId: string, monthKey?: string) => number;
  onOpen: (id: string) => void;
  /** `monthKey`: el mes que se está viendo, para proponer una fecha de ese mes. */
  onCreate: (projectId: string, title?: string, monthKey?: string, deliverableId?: string) => void;
  /** Dejan de repetirse desde ese día. */
  onStop: (ids: string[], fromDay: string) => void;
}

/** Una reunión en la lista: cuándo es, quiénes van y qué quedó por hacer. */
export const MeetingRow: React.FC<{ meeting: TeamMeeting; users: UserItem[]; tasks: TaskItem[]; hours?: number; onOpen: () => void; className?: string }> = ({ meeting: m, users, tasks, hours = 0, onOpen, className = 'py-3' }) => {
  const today = todayLocalIso();
  const next = nextMeetingDate(m, today);
  const people = users.filter((u) => m.participantIds.includes(u.id));
  const open = meetingTasks(tasks, m.id).filter((t) => !t.completed).length;
  return (
    <button type="button" onClick={onOpen} className={`w-full flex items-center gap-3 text-left cursor-pointer group ${className}`}>
      <CalendarClock className="w-5 h-5 text-[#501f92] shrink-0" aria-label="Reunión" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-[#0f172a] group-hover:text-[#501f92]">{m.title}</span>
        <span className="block text-xs text-[#475569]">{meetingWhen(m)}{isOneOnOne(m) && ' · Solo la ven ustedes dos'}</span>
        <span className="block text-xs text-[#475569]">
          {[
            next ? (next === today ? 'Es hoy' : m.repeat !== 'once' && `Próxima: ${formatNearDate(next, today)}`) : 'Ya terminó',
            open > 0 && `${open} ${open === 1 ? 'tarea' : 'tareas'} por hacer`,
            hours > 0 && `${hours.toLocaleString('es-CO', { maximumFractionDigits: 1 })} h cargadas`
          ].filter(Boolean).join(' · ')}
        </span>
      </span>
      <span className="hidden sm:flex items-center -space-x-1.5" title={people.map((u) => u.name).join(', ')}>
        {people.slice(0, 4).map((u) => <UserAvatar key={u.id} user={u} size="custom" className="w-7 h-7 rounded-full text-[10px] ring-2 ring-white" />)}
        {people.length > 4 && <span className="pl-3 text-xs font-semibold text-[#475569]">+{people.length - 4}</span>}
      </span>
      <ChevronRight className="w-4 h-4 text-[#94a3b8] shrink-0" aria-hidden="true" />
    </button>
  );
};

/**
 * Las reuniones que no se ven dentro de un entregable: porque ese mes todavía no lo tiene, o porque se está mirando
 * el tablero o la lista de tareas.
 */
export const ProjectMeetings: React.FC<{
  projectId: string;
  rows: TeamMeeting[];
  api: ProjectMeetingsApi;
  users: UserItem[];
  tasks: TaskItem[];
  canCreate: boolean;
  monthKey?: string;
}> = ({ projectId, rows, api, users, tasks, canCreate, monthKey }) => (
  <section className="bg-white rounded-2xl border border-[#e2e8f0] p-4 sm:p-5">
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-base font-bold text-[#0f172a]">Reuniones</h3>
      {canCreate && (
        <button type="button" onClick={() => api.onCreate(projectId, undefined, monthKey)} className="min-h-10 px-3 inline-flex items-center gap-1.5 rounded-xl text-sm font-bold text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer">
          <Plus className="w-4 h-4" aria-hidden="true" /> Reunión
        </button>
      )}
    </div>
    {rows.length === 0 ? (
      <p className="text-sm text-[#475569] mt-1">Aquí van las que se repiten, como el Weekly o los 1 a 1. Salen en Mi Día de quien conectó su calendario.</p>
    ) : (
      <ul className="mt-2 divide-y divide-[#e2e8f0]">
        {rows.map((m) => <li key={m.id}><MeetingRow meeting={m} users={users} tasks={tasks} hours={api.meetingHours(m.id, monthKey)} onOpen={() => api.onOpen(m.id)} /></li>)}
      </ul>
    )}
  </section>
);

/** Horas de reunión de cada entregable, para que sume lo mismo que el proyecto. Cuenta todas, también las privadas. */
export function deliverableMeetingHours(api: ProjectMeetingsApi, projectId: string, placeOf: (m: TeamMeeting) => string, deliverable: Pick<ProjectDeliverable, 'id'>, monthKey?: string): number {
  return api.withHours.filter((m) => m.projectId === projectId && placeOf(m) === deliverable.id).reduce((sum, m) => sum + api.meetingHours(m.id, monthKey), 0);
}
