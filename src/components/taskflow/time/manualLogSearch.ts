/**
 * «Cargar horas» en tareas donde la persona no está (§43, 28 Dic 2026).
 *
 * - Sin buscar, solo salen las tareas propias. Al buscar (cliente, proyecto, entregable o tarea) salen primero
 *   las propias y después las otras que la persona puede ver (§39.4): la búsqueda no abre accesos nuevos.
 * - El tiempo queda siempre a nombre de quien lo carga, aunque la tarea sea de otra persona.
 * - Cargar tiempo no la vuelve colaboradora de la tarea.
 * - Si la tarea no existe, quien puede crear tareas la crea ahí mismo, a su nombre.
 */
import type { ProjectSummaryItem, TaskItem, UserItem } from '../types';
import { isInternalProject } from '../types';
import { userRoleLabel } from '../userRoleLabel';
import { monthLabel } from '../schedule/feeCycles';

export const normalizeText = (s?: string | null) =>
  (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim();

const words = (s?: string | null) => normalizeText(s).split(' ').filter(Boolean);

export const taskProjectName = (t: TaskItem) => t.projectName || t.board || 'Sin proyecto';

export const isFinishedTask = (t: TaskItem) => Boolean(t.completed) || t.status === 'Done' || t.status === 'completed';

/** En los fees la misma tarea se repite cada mes: el mes las distingue («Diciembre 2026»). */
export const taskMonth = (t: TaskItem) => (/^\d{4}-\d{2}$/.test(t.cycleKey || '') ? monthLabel(t.cycleKey!) : '');

/** Un proyecto cerrado o archivado no recibe horas de quien no está en la tarea, ni tareas nuevas. */
export const isOpenProject = (p?: Pick<ProjectSummaryItem, 'status'> | null) =>
  !['Cerrado', 'completed', 'Completado', 'Archivado', 'cancelled'].includes(String(p?.status || ''));

/** Tareas propias sin terminar: primero las que ya se empezaron, después por fecha de entrega. */
export function myOpenTasks(tasks: TaskItem[], isMine: (t: TaskItem) => boolean): TaskItem[] {
  const started = (t: TaskItem) => (t.consumedSeconds || 0) > 0 || t.status === 'In Progress' || t.status === 'in_progress';
  return tasks
    .filter((t) => !t.isArchived && !isFinishedTask(t) && isMine(t))
    .sort((a, b) => Number(started(b)) - Number(started(a)) || (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
}

/** Una tarea de fee ya terminada en un mes cerrado no se ofrece: es la copia vieja de la de este mes. */
const isPastCopy = (t: TaskItem, minMonth: string) => isFinishedTask(t) && Boolean(t.cycleKey) && t.cycleKey! < minMonth;

/**
 * Todas las palabras deben estar en la tarea, el proyecto, el entregable o el cliente. Sin tildes ni mayúsculas.
 * `minMonth` (AAAA-MM) es el primer mes que todavía recibe horas.
 */
export function searchLogTasks(
  tasks: TaskItem[],
  query: string,
  isMine: (t: TaskItem) => boolean,
  projectOf: (t: TaskItem) => ProjectSummaryItem | undefined,
  minMonth = ''
): { mine: TaskItem[]; others: TaskItem[] } {
  const terms = words(query);
  if (terms.length === 0) return { mine: [], others: [] };
  const titleHits = (t: TaskItem) => terms.filter((w) => normalizeText(t.title).includes(w)).length;
  const hits = tasks
    .filter((t) => {
      if (t.isArchived || isPastCopy(t, minMonth)) return false;
      const text = normalizeText([t.title, t.clientName, taskProjectName(t), t.frente].filter(Boolean).join(' '));
      return terms.every((w) => text.includes(w));
    })
    // Abiertas primero; dentro de cada grupo, las que tienen lo buscado en el nombre. Después por fecha:
    // las abiertas, la entrega más cercana; las terminadas, la más reciente
    .sort((a, b) => {
      const done = Number(isFinishedTask(a)) - Number(isFinishedTask(b));
      if (done !== 0) return done;
      const byTitle = titleHits(b) - titleHits(a);
      if (byTitle !== 0) return byTitle;
      const byDate = (a.dueDate || '').localeCompare(b.dueDate || '');
      return isFinishedTask(a) ? -byDate : byDate;
    });
  return {
    mine: hits.filter(isMine),
    others: hits.filter((t) => {
      if (isMine(t)) return false;
      const project = projectOf(t);
      return !project || isOpenProject(project);
    })
  };
}

/** Proyecto que la búsqueda ya nombra, para dejarlo elegido al crear la tarea. Solo si es uno. */
export function projectFromQuery(projects: ProjectSummaryItem[], query: string): ProjectSummaryItem | undefined {
  const terms = words(query);
  if (terms.length === 0) return undefined;
  const hits = projects.filter((p) => {
    const text = normalizeText(`${p.name} ${p.clientName}`);
    return terms.every((w) => text.includes(w));
  });
  return hits.length === 1 ? hits[0] : undefined;
}

const STOPWORDS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'en', 'para', 'por', 'con', 'a', 'un', 'una']);

/** Tareas del proyecto con un nombre parecido: se avisa antes de crear otra igual. Máximo dos, la más parecida primero. */
export function similarTasks(title: string, projectTasks: TaskItem[], minMonth = ''): TaskItem[] {
  const mine = new Set(words(title).filter((w) => !STOPWORDS.has(w)));
  if (mine.size === 0) return [];
  return projectTasks
    .filter((t) => !t.isArchived && !isPastCopy(t, minMonth))
    .map((t) => {
      const other = new Set(words(t.title).filter((w) => !STOPWORDS.has(w)));
      const shared = [...mine].filter((w) => other.has(w)).length;
      return { t, score: shared / Math.max(1, Math.min(mine.size, other.size)), shared };
    })
    .filter((x) => x.score >= 0.6 && (x.shared >= 2 || mine.size === 1 || normalizeText(x.t.title) === normalizeText(title)))
    .sort((a, b) => b.score - a.score || b.shared - a.shared || Number(isFinishedTask(a.t)) - Number(isFinishedTask(b.t)))
    .slice(0, 2)
    .map((x) => x.t);
}

/**
 * Tarea creada desde «Cargar horas»: a nombre de quien carga, en curso, con el tiempo cargado como horas
 * estimadas y en la fecha del trabajo. Queda en su Mi Día hasta que la termine, con la revisión de siempre.
 */
export function buildTaskFromLog(input: {
  title: string;
  project: ProjectSummaryItem;
  deliverableId?: string;
  user: UserItem;
  durationSeconds: number;
  logDate: string;
  todayIso: string;
}): TaskItem {
  const { project, user } = input;
  const role = userRoleLabel(user);
  const deliverable = (project.deliverables || []).find((d) => d.id === input.deliverableId);
  const hours = Number((input.durationSeconds / 3600).toFixed(2));
  return {
    id: `t-log-${Date.now()}`,
    createdAt: new Date().toISOString(),
    createdByUserId: user.id,
    createdByName: user.name,
    title: input.title.trim(),
    department: 'Operaciones',
    board: project.name,
    clientId: project.clientId,
    clientName: project.clientName,
    projectId: project.id,
    projectName: project.name,
    projectType: project.projectType,
    deliverableId: deliverable?.id,
    frente: deliverable?.name || 'General',
    budgetedRole: role,
    budgetedRoleId: role,
    categoryType: isInternalProject(project) ? 'internal' : 'client',
    projectLead: project.leadName
      ? { name: project.leadName, initials: project.leadName.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase(), avatarBg: project.leadAvatarBg }
      : undefined,
    // Quien revisa por defecto en el proyecto; si no hay, el líder (§33.4)
    reviewers: project.defaultReviewer ? [project.defaultReviewer] : undefined,
    assignee: { id: user.id, name: user.name, initials: user.initials, avatarBg: user.avatarBg, role, avatarUrl: user.avatarUrl ?? null },
    assigneeIds: [user.id],
    date: input.logDate,
    startDate: input.logDate,
    scheduledDate: input.logDate,
    dueDate: input.todayIso,
    dueStatus: 'soon',
    dueText: 'Entrega: hoy',
    status: 'In Progress',
    priority: 'Medium',
    completed: false,
    budgetedHours: hours,
    estimatedHours: hours,
    consumedSeconds: 0
  };
}
