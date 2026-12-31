/**
 * El momento de completar una tarea (§66): qué se logró, para qué sirvió y quién lo reconoce.
 *
 * REGLAS
 *   1. Se dice para qué sirvió, no cuántas van: quién ya puede seguir o qué entregable quedó listo.
 *   2. «A la primera» solo si nunca se devolvió. Si se devolvió, dice «aprobada» y nada más.
 *   3. Sin puntos ni comparación entre personas.
 */
import type { TaskItem } from '../types';
import { taskReviewers } from '../auth/taskVisibility';
import { isTaskFinished, tasksUnlockedBy } from './taskDependencies';

const firstName = (name?: string) => (name || '').split(' ')[0];
const inReview = (t: TaskItem) => t.status === 'Review' || (t.status as string) === 'in_review';
const localDay = (iso?: string) => {
  if (!iso) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Entregable que quedó completo con esta tarea: era la última y había más de una. */
function deliverableClosedBy(task: TaskItem, all: TaskItem[]): string | null {
  const name = task.frente;
  if (!name || name === 'General') return null;
  const same = all.filter((t) =>
    !t.isArchived && t.projectName === task.projectName && (t.cycleKey || '') === (task.cycleKey || '') &&
    (task.deliverableId ? t.deliverableId === task.deliverableId || (!t.deliverableId && t.frente === name) : t.frente === name));
  if (same.length < 2) return null;
  const ready = isTaskFinished(task) ? isTaskFinished : (t: TaskItem) => isTaskFinished(t) || inReview(t);
  return same.every(ready) ? name : null;
}

/** «Entregaste «X»» o «Terminaste «X»». */
export const winTitle = (task: TaskItem) => `${isTaskFinished(task) ? 'Terminaste' : 'Entregaste'} «${task.title}»`;

/** Para qué sirvió, en una frase; vacío si no hay nada cierto que decir. `all` ya trae la tarea con su estado nuevo. */
export function winDetail(task: TaskItem, all: TaskItem[], me?: string): string {
  const closed = deliverableClosedBy(task, all);
  if (!isTaskFinished(task)) {
    const who = taskReviewers(task).map((r) => r?.name).filter((n): n is string => Boolean(n) && n !== me).map(firstName);
    const next = who.length === 0 ? 'Quedó en revisión.' : `${who.length === 1 ? `${who[0]} ya la puede` : `${who.slice(0, -1).join(', ')} y ${who[who.length - 1]} ya la pueden`} revisar.`;
    return closed ? `Era la última de «${closed}». ${next}` : next;
  }
  if (closed) return `Con esto quedó listo el entregable «${closed}».`;
  const unlocked = tasksUnlockedBy(task.id, all).filter((t) => !t.isArchived);
  if (unlocked.length === 0) return '';
  if (unlocked.length > 1) return `Ya se pueden empezar ${unlocked.length} tareas que la esperaban.`;
  const name = unlocked[0].assignee?.name;
  return !name ? `Ya se puede empezar «${unlocked[0].title}».` : `${name === me ? 'Ya puedes' : `${firstName(name)} ya puede`} empezar «${unlocked[0].title}».`;
}

/** Nunca se devolvió. */
export const approvedFirstTime = (task: Pick<TaskItem, 'reworks' | 'deliverables'>): boolean =>
  !(task.reworks || []).length && !(task.deliverables || []).some((d) => d.status === 'changes_requested');

export const PRAISES = ['¡Quedó genial!', 'Gracias por la rapidez', 'Me encantó la idea'];

/** «Paola aprobó «Banners» a la primera». */
export const approvalTitle = (author: string, taskTitle: string, first: boolean, byClient = false) =>
  `${byClient ? 'El cliente' : firstName(author)} aprobó «${taskTitle}»${first ? ' a la primera' : ''}`;

/** ¿La entregó o la terminó ese día y sigue fuera de sus manos? Cuenta la última entrega; aprobarla otro día no suma dos veces. */
export function wasDoneOn(task: TaskItem, dayIso: string): boolean {
  if (task.isArchived || (!isTaskFinished(task) && !inReview(task))) return false;
  const deliveries = [
    ...(task.deliverables || []).map((d) => localDay(d.submittedIso)),
    ...(task.activityLog || []).filter((a) => a.type === 'status_change' && a.newValue === 'Review').map((a) => localDay(a.timestamp))
  ].filter(Boolean).sort();
  return (deliveries[deliveries.length - 1] || localDay(task.completedAt)) === dayIso;
}
