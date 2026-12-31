import { initialUsers } from '../mockData';
import type { TeamMeeting } from './teamMeetings';
import { businessDaysInRange, toBusinessDay, todayLocalIso } from '../schedule/scheduleEngine';
import { addBusinessDays } from '../health/projectHealthEngine';

/** Reuniones de ejemplo del prototipo (§56.7). No se llevan a producción. */
const inProject = { projectId: 'prj-uhu-5', projectName: 'Rituales del equipo', clientName: 'UHURA Group' };

/** Enlace de ejemplo: abre Google Meet, sin entrar a ninguna sala. */
const MEET = 'https://meet.google.com/';
/** El día en que se abre el prototipo, para que siempre haya reuniones que mirar. */
const DAY = toBusinessDay(todayLocalIso());
const NEXT_DAY = businessDaysInRange(addBusinessDays(DAY, 1), addBusinessDays(DAY, 3))[0] || DAY;
const NEXT_WEEK = toBusinessDay(new Date(Date.parse(`${DAY}T00:00:00Z`) + 7 * 86400000).toISOString().slice(0, 10));

export const INITIAL_MEETINGS: TeamMeeting[] = [
  {
    ...inProject,
    id: 'mtg-weekly',
    title: 'Weekly planning',
    participantIds: initialUsers.filter((u) => u.status !== 'Inactive' && !['u-1', 'u-3', 'u-17'].includes(u.id)).map((u) => u.id),
    startDate: '2026-12-07',
    time: '09:00',
    meetUrl: MEET,
    durationMinutes: 60,
    repeat: 'weekly'
  },
  {
    ...inProject,
    id: 'mtg-comite',
    title: 'Comité operativo',
    participantIds: ['u-1', 'u-2', 'u-4', 'u-8', 'u-14', 'u-18'],
    startDate: '2026-12-01',
    time: '14:00',
    meetUrl: MEET,
    durationMinutes: 60,
    repeat: 'weekly'
  },
  {
    ...inProject,
    id: 'mtg-1a1',
    title: '1 a 1 · Paola y Oscar',
    participantIds: ['u-2', 'u-10'],
    startDate: '2026-12-02',
    time: '10:00',
    meetUrl: MEET,
    durationMinutes: 30,
    repeat: 'biweekly'
  },
  // Del calendario (§63): el proyecto y el entregable ya los eligió quien la organiza
  {
    id: 'cal-yamaha',
    title: 'Yamaha: seguimiento interno',
    projectId: 'prj-yam-fee',
    projectName: 'Fee mensual Contenido y Social · Yamaha',
    clientName: 'INCOLMOTOS YAMAHA S.A.',
    deliverableId: 'del-yam-parrilla',
    deliverableName: 'Parrilla del mes publicada',
    forClient: true,
    fromCalendar: true,
    organizerId: 'u-14',
    participantIds: ['u-14', 'u-2', 'u-5', 'u-7', 'u-11'],
    startDate: DAY,
    time: '15:00',
    durationMinutes: 60,
    repeat: 'weekly',
    meetUrl: MEET
  },
  // Paola está invitada y no la ha aceptado: a ella no le sale, a los demás sí
  {
    id: 'cal-pauta',
    title: 'Yamaha: revisión de pauta',
    projectId: 'prj-yam-fee',
    projectName: 'Fee mensual Contenido y Social · Yamaha',
    clientName: 'INCOLMOTOS YAMAHA S.A.',
    deliverableId: 'del-yam-parrilla',
    deliverableName: 'Parrilla del mes publicada',
    forClient: true,
    fromCalendar: true,
    organizerId: 'u-14',
    participantIds: ['u-14', 'u-2', 'u-11'],
    notAcceptedIds: ['u-2'],
    startDate: DAY,
    time: '16:30',
    durationMinutes: 30,
    repeat: 'weekly',
    meetUrl: MEET
  },
  // Todavía sin proyecto: ECO se lo pregunta a quien la organiza
  {
    id: 'cal-battsaver',
    title: 'BattSaver: avance de la tienda',
    projectId: '',
    projectName: '',
    clientName: '',
    fromCalendar: true,
    organizerId: 'u-2',
    participantIds: ['u-2', 'u-10'],
    startDate: DAY,
    time: '11:30',
    durationMinutes: 30,
    repeat: 'weekly',
    meetUrl: MEET
  },
  {
    id: 'cal-direccion',
    title: 'Dirección: cierre del mes',
    projectId: '',
    projectName: '',
    clientName: '',
    fromCalendar: true,
    organizerId: 'u-1',
    participantIds: ['u-1', 'u-18'],
    startDate: DAY,
    time: '16:00',
    durationMinutes: 45,
    repeat: 'monthly',
    meetUrl: MEET
  },
  // La creó el cliente y es la otra semana: cualquiera que la aceptó dice dónde va, desde «Mi semana» (§63.4)
  {
    id: 'cal-cliente',
    title: 'Yamaha: plan de enero',
    projectId: '',
    projectName: '',
    clientName: '',
    fromCalendar: true,
    participantIds: ['u-2', 'u-14'],
    startDate: NEXT_WEEK,
    time: '10:00',
    durationMinutes: 60,
    repeat: 'once',
    meetUrl: MEET
  },
  // Evento privado: ECO solo sabe que está ocupada
  {
    id: 'cal-privado',
    title: 'Ocupado',
    projectId: '',
    projectName: '',
    clientName: '',
    fromCalendar: true,
    isPrivate: true,
    organizerId: 'u-2',
    participantIds: ['u-2'],
    startDate: NEXT_DAY,
    time: '12:00',
    durationMinutes: 60,
    repeat: 'once'
  }
];

/** Quiénes no han conectado su calendario en el ejemplo: así se ve la invitación a conectarlo. */
export const NOT_CONNECTED = ['u-1', 'u-2'];
