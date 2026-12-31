/**
 * Reuniones (§56.7, 29 Dic 2026; en todos los proyectos desde el 30 Dic, §60.4): Weekly, comité, 1 a 1,
 * capacitaciones y revisiones con el cliente.
 *
 * - Es lo único que admite varias personas: una tarea tiene una sola.
 * - Pertenece a un entregable, como las tareas.
 * - Una reunión no es una tarea: no se vence ni se entrega. Sale en Mi Día con su hora cuando la persona conecta su
 *   calendario (§63), y usa primero el 20 % de la jornada que ECO deja libre.
 * - Se repite como en un calendario: una sola vez, cada semana, cada dos semanas o cada mes.
 * - Si cae en festivo, pasa al siguiente día hábil (Pao, 29 Dic 2026).
 * - Siempre se puede cambiar de día: solo esa vez, o esa y las que siguen. Lo que ya pasó no se toca.
 * - El tiempo se carga con lo que duró de verdad: desde la reunión, «Cargar horas» o «Cerrar mi día».
 * - De una reunión sí salen tareas: se crean con «Nueva tarea», como cualquier otra.
 */
import type { ProjectDeliverable, ProjectSummaryItem, TaskItem, TimeLog, UserItem } from '../types';
import { isColombianHoliday } from '../health/projectHealthEngine';
import { deliverablesInMonth, monthDeliverableName, runsByMonth } from '../schedule/monthPlan';
import { monthStartDate, taskCycleKey } from '../schedule/feeCycles';
import { toBusinessDay } from '../schedule/scheduleEngine';

export type MeetingRepeat = 'once' | 'weekly' | 'biweekly' | 'monthly';

/** Cómo se repetía antes de cambiarla de día. */
export interface MeetingRule {
  startDate: string;
  repeat: MeetingRepeat;
  until?: string;
}

