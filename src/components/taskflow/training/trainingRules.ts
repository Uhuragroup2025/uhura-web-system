/**
 * Capacitación en video (28 Dic 2026, §42). Reglas puras, sin pantallas.
 *
 * - La capacitación se organiza por temas y cada tema tiene sus videos, en orden.
 * - A la persona nueva se le habilita sola al invitarla. A alguien que ya estaba, se le habilita a mano.
 * - Un video cuenta como visto al llegar al 90 % sin saltarse partes. Los que vienen de un enlace no se pueden
 *   medir: la persona marca «Ya lo vi».
 * - La capacitación termina cuando ve todos los videos de los temas obligatorios publicados. Quien terminó sigue
 *   «Terminada» aunque después se agreguen videos: los que le falten se le muestran como «videos nuevos».
 * - Un tema obligatorio es para todo el equipo o para uno o varios roles. A los demás les queda de consulta: lo
 *   pueden ver, pero no cuenta ni avisa. `topicsFor` arma los temas de cada persona y las demás reglas parten de ahí.
 * - Se puede recordar a quien tiene videos por ver, una vez al día por persona.
 */
import type { StandardUhuraRole, UserItem } from '../types';

export type TrainingSource =
  /** Video de muestra del prototipo: avanza rápido y no tiene archivo. No va a producción. */
  | { kind: 'sample' }
  | { kind: 'file'; url: string; fileName: string }
  | { kind: 'link'; url: string };

export interface TrainingVideo {
  id: string;
  title: string;
  description?: string;
  durationSeconds: number;
  source: TrainingSource;
}

export interface TrainingTopic {
  id: string;
  title: string;
  description?: string;
  /** Obligatorio para personas nuevas: cuenta para terminar. Si no, queda de consulta. */
  required: boolean;
  /** Roles para los que es obligatorio. Vacío: todo el equipo. */
  roles?: StandardUhuraRole[];
  /** En borrador solo lo ve quien administra. */
  published: boolean;
  videos: TrainingVideo[];
}

export interface VideoProgress {
  /** Hasta qué segundo llegó sin saltarse partes. */
  furthestSeconds: number;
  /** Dónde quedó, para retomar ahí. */
  lastPosition: number;
  completedAt?: string | null;
}

export interface TrainingEnrollment {
  assignedAt: string;
  completedAt?: string | null;
  /** Último recordatorio enviado: máximo uno por día. */
  lastReminderAt?: string | null;
}

export type ProgressByVideo = Record<string, VideoProgress>;

export const WATCHED_SHARE = 0.9;
/** Margen entre dos lecturas del reproductor: más que esto es un salto, no reproducción. */
export const SKIP_TOLERANCE_SECONDS = 2.5;

export const isWatched = (p?: VideoProgress | null) => Boolean(p?.completedAt);

/** Suma una lectura del reproductor. Si la persona adelantó, guarda dónde está, pero lo saltado no cuenta. */
export function advanceProgress(
  prev: VideoProgress | undefined,
  position: number,
  durationSeconds: number,
  nowIso: string
): VideoProgress {
  const before = prev?.furthestSeconds || 0;
  const furthestSeconds = position <= before + SKIP_TOLERANCE_SECONDS ? Math.max(before, position) : before;
  const watched = durationSeconds > 0 && furthestSeconds >= durationSeconds * WATCHED_SHARE;
  return {
    furthestSeconds,
    lastPosition: position,
    completedAt: prev?.completedAt || (watched ? nowIso : null)
  };
}

type WithRoles = Pick<UserItem, 'officialRole' | 'officialRoles' | 'professionalRole' | 'professionalRoles'>;

/** Roles vigentes de la persona, con la misma prioridad con que ECO muestra su rol. Sin rol asignado: ninguno. */
export const rolesOf = (user?: WithRoles | null): string[] =>
  user?.officialRoles?.length ? user.officialRoles
    : user?.professionalRoles?.length ? user.professionalRoles
      : [user?.officialRole || user?.professionalRole].filter((r): r is StandardUhuraRole => Boolean(r));

/**
 * Los temas como los ve una persona: primero lo obligatorio para todo el equipo, después lo de su rol y al final lo
 * de consulta. Lo obligatorio de otros roles le queda de consulta.
 */
