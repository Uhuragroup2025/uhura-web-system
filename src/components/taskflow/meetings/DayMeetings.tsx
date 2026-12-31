import React, { useEffect, useState } from 'react';
import { CalendarDays, Lock, Video, X } from 'lucide-react';
import { RowAction } from '../TaskLook';
import { formatWorkedTime } from '../../../utils/formatters';
import { asksProject, choosesProject, isLoggable, meetingLabel, meetingMoment, startsIn, type MeetingMark } from './calendarMeetings';
import { durationLabel, timeLabel, type TeamMeeting } from './teamMeetings';

/** La hora de ahora, al minuto: «Unirse» resalta cuando toca. */
function useMinute(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export interface DayMeetingsProps {
  connected: boolean;
  /** Las de hoy, por hora. */
  meetings: TeamMeeting[];
  isLogged: (m: TeamMeeting) => boolean;
  onConnect: () => void;
  /** «Ahora no»: no se vuelve a ofrecer en Mi Día. */
  onDismissConnect?: () => void;
  onOpen: (m: TeamMeeting) => void;
  /** Guarda el tiempo previsto en su proyecto; si aún no tiene, primero lo pide. */
  onLog: (m: TeamMeeting) => void;
  /** Pulsó «Unirse», o dijo «No asistí» (§63.8). */
  markOf: (m: TeamMeeting) => MeetingMark | undefined;
  onJoin: (m: TeamMeeting) => void;
  onMissed: (m: TeamMeeting) => void;
  onChooseProject: (m: TeamMeeting) => void;
}

const ask = 'relative font-medium text-[#501f92] hover:underline cursor-pointer before:absolute before:-inset-x-1.5 before:-inset-y-3';

/** Reuniones de hoy en Mi Día (§63.2): por hora, en renglones cortos. Las que ya se registraron salen de la lista. */
export const DayMeetings: React.FC<DayMeetingsProps & { currentUserId?: string }> = ({ connected, meetings, isLogged, onConnect, onDismissConnect, onOpen, onLog, markOf, onJoin, onMissed, onChooseProject, currentUserId }) => {
  const now = useMinute();
  if (!connected) {
    return onDismissConnect ? (
      <section data-testid="connect-calendar" aria-label="Conectar mi calendario" className="bg-white rounded-2xl pl-4 sm:pl-5 pr-2 py-1 border border-[#e2e8f0] flex items-center gap-2.5">
        <CalendarDays className="w-4 h-4 shrink-0 text-[#501f92]" aria-hidden="true" />
        <p className="flex-1 min-w-0 text-sm text-[#0f172a]">Ve aquí tus reuniones de Google Calendar</p>
        <RowAction onClick={onConnect} label="Conectar mi calendario">Conectar</RowAction>
        <button type="button" onClick={onDismissConnect} aria-label="Ahora no" title="Ahora no" className="w-11 h-11 -ml-2 shrink-0 inline-flex items-center justify-center rounded-xl text-[#64748b] hover:bg-[#f1f5f9] cursor-pointer"><X className="w-4 h-4" aria-hidden="true" /></button>
      </section>
    ) : null;
  }
  const rows = meetings
    .map((m) => ({ m, moment: meetingMoment(m, now) }))
    .filter(({ m, moment }) => !isLogged(m) && !(moment === 'past' && !isLoggable(m) && !asksProject(m, currentUserId)));
  if (rows.length === 0) return null;
  return (
    <section aria-label="Reuniones de hoy" data-testid="day-meetings" className="space-y-3">
      <div className="flex items-baseline gap-2.5 px-1">
        <h3 className="flex-1 text-lg leading-6 font-semibold tracking-tight text-[#0f172a]">Reuniones</h3>
        <span className="text-sm text-[#475569]">{formatWorkedTime(rows.reduce((s, { m }) => s + m.durationMinutes / 60, 0))}</span>
      </div>
      <ul className="rounded-2xl border border-[#e2e8f0] bg-white divide-y divide-[#f1f5f9]">
        {rows.map(({ m, moment }) => {
          const asks = asksProject(m, currentUserId);
          const opens = Boolean(m.projectId);
          const joinedAt = markOf(m)?.joinedAt;
          const soon = joinedAt || m.isPrivate ? '' : startsIn(m, now);
          const started = soon !== '' && !soon.startsWith('Empieza en');
          const canLog = moment === 'past' && (isLoggable(m) || asks);
          const title = meetingLabel(m, currentUserId);
          const name = <span className={`block text-[15px] leading-5 font-medium ${moment === 'past' || m.isPrivate ? 'text-[#475569]' : 'text-[#0f172a]'} ${opens ? 'group-hover:text-[#501f92]' : ''}`}>{title}</span>;
          return (
            <li key={m.id} data-meeting={m.id} data-moment={moment} className={`flex items-center gap-3 pl-4 pr-2 sm:pl-5 py-1.5 min-h-14 first:rounded-t-2xl last:rounded-b-2xl ${started ? 'bg-[#f5f3ff] eco-meeting-now' : ''}`}>
              {/* Celular: la hora va arriba del nombre, para que el texto no se apriete */}
              <div className="flex-1 min-w-0 sm:flex sm:items-center sm:gap-3">
              <span className={`block sm:w-[78px] shrink-0 text-[13px] sm:text-sm tabular-nums ${moment === 'now' ? 'font-semibold text-[#501f92]' : 'text-[#475569]'}`}>{m.time ? timeLabel(m.time) : 'Hoy'}</span>
              <div className="flex-1 min-w-0">
                {opens ? <button type="button" onClick={() => onOpen(m)} className="relative block w-full text-left cursor-pointer group before:absolute before:inset-x-0 before:-inset-y-2">{name}</button> : name}
                <p className="text-[13px] leading-[18px] text-[#5b6779] mt-0.5">
                  {soon && <><span className="font-semibold text-[#501f92]">{soon}</span> · </>}
                  {durationLabel(m.durationMinutes)}
                  {asks && <> · <button type="button" onClick={() => onChooseProject(m)} className={ask}>Elegir proyecto</button></>}
                  {m.noProject && choosesProject(m, currentUserId) && <> · Sin proyecto · <button type="button" onClick={() => onChooseProject(m)} className={ask}>Cambiar</button></>}
                  {!asks && m.projectId && ` · ${m.projectName}`}
                  {joinedAt && ` · Te uniste a las ${timeLabel(joinedAt)}`}
                </p>
              </div>
              </div>
              {moment === 'past'
                ? canLog && (joinedAt
                  ? <button type="button" onClick={() => onLog(m)} aria-label={`Cargar ${durationLabel(m.durationMinutes)} de ${title}`} className="relative shrink-0 h-9 px-3.5 mr-2 sm:mr-3 rounded-xl text-sm font-medium bg-[#501f92] hover:bg-[#3f1873] text-white cursor-pointer before:absolute before:inset-x-0 before:-inset-y-1">Cargar {durationLabel(m.durationMinutes)}</button>
                  : <span className="flex items-center shrink-0">
                      <RowAction onClick={() => onLog(m)} label={`Cargar ${durationLabel(m.durationMinutes)} de ${title}`}>Cargar<span className="hidden sm:inline">{durationLabel(m.durationMinutes)}</span></RowAction>
                      <button type="button" onClick={() => onMissed(m)} aria-label={`No asistí a ${title}`} title="No asistí" className="w-11 h-11 -ml-2 shrink-0 inline-flex items-center justify-center rounded-xl text-[#64748b] hover:bg-[#f1f5f9] cursor-pointer"><X className="w-4 h-4" aria-hidden="true" /></button>
                    </span>)
                : m.meetUrl
                ? <a href={m.meetUrl} target="_blank" rel="noopener noreferrer" onClick={() => onJoin(m)} aria-label={`Unirse a ${title}`} className={`relative shrink-0 inline-flex items-center gap-1.5 text-sm font-medium before:absolute before:inset-x-0 before:-inset-y-1 ${moment === 'now' && !joinedAt ? 'h-9 px-3.5 mr-2 sm:mr-3 rounded-xl bg-[#501f92] hover:bg-[#3f1873] text-white' : 'h-9 px-3 rounded-xl text-[#501f92] hover:bg-[#f5f3ff]'}`}><Video className="w-4 h-4" aria-hidden="true" /> Unirse</a>
                : m.isPrivate && <Lock className="w-4 h-4 mr-3 shrink-0 text-[#94a3b8]" aria-label="Privado" />}
            </li>
          );
        })}
      </ul>
    </section>
  );
};
