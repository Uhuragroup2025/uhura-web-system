/**
 * Ajustes de una tarea (§55.2 y §65). En pantalla siempre «ajuste»; «ronda» solo cuenta las del cliente (§69.1).
 *
 *  1. Se registran solos al «Devolver»: quien revisa dice quién pide el cambio, qué ajustar y cuántas horas. No se
 *     pregunta el motivo (Pao, 30 Dic 2026): las rondas ya dicen qué está incluido y qué se cotiza.
 *     Lo firma quien está en sesión: ECO no pide ningún nombre.
 *  2. Lo que pide el cliente cuenta como ronda. Al pasar de las incluidas, ECO avisa a Comercial. Lo interno no gasta
 *     rondas. Un pedido nuevo del cliente no es un ajuste: es otra tarea y se cotiza.
 *  3. El tiempo es el trabajado: todo lo que el equipo de la tarea registra desde que se devuelve hasta la siguiente
 *     devolución. Así también cuenta el tiempo que se guarda después de entregar.
 */
import type { ReworkOrigin, TaskItem, TaskRework } from '../types';
import { formatWorkedTime } from '../../../utils/formatters';
import { teamLoggedHours } from './taskEngine';

type Kind = Pick<TaskRework, 'origin' | 'monthlyBag'>;

/** ¿Consume una ronda del cliente? Un fee no tiene rondas. */
export const isClientRound = (r: Kind) => r.origin === 'client' && !r.monthlyBag;

/** Ronda que sigue para el cliente en esta tarea. */
export const nextClientRound = (reworks: Kind[] = []) => reworks.filter(isClientRound).length + 1;

/** La ronda 3, o cualquiera por encima de las incluidas, se cotiza (Dirección, 30 Nov 2026). */
export const isQuotedRound = (round: number, included = 2) => round >= 3 || round > included;

/** «Interno» · «Cliente · ronda 2» · «Cliente · ajuste del mes». */
export function reworkLabel(list: Kind[], index: number): string {
  const r = list[index];
  if (r.origin === 'internal') return 'Interno';
  return r.monthlyBag ? 'Cliente · ajuste del mes' : `Cliente · ronda ${nextClientRound(list.slice(0, index))}`;
}

/** Mensaje de la tarea. Lo firma quien la devolvió. */
export const reworkMessage = (label: string, hours: number, reason: string) => `🔁 Devuelta · ${label} · ${formatWorkedTime(hours)}\n${reason}`;

type Worked = Pick<TaskItem, 'reworks' | 'consumedSeconds' | 'timeLogs'>;

/** Horas trabajadas en un retrabajo. `null` en los registros viejos, que no guardaron desde dónde contar. */
export function reworkWorkedHours(task: Worked, index: number): number | null {
  const list = task.reworks || [];
  const from = list[index]?.loggedBefore;
  if (from === undefined) return null;
  const next = list.slice(index + 1).find((r) => r.loggedBefore !== undefined)?.loggedBefore;
  return Math.max(0, (next ?? teamLoggedHours(task)) - from);
}

export interface ReworkTotals {
  count: number;
  hours: number;
  /** Solo los que tienen algo: primero los del cliente. */
  groups: { key: ReworkOrigin; text: string; count: number; hours: number }[];
}

const GROUPS: [ReworkOrigin, string][] = [['client', 'Ajustes del cliente'], ['internal', 'Ajustes internos']];

/** Cuánto tiempo se fue en retrabajos en una tarea o en todo un proyecto. Nunca por persona (§65.4). */
export function reworkTotals(tasks: Worked[]): ReworkTotals {
  const groups = GROUPS.map(([key, text]) => ({ key, text, count: 0, hours: 0 }));
  tasks.forEach((t) => (t.reworks || []).forEach((r, i) => {
    const g = groups.find((x) => x.key === (r.origin === 'client' ? 'client' : 'internal'))!;
    g.count += 1;
    g.hours += reworkWorkedHours(t, i) || 0;
  }));
  return {
    count: groups.reduce((s, g) => s + g.count, 0),
    hours: groups.reduce((s, g) => s + g.hours, 0),
    groups: groups.filter((g) => g.count > 0)
  };
}