export interface TeamMeeting extends MeetingRule {
  id: string;
  /** Eliminada: ya no se ve, pero su tiempo cargado sigue contando en el proyecto (§56.7). */
  isDeleted?: boolean;
  title: string;
  projectId: string;
  projectName: string;
  clientName: string;
  /** Entregable al que pertenece. Sin él, va en el del mes en que se hace («Enero 2027»). */
  deliverableId?: string;
  /** Para los meses que no tienen el suyo: el que se eligió ahí, o el que tuvo antes. */
  otherDeliverableIds?: string[];
  deliverableName?: string;
  /** Proyecto de un cliente: la ve quien ve el proyecto y su tiempo sale de las horas vendidas. */
  forClient?: boolean;
  participantIds: string[];
  /** Primera fecha (AAAA-MM-DD). El día de la semana en que se repite sale de aquí. */
  startDate: string;
  /** Hora de inicio (HH:MM), opcional. */
  time?: string;
  durationMinutes: number;
  repeat: MeetingRepeat;
  /** Último día en que se repite. Sin fecha: hasta que alguien la termine. */
  until?: string;
  createdByUserId?: string;
  /** Alguien ya la llevó a Google Calendar desde ECO, con todos los invitados: no hace falta agregarla otra vez (§60.4). */
  addedToCalendar?: boolean;
  /** Viene de Google Calendar (§63): se cambia allá y ECO solo la lee. Sin `projectId`, falta decir de qué proyecto es. */
  fromCalendar?: boolean;
  /** Enlace de la videollamada. */
  meetUrl?: string;
  /** Quien la organiza: es quien dice de qué proyecto es. Vacío si no está en ECO, por ejemplo el cliente (§63.4). */
  organizerId?: string;
  /** Invitados que no han aceptado en Google: para ellos no sale ni ocupa su día (§63.2). */
  notAcceptedIds?: string[];
  /** Evento privado: ECO solo sabe que está ocupado. */
  isPrivate?: boolean;
  /** Quien organiza dijo que no es de ningún proyecto: ocupa el tiempo y no se registra. */
  noProject?: boolean;
  /** Reglas anteriores, ya cerradas: conservan las reuniones que sí se hicieron. */
  earlier?: MeetingRule[];
  /** Cambios de una sola vez: fecha que tocaba → fecha nueva, o vacío si esa vez no se hace. */
  moved?: Record<string, string>;
}

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const ORDINALS = ['primer', 'segundo', 'tercer', 'cuarto', 'último'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// Todo en UTC: las fechas son días, no instantes
const asDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const toIso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => { const d = asDate(iso); d.setUTCDate(d.getUTCDate() + n); return toIso(d); };
const daysBetween = (a: string, b: string) => Math.round((asDate(b).getTime() - asDate(a).getTime()) / 86400000);

export const weekdayName = (iso: string) => WEEKDAYS[asDate(iso).getUTCDay()];
/** «lunes 4 de enero» */
export const longDay = (iso: string) => {
  const d = asDate(iso);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} de ${MONTHS[d.getUTCMonth()]}`;
};
export const isWeekendDay = (iso: string) => [0, 6].includes(asDate(iso).getUTCDay());

/** Semana del mes: 0 a 3; la quinta se trata como «la última», porque no todos los meses la tienen. */
const weekOfMonth = (iso: string) => Math.min(4, Math.floor((asDate(iso).getUTCDate() - 1) / 7));

function nthWeekday(year: number, month: number, weekday: number, nth: number): string {
  if (nth === 4) {
    const last = new Date(Date.UTC(year, month + 1, 0));
    last.setUTCDate(last.getUTCDate() - ((last.getUTCDay() - weekday + 7) % 7));
    return toIso(last);
  }
  const first = new Date(Date.UTC(year, month, 1));
  first.setUTCDate(1 + ((weekday - first.getUTCDay() + 7) % 7) + nth * 7);
  return toIso(first);
}

/** Los textos de «¿Se repite?», según el día elegido: como en Google Calendar. */
export function repeatOptions(startDate: string): { value: MeetingRepeat; label: string }[] {
  const wd = asDate(startDate).getUTCDay();
  return [
    { value: 'once', label: 'No se repite' },
    { value: 'weekly', label: `Cada ${WEEKDAYS[wd]}` },
    { value: 'biweekly', label: `Un ${WEEKDAYS[wd]} sí y otro no` },
    { value: 'monthly', label: `Cada mes, el ${ORDINALS[weekOfMonth(startDate)]} ${WEEKDAYS[wd]}` }
  ];
}

/** Festivo → siguiente día hábil. */
function offHoliday(iso: string): string {
  if (!isColombianHoliday(iso)) return iso;
  let day = iso;
  while (isColombianHoliday(day) || isWeekendDay(day)) day = addDays(day, 1);
  return day;
}

/** Los días que tocan según la regla, con el día en que de verdad se hace si cae en festivo. */
function ruleDates(r: MeetingRule, to: string): { planned: string; day: string }[] {
  if (r.repeat === 'once') return [{ planned: r.startDate, day: r.startDate }];
  const out: { planned: string; day: string }[] = [];
  const start = asDate(r.startDate);
  const nth = weekOfMonth(r.startDate);
  const step = r.repeat === 'weekly' ? 7 : 14;
  for (let i = 0; i < 2000; i += 1) {
    const planned = r.repeat === 'monthly'
      ? nthWeekday(start.getUTCFullYear(), start.getUTCMonth() + i, start.getUTCDay(), nth)
      : addDays(r.startDate, i * step);
    if (planned > to) break;
    const day = offHoliday(planned);
    if (!r.until || day <= r.until) out.push({ planned, day });
  }
  return out;
}

/** Fechas de la reunión entre dos días, incluidos. La que no se repite se respeta tal cual, aunque sea festivo. */
export function meetingDates(m: TeamMeeting, from: string, to: string): string[] {
  const horizon = m.moved ? addDays(to, 60) : to;
  const days = [...(m.earlier || []), m]
    .flatMap((r) => ruleDates(r, horizon))
    .map(({ day }) => m.moved?.[day] ?? day)
    .filter((day) => day && day >= from && day <= to);
  return [...new Set(days)].sort();
}

/** Mover solo una vez, o que esa vez no se haga (`to` vacío). */
export function moveOnce(m: TeamMeeting, occurrence: string, to: string): TeamMeeting {
  if (m.repeat === 'once') return to ? { ...m, startDate: to } : m;
  // Si esa fecha ya venía de un cambio, se corrige el mismo cambio
  const original = Object.keys(m.moved || {}).find((k) => m.moved![k] === occurrence) || occurrence;
  const moved = { ...m.moved, [original]: to };
  if (to === original) delete moved[original];
  return { ...m, moved: Object.keys(moved).length ? moved : undefined };
}

/** Cambiar el día (o cada cuánto) desde una reunión en adelante. Las anteriores quedan como estaban. */
export function changeFrom(m: TeamMeeting, occurrence: string | null, next: MeetingRule): TeamMeeting {
  // Si esa reunión ya venía movida, manda el día que le tocaba: así el cambio anterior no queda vivo
  const planned = Object.keys(m.moved || {}).find((k) => m.moved![k] === occurrence) || occurrence;
  const cut = planned && planned < next.startDate ? planned : next.startDate;
  const old: MeetingRule = { startDate: m.startDate, repeat: m.repeat, until: m.until && m.until < cut ? m.until : addDays(cut, -1) };
  const keepsHistory = m.repeat === 'once' ? m.startDate < cut : old.until! >= m.startDate;
  const moved = Object.fromEntries(Object.entries(m.moved || {}).filter(([day]) => day < cut));
  const earlier = [...(m.earlier || []), ...(keepsHistory ? [old] : [])];
  return { ...m, ...next, earlier: earlier.length ? earlier : undefined, moved: Object.keys(moved).length ? moved : undefined };
}

export const nextMeetingDate = (m: TeamMeeting, today: string): string | null => meetingDates(m, today, addDays(today, 400))[0] || null;

/** La última que ya pasó o es hoy: es la que se registra y de donde salen las tareas. */
export function lastMeetingDate(m: TeamMeeting, today: string): string | null {
  const list = meetingDates(m, addDays(today, -120), today);
  return list[list.length - 1] || null;
}

/** «Cada lunes · 9:00 a. m. · 1 h», o la fecha si es una sola vez. */
export function meetingWhen(m: Pick<TeamMeeting, 'startDate' | 'repeat' | 'time' | 'durationMinutes'>): string {
  const rule = m.repeat === 'once' ? longDay(m.startDate) : repeatOptions(m.startDate).find((o) => o.value === m.repeat)!.label;
  return [rule.charAt(0).toUpperCase() + rule.slice(1), m.time && timeLabel(m.time), durationLabel(m.durationMinutes)].filter(Boolean).join(' · ');
}

export function timeLabel(time: string): string {
  const [h, min] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(min).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`;
}

