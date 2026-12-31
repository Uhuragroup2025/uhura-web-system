/**
 * Qué estado queda en el negocio según la etapa de sus servicios en HubSpot (§68, 30 Dic 2026).
 * Un solo lugar: lo usan el desplegable de etapa, la sincronización y el aviso que llega de HubSpot.
 *
 * - Un servicio ganado: «Ganado». Todos perdidos: «No ganado».
 * - Todos los servicios abiertos ya se le enviaron al cliente: «Propuesta enviada». Sale de Mi Día.
 * - El cliente pidió ajustes, o falta enviar algún servicio: «Cotizado». Está en Mi Día.
 * - Con el alcance abierto, el negocio sigue en alcance. Convertido en proyecto o archivado, no cambia.
 */
import type { OpportunityStatus } from '../types';

const WON = ['Cierre ganado', 'Información enviada para facturación'];
const LOST = 'Cierre perdido';
const ADJUST = 'Ajustes cotización o propuesta';
/** La pelota está del lado del cliente. */
const WITH_CLIENT = ['Presentación de propuesta y envío a cliente', 'Contrato o acuerdo enviado para firma'];

type Stage = string | null | undefined;

export function statusFromStages(
  current: OpportunityStatus,
  stages: Stage[],
  o: { converted?: boolean; changed?: boolean } = {}
): OpportunityStatus {
  if (o.converted || current === 'archived' || stages.length === 0) return current;
  if (stages.some((s) => WON.includes(s || ''))) return 'won';
  if (stages.every((s) => s === LOST)) return 'lost';
  if (current === 'discovery' || current === 'quoting') return current;
  const withClient = stages.filter((s) => s !== LOST).every((s) => WITH_CLIENT.includes(s || ''));
  // Alcance ajustado y por cotizar otra vez: la etapa de antes no cuenta, solo un envío nuevo
  if (current === 'internal_review') return withClient && o.changed ? 'proposal_sent' : current;
  return withClient ? 'proposal_sent' : 'quoted';
}

/** ¿El cliente pidió cambios a la propuesta de algún servicio? */
export const clientAskedChanges = (stages: Stage[]): boolean => stages.includes(ADJUST);
