/**
 * «¿Estás trabajando en esta tarea?» (§47.3). ECO pregunta con lo que pasa DENTRO de ECO (abrir una tarea,
 * el cronómetro); no mira otras aplicaciones y nunca inicia ni carga tiempo sin que la persona diga que sí.
 */
import type { TaskItem } from '../types';
import { isBlockedTask } from '../schedule/dayBlocks';

/** Tiempo con la tarea abierta antes de preguntar: menos que esto suele ser solo una mirada. */
export const ASK_AFTER_SECONDS = 30;
/** Cada cuánto confirma que el cronómetro sigue en la tarea correcta. */
export const CONFIRM_EVERY_SECONDS = 2 * 3600;

/** ¿Vale la pena preguntar por esta tarea abierta? Solo por una tarea propia, por hacer o en proceso, sin su cronómetro. */
export function canAskFocus(task: TaskItem | undefined, o: { isMine: boolean; activeTaskId?: string | null }): boolean {
  if (!task || !o.isMine || o.activeTaskId === task.id) return false;
  if (task.completed || task.isArchived || isBlockedTask(task)) return false;
  return task.status === 'To Do' || task.status === 'In Progress';
}

/** ¿Toca confirmar que sigue ahí? `confirmedAt`: segundos del cronómetro cuando lo confirmó por última vez. */
export const shouldConfirmTimer = (elapsedSeconds: number, isPaused: boolean, confirmedAt = 0) =>
  !isPaused && elapsedSeconds - confirmedAt >= CONFIRM_EVERY_SECONDS;