export function durationLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const min = minutes % 60;
  return [h > 0 && `${h} h`, min > 0 && `${min} min`].filter(Boolean).join(' ') || '0 min';
}

/** Festivos próximos que corren la reunión: «El lunes 11 de enero es festivo: pasa al martes 12 de enero». */
export function holidayShifts(m: TeamMeeting, today: string): { from: string; to: string }[] {
  return ruleDates(m, addDays(today, 35))
    .filter(({ planned, day }) => planned !== day && day >= today && m.moved?.[day] === undefined)
    .map(({ planned, day }) => ({ from: planned, to: day }));
}

/** El día que toca según la regla para la próxima reunión: es el que se ve al editar. */
export function nextPlannedDay(m: TeamMeeting, today: string): string {
  return ruleDates(m, addDays(today, 400)).find(({ day }) => day >= today)?.planned || m.startDate;
}

export const isParticipant = (m: TeamMeeting, userId?: string) => Boolean(userId) && m.participantIds.includes(userId!);

/** Va a la reunión: está invitada y, si viene de Google, la aceptó. */
export const attends = (m: TeamMeeting, userId?: string) => isParticipant(m, userId) && !m.notAcceptedIds?.includes(userId!);

/** Reuniones de la persona en un día. */
export const myMeetingsOn = (meetings: TeamMeeting[], userId: string | undefined, iso: string) =>
  meetings
    .filter((m) => attends(m, userId) && meetingDates(m, iso, iso).length > 0)
    .sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || a.title.localeCompare(b.title, 'es'));

