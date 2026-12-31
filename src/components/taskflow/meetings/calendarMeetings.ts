/**
 * Reuniones de Google Calendar en ECO (§63, 30 Dic 2026). Pendiente de la aprobación de Ana.
 *
 * - Cada persona conecta su calendario una vez, solo para leer. Sin conectar, ECO no muestra ni descuenta nada.
 * - Solo salen las que la persona aceptó en Google. Sin responder, «Quizás» o «No» no salen ni ocupan su día.
 * - Lo privado llega como «Ocupado», sin nombre.
 * - Quien organiza dice una vez de qué proyecto es y vale para toda la serie. Si no está en ECO, cualquiera que la aceptó. ECO lo propone por el nombre.
 * - En Mi Día van por hora; no se vencen ni se completan. Al terminar se registra el tiempo.
 */
import type { ProjectDeliverable, ProjectSummaryItem, TimeLog, UserItem } from '../types';
import { isInternalProject } from '../types';
import { attends, isOneOnOne, isParticipant, meetingDates, withDeliverable, withOtherDeliverable, type TeamMeeting } from './teamMeetings';

export type DayMeetings = Map<string, TeamMeeting[]>;
const keyOf = (userId: string, iso: string) => `${userId}|${iso}`;
const byTime = (a: TeamMeeting, b: TeamMeeting) => (a.time || '99').localeCompare(b.time || '99') || a.title.localeCompare(b.title, 'es');

/** Reuniones de cada persona por día. Solo de quienes conectaron su calendario. */
export function meetingsByDay(meetings: TeamMeeting[], connected: (userId: string) => boolean, from: string, to: string, missed: (userId: string, meetingId: string, iso: string) => boolean = () => false): DayMeetings {
  const out: DayMeetings = new Map();
  meetings.forEach((m) => {
    const people = m.participantIds.filter((id) => attends(m, id) && connected(id));
    if (people.length === 0) return;
    meetingDates(m, from, to).forEach((iso) => people.forEach((id) => {
      if (missed(id, m.id, iso)) return;
      const k = keyOf(id, iso);
      out.set(k, [...(out.get(k) || []), m]);
    }));
  });
  out.forEach((list) => list.sort(byTime));
  return out;
}
export const meetingsOfDay = (days: DayMeetings, userId: string | undefined, iso: string): TeamMeeting[] => (userId && days.get(keyOf(userId, iso))) || [];

/** Horas que la persona ya registró en esa reunión, ese día. */
export const meetingLoggedHours = (logs: TimeLog[], meetingId: string, userId: string | undefined, iso: string, dayOf: (l: TimeLog) => string | null | undefined): number =>
  logs.filter((l) => !l.isDeleted && l.meetingId === meetingId && l.userId === userId && dayOf(l) === iso).reduce((s, l) => s + (l.durationSeconds || 0) / 3600, 0);

/** Minutos de reunión sin contar dos veces las que se cruzan: nadie está en dos a la vez. */
function busyHours(list: { time?: string; hours: number }[]): number {
  const loose = list.filter((m) => !m.time).reduce((s, m) => s + m.hours, 0);
  let end = -1;
  let total = 0;
  list.filter((m) => m.time).map((m) => { const [h, min] = m.time!.split(':').map(Number); return { from: h + min / 60, to: h + min / 60 + m.hours }; })
    .sort((a, b) => a.from - b.from)
    .forEach((x) => { total += Math.max(0, x.to - Math.max(x.from, end)); end = Math.max(end, x.to); });
  return loose + total;
}

/** Cada persona con el tiempo de sus reuniones por día: así Mi Día, Capacidad y los avisos al asignar usan lo mismo. */
export function withMeetingTime(users: UserItem[], days: DayMeetings, logs: TimeLog[], todayIso: string, dayOf: (l: TimeLog) => string | null | undefined): UserItem[] {
  const byUser = new Map<string, NonNullable<UserItem['meetingDays']>>();
  days.forEach((list, k) => {
    const [userId, iso] = k.split('|');
    let logged = 0;
    const real = list.map((m) => {
      const done = iso === todayIso ? meetingLoggedHours(logs, m.id, userId, iso, dayOf) : 0;
      logged += done;
      // Ya registrada: cuenta lo que duró de verdad
      return { time: m.time, hours: done > 0 ? done : m.durationMinutes / 60 };
    });
    const mine = byUser.get(userId) || {};
    mine[iso] = { hours: busyHours(real), logged };
    byUser.set(userId, mine);
  });
  return users.map((u) => (byUser.has(u.id) || u.meetingDays ? { ...u, meetingDays: byUser.get(u.id) } : u));
}

/** Falta decir de qué proyecto es. Lo dice quien la organiza; si no está en ECO (la creó el cliente), cualquiera que la aceptó. */
export const needsProject = (m: TeamMeeting) => Boolean(m.fromCalendar) && !m.projectId && !m.isPrivate && !m.noProject;
/** Le toca decir dónde va, o corregirlo después. */
export const choosesProject = (m: TeamMeeting, userId?: string) => Boolean(m.fromCalendar) && !m.isPrivate && Boolean(userId) && (m.organizerId ? m.organizerId === userId : attends(m, userId));
export const asksProject = (m: TeamMeeting, userId?: string) => needsProject(m) && choosesProject(m, userId);
/** Se puede registrar su tiempo: tiene proyecto. */
export const isLoggable = (m: TeamMeeting) => Boolean(m.projectId);