export function topicsFor(topics: TrainingTopic[], user?: WithRoles | null): TrainingTopic[] {
  const mine = rolesOf(user);
  const place = (t: TrainingTopic) => (!t.required ? 2 : t.roles?.length ? 1 : 0);
  return topics
    .map((t) => (t.required && t.roles?.length && !t.roles.some((r) => mine.includes(r)) ? { ...t, required: false } : t))
    .sort((a, b) => place(a) - place(b));
}

export const publishedTopics = (topics: TrainingTopic[]) => topics.filter((t) => t.published && t.videos.length > 0);
export const requiredTopics = (topics: TrainingTopic[]) => publishedTopics(topics).filter((t) => t.required);

export function topicProgress(topic: TrainingTopic, progress: ProgressByVideo = {}) {
  const total = topic.videos.length;
  const done = topic.videos.filter((v) => isWatched(progress[v.id])).length;
  return { done, total, complete: total > 0 && done === total };
}

export type TrainingState = 'not_assigned' | 'not_started' | 'in_progress' | 'done';

export interface TrainingStatus {
  state: TrainingState;
  done: number;
  total: number;
  percent: number;
  /** Nombres de los temas obligatorios que le faltan. */
  pendingTopics: string[];
  /** Si ya terminó: videos obligatorios que se publicaron después y no ha visto. */
  newVideos: number;
  assignedAt?: string;
  completedAt?: string | null;
}

export function trainingStatus(
  topics: TrainingTopic[],
  progress: ProgressByVideo = {},
  enrollment?: TrainingEnrollment
): TrainingStatus {
  const required = requiredTopics(topics);
  const parts = required.map((t) => ({ t, p: topicProgress(t, progress) }));
  const total = parts.reduce((n, x) => n + x.p.total, 0);
  const done = parts.reduce((n, x) => n + x.p.done, 0);
  const started = Object.keys(progress).length > 0;
  const finished = Boolean(enrollment?.completedAt);
  const state: TrainingState = !enrollment ? 'not_assigned' : finished ? 'done' : started ? 'in_progress' : 'not_started';
  return {
    state,
    done,
    total,
    percent: finished ? 100 : total ? Math.round((done / total) * 100) : 0,
    newVideos: finished ? total - done : 0,
    pendingTopics: finished ? [] : parts.filter((x) => !x.p.complete).map((x) => x.t.title),
    assignedAt: enrollment?.assignedAt,
    completedAt: enrollment?.completedAt
  };
}

/** ¿Ya vio todo lo obligatorio? Sin temas obligatorios publicados no hay nada que terminar. */
export function hasFinishedRequired(topics: TrainingTopic[], progress: ProgressByVideo = {}) {
  const required = requiredTopics(topics);
  return required.length > 0 && required.every((t) => topicProgress(t, progress).complete);
}

/** Videos obligatorios publicados que la persona no ha visto, en orden. */
export const unseenRequired = (topics: TrainingTopic[], progress: ProgressByVideo = {}) =>
  requiredTopics(topics).flatMap((t) => t.videos).filter((v) => !isWatched(progress[v.id]));

/** Tiene la capacitación habilitada y algo por ver, ya sea porque no ha terminado o porque hay videos nuevos. */
export const hasPendingVideos = (topics: TrainingTopic[], progress?: ProgressByVideo, enrollment?: TrainingEnrollment) =>
  Boolean(enrollment) && unseenRequired(topics, progress).length > 0;

/** ¿Ya se le avisó hoy? Cuenta el recordatorio y también el aviso de cuando se le habilitó. */
export const remindedToday = (enrollment: TrainingEnrollment | undefined, now = new Date()) =>
  [enrollment?.assignedAt, enrollment?.lastReminderAt].some((at) => at && new Date(at).toDateString() === now.toDateString());

/** Videos que pasaron a ser obligatorios para la persona y no ha visto. */
export const addedVideos = (before: TrainingTopic[], after: TrainingTopic[], progress: ProgressByVideo = {}) => {
  const known = new Set(requiredTopics(before).flatMap((t) => t.videos.map((v) => v.id)));
  return unseenRequired(after, progress).filter((v) => !known.has(v.id));
};