/** ¿Ya registró su tiempo de esa fecha? */
export const hasMeetingLog = (logs: TimeLog[], meetingId: string, userId: string | undefined, iso: string, dayOf: (l: TimeLog) => string | null | undefined) =>
  logs.some((l) => !l.isDeleted && l.meetingId === meetingId && l.userId === userId && dayOf(l) === iso);

/** Registro de tiempo de una reunión. Suma al día de la persona; cuenta como gestión o, si es de un cliente, en sus horas. */
/** El registro de tiempo toma de la reunión el proyecto, el cliente y quién ve el nombre. */
const meetingLogPlace = (m: TeamMeeting): Pick<TimeLog, 'clientName' | 'projectName' | 'categoryType' | 'privateTo'> => ({
  clientName: m.clientName,
  projectName: m.projectName,
  // El nombre de un 1 a 1 solo lo ven esas dos personas, también en sus horas
  privateTo: isOneOnOne(m) ? [...m.participantIds, ...(m.createdByUserId ? [m.createdByUserId] : [])] : undefined,
  categoryType: m.forClient ? 'client' : 'internal'
});

/** Se corrigió el proyecto de estas reuniones: las horas ya cargadas pasan con ellas. */
export const moveMeetingLogs = (logs: TimeLog[], meetings: TeamMeeting[]): TimeLog[] =>
  logs.map((l) => {
    const m = l.meetingId ? meetings.find((x) => x.id === l.meetingId) : undefined;
    return m ? { ...l, ...meetingLogPlace(m) } : l;
  });

export function buildMeetingLog(m: TeamMeeting, user: UserItem, seconds: number, date: string, note?: string): Omit<TimeLog, 'id'> {
  return {
    taskId: m.id,
    meetingId: m.id,
    taskTitle: m.title,
    ...meetingLogPlace(m),
    userId: user.id,
    userName: user.name,
    userInitials: user.initials,
    userAvatarBg: user.avatarBg,
    durationSeconds: seconds,
    source: 'manual',
    description: note || undefined,
    note: note || '',
    isLiveTimer: false,
    date,
    createdAt: new Date().toISOString()
  };
}

/** Las tareas que salieron de la reunión. Pendientes primero, por fecha. */
export function meetingTasks(tasks: TaskItem[], meetingId: string): TaskItem[] {
  const done = (t: TaskItem) => Boolean(t.completed) || t.status === 'Done' || t.status === 'completed';
  return tasks
    .filter((t) => t.meetingId === meetingId && !t.isArchived)
    .sort((a, b) => Number(done(a)) - Number(done(b)) || (a.dueDate || '').localeCompare(b.dueDate || ''));
}

export interface MeetingDraft {
  title: string;
  participantIds: string[];
  startDate: string;
  time: string;
  durationMinutes: number;
  repeat: MeetingRepeat;
  until: string;
}

/** Qué falta para guardar, en palabras. Vacío: se puede guardar. */
export function meetingProblem(d: MeetingDraft): string {
  const missing = [!d.title.trim() && 'el nombre', d.participantIds.length === 0 && 'los participantes', !d.startDate && 'el día', d.durationMinutes <= 0 && 'cuánto dura'].filter(Boolean);
  if (missing.length) return `Falta ${missing.join(', ')}.`;
  if (d.repeat !== 'once' && d.until && d.until < d.startDate) return 'La fecha final no puede ser antes de la primera reunión.';
  return '';
}


/** Un 1 a 1 es de dos y en un proyecto interno: solo lo ven ellos. Las demás las ve quien ve el proyecto. */
export const isOneOnOne = (m: Pick<TeamMeeting, 'participantIds' | 'forClient'>) => m.participantIds.length === 2 && !m.forClient;
export const canSeeMeeting = (m: TeamMeeting, userId?: string) => !isOneOnOne(m) || isParticipant(m, userId) || Boolean(userId && m.createdByUserId === userId);

/** El nombre de un registro de tiempo para quien lo mira: el de un 1 a 1 ajeno no se muestra. */
export const logTitle = (l: TimeLog, viewerId?: string) => (l.privateTo && !(viewerId && l.privateTo.includes(viewerId)) ? 'Reunión' : l.taskTitle || '');

