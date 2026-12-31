/**
 * Una frase en lugar de tarjetas (§50.2): cuánto tiene la persona en el periodo, cuánto lleva y cuánto le queda.
 * La misma en «Mi Capacidad» y al abrir a una persona en «Organización».
 */
import { formatWorkedTime } from '../../../utils/formatters';

export interface PeriodNumbers {
  /** Horas registradas en el periodo. */
  logged: number;
  /** Lo que falta por hacer en el periodo. */
  pending: number;
  /** De lo que falta, cuánto es de reuniones del calendario (§63.3). */
  meetings?: number;
  /** Lo que todavía se puede planear desde hoy. */
  free: number;
  /** Lo que pasa de la jornada desde hoy. */
  over: number;
  /** El periodo ya terminó. */
  closed?: boolean;
  /** No tiene jornada en lo que queda del periodo (festivo, vacaciones o permiso). */
  away?: boolean;
}

const MINUTE = 1 / 60;

export function periodPhrase(when: string, n: PeriodNumbers, who: 'me' | 'other' = 'me'): string {
  const me = who === 'me';
  const has = me ? 'tienes' : 'tiene';
  const left = me ? 'Te quedan' : 'Le quedan';
  const logged = n.logged >= MINUTE;
  const pending = n.pending >= MINUTE;

  const meets = (n.meetings || 0) >= MINUTE ? ` (${formatWorkedTime(n.meetings!)} en reuniones)` : '';

  const load = logged && pending
    ? `${when} ${has} ${formatWorkedTime(n.logged + n.pending)}: ${formatWorkedTime(n.logged)} cargadas y ${formatWorkedTime(n.pending)} por hacer${meets}.`
    : pending
    ? `${when} ${has} ${formatWorkedTime(n.pending)} por hacer${meets}.`
    : logged
    ? `${when} ${me ? 'llevas' : 'lleva'} ${formatWorkedTime(n.logged)} cargadas y nada por hacer.`
    : `${when} no ${has} tareas.`;

  if (n.closed) return load;
  if (n.over > 0.05) return `${load} Son ${formatWorkedTime(n.over)} más que ${me ? 'tu' : 'su'} jornada: ${me ? 'habla con tu líder para mover o repartir' : 'hay que mover o repartir'}.`;
  if (n.away) return `${load} ${me ? 'No tienes' : 'No tiene'} días disponibles en lo que queda.`;
  return n.free > 0.05 ? `${load} ${left} ${formatWorkedTime(n.free)} libres.` : `${load} Ya no ${me ? 'te' : 'le'} cabe más.`;
}
