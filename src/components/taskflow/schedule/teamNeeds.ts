/**
 * La semana del equipo, por necesidad (§50.1): primero quien necesita ayuda, después quien tiene trabajo y al
 * final quien no tiene tareas por hacer y puede recibir.
 */
import type { AgendaLate, AgendaResult } from './personalAgenda';
import { formatNearDate, formatWorkedTime } from '../../../utils/formatters';

/** Lo que no alcanza a tiempo y se entrega en estos días. Una semana futura no repite lo de antes. */
export const tightIn = (agenda: Pick<AgendaResult, 'late'>, firstIso: string, lastIso: string) =>
  agenda.late.filter((l) => !l.overdue && l.missingHours > 0 && l.due >= firstIso && l.due <= lastIso);

const isWeekend = (iso: string) => [0, 6].includes(new Date(`${iso}T00:00:00Z`).getUTCDay());

/** Por qué no alcanza una tarea: le faltan horas, o se entrega un día en que no se trabaja (§58.4). */
export const lateText = (l: Pick<AgendaLate, 'due' | 'missingHours' | 'dayOff'>, todayIso: string): string =>
  l.dayOff
    ? `Se entrega ${formatNearDate(l.due, todayIso)}, que es ${isWeekend(l.due) ? 'fin de semana' : 'festivo'}`
    : `No alcanza para ${formatNearDate(l.due, todayIso)}: faltan ${formatWorkedTime(l.missingHours)}`;

/** Por qué necesita ayuda una persona en estos días. Vacío = va bien. */
export function personNeeds(agenda: Pick<AgendaResult, 'late'>, opts: { firstIso: string; lastIso: string; overdue: number; over: number }): string[] {
  const { overdue } = opts;
  const all = tightIn(agenda, opts.firstIso, opts.lastIso);
  const off = all.filter((l) => l.dayOff);
  const tight = all.length - off.length;
  return [
    overdue && `${overdue} ${overdue === 1 ? 'tarea vencida' : 'tareas vencidas'}`,
    tight && `${tight} ${tight === 1 ? 'tarea no le alcanza' : 'tareas no le alcanzan'}`,
    off.length && `${off.length} ${off.length === 1 ? 'tarea se entrega' : 'tareas se entregan'} en ${off.every((l) => isWeekend(l.due)) ? 'fin de semana' : 'festivo'}`,
    opts.over > 0.05 && `${formatWorkedTime(opts.over)} de más`
  ].filter(Boolean) as string[];
}

export interface Rankable { needs: string[]; /** Tiene tareas en estos días. */ busy: boolean; free: number; away: boolean; name: string }

export function groupByNeed<T extends Rankable>(people: T[]): { help: T[]; working: T[]; idle: T[] } {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, 'es');
  return {
    help: people.filter((p) => p.needs.length > 0).sort((a, b) => b.needs.length - a.needs.length || a.free - b.free || byName(a, b)),
    // Quien tiene menos espacio, primero
    working: people.filter((p) => !p.needs.length && p.busy).sort((a, b) => a.free - b.free || byName(a, b)),
    // Quien más puede recibir, primero; quien no está, al final
    idle: people.filter((p) => !p.needs.length && !p.busy).sort((a, b) => Number(a.away) - Number(b.away) || b.free - a.free || byName(a, b))
  };
}

/** Arriba (§50.8): cuántas personas necesitan ayuda. Quiénes son y por qué va en las tarjetas de debajo. */
export const teamPhrase = (needHelp: number): string =>
  needHelp === 0 ? 'El equipo va bien' : needHelp === 1 ? '1 persona necesita ayuda' : `${needHelp} personas necesitan ayuda`;

/** Las tareas que tienen a esa persona en apuros, sin abrir nada: «Setup de Shopify» y 2 más. */
export const namedTasks = (titles: string[]): string =>
  !titles.length ? '' : `«${titles[0]}»${titles.length > 1 ? ` y ${titles.length - 1} más` : ''}`;
