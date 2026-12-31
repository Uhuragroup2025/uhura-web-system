import { useEffect, useRef, useState } from 'react';
import { playNotificationSound } from '../notificationSound';
import { meetingToRing } from './calendarMeetings';
import { timeLabel, type TeamMeeting } from './teamMeetings';

const TICK_MS = 15000;

/**
 * Avisa una vez cuando empieza una reunión (§63.8): suena suave y la pestaña del navegador dice cuál es.
 * No consulta nada: la hora ya la tiene ECO. `pending` son las de hoy a las que la persona no se ha unido.
 */
export function useMeetingBell(pending: TeamMeeting[], personKey: string): { ringing: TeamMeeting | null; stop: () => void } {
  const [ringing, setRinging] = useState<TeamMeeting | null>(null);
  const list = useRef(pending);
  list.current = pending;
  const rung = useRef(new Set<string>());

  useEffect(() => {
    setRinging(null);
    const check = () => {
      const now = new Date();
      const keyOf = (m: TeamMeeting) => `${personKey}|${m.id}|${now.toDateString()}`;
      // Dos a la misma hora: suenan las dos, una detrás de la otra
      const next = meetingToRing(list.current, now, (m) => rung.current.has(keyOf(m)));
      if (next) {
        rung.current.add(keyOf(next));
        playNotificationSound();
        setRinging(next);
      } else {
        // Ya se unió, dijo que no fue o pasó el momento
        setRinging((r) => (r && meetingToRing(list.current.filter((m) => m.id === r.id), now) ? r : null));
      }
    };
    check();
    const t = setInterval(check, TICK_MS);
    return () => clearInterval(t);
  }, [personKey]);

  const text = ringing?.time ? `● ${timeLabel(ringing.time)} · ${ringing.title}` : null;
  useEffect(() => {
    if (!text) return;
    const before = document.title;
    document.title = text;
    return () => { document.title = before; };
  }, [text]);

  return { ringing, stop: () => setRinging(null) };
}