/** Las que siguen en ese mes: se muestran al prepararlo, para quitar las que ya no van (§56.6). */
export const meetingsInMonth = (meetings: TeamMeeting[], projectId: string, start: string, end: string, viewerId?: string) =>
  meetings.filter((m) => m.projectId === projectId && m.repeat !== 'once' && canSeeMeeting(m, viewerId) && meetingDates(m, start, end).length > 0);

/** Las del proyecto; si va por meses, las que se hacen en ese mes del contrato. */
export function meetingsShownIn(meetings: TeamMeeting[], projectId: string, monthKey?: string | null, contractStart?: string | null): TeamMeeting[] {
  const own = meetings.filter((m) => m.projectId === projectId);
  if (!monthKey) return own;
  const [y, mo] = monthKey.split('-').map(Number);
  const nextKey = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
  return own.filter((m) => meetingDates(m, monthStartDate(monthKey, contractStart), addDays(monthStartDate(nextKey, contractStart), -1)).length > 0);
}

/** Deja de repetirse desde ese día. Lo que ya se hizo queda igual. */
export const stopFrom = (m: TeamMeeting, day: string): TeamMeeting => {
  const last = addDays(day, -1);
  const changes = Object.entries(m.moved || {});
  // Pasada a después del corte: esa vez ya no se hace, y no vuelve a su día original
  const moved = Object.fromEntries(changes.filter(([planned]) => planned < day).map(([planned, to]) => [planned, to < day ? to : '']));
  // Adelantada a antes del corte: se conserva como una reunión de una sola vez
  const advanced: MeetingRule[] = changes.filter(([planned, to]) => planned >= day && to && to < day).map(([, to]) => ({ startDate: to, repeat: 'once' }));
  const earlier = [
    ...(m.earlier || []).filter((r) => r.startDate < day).map((r) => (r.repeat !== 'once' && (!r.until || r.until > last) ? { ...r, until: last } : r)),
    ...advanced
  ];
  return { ...m, until: last, earlier: earlier.length ? earlier : undefined, moved: Object.keys(moved).length ? moved : undefined };
};

const firstName = (name: string) => name.trim().split(' ')[0];
/** «Una con cada persona»: una reunión aparte por persona, cada una con su día, su tiempo y sus tareas. */
export function oneWithEach(m: TeamMeeting, me: Pick<UserItem, 'id' | 'name'>, people: Pick<UserItem, 'id' | 'name'>[]): TeamMeeting[] {
  const generic = /^1\s*(a|:|-)\s*1\b/i.test(m.title);
  return people.filter((u) => u.id !== me.id).map((u, i) => ({
    ...m,
    id: `${m.id}-${i + 1}`,
    title: generic ? `1 a 1 · ${firstName(me.name)} y ${firstName(u.name)}` : `${m.title} · ${firstName(u.name)}`,
    participantIds: [me.id, u.id]
  }));
}

/**
 * En cuál de los entregables que se están viendo va la reunión: el suyo; si se repite y ya es otro mes, el que se llama
 * igual, o el de ese mes. Vacío si ese mes no lo tiene.
 */
export function meetingDeliverableId(m: Pick<TeamMeeting, 'deliverableId' | 'deliverableName' | 'otherDeliverableIds'>, shown: Pick<ProjectDeliverable, 'id' | 'name'>[], all: Pick<ProjectDeliverable, 'name'>[], monthKey: string): string {
  const same = (a?: string, b?: string) => Boolean(a && b) && a!.trim().toLowerCase() === b!.trim().toLowerCase();
  const own = shown.find((d) => d.id === m.deliverableId) || shown.find((d) => same(d.name, m.deliverableName)) || shown.find((d) => m.otherDeliverableIds?.includes(d.id));
  if (own) return own.id;
  const month = monthKey && monthDeliverableName(all, monthKey);
  return (month && shown.find((d) => same(d.name, month))?.id) || '';
}