/**
 * Qué pasa con cada persona cuando cambian los temas (`forPerson` da los temas como los ve cada una):
 * - `notify`: ya había terminado y hay algo obligatorio nuevo que no ha visto.
 * - `ready`: la tenía habilitada, pero no había videos para ella y ahora sí.
 * - `finished`: no había terminado y, con el cambio, ya no le falta ningún video.
 */
export function topicsChangeEffects(
  before: TrainingTopic[],
  after: TrainingTopic[],
  progress: Record<string, ProgressByVideo>,
  enrollments: Record<string, TrainingEnrollment>,
  forPerson: (topics: TrainingTopic[], userId: string) => TrainingTopic[] = (topics) => topics
) {
  const notify: { userId: string; videos: TrainingVideo[] }[] = [];
  const finished: string[] = [];
  const ready: string[] = [];
  for (const [userId, enrollment] of Object.entries(enrollments)) {
    const mine = forPerson(after, userId);
    if (!enrollment.completedAt) {
      if (hasFinishedRequired(mine, progress[userId])) finished.push(userId);
      else if (requiredTopics(mine).length && !requiredTopics(forPerson(before, userId)).length) ready.push(userId);
      continue;
    }
    const videos = addedVideos(forPerson(before, userId), mine, progress[userId]);
    if (videos.length) notify.push({ userId, videos });
  }
  return { notify, finished, ready };
}

/** El siguiente video por ver: primero lo obligatorio, en el orden de los temas. */
export function nextVideo(topics: TrainingTopic[], progress: ProgressByVideo = {}) {
  for (const topic of requiredTopics(topics)) {
    const video = topic.videos.find((v) => !isWatched(progress[v.id]));
    if (video) return { topic, video };
  }
  return null;
}

/** Qué puede aprender si le queda tiempo (§62): lo obligatorio que le falta y, si ya lo vio, lo de consulta. */
export function suggestedVideo(topics: TrainingTopic[], progress: ProgressByVideo = {}) {
  const required = nextVideo(topics, progress);
  if (required) return required;
  for (const topic of publishedTopics(topics)) {
    const video = topic.videos.find((v) => !isWatched(progress[v.id]));
    if (video) return { topic, video };
  }
  return null;
}

/** Convierte un enlace de YouTube, Vimeo, Loom o Drive en la dirección que se puede ver dentro de ECO. */
export function embedUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.replace(/^(www|m)\./, '');
  const parts = url.pathname.split('/').filter(Boolean);
  const safe = (id?: string | null) => (id && /^[\w-]+$/.test(id) ? id : null);
  if (host === 'youtu.be') {
    const id = safe(parts[0]);
    return id && `https://www.youtube-nocookie.com/embed/${id}`;
  }
  if (host === 'youtube.com') {
    const id = safe(url.searchParams.get('v') || (['embed', 'shorts', 'live'].includes(parts[0]) ? parts[1] : null));
    return id && `https://www.youtube-nocookie.com/embed/${id}`;
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const at = parts.findIndex((p) => /^\d+$/.test(p));
    if (at < 0) return null;
    // Los videos no listados de Vimeo llevan una clave después del número
    const key = safe(url.searchParams.get('h') || (host === 'vimeo.com' ? parts[at + 1] : null));
    return `https://player.vimeo.com/video/${parts[at]}${key ? `?h=${key}` : ''}`;
  }
  if (host === 'loom.com') {
    const id = safe(parts[1]);
    return id && ['share', 'embed'].includes(parts[0]) ? `https://www.loom.com/embed/${id}` : null;
  }
  if (host === 'drive.google.com') {
    const id = safe(parts[0] === 'file' && parts[1] === 'd' ? parts[2] : url.searchParams.get('id'));
    return id && `https://drive.google.com/file/d/${id}/preview`;
  }
  return null;
}

/** «4 min», «1 h 5 min». Menos de un minuto: «1 min». */
export function formatLength(seconds: number): string {
  const min = Math.max(1, Math.round(seconds / 60));
  const h = Math.floor(min / 60);
  return h ? `${h} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`;
}

/** «3:05», para el reproductor. */
export const formatClock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export const topicLength = (topic: TrainingTopic) => topic.videos.reduce((n, v) => n + v.durationSeconds, 0);
