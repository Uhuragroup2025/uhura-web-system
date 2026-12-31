/**
 * Avisos de la campana (§67): quién los ve, quién los leyó y cuáles salen además en pantalla.
 * En pantalla solo salen los comentarios y las aprobaciones (§47.2), una sola vez; si son varios, un resumen.
 */
import type { OperationalAlert } from './types';

export interface AlertPopup { ids: string[]; title: string; detail?: string; action: 'Ver' | 'Responder'; alert: OperationalAlert | null; done: boolean }

export const isAlertFor = (a: Pick<OperationalAlert, 'recipientUserIds'>, userId?: string) =>
  !a.recipientUserIds?.length || Boolean(userId && a.recipientUserIds.includes(userId));

/** Aprobaron lo suyo: `alt-com-` con el título «X aprobó…». */
const isApproval = (a: OperationalAlert) => Boolean(a.approval);

/** Lo que falta por mostrarle a una persona. `shown`: los avisos que ya le salieron. */
export function nextPopup(alerts: OperationalAlert[], userId: string | undefined, shown: ReadonlySet<string>): AlertPopup | null {
  const fresh = alerts.filter((a) => a.type === 'COMENTARIO' && !a.read && isAlertFor(a, userId) && !shown.has(`${userId}|${a.id}`));
  if (fresh.length === 0) return null;
  const ids = fresh.map((a) => a.id);
  if (fresh.length > 1) {
    const first = fresh.find(isApproval) || fresh[0];
    return { ids, title: `Tienes ${fresh.length} notificaciones nuevas`, detail: `${first.title} y ${fresh.length - 1} más`, action: 'Ver', alert: null, done: false };
  }
  const a = fresh[0];
  return { ids, title: a.title, detail: a.description || undefined, action: isApproval(a) ? 'Ver' : 'Responder', alert: a, done: isApproval(a) };
}

const SHOWN_KEY = 'eco_shown_alerts_v1';
export const loadShown = (): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(SHOWN_KEY) || '[]')); } catch { return new Set(); } };
export const saveShown = (shown: Set<string>) => { try { localStorage.setItem(SHOWN_KEY, JSON.stringify([...shown].slice(-200))); } catch { /* sin almacenamiento */ } };

const ALERTS_KEY = 'eco_alerts_v1';
/** Los comentarios sin leer se guardan aparte (`eco_unread_comments_v1`). */
export const loadAlerts = (): OperationalAlert[] => { try { return JSON.parse(localStorage.getItem(ALERTS_KEY) || '[]'); } catch { return []; } };
export const saveAlerts = (alerts: OperationalAlert[]) => { try { localStorage.setItem(ALERTS_KEY, JSON.stringify(alerts.filter((a) => !a.read && a.type !== 'COMENTARIO').slice(0, 60))); } catch { /* sin almacenamiento */ } };

/** Marca leído solo para esa persona: un aviso compartido se parte, y a las demás les sigue sin leer. */
export function markRead(alerts: OperationalAlert[], userId: string | undefined, which: (a: OperationalAlert) => boolean): OperationalAlert[] {
  if (!alerts.some((a) => !a.read && isAlertFor(a, userId) && which(a))) return alerts;
  return alerts.flatMap((a) => {
    if (a.read || !isAlertFor(a, userId) || !which(a)) return [a];
    const rest = (a.recipientUserIds || []).filter((id) => id !== userId);
    return rest.length ? [{ ...a, id: `${a.id}~${userId}`, read: true, recipientUserIds: [userId!] }, { ...a, recipientUserIds: rest }] : [{ ...a, read: true }];
  });
}