/** Dónde puede ir una reunión de ese día. `monthName`: el equipo lleva un entregable por mes («Enero 2027») y no hay que elegir. */
export function meetingPlaces(project: ProjectSummaryItem, tasks: TaskItem[], day: string): { deliverables: ProjectDeliverable[]; monthName: string } {
  const monthKey = runsByMonth(project) && day ? taskCycleKey({ scheduledDate: day }, project.contractStartDate) : '';
  const deliverables = deliverablesInMonth(project, monthKey, tasks.filter((t) => t.projectId === project.id));
  const name = monthKey ? monthDeliverableName(project.deliverables || [], monthKey) : '';
  return { deliverables, monthName: name && deliverables.every((d) => d.name === name) ? name : '' };
}

/** El entregable de un mes que no tiene el suyo. En los demás meses la reunión se queda donde estaba. */
export const withOtherDeliverable = (m: TeamMeeting, d: Pick<ProjectDeliverable, 'id'>): TeamMeeting =>
  ({ ...m, otherDeliverableIds: Array.from(new Set([...(m.otherDeliverableIds || []), d.id])) });

/** Cambia el entregable de la reunión. Un mes que no tiene el nuevo conserva el anterior. */
export function withDeliverable(m: TeamMeeting, d?: Pick<ProjectDeliverable, 'id' | 'name'>): TeamMeeting {
  if (m.deliverableId === d?.id) return m;
  const earlier = [...(m.otherDeliverableIds || []), m.deliverableId].filter((id): id is string => Boolean(id) && id !== d?.id);
  return { ...m, deliverableId: d?.id, deliverableName: d?.name, otherDeliverableIds: earlier.length ? Array.from(new Set(earlier)) : undefined };
}

/** El entregable de la reunión en ese día: es el que propone «Nueva tarea» cuando se crea desde ella (§56.7). */
export function meetingDeliverableName(m: TeamMeeting, project: ProjectSummaryItem, tasks: TaskItem[], today: string): string {
  const month = runsByMonth(project) ? taskCycleKey({ scheduledDate: toBusinessDay(today) }, project.contractStartDate) : '';
  const shown = deliverablesInMonth(project, month, tasks.filter((t) => t.projectId === project.id));
  const id = meetingDeliverableId(m, shown, project.deliverables || [], month);
  return shown.find((d) => d.id === id)?.name || '';
}

/**
 * Enlace que abre Google Calendar con la reunión ya escrita: nombre, hora, cada cuánto y los invitados. La persona
 * solo pulsa «Guardar» y Google envía las invitaciones. ECO no se conecta a ningún calendario ni guarda nada.
 */
export function googleCalendarUrl(m: TeamMeeting, guests: Pick<UserItem, 'email'>[], today: string): string {
  const day = m.repeat === 'once' ? m.startDate : nextPlannedDay(m, today);
  const compact = (iso: string) => iso.replace(/-/g, '');
  let dates = `${compact(day)}/${compact(addDays(day, 1))}`;
  if (m.time) {
    const start = asDate(day);
    const [h, min] = m.time.split(':').map(Number);
    start.setUTCHours(h, min);
    const end = new Date(start.getTime() + m.durationMinutes * 60000);
    const stamp = (d: Date) => `${d.toISOString().slice(0, 19).replace(/[-:]/g, '')}`;
    dates = `${stamp(start)}/${stamp(end)}`;
  }
  const wd = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][asDate(day).getUTCDay()];
  const week = weekOfMonth(day);
  const rule = m.repeat === 'monthly' ? `FREQ=MONTHLY;BYDAY=${week === 4 ? -1 : week + 1}${wd}` : m.repeat === 'biweekly' ? `FREQ=WEEKLY;INTERVAL=2;BYDAY=${wd}` : `FREQ=WEEKLY;BYDAY=${wd}`;
  const params = new URLSearchParams({ action: 'TEMPLATE', text: m.title, dates, ctz: 'America/Bogota', details: `${m.clientName} · ${m.projectName}` });
  if (m.repeat !== 'once') params.set('recur', `RRULE:${rule}${m.until ? `;UNTIL=${compact(m.until)}T235959Z` : ''}`);
  const emails = guests.map((g) => g.email).filter(Boolean);
  if (emails.length) params.set('add', emails.join(','));
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