/** El nombre para quien mira: lo privado y lo que aún no tiene proyecto no se cuenta a los demás. */
export function meetingLabel(m: TeamMeeting, viewerId?: string): string {
  if (m.isPrivate) return 'Ocupado';
  if (isParticipant(m, viewerId)) return m.title;
  if (!m.projectId) return 'Ocupado';
  return isOneOnOne(m) ? 'Reunión' : m.title;
}

/** Quien organiza eligió el proyecto y el entregable: vale para toda la serie y para todos los invitados. */
export const withProject = (m: TeamMeeting, project: ProjectSummaryItem | null, deliverable?: Pick<ProjectDeliverable, 'id' | 'name'>): TeamMeeting =>
  // Ya tenía uno y ese mes no existe: el elegido vale para los meses en que falte, sin mover los demás
  project && deliverable && m.projectId === project.id && m.deliverableId
    ? withOtherDeliverable(m, deliverable)
    : project
    ? { ...withDeliverable(m.projectId === project.id ? m : { ...m, deliverableId: undefined, deliverableName: undefined, otherDeliverableIds: undefined }, deliverable), projectId: project.id, projectName: project.name, clientName: project.clientName, forClient: !isInternalProject(project), noProject: undefined }
    : { ...m, projectId: '', projectName: '', clientName: '', forClient: undefined, deliverableId: undefined, deliverableName: undefined, otherDeliverableIds: undefined, noProject: true };

/** Se eligió mal: queda solo el nuevo, en toda la serie. */
export const correctProject = (m: TeamMeeting, project: ProjectSummaryItem | null, deliverable?: Pick<ProjectDeliverable, 'id' | 'name'>): TeamMeeting =>
  withProject({ ...m, deliverableId: undefined, deliverableName: undefined, otherDeliverableIds: undefined }, project, deliverable);

const words = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/);
/** Palabras que están en muchos proyectos: no dicen de cuál es. */
const COMMON = new Set(['fee', 'mensual', 'proyecto', 'cliente', 'reunion', 'seguimiento', 'interno', 'interna', 'tienda', 'online', 'contenido', 'social', 'grupo', 'group', 'avance', 'campana', 'revision', 'equipo', 'del', 'sas', 'para', 'con', 'los', 'las', 'una', 'web']);

/** El proyecto que ECO propone por el nombre («BattSaver: avance de la tienda»). Vacío si no hay uno claro. */
export function suggestProject(title: string, projects: ProjectSummaryItem[]): ProjectSummaryItem | null {
  const said = new Set(words(title).filter((w) => w.length >= 3 && !COMMON.has(w)));
  const scored = projects
    .map((p) => ({ p, score: [...new Set(words(`${p.clientName} ${p.name}`))].filter((w) => said.has(w)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  // Con dos proyectos igual de parecidos no se adivina: se pregunta
  return scored.length === 1 || (scored.length > 1 && scored[0].score > scored[1].score) ? scored[0].p : null;
}

export type MeetingMoment = 'later' | 'now' | 'past';
/** «Unirse» resalta desde 10 minutos antes y hasta que termina. Sin hora, es de todo el día. */
export function meetingMoment(m: Pick<TeamMeeting, 'time' | 'durationMinutes'>, now: Date): MeetingMoment {
  if (!m.time) return 'later';
  const [h, min] = m.time.split(':').map(Number);
  const start = h * 60 + min;
  const at = now.getHours() * 60 + now.getMinutes();
  return at >= start + m.durationMinutes ? 'past' : at >= start - 10 ? 'now' : 'later';
}

/** Lo que la persona hizo con una reunión, ese día (§63.8). ECO sabe que pulsó «Unirse», no si se quedó. */
export type MeetingMark = { joinedAt?: string; missed?: true };

const minutesTo = (time: string, now: Date) => { const [h, min] = time.split(':').map(Number); return h * 60 + min - (now.getHours() * 60 + now.getMinutes()); };
/** «Empieza en 5 min», «Empieza ahora», «Empezó hace 3 min». Vacío si falta mucho o ya va avanzada. */
export function startsIn(m: Pick<TeamMeeting, 'time' | 'durationMinutes'>, now: Date): string {
  if (!m.time || meetingMoment(m, now) !== 'now') return '';
  const left = minutesTo(m.time, now);
  if (left > 0) return `Empieza en ${left} min`;
  return left === 0 ? 'Empieza ahora' : left >= -15 ? `Empezó hace ${-left} min` : '';
}
/** La que hay que avisar: desde un minuto antes y hasta cinco después. Lo privado lo avisa Google. */
export const meetingToRing = (meetings: TeamMeeting[], now: Date, alreadyRang: (m: TeamMeeting) => boolean = () => false): TeamMeeting | null =>
  meetings.find((m) => m.time && !alreadyRang(m) && !m.isPrivate && meetingMoment(m, now) === 'now' && minutesTo(m.time, now) <= 1 && minutesTo(m.time, now) >= -5) || null;

/**
 * Las que se ven: sin las eliminadas, y del calendario solo si hay alguien conectado: si nadie la conectó, ECO no la conoce.
 * Quien la organiza y no conectó su calendario no la ve en ECO: cuenta como si la hubiera creado alguien de afuera.
 */
export const knownMeetings = (meetings: TeamMeeting[], connected: (userId: string) => boolean) =>
  meetings.filter((m) => !m.isDeleted && (!m.fromCalendar || m.participantIds.some(connected)))
    .map((m) => (m.fromCalendar && m.organizerId && !connected(m.organizerId) ? { ...m, organizerId: undefined } : m));
