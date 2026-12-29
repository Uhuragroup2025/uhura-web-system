/**
 * Retrabajos de una tarea (§55.2, 29 Dic 2026).
 *
 *  1. Lo registra quien está en sesión: ECO no pide ningún nombre. Si importa quién lo pidió del lado del cliente,
 *     se escribe en «Qué pidió el cliente».
 *  2. Solo el feedback del cliente cuenta como ronda, y se numera aparte: un error interno no la consume.
 *  3. Un cambio de alcance tampoco es ronda: se le avisa a Comercial para cotizarlo.
 *  4. Las horas son las que se reservan para el ajuste; lo trabajado se mide con los registros de tiempo.
 */
import type { ReworkOrigin, ReworkRootCause, TaskRework } from '../types';
import { formatWorkedTime } from '../../../utils/formatters';

type Kind = Pick<TaskRework, 'origin' | 'rootCause'>;

/** ¿Consume una ronda del cliente? Los registros viejos sin causa cuentan como feedback. */
export const isClientRound = (r: Kind) => r.origin === 'client' && r.rootCause !== 'scope_change';

/** Ronda que sigue para el cliente en esta tarea. */
export const nextClientRound = (reworks: Kind[] = []) => reworks.filter(isClientRound).length + 1;

/** Causa que se guarda según el origen y si estaba en lo cotizado. */
export const causeFor = (origin: ReworkOrigin, outOfScope: boolean): ReworkRootCause =>
  origin === 'internal' ? 'internal_error' : outOfScope ? 'scope_change' : 'client_feedback';

/** «Cliente · ronda 2» · «Cliente · cambio de alcance» · «Error interno». La ronda sale del orden, no del número guardado. */
export function reworkLabel(list: Kind[], index: number): string {
  const r = list[index];
  if (r.origin === 'internal') return 'Error interno';
  if (!isClientRound(r)) return 'Cliente · cambio de alcance';
  return `Cliente · ronda ${nextClientRound(list.slice(0, index))}`;
}

/** Mensaje de la tarea. Lo firma quien lo registró. */
export const reworkMessage = (label: string, hours: number, reason: string) => `🔄 Retrabajo · ${label} · ${formatWorkedTime(hours)}\n${reason}`;
