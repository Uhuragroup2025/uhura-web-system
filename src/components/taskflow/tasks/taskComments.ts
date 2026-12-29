/**
 * Comentarios nuevos (§47.2): a quién le llega un comentario de una tarea y qué ve en Mi Día.
 * Primero existe en ECO; Google Chat solo recibe una copia con el enlace.
 */
import type { TaskComment, TaskItem, UserItem } from '../types';
import { isTaskOwner, makePersonMatcher, taskReviewers } from '../auth/taskVisibility';

/** Un comentario que una persona no ha leído. Se lee al abrir la tarea. */
export interface UnreadComment {
  id: string;
  taskId: string;
  userId: string;
  author: string;
  text: string;
}

/**
 * El comentario recién escrito, si lo hay. Editar o reaccionar no es un comentario nuevo, y la entrega
 * (`deliv-`) ya tiene su propio aviso de revisión.
 */
export function newlyWritten(before: Pick<TaskComment, 'id'>[] | undefined, after: TaskComment[]): TaskComment | null {
  const last = after[after.length - 1];
  if (!last || !/^(msg|sys)-\d{13}/.test(last.id)) return null;
  return (before || []).some((m) => m.id === last.id) ? null : last;
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Le llega a responsables, revisores, mencionados con @ y a quien ya comentó. Nunca a quien lo escribe. */
export function commentRecipients(task: TaskItem, comment: Pick<TaskComment, 'content'>, users: UserItem[], authorId: string | undefined): string[] {
  const text = plain(comment.content || '');
  return users
    .filter((u) => u.status !== 'Inactive' && u.id !== authorId)
    .filter((u) => {
      const matches = makePersonMatcher(u, users);
      return (
        isTaskOwner(task, u, matches) ||
        taskReviewers(task).some((r) => matches(r)) ||
        text.includes(`@${plain(u.name)}`) ||
        (task.messages || []).some((m) => m.authorName === u.name)
      );
    })
    .map((u) => u.id);
}

/** El texto en una línea: sin saltos y corto. */
export function commentSnippet(content: string, max = 90): string {
  const one = (content || '').replace(/\s+/g, ' ').trim();
  if (!one) return 'Envió un archivo';
  return one.length > max ? `${one.slice(0, max).trimEnd()}…` : one;
}

export interface CommentThread { taskId: string; last: UnreadComment; count: number }

/** Una fila por tarea: el último comentario y cuántos hay sin leer. La más reciente, primero. */
export function unreadThreads(unread: UnreadComment[], userId: string | undefined): CommentThread[] {
  const byTask = new Map<string, CommentThread>();
  unread.filter((c) => c.userId === userId).forEach((c) => {
    const count = (byTask.get(c.taskId)?.count || 0) + 1;
    byTask.delete(c.taskId);
    byTask.set(c.taskId, { taskId: c.taskId, last: c, count });
  });
  return [...byTask.values()].reverse();
}
