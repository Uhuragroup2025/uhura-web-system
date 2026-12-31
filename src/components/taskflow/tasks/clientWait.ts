/**
 * «Enviar al cliente» (§70): nosotros ya la aprobamos y falta la respuesta del cliente.
 *
 * Pregunta de Pao (30 Dic 2026): si se completa, empieza la tarea que depende de ella sin que el cliente haya
 * aprobado; si no se completa, sale vencida por algo que no depende del equipo.
 *
 * REGLAS
 *   1. La tarea sigue «En revisión» por dentro: la que depende de ella no se habilita.
 *   2. Mientras espera al cliente nadie sale vencido y no está en el día de nadie.
 *   3. El día en que el cliente debía responder vuelve a Mi Día de quien la revisa, para preguntarle.
 *   4. Si el cliente aprueba, se completa y se habilita la siguiente. Si pide cambios, se devuelve (§65).
 *   5. Al devolverla o volver a entregarla, la espera se borra: la nueva versión se aprueba y se envía otra vez.
 */
import type { TaskItem } from '../types';

type Waiting = Pick<TaskItem, 'status' | 'completed' | 'clientReview'>;

/** Aprobada por nosotros y enviada: falta el cliente. */
export const isWithClient = (t: Waiting): boolean =>
  Boolean(t.clientReview) && !t.completed && (t.status === 'Review' || (t.status as string) === 'in_review');

/** Todavía está a tiempo de responder: no hay nada que hacer. */
export const isClientOnTime = (t: Waiting, todayIso: string): boolean => isWithClient(t) && todayIso < t.clientReview!.expectedDate;

/** Ya pasó el día en que debía responder. */
export const isClientLate = (t: Waiting, todayIso: string): boolean => isWithClient(t) && todayIso > t.clientReview!.expectedDate;

/** Estado que se muestra. «Client» solo existe en pantalla: guardado sigue siendo «En revisión». */
export const shownStatus = <T extends Waiting>(t: T): T['status'] | 'Client' => (isWithClient(t) ? 'Client' : t.status);

export const CLIENT_STATUS_LABEL = 'Espera al cliente';

/** «El cliente responde el jueves 31» · «El cliente debía responder el 29 dic». `format` pone la fecha en palabras. */
export function clientWaitText(t: Waiting, todayIso: string, format: (iso: string) => string): string {
  const day = t.clientReview?.expectedDate || todayIso;
  if (day === todayIso) return 'El cliente responde hoy: pregúntale';
  return day < todayIso ? `El cliente debía responder ${format(day)}` : `El cliente responde ${format(day)}`;
}
