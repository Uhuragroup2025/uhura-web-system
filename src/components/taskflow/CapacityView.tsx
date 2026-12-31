import React, { useState, useMemo, useEffect, useRef } from 'react';
import { compareForDay, dueLabel, inReview } from './schedule/dayBlocks';
import { dayRoom, planPersonAgenda, AGENDA_FILL_RATIO, type AgendaResult } from './schedule/personalAgenda';
import { makeKeyOf, personWork } from './schedule/teamLoadAdvisor';
import { STREAK_MIN_RATIO } from './time/dayStreak';
import { CLIENT_STATUS_LABEL, isWithClient } from './tasks/clientWait';
import { earliestStartAfterDependencies, isWaitingOnDependencies, waitingLabel } from './tasks/taskDependencies';
import { callName, formatDateRange, formatNearDate, formatDayMonth, formatWorkedTime } from '../../utils/formatters';
import { PageHeader } from './PageHeader';
import { isColombianHoliday, isHolidayIn } from './health/projectHealthEngine';
import { CalendarClock, CheckCircle2, Clock, Filter, ListTodo, X } from 'lucide-react';
import { TaskItem, TimeLog, ActiveTimerState, UserItem, TeamAbsenceEvent } from './types';
import { initialUsers, initialAbsenceEvents } from './mockData';
import { UserAvatar } from './UserAvatar';
import { getUserAccessLevel } from './auth/permissions';
import { userRoleLabel } from './userRoleLabel';
import { InfoTip } from './ui/InfoTip';
import { isOnVacationOn } from './copilot/teamLifeEngine';
import { agendaWork, getTaskStatusLabel } from './tasks/taskEngine';
import { planDay, workedOn } from './schedule/weekPlan';
import { WeekCalendar, type DayMeeting, type WeekDay } from './WeekCalendar';
import { TeamWeekBoard, type BoardPerson } from './TeamWeekBoard';
import { lateText, personNeeds, tightIn } from './schedule/teamNeeds';
import { periodPhrase } from './schedule/periodPhrase';
import { monthOffsetOfWeek, monthWeekdaysOf, periodName, weekOffsetOfDay, weekOffsetOfMonth } from './schedule/capacityPeriod';
import { PeriodBar, Tabs } from './PeriodBar';
import type { Placement } from './schedule/moveTask';
import { MovingBar, type DropSpot, type MoveApi, type Moving } from './MoveTask';
import { DAY_START, dayOrderKey, placeInDay, type DayEntry, type DayOrder, type DayOrders } from './schedule/dayOrder';
import { isMovable, isUnassigned, moveOutcome, ownersGone, placementOn, proposeSplit, reassign, roleMismatch, withoutOwners, type SplitPlan } from './schedule/moveTask';
import { businessDaysInRange } from './schedule/scheduleEngine';
import { logTitle, timeLabel } from './meetings/teamMeetings';
import { roleFit } from './projects/teamFromTasks';
import { EcoNotice } from './EcoNotice';
import { Group, Row, TaskTile, Tile, makeProjectTones } from './TaskLook';

export type CapacityTimeframe = 'today' | 'week' | 'month';
export type CapacityPerspective = 'personal' | 'org';

interface CapacityViewProps {
  tasks: TaskItem[];
  timeLogs: TimeLog[];
  users?: UserItem[];
  currentUser?: UserItem;
  absenceEvents?: TeamAbsenceEvent[];
  activeTimer?: ActiveTimerState | null;
  onStartTimer?: (task: TaskItem) => void;
  onPauseResumeTimer?: () => void;
  onStopTimer?: () => void;
  onOpenTaskDetail?: (task: TaskItem) => void;
  onOpenManualLog?: (taskId?: string) => void;
  onNavigateToTasks?: () => void;
  onNavigateToProjects?: () => void;
  /** Se llegó con «Ver mi semana» desde Mi Día: abre «Mi Capacidad» también a Dirección. */
  openMyWeek?: boolean;
  /** Se llegó desde la atención de Mi Día: abre «Organización». */
  openTeam?: boolean;
  onNavigateToMyDay?: () => void;
  /** Mover en el calendario (§48): de día, de persona o las dos. `due` solo si también se mueve la entrega. */
  onMoveTask?: (move: TaskMove) => void;
  onUndoMove?: () => void;
  /** El orden de cada día, elegido a mano (§48.9). */
  dayOrders?: DayOrders;
  onOrderDay?: (change: { userId: string; iso: string; order: DayOrder }) => void;
  /** ¿Puede cambiarla de día? Lo propio siempre; lo del equipo, quien lo lidera. */
  canPlanTask?: (task: TaskItem) => boolean;
  /** Calendario conectado (§63): las reuniones de cada persona por día, ya con el nombre que puede ver quien mira. */
  meetingsOn?: (userId: string, iso: string) => DayMeeting[];
  calendarConnected?: boolean;
  onOpenCalendar?: () => void;
  /** ¿Puede pasarla a otra persona o mover su entrega? */
  canReassignTask?: (task: TaskItem) => boolean;
}

export interface TaskMove { taskId: string; /** Vacío: «Todo el mes», no lleva un día. */ day: string; fromId: string | null; toId: string; due?: string; /** Repartida: horas de ese día (§48.1). */ dayHours?: number; /** Para que quepa, la que se reparte es otra de ese día. */ also?: { taskId: string; day: string; dayHours: number }; /** Dónde quedó dentro de ese día (§48.9). */ order?: DayOrder }

// Configuración de Capacidad ECO:
// Fórmula canónica: availableCapacity = configuredAvailability - plannedLoad
// La disponibilidad semanal proviene de la disponibilidad configurada del usuario para el periodo.
// Puede haber colaboradores con dedicación completa, media jornada, permisos o vacaciones.
const DEFAULT_FALLBACK_WEEKLY_HOURS = 40.0; // jornada real de 40 h (30 Nov 2026)

export const CapacityView: React.FC<CapacityViewProps> = ({
  tasks,
  timeLogs,
  users,
  currentUser,
  absenceEvents,
  activeTimer,
  onStartTimer,
  onPauseResumeTimer,
  onStopTimer,
  onOpenTaskDetail,
  onOpenManualLog,
  onNavigateToTasks,
  onNavigateToProjects,
  openMyWeek,
  openTeam,
  onNavigateToMyDay,
  onMoveTask,
  onUndoMove,
  dayOrders,
  onOrderDay,
  canPlanTask,
  meetingsOn,
  calendarConnected,
  onOpenCalendar,
  canReassignTask
}) => {
  // RBAC estricto gobernado exclusivamente por accessLevel (nunca por nombres propios)
  const userAccessLevel = currentUser ? getUserAccessLevel(currentUser) : 'leader';

  // Identificación de roles canónicos según matriz de permisos:
  // - Todos ven «Mi Capacidad» (su capacidad individual).
  // - collaborator: únicamente «Mi Capacidad».
  // - leader / client_relationship / commercial / administrative / executive / system_admin: además «Organización» (con filtro por área).
  // - executive abre por defecto en «Organización».
  const isCollaborator = userAccessLevel === 'collaborator';
  const isExecutive = userAccessLevel === 'executive';

  // Visibilidad de pestañas de perspectiva
  const showOrgTab = !isCollaborator;   // Organización disponible para líderes, comercial, administrativa, executive, CRS y admin

  // Perspectiva inicial según rol
  const getInitialPerspective = (): CapacityPerspective => {
    if (!isCollaborator && (openTeam || (isExecutive && !openMyWeek))) return 'org';
    return 'personal';
  };

  const [chosenTimeframe, setTimeframe] = useState<CapacityTimeframe>('week');
  const [perspective, setPerspective] = useState<CapacityPerspective>(getInitialPerspective);
  // «Hoy» solo en «Organización»: lo propio de hoy ya está en Mi Día (§50.2)
  const timeframe: CapacityTimeframe = perspective === 'personal' && chosenTimeframe === 'today' ? 'week' : chosenTimeframe;
  const [selectedDepartment, setSelectedDepartment] = useState<string>('all');
  /** Persona elegida en «Mes» › «Organización»: su semana se abre de primera (§48.6). */
  const [focusId, setFocusId] = useState<string | null>(null);
  const [selectedUserDetail, setSelectedUserDetail] = useState<string | null>(null);
  /** Día elegido en «Mi Capacidad» (AAAA-MM-DD). Sin elegir: hoy, o el día más cercano del periodo. */
  const [selectedDayIso, setSelectedDayIso] = useState<string | null>(null);
  // Semanas futuras (27 Nov 2026): 0 = esta semana; 1 = la próxima… Un líder que asigna trabajo para la
  // semana siguiente necesita ver si a esa persona le cabe. No se navega hacia atrás: lo pasado está en Tiempos.
  const [weekOffset, setWeekOffset] = useState(0);
  // El mes también avanza (29 Dic 2026): a fin de mes, lo que hay que planear es el siguiente
  const [monthOffset, setMonthOffset] = useState(0);
  const offset = timeframe === 'week' ? weekOffset : timeframe === 'month' ? monthOffset : 0;
  const isFuture = offset > 0;

  // Sincronizar perspectiva si cambia el usuario en sesión (ej. DevQaRoleSimulator)
  useEffect(() => {
    if (isExecutive && !openMyWeek) {
      setPerspective('org'); // vista inicial; puede cambiar a «Mi Capacidad»
    } else if (isCollaborator) {
      setPerspective('personal');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userAccessLevel, isExecutive, isCollaborator]);

  const isoLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayIsoP = isoLocal(new Date());
  // Semana laboral vigente (lunes a viernes). Depende de la fecha: ECO puede quedar abierto de un día para otro
  const weekDays = useMemo(() => {
    const now = new Date();
    const jsDay = now.getDay(); // 0=Dom, 1=Lun, ..., 6=Sáb
    const diffToMonday = jsDay === 0 ? -6 : 1 - jsDay;
    const monday = new Date(now);
    monday.setDate(now.getDate() + diffToMonday + weekOffset * 7);

    const dayNames = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
    const monthsShort = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

    const days = dayNames.map((dayName, idx) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + idx);
      const dayNum = d.getDate();
      const monthIdx = d.getMonth();
      const year = d.getFullYear();
      const mm = String(monthIdx + 1).padStart(2, '0');
      const dd = String(dayNum).padStart(2, '0');
      return {
        dayName,
        date: `${dayNum} ${monthsShort[monthIdx]}`,
        fullDate: `${year}-${mm}-${dd}`,
        isHoliday: isColombianHoliday(`${year}-${mm}-${dd}`),
        holidayName: ''
      };
    });

    return days;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekOffset, todayIsoP]);

  // ── Periodo elegido, en días hábiles (28 Nov 2026) ──────────────────────────────────────────
  // Todas las tarjetas (balance, disponibilidad, avance) y el mapa de personas usan los MISMOS días:
  // Hoy = hoy (si es hábil) · Semana = lunes a viernes de la semana elegida · Mes = días hábiles del mes elegido.
  // Antes el mes era «42 h × 4,2» y las asignadas eran todas las tareas, de cualquier fecha.
  /** Lunes a viernes del mes elegido (con festivos, para dibujar el calendario completo). */
  const monthWeekdays = useMemo(() => monthWeekdaysOf(todayIsoP, monthOffset), [todayIsoP, monthOffset]);
  /** Cambiar entre Hoy, Semana y Mes sin perder el lugar: de la semana del 4 de enero se pasa a enero, y al revés. */
  const changeView = (next: CapacityTimeframe) => {
    if (next === timeframe) return;
    setFocusId(null);
    setMonthOffset(next === 'month' && timeframe === 'week' ? monthOffsetOfWeek(todayIsoP, weekOffset) : 0);
    setWeekOffset(next === 'week' && timeframe === 'month' ? weekOffsetOfMonth(todayIsoP, monthOffset) : 0);
    setTimeframe(next);
  };
  const periodDays = useMemo(() => {
    const isWeekend = (iso: string) => { const g = new Date(`${iso}T12:00:00`).getDay(); return g === 0 || g === 6; };
    // Días hábiles = lunes a viernes sin festivos de Colombia, salvo los que alguien trabaja por un cliente de México (§72.2)
    const off = (iso: string) => isColombianHoliday(iso) && (isHolidayIn(iso, 'MX') || !tasks.some((t) => t.holidayCalendar === 'MX'));
    if (timeframe === 'today') return isWeekend(todayIsoP) || off(todayIsoP) ? [] : [todayIsoP];
    if (timeframe === 'week') return weekDays.map((d) => d.fullDate).filter((iso) => !off(iso));
    return monthWeekdays.filter((iso) => !off(iso));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeframe, weekDays, todayIsoP, monthWeekdays, tasks]);
  const periodDaySet = useMemo(() => new Set(periodDays), [periodDays]);
  const allAbsences = absenceEvents && absenceEvents.length > 0 ? absenceEvents : initialAbsenceEvents;
  /** Horas de ausencia de una persona en un día (vacaciones, incapacidad, permiso…). */
  const absenceHoursOn = (userId: string, iso: string, daily: number) =>
    Math.min(daily, allAbsences
      .filter((a) => a.userId === userId && a.status === 'active' && iso >= a.startDate && iso <= a.endDate)
      .reduce((sum, a) => sum + ((a as { allDay?: boolean }).allDay ? daily : (a.impactHoursPerDay || daily)), 0));

  /** Festivos de cada persona. En un festivo solo se trabaja en los clientes que tienen otro calendario (§72.2). */
  const calendarOf = (userId?: string) => (users && users.length > 0 ? users : initialUsers).find((u) => u.id === userId)?.workCalendar || 'CO';
  const isOffFor = (userId: string | undefined, iso: string) => isHolidayIn(iso, calendarOf(userId));
  /** Jornada de un día: en festivo, solo lo que se trabaja por esos clientes. */
  const capOn = (userId: string | undefined, agenda: AgendaResult, iso: string, daily: number) =>
    isOffFor(userId, iso) ? Math.min(daily, agenda.byDay.get(iso) || 0) : Math.max(0, daily - (userId ? absenceHoursOn(userId, iso, daily) : 0));

  /** Horas de reunión de un día, del calendario conectado (§63.3). */
  const meetHours = (agenda: AgendaResult, iso: string) => agenda.meetingsOn?.(iso)?.hours || 0;
  /** Lo ya ocupado de un día: el plan, las reuniones y, hoy, también lo que ya se trabajó (reglas 9 y 10 de la agenda). */
  const loadOn = (agenda: AgendaResult, iso: string) => (agenda.byDay.get(iso) || 0) + meetHours(agenda, iso) + (iso === todayIsoP ? agenda.spentToday : 0);
  /** Hasta dónde se planea ese día: las reuniones usan primero la parte libre de la jornada. */
  const plannableOn = (agenda: AgendaResult, iso: string, cap: number) => dayRoom(cap, AGENDA_FILL_RATIO, meetHours(agenda, iso)) + meetHours(agenda, iso);
  /** Jornada, carga y espacio de una persona en unos días. El espacio es la suma de lo libre de cada día. */
  const roomIn = (userId: string | undefined, agenda: AgendaResult, days: string[], daily: number) =>
    days.reduce((out, d) => {
      const cap = capOn(userId, agenda, d, daily);
      // Un día de ausencia no se carga con sus reuniones
      const load = loadOn(agenda, d) - (cap > 0 && !isOffFor(userId, d) ? 0 : meetHours(agenda, d));
      return { cap: out.cap + cap, load: out.load + load, free: out.free + (cap > 0 ? Math.max(0, plannableOn(agenda, d, cap) - load) : 0), over: out.over + Math.max(0, load - cap) };
    }, { cap: 0, load: 0, free: 0, over: 0 });

  /** Lo que falta en reuniones desde hoy, sin contar las de un día de ausencia. */
  const meetingsLeft = (userId: string | undefined, agenda: AgendaResult, days: string[], daily: number) =>
    days.filter((d) => d >= todayIsoP && daily - (userId ? absenceHoursOn(userId, d, daily) : 0) > 0)
      .reduce((sum, d) => sum + Math.max(0, meetHours(agenda, d) - (d === todayIsoP ? agenda.meetingsOn?.(d)?.logged || 0 : 0)), 0);

  // Disponibilidad configurada para el usuario actual desde su perfil
  const myConfiguredWeeklyHours = currentUser?.capacityHours || DEFAULT_FALLBACK_WEEKLY_HOURS;
  const myDailyCapacity = Number((myConfiguredWeeklyHours / 5).toFixed(1));

  // Datos calculados para el usuario actual
  const myTasks = useMemo(() => {
    if (!currentUser) {
      return tasks.filter(t => 
        t.assignee?.name?.toLowerCase().includes('paola') ||
        t.collaborators?.some(c => c.name?.toLowerCase().includes('paola'))
      );
    }
    const cName = currentUser.name.toLowerCase();
    const cId = currentUser.id.toLowerCase();
    return tasks.filter(t => !t.isArchived && (
      t.assignee?.id?.toLowerCase() === cId ||
      t.assignee?.name?.toLowerCase().includes(cName) ||
      t.assigneeIds?.includes(currentUser.id) ||
      t.collaborators?.some(c => c.name?.toLowerCase().includes(cName))
    ));
  }, [tasks, currentUser]);

  // Horas registradas (28 Nov 2026): una sola fuente para el balance, los días y la lista. Antes el balance
  // sumaba todo lo cargado desde siempre (p. ej. 25,5 h de septiembre a hoy) y los días leían otro registro,
  // así que la semana salía vacía con «61 % ejecutado». Ahora: registros generales + los de cada tarea.
  const allLogs = useMemo(() => {
    const seen = new Set<string>();
    const out: TimeLog[] = [];
    [...(timeLogs || []), ...tasks.flatMap((t) => t.timeLogs || [])].forEach((l) => {
      if (!l || l.isDeleted || seen.has(l.id)) return;
      seen.add(l.id);
      out.push(l);
    });
    return out;
  }, [timeLogs, tasks]);
  const logsOf = (u?: { id: string; name: string } | null) => {
    if (!u) return allLogs.filter((l) => l.userName?.toLowerCase().includes('paola') || l.userId === 'u-2');
    const n = u.name.toLowerCase();
    return allLogs.filter((l) => l.userId === u.id || (!l.userId && l.userName?.toLowerCase() === n) || l.userName?.toLowerCase() === n);
  };
  const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const todayIsoLocal = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  /** Día del registro en AAAA-MM-DD («2026-11-24», «Hoy…», «24 nov»). */
  const logIso = (l: TimeLog): string => {
    const raw = (l.date || '').trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
    if (/^hoy/i.test(raw)) return todayIsoLocal;
    const m = raw.toLowerCase().match(/(\d{1,2})\s+([a-záéíóú]{3})/);
    if (m) {
      const mi = MONTHS_ES.indexOf(m[2].slice(0, 3));
      if (mi >= 0) return `${todayIsoLocal.slice(0, 4)}-${String(mi + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
    return '';
  };
  /** Horas registradas por una persona en un día, en cualquier tarea. */
  const hoursOn = (u: { id: string; name: string } | null | undefined, iso: string) =>
    logsOf(u).filter((l) => logIso(l) === iso).reduce((s, l) => s + (l.durationSeconds || 0) / 3600, 0);
  /** ¿El día cae en el periodo elegido (hoy, la semana elegida o el mes en curso)? */
  const inPeriod = (iso: string) => Boolean(iso) && periodDaySet.has(iso);
  const myTimeLogs = useMemo(() => logsOf(currentUser || null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allLogs, currentUser]);

  // Cuánto le toca a cada persona en una tarea: la misma regla de Mi Día (`personWork`)
  const keyOf = useMemo(() => makeKeyOf(users && users.length > 0 ? users : initialUsers), [users]);

  // Agenda de una persona (27 Nov 2026, `personalAgenda.ts`): lo más prioritario primero y cada tarea en
  // los primeros días con espacio antes de su entrega. La entrega es el límite, no el día de trabajo.
  const agendaIso = (v?: string | null) => Boolean(v && /^\d{4}-\d{2}-\d{2}/.test(v));
  const meetingDaysOf = useMemo(() => new Map((users || []).map((u) => [u.id, u.meetingDays])), [users]);
  const agendaFor = (list: TaskItem[], u: { id: string; name: string } | undefined, dailyCap: number): AgendaResult =>
    planPersonAgenda(
      list.map((t) => { const work = (u && personWork(t, keyOf, u.id)) || { hours: 0, logged: 0 }; return {
        id: t.id,
        calendar: t.holidayCalendar || calendarOf(u?.id),
        hours: work.hours,
        plannedDay: t.plannedDay, // día elegido en el calendario (§48)
        plannedDayHours: t.plannedDayHours,
        loggedHours: work.logged, // sin el apoyo de otras personas (§43.2)
        start: earliestStartAfterDependencies(t, tasks) || (agendaIso(t.scheduledDate) ? t.scheduledDate : t.dueDate),
        due: agendaIso(t.dueDate) ? t.dueDate : t.scheduledDate,
        priority: String(t.priority || ''),
        spread: Boolean(t.spreadEvenly), // «Todo el mes» del fee: parejo (§37.13)
        done: Boolean(t.completed) || t.status === 'Done' || t.status === 'completed' || inReview(t),
        // Terminadas y entregadas: en los días en que se registraron sus horas
        actualByDay: (() => {
          const m = new Map<string, number>();
          logsOf(u || null).filter((l) => l.taskId === t.id).forEach((l) => { const iso = logIso(l); if (iso) m.set(iso, (m.get(iso) || 0) + (l.durationSeconds || 0) / 3600); });
          return m;
        })()
      }; }),
      // Jornada del día menos ausencias (vacaciones, permisos); los festivos ya no son días hábiles
      { capacityOf: (d) => (u ? Math.max(0, dailyCap - absenceHoursOn(u.id, d, dailyCap)) : dailyCap), todayIso: todayIsoP, workedToday: hoursOn(u, todayIsoP), meetingsOn: (d) => (u ? meetingDaysOf.get(u.id)?.[d] : undefined) }
    );
  const myAgenda = useMemo(
    () => agendaFor(myTasks, currentUser || undefined, (currentUser?.capacityHours || DEFAULT_FALLBACK_WEEKLY_HOURS) / 5),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [myTasks, currentUser, allLogs, allAbsences, todayIsoP, meetingDaysOf]
  );

  // Lo del periodo (§49.2): lo ya registrado y lo que falta por hacer. Lo libre se cuenta desde hoy, día por día.
  const myExecutedHours = isFuture ? 0 : myTimeLogs.filter((l) => inPeriod(logIso(l))).reduce((acc, l) => acc + (l.durationSeconds || 0) / 3600, 0);
  const myMeetingHours = meetingsLeft(currentUser?.id, myAgenda, periodDays, myConfiguredWeeklyHours / 5);
  const myPendingHours = myMeetingHours + periodDays.reduce((sum, d) => sum + (myAgenda.pending.get(d) || 0), 0);
  const remainingDays = periodDays.filter((d) => d >= todayIsoP);
  const myRoom = roomIn(currentUser?.id, myAgenda, remainingDays, myConfiguredWeeklyHours / 5);

  // Al cierre de la semana (§34.33): lo que falta por registrar de los días que ya pasaron, con la referencia del 80 %
  const toLogBeforeClosing = (() => {
    const lastDay = periodDays[periodDays.length - 1];
    if (timeframe !== 'week' || weekOffset !== 0 || !lastDay || todayIsoP < lastDay) return 0;
    const daily = myConfiguredWeeklyHours / 5;
    const closed = periodDays.filter((d) => d < todayIsoP && !isOffFor(currentUser?.id, d));
    const expected = closed.reduce((s, d) => s + Math.max(0, daily - (currentUser ? absenceHoursOn(currentUser.id, d, daily) : 0)) * STREAK_MIN_RATIO, 0);
    const logged = myTimeLogs.filter((l) => closed.includes(logIso(l))).reduce((s, l) => s + (l.durationSeconds || 0) / 3600, 0);
    return logged < expected * 0.9 ? expected - logged : 0;
  })();
  const period = periodName(timeframe, offset, timeframe === 'month' ? monthWeekdays : weekDays.map((d) => d.fullDate), todayIsoP);

  // Helper para asignar departamento organizacional según perfil/área oficial de Uhura Group
  const resolveUserDept = (u: UserItem): string => {
    const name = u.name.toLowerCase();
    const role = (u.officialRole || u.jobTitle || '').toLowerCase();
    const dept = (u.department || '').toLowerCase();

    // 1. C-Level / Dirección
    if (role.includes('ceo') || role.includes('representante legal') || name.includes('ana maría') || name.includes('álvaro') || name.includes('alvaro')) {
      return 'C-Level';
    }
    // 2. Área Producto (Paola Monsalve, Laura Isabel Gómez, Oscar Cerpa)
    if (
      name.includes('paola') ||
      name.includes('laura isabel') ||
      name.includes('laura gómez') ||
      name.includes('laura gomez') ||
      name.includes('oscar') ||
      dept.includes('product') ||
      dept.includes('tecnología') ||
      dept.includes('tecnologia')
    ) {
      return 'Área Producto';
    }
    // 3. Área Growth (Camilo Vélez, Nayeliz Brunal, Juan Sebastian Caicedo, Simón Vélez)
    if (
      name.includes('camilo vélez') ||
      name.includes('camilo velez') ||
      name.includes('nayeliz') ||
      name.includes('caicedo') ||
      name.includes('simón') ||
      name.includes('simon') ||
      role.includes('growth') ||
      role.includes('trafficker') ||
      role.includes('traffic') ||
      dept.includes('growth') ||
      dept.includes('tráfico') ||
      dept.includes('medios')
    ) {
      return 'Área Growth';
    }
    // 4. Área Comercial (Comercial y Relación con clientes)
    if (
      name.includes('catalina') ||
      role.includes('comercial') ||
      role.includes('client relationship') ||
      dept.includes('comerc') ||
      dept.includes('cuentas')
    ) {
      return 'Área Comercial';
    }
    // 5. Área Administrativa (Laura Viviana Salazar Perez)
    if (
      name.includes('salazar') ||
      role.includes('administra') ||
      dept.includes('admin')
    ) {
      return 'Área Administrativa';
    }
    // 6. Área Creatividad (Diego Cadavid, Esmeralda, Sara Rivera, Juan Camilo Torres, Diego Alejandro Flores, Sara María Lagos)
    if (
      name.includes('diego') ||
      name.includes('esmeralda') ||
      name.includes('sara') ||
      name.includes('torres') ||
      role.includes('creative') ||
      role.includes('community') ||
      role.includes('content') ||
      dept.includes('creativ') ||
      dept.includes('diseño')
    ) {
      return 'Área Creatividad';
    }
    return 'Área Producto';
  };

  /** Lo registrado y lo que falta en el periodo, tarea por tarea. Suma lo mismo que «asignadas». */
  const workByTask = (logs: TimeLog[], agenda: AgendaResult) => {
    const out = new Map<string, { task?: TaskItem; project: string; client: string; hours: number }>();
    const add = (id: string, task: TaskItem | undefined, hours: number, project?: string, client?: string) => {
      const prev = out.get(id);
      out.set(id, { task, project: task?.projectName || task?.board || project || 'Sin proyecto', client: task?.clientName || client || '', hours: (prev?.hours || 0) + hours });
    };
    if (!isFuture) logs.filter((l) => inPeriod(logIso(l))).forEach((l) => add(l.taskId || l.id, tasks.find((t) => t.id === l.taskId), (l.durationSeconds || 0) / 3600, l.projectName, l.clientName));
    agenda.pendingByTask.forEach((m, id) => { const h = periodDays.reduce((s, d) => s + (m.get(d) || 0), 0); if (h > 0) add(id, tasks.find((t) => t.id === id), h); });
    return Array.from(out.values()).sort((a, b) => b.hours - a.hours);
  };

  // Distribución del equipo completo conectado con UserItem y TeamAbsenceEvent (Google Calendar / ECO)
  const teamMembersData = useMemo(() => {
    const effectiveUsers = users && users.length > 0 ? users : initialUsers;
    const effectiveAbsences = absenceEvents && absenceEvents.length > 0 ? absenceEvents : initialAbsenceEvents;

    return effectiveUsers.map(user => {
      const dept = resolveUserDept(user);
      const memberWeeklyHours = user.capacityHours || DEFAULT_FALLBACK_WEEKLY_HOURS;
      // Calcular deducción por ausencias estructuradas (vacaciones, licencias)
      // Regla canónica ECO: Por cada día hábil de ausencia: availableCapacity -= impactHoursPerDay (excluyendo fines de semana y festivos)
      // Ausencias día por día del periodo (vacaciones, incapacidades, permisos)
      const memberDaily = memberWeeklyHours / 5;
      const absenceDeduction = Number(periodDays.reduce((sum, d) => sum + absenceHoursOn(user.id, d, memberDaily), 0).toFixed(1));
      const activeAbsence: TeamAbsenceEvent | undefined = effectiveAbsences.find(
        (a) => a.userId === user.id && a.status === 'active' && periodDays.some((d) => d >= a.startDate && d <= a.endDate)
      );

      // Compatibilidad con vacationStatus preexistente en perfil
      // Solo si las vacaciones del perfil cubren todo el periodo (antes bastaba la marca, aunque fueran de septiembre)
      const vacationAll = absenceDeduction === 0 && periodDays.length > 0 && periodDays.every((d) => isOnVacationOn(user.vacationStatus, d));

      // Carga planificada/asignada desde tareas reales (Staffing)
      const userTasks = tasks.filter(t => !t.isArchived && (
        t.assignee?.id === user.id ||
        t.assignee?.name?.toLowerCase().includes(user.name.toLowerCase()) ||
        t.assigneeIds?.includes(user.id) ||
        t.collaborators?.some(c => c.name?.toLowerCase().includes(user.name.toLowerCase()))
      ));
      // Semana: solo lo que el cronograma pone en la semana elegida (como «Mi Capacidad»). Antes sumaba todas
      // sus tareas, de cualquier fecha, y por eso la semana siguiente se veía igual que esta.
      const memberAgenda = agendaFor(userTasks, user, memberWeeklyHours / 5);
      // Horas ejecutadas reales (TimeLogs del usuario o consumedSeconds de sus tareas)
      // Solo lo registrado en el periodo elegido (misma fuente que «Mi Capacidad»)
      const executed = isFuture ? 0 : logsOf(user).filter((l) => inPeriod(logIso(l))).reduce((acc, l) => acc + (l.durationSeconds || 0) / 3600, 0);

      const inMeetings = meetingsLeft(user.id, memberAgenda, periodDays, memberDaily);
      const pending = inMeetings + periodDays.reduce((sum, d) => sum + (memberAgenda.pending.get(d) || 0), 0);
      // Lo que todavía se puede planear desde hoy (hasta el 80 %, como la agenda y los días de «Mi Capacidad»)
      const room = roomIn(user.id, memberAgenda, periodDays.filter((d) => d >= todayIsoP), memberDaily);

      return {
        id: user.id,
        name: user.name,
        role: userRoleLabel(user, 'Equipo Uhura'),
        initials: user.initials,
        avatarBg: user.avatarBg,
        avatarUrl: user.avatarUrl,
        dept,
        weeklyHours: memberWeeklyHours,
        executed,
        pending,
        inMeetings,
        free: vacationAll ? 0 : room.free,
        /** Lo que pasa de la jornada, día por día. */
        over: room.over,
        overTotal: Math.max(0, room.load - room.cap),
        /** Sin jornada en lo que queda del periodo. */
        away: vacationAll || (remainingDays.length > 0 && room.cap <= 0.05),
        absenceDeduction,
        activeAbsence,
        // Tareas con horas en el periodo elegido (para el detalle de la persona)
        periodTasks: workByTask(logsOf(user), memberAgenda)
          .filter((x) => x.task && x.hours >= 0.05)
          .map((x) => ({ id: x.task!.id, hours: x.hours })),
        agenda: memberAgenda,
        tasks: userTasks,
        inactive: user.status === 'Inactive'
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [users, absenceEvents, tasks, periodDays, isFuture, allLogs, todayIsoP]);

  const effectiveUsers = useMemo(() => {
    return users && users.length > 0 ? users : initialUsers;
  }, [users]);

  // 1. Perspectiva LEADER: "Mi Equipo"
  // Regla canónica: Solo usuarios activos donde:
  // user.reportsTo === currentUser.id o user.leaderId === currentUser.id
  // NO filtrar por departamento. No hardcodear personas: resolver estrictamente desde leaderId/reportsTo.
  const myTeamMembers = useMemo(() => {
    const currentId = currentUser?.id;
    if (!currentId) return [];

    return teamMembersData.filter(member => {
      const u = effectiveUsers.find(user => user.id === member.id);
      if (!u) return false;
      if (u.id === currentId) return false;
      if (u.status && u.status.toLowerCase() !== 'active') return false;

      return Boolean((u.leaderId && u.leaderId === currentId) || (u.reportsTo && u.reportsTo === currentId));
    });
  }, [teamMembersData, effectiveUsers, currentUser]);

  // 2. Perspectiva ORGANIZACIÓN: "Organización"
  // Muestra todos los colaboradores activos de ECO.
  // Departamento es filtro secundario dentro de Organización.
  const organizationMembers = useMemo(() => {
    if (selectedDepartment === 'all') return teamMembersData;
    if (selectedDepartment === 'team') return myTeamMembers;
    return teamMembersData.filter(m => m.dept === selectedDepartment);
  }, [teamMembersData, myTeamMembers, selectedDepartment]);

  const displayedMembers = organizationMembers;

  const toneOf = useMemo(() => makeProjectTones(tasks), [tasks]);
  // Plan real por día: reparte las horas de cada tarea abierta entre los días hábiles de su ventana
  // (inicio → vencimiento). Tareas sin fechas no se ubican en ningún día (no se inventan fechas).
  const isoOk = (v?: string | null) => Boolean(v && /^\d{4}-\d{2}-\d{2}/.test(v));
  // Plan de cada día = lo que la agenda pone ese día: abiertas (desde hoy, por prioridad y entrega) y
  // terminadas (donde se trabajaron), así los días pasados no salen vacíos.
  const loggedOn = (iso: string) =>
    Number(myTimeLogs.filter((l) => logIso(l) === iso).reduce((sum, l) => sum + (l.durationSeconds || 0) / 3600, 0).toFixed(1));
  // Días pasados: solo lo que de verdad se trabajó (§46.1)
  const plannedOn = (iso: string) => (iso < todayIsoP ? loggedOn(iso) : Number((myAgenda.byDay.get(iso) || 0).toFixed(1)));

  // Días que se ven en «Mi Capacidad» (28 Nov 2026): Hoy y Semana → la semana (lunes a viernes);
  // Mes → todos los días hábiles del mes en un calendario de cuadros pequeños.
  const MONTHS_LONG = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const gridDays = useMemo(() => {
    const isos = timeframe === 'month' ? monthWeekdays : weekDays.map((d) => d.fullDate);
    return isos.map((iso) => {
      const dt = new Date(`${iso}T12:00:00`);
      return { iso, dayName: DAY_NAMES[dt.getDay()], dayNum: dt.getDate(), weekday: dt.getDay(), label: `${dt.getDate()} ${MONTHS_ES[dt.getMonth()]}` };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeframe, monthWeekdays, weekDays]);
  const activeDayIso = useMemo(() => {
    if (selectedDayIso && gridDays.some((d) => d.iso === selectedDayIso)) return selectedDayIso;
    if (gridDays.some((d) => d.iso === todayIsoP)) return todayIsoP;
    // Fin de semana o semana pasada: el último día hábil antes de hoy; semana futura: el primer día
    const past = gridDays.filter((d) => d.iso < todayIsoP);
    return past.length ? past[past.length - 1].iso : (gridDays.find((d) => !isColombianHoliday(d.iso)) || gridDays[0])?.iso || '';
  }, [selectedDayIso, gridDays, todayIsoP]);

  // Detalle del usuario seleccionado en drawer
  const selectedMemberObj = useMemo(() => {
    if (!selectedUserDetail) return null;
    return teamMembersData.find(m => m.id === selectedUserDetail);
  }, [selectedUserDetail, teamMembersData]);

  /** Cómo está un día de una persona. «Libre» = lo que todavía se puede planear, igual que la agenda. */
  const stateOf = (iso: string, userId: string | undefined, daily: number, plan: number, done: number, agenda: AgendaResult) => {
    const holiday = isOffFor(userId, iso);
    const cap = holiday ? Math.min(daily, plan) : capOn(userId, agenda, iso, daily);
    // Festivo que se trabaja: solo para los clientes que tienen otro calendario
    const holidayFor = holiday && cap > 0.05
      ? Array.from(new Set(tasks.filter((t) => (agenda.byTask.get(t.id)?.get(iso) || 0) > 0).map((t) => t.clientName || t.projectName))).filter(Boolean).join(' y ') : '';
    const inMeetings = iso >= todayIsoP && cap > 0 && !holiday ? meetHours(agenda, iso) : 0;
    const plannable = inMeetings > 0 ? plannableOn(agenda, iso, cap) : cap * AGENDA_FILL_RATIO;
    // Hoy, lo ya trabajado también ocupa
    const load = plan + inMeetings + (iso === todayIsoP ? agenda.spentToday : 0);
    const list = inMeetings > 0 && userId ? meetingsOn?.(userId, iso) || [] : [];
    /** De las reuniones, lo que falta: sin las que ya se registraron. */
    const toMeet = Math.max(0, inMeetings - (iso === todayIsoP ? agenda.meetingsOn?.(iso)?.logged || 0 : 0));
    const isOver = load > cap + 0.05;
    const isFull = !isOver && load >= plannable - 0.05;
    return { plan: plan + inMeetings, meetings: list, load, pending: (agenda.pending.get(iso) || 0) + toMeet, done, cap, plannable, isOver, isFull, holiday, holidayFor, absent: holiday ? cap <= 0.05 : cap === 0, free: Math.max(0, plannable - load), over: Math.max(0, load - cap) };
  };
  const workLogsOf = (u?: { id: string; name: string } | null) => logsOf(u).map((l) => ({ iso: logIso(l), taskId: l.taskId, title: logTitle(l, currentUser?.id), hours: (l.durationSeconds || 0) / 3600 }));

  // ── La semana del equipo (§48.2, §50.1): los mismos días y la misma agenda de «Mi semana», una sola vista por persona ──
  const boardDays = timeframe === 'today' ? gridDays.filter((d) => d.iso === todayIsoP) : gridDays;
  const isOverdue = (t: TaskItem) => !t.completed && t.status !== 'Done' && !inReview(t) && isoOk(t.dueDate) && t.dueDate!.slice(0, 10) < todayIsoP;
  /** Hasta qué día importa que algo no alcance: el último del periodo; en «Hoy», el de la semana. */
  const boardLast = (timeframe === 'month' ? monthWeekdays[monthWeekdays.length - 1] : weekDays[4]?.fullDate) || todayIsoP;
  /** De «Mes» a la semana de una persona: la del día tocado o, si no, la primera que queda del mes. */
  const openPersonWeek = (personId: string, iso?: string) => {
    setFocusId(personId);
    setTimeframe('week');
    setWeekOffset(iso ? weekOffsetOfDay(todayIsoP, iso) : weekOffsetOfMonth(todayIsoP, monthOffset));
    setMonthOffset(0);
  };
  useEffect(() => {
    if (focusId) document.querySelector('[data-testid="team-focus"]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [focusId]);
  const boardFirst = isFuture ? periodDays[0] || todayIsoP : todayIsoP;
  const boardPeople = useMemo<BoardPerson[]>(() => {
    if (perspective !== 'org') return [];
    return displayedMembers.filter((m) => !m.inactive).map((m) => {
      const logs = workLogsOf(m);
      const daily = m.weeklyHours / 5;
      const hoursAt = (iso: string) => logs.filter((l) => l.iso === iso).reduce((s, l) => s + l.hours, 0);
      const loggedAt = (iso: string) => Number(hoursAt(iso).toFixed(1));
      const days: WeekDay[] = boardDays.map((d) => {
        const st = stateOf(d.iso, m.id, daily, Number((m.agenda.byDay.get(d.iso) || 0).toFixed(1)), loggedAt(d.iso), m.agenda);
        const items = planDay(d.iso, { todayIso: todayIsoP, myTasks: m.tasks.filter((t) => !t.isArchived), allTasks: tasks, hoursOf: (id, iso) => m.agenda.byTask.get(id)?.get(iso) || 0, logs, order: dayOrders?.[dayOrderKey(m.id, d.iso)] });
        return { order: dayOrders?.[dayOrderKey(m.id, d.iso)], iso: d.iso, name: d.dayName, num: d.dayNum, items, meetings: st.meetings, plan: st.plan, pending: st.pending, done: st.done, free: st.free, over: st.over, full: st.isFull, holiday: st.holiday, holidayFor: st.holidayFor, absent: st.absent };
      });
      const timer = activeTimer && m.id === currentUser?.id ? activeTimer.taskTitle : '';
      const today = loggedAt(todayIsoP);
      const overdueTasks = isFuture ? [] : m.tasks.filter((t) => isOverdue(t) && personWork(t, keyOf, m.id));
      const overdue = overdueTasks.length;
      const tightTasks = tightIn(m.agenda, boardFirst, boardLast).map((l) => m.tasks.find((t) => t.id === l.id)).filter(Boolean) as TaskItem[];
      // Las que piden ayuda y no salen en los días que se ven: se muestran aparte, para poder moverlas (§50.8)
      const shown = new Set(days.flatMap((d) => d.items.map((x) => x.id)));
      const hidden = Array.from(new Map([...overdueTasks, ...tightTasks].map((t) => [t.id, t])).values()).filter((t) => !shown.has(t.id)).map((task) => {
        const plan = m.agenda.pendingByTask.get(task.id);
        return { waits: isWaitingOnDependencies(task, tasks), iso: Array.from(plan?.keys() || []).sort()[0] || '', item: { id: task.id, title: task.title, hours: Number(Array.from(plan?.values() || []).reduce((a, b) => a + b, 0).toFixed(1)), done: false, task } };
      });
      return {
        id: m.id, name: m.name, initials: m.initials, avatarBg: m.avatarBg, avatarUrl: m.avatarUrl, days, working: Boolean(timer),
        live: timer ? `Ahora en «${timer}»` : today > 0 ? `Hoy lleva ${formatWorkedTime(today)}` : '',
        needs: personNeeds(m.agenda, { firstIso: boardFirst, lastIso: boardLast, overdue, over: m.over }),
        needTasks: Array.from(new Set([...overdueTasks, ...tightTasks].map((t) => t.title))),
        hidden,
        busy: m.pending > 0.05 || days.some((d) => d.items.length > 0),
        free: m.free,
        away: m.away
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perspective, displayedMembers, gridDays, timeframe, tasks, allLogs, activeTimer?.taskId, currentUser?.id, dayOrders]);

  /** Todo lo que no tiene responsable y falta por hacer, de cualquier fecha: es trabajo vendido y se dice una sola vez.
   *  También lo de quien ya no está: si no, nadie lo ve hasta que se vence. */
  const boardUnassigned = useMemo(
    () => tasks.filter((t) => !t.isArchived && isMovable(t) && (isUnassigned(t) || ownersGone(t, effectiveUsers, keyOf)) && agendaWork(t).hours > agendaWork(t).logged).sort(compareForDay(todayIsoP)),
    [tasks, todayIsoP, effectiveUsers, keyOf]
  );

  const lateNoteFrom = (agenda: AgendaResult | undefined, taskId: string, iso: string) => {
    // Lo mismo que dice Mi Día, en el último día en que la tarea tiene horas
    const l = agenda?.late.find((x) => x.id === taskId && !x.overdue && x.missingHours > 0);
    const last = Array.from(agenda?.byTask.get(taskId)?.keys() || []).sort().pop();
    return l && (last === iso || iso === 'last') ? lateText(l, todayIsoP) : null;
  };
  /** `iso` = 'last': fuera del calendario, con todos sus motivos (§50.8). */
  const boardNotes = (t: TaskItem, iso: string, personId: string | null) => {
    const due = dueLabel(t, todayIsoP, (d) => formatNearDate(d, todayIsoP));
    const who = personId ? effectiveUsers.find((u) => u.id === personId) : undefined;
    const covers = Boolean(who && t.budgetedRole && roleFit(who, t.budgetedRole) === 'cover');
    const late = personId ? lateNoteFrom(teamMembersData.find((m) => m.id === personId)?.agenda, t.id, iso) : null;
    return [
      ...(due && (personId ? due.tone === 'late' && (iso === todayIsoP || iso === 'last') : true) ? [{ text: due.text, late: due.tone === 'late', plain: due.tone !== 'late' }] : []),
      ...(!personId && !isUnassigned(t) ? [{ text: `La tenía ${t.assignee?.name || 'alguien'}, que ya no está`, plain: true }] : []),
      ...(!personId && t.budgetedRole ? [{ text: `Rol: ${t.budgetedRole}`, plain: true }] : []),
      ...(t.adjustment || t.isRework ? [{ text: t.reworkRound ? `Ajuste, ronda ${t.reworkRound}` : 'Ajuste' }] : []),
      ...(covers ? [{ text: `Cubre ${t.budgetedRole}`, plain: true }] : []),
      ...(late ? [{ text: iso === 'last' && isWaitingOnDependencies(t, tasks) ? `Espera a que termine: ${waitingLabel(t, tasks)}. Se entrega ${on((t.dueDate || '').slice(0, 10))}` : late }] : [])
    ];
  };

  // ── Mover (§48.1) ──
  const [moving, showMoving] = useState<Moving | null>(null);
  const movingRef = useRef<Moving | null>(null);
  const setMoving = (m: Moving | null) => {
    movingRef.current = m;
    // Al arrastrar, el navegador cancela si la pantalla cambia en el mismo instante
    if (m && !m.tap) setTimeout(() => showMoving(movingRef.current), 0); else showMoving(m);
  };
  const [askDue, setAskDue] = useState<{ task: TaskItem; fromId: string | null; toId: string; iso: string } | null>(null);
  // El día queda con horas de más: ECO propone cómo repartirla antes de moverla
  const [askSplit, setAskSplit] = useState<{ task: TaskItem; fromId: string | null; toId: string; iso: string; due?: string; over: number; plan: SplitPlan | null; mayMoveDue: boolean; other?: { task: TaskItem; plan: SplitPlan } } | null>(null);
  // No tiene el rol que pide la tarea: se pregunta antes (§48.8)
  const [askRole, setAskRole] = useState<{ task: TaskItem; fromId: string | null; toId: string; iso: string; role: string; best?: { user: UserItem; free: number; own: boolean } } | null>(null);
  const [moved, setMoved] = useState<{ title: string; detail?: string; refused?: boolean } | null>(null);
  // El aviso y «Deshacer» son de quien movió
  useEffect(() => { setMoved(null); setAskDue(null); setAskSplit(null); setAskRole(null); setMoving(null); }, [currentUser?.id]);
  useEffect(() => {
    if (!moving) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMoving(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moving]);

  const on = (d: string) => {
    if (d === todayIsoP) return 'hoy';
    const near = formatNearDate(d, todayIsoP);
    return near.startsWith('el ') ? near : `el ${formatDayMonth(d)}`;
  };
  /** «el jueves 31, el martes 5 y el 7 Ene» */
  const listOf = (days: string[]) => days.map(on).join(', ').replace(/, ([^,]*)$/, ' y $1');
  /** La agenda de la persona si la tarea quedara así. */
  const agendaIf = (task: TaskItem, fromId: string | null, toId: string, change: Partial<TaskItem>, also?: Partial<TaskItem> & { id: string }) => {
    const member = teamMembersData.find((m) => m.id === toId);
    const target = effectiveUsers.find((u) => u.id === toId);
    if (!member || !target) return null;
    const from = effectiveUsers.find((u) => u.id === fromId) || null;
    const after = { ...task, ...(fromId !== toId ? reassign(from ? task : withoutOwners(task), from, target) : {}), plannedDay: undefined, plannedDayHours: undefined, ...change } as TaskItem;
    return { member, target, agenda: agendaFor([...member.tasks.filter((t) => t.id !== task.id).map((t) => (t.id === also?.id ? { ...t, ...also } : t)), after], target, member.weeklyHours / 5) };
  };
  /** Antes de mover: si ese día queda con horas de más, se pregunta si se reparte. */
  const tryMove = (task: TaskItem, fromId: string | null, toId: string, iso: string, due?: string) => {
    const sim = agendaIf(task, fromId, toId, { plannedDay: iso, ...(due ? { dueDate: due } : {}) });
    if (!sim) return;
    const daily = sim.member.weeklyHours / 5;
    const overOn = (a: AgendaResult, d: string) => loadOn(a, d) - Math.max(0, daily - absenceHoursOn(toId, d, daily));
    const over = overOn(sim.agenda, iso);
    if (over <= 0.05 || over <= overOn(sim.member.agenda, iso) + 0.05) { commitMove(task, fromId, toId, iso, due); return; }
    const currentDue = (due || task.dueDate || iso).slice(0, 10);
    const doneOn = (t: TaskItem) => (iso === todayIsoP ? logsOf(sim.target).filter((l) => l.taskId === t.id && logIso(l) === iso).reduce((s, l) => s + (l.durationSeconds || 0) / 3600, 0) : 0);
    const plan = proposeSplit({
      taskId: task.id, doneThatDay: doneOn(task), day: iso, due: currentDue, todayIso: todayIsoP, before: sim.member.agenda, overOn,
      simulate: (c) => agendaIf(task, fromId, toId, { plannedDay: c.day, plannedDayHours: c.dayHours, dueDate: c.due || currentDue })!.agenda
    });
    // Si la que se mueve no se puede partir, se busca otra de ese día: la más larga que se pueda mover
    const mine = sim.agenda.pendingByTask.get(task.id)?.get(iso) || 0;
    const other = plan?.dayHours ? undefined : sim.member.tasks
      .filter((t) => t.id !== task.id && !t.spreadEvenly && isMovable(t) && canPlanTask?.(t) && (sim.agenda.pendingByTask.get(t.id)?.get(iso) || 0) >= 1)
      .sort((a, b) => sim.agenda.pendingByTask.get(b.id)!.get(iso)! - sim.agenda.pendingByTask.get(a.id)!.get(iso)!)
      .map((t) => ({ task: t, plan: proposeSplit({
        taskId: t.id, doneThatDay: doneOn(t), day: iso, due: (t.dueDate || iso).slice(0, 10), todayIso: todayIsoP, before: sim.member.agenda, overOn,
        accept: (a) => (a.pendingByTask.get(task.id)?.get(iso) || 0) >= mine - 0.05,
        simulate: (c) => agendaIf(task, fromId, toId, { plannedDay: iso, dueDate: currentDue }, { id: t.id, plannedDay: c.day, plannedDayHours: c.dayHours, dueDate: c.due || t.dueDate })!.agenda
      }) }))
      .find((x) => x.plan?.dayHours && !x.plan.due) as { task: TaskItem; plan: SplitPlan } | undefined;
    setAskSplit({ task, fromId, toId, iso, due, over, plan, mayMoveDue: Boolean(canReassignTask?.(task)), other });
  };
  /** «Todo el mes» pasa a otra persona completa: una parte cada día, sin elegir día (§48.7). */
  const handOverMonth = (task: TaskItem, fromId: string | null, toId: string) => {
    const sim = agendaIf(task, fromId, toId, {});
    if (!onMoveTask || !sim) return;
    const { member, target } = sim;
    const out = moveOutcome(member.agenda, sim.agenda, task.id, todayIsoP);
    const parts = Array.from(sim.agenda.pendingByTask.get(task.id)?.values() || []);
    onMoveTask({ taskId: task.id, day: '', fromId, toId });
    const first = callName(target.name, effectiveUsers);
    setMoved({
      title: `«${task.title}» ahora es de ${first}`,
      detail: [
        out.missing > 0
          ? `No le cabe completa: faltan ${formatWorkedTime(out.missing)} para ${on((task.dueDate || '').slice(0, 10))}.`
          : parts.length > 1 ? `Es de todo el mes: cerca de ${formatWorkedTime(parts.reduce((a, b) => a + b, 0) / parts.length)} por día.` : '',
        ...out.pushed.slice(0, 2).map((p) => `«${tasks.find((t) => t.id === p.id)?.title || 'Otra tarea'}» ya no alcanza para ${on(p.due)}.`),
        toId !== currentUser?.id ? `A ${first} ya le llegó la notificación.` : ''
      ].filter(Boolean).join(' ')
    });
  };
  const commitMove = (task: TaskItem, fromId: string | null, toId: string, iso: string, due?: string, dayHours?: number, also?: TaskMove['also']) => {
    const sim = agendaIf(task, fromId, toId, { plannedDay: iso, plannedDayHours: dayHours, ...(due ? { dueDate: due } : {}) }, also && { id: also.taskId, plannedDay: also.day, plannedDayHours: also.dayHours });
    if (!onMoveTask || !sim) return;
    const { member, target } = sim;
    const changed = fromId !== toId;
    const out = moveOutcome(member.agenda, sim.agenda, task.id, iso);
    // Si quedó en el día donde la soltó, también en el lugar. Sin espacio antes de esa reunión, va después de todas
    const spot = spotRef.current;
    const placed = spot && spot.personId === toId && spot.iso === iso && out.landed === iso
      ? placeInDay(spot.entries, { id: task.id, title: task.title, hours: sim.agenda.pendingByTask.get(task.id)?.get(iso) || 0 }, spot.beforeId, clock(iso)) : null;
    onMoveTask({ taskId: task.id, day: iso, fromId, toId, due, dayHours, also, order: placed?.ok ? placed.order : undefined });
    const first = callName(target.name, effectiveUsers);
    const to = (d: string) => (d === todayIsoP ? 'a hoy' : formatNearDate(d, todayIsoP).replace(/^(el )?/, 'al '));
    const pushed = out.pushed.map((p) => `«${tasks.find((t) => t.id === p.id)?.title || 'Otra tarea'}» ya no alcanza para ${on(p.due)}.`);
    setMoved({
      title: changed ? `«${task.title}» ahora es de ${first}, para ${on(out.landed)}` : `«${task.title}» pasó ${to(out.landed)}`,
      detail: [
        out.landed !== iso ? 'El día que elegiste ya está lleno.' : '',
        out.goesOn.length ? `${dayHours ? 'Repartida' : 'No cabe todo ese día'}: sigue ${listOf(out.goesOn)}.` : '',
        also ? `«${tasks.find((t) => t.id === also.taskId)?.title}» sigue ${listOf(Array.from(sim.agenda.pendingByTask.get(also.taskId)?.keys() || []).filter((d) => d > iso).sort())}.` : '',
        dayHours && due ? `Se entrega ${on(due)}.` : '',
        out.missing > 0 ? `Faltan ${formatWorkedTime(out.missing)} para alcanzar la entrega.` : '',
        ...pushed.slice(0, 2),
        toId !== currentUser?.id ? `A ${first} ya le llegó la notificación.` : ''
      ].filter(Boolean).join(' ')
    });
  };
  /** Dónde se soltó dentro del día, mientras se contestan las preguntas. */
  const spotRef = useRef<(DropSpot & { personId: string; iso: string }) | null>(null);
  const clock = (iso: string) => ({ isToday: iso === todayIsoP, now: new Date().toTimeString().slice(0, 5) });
  /** La misma tarea en otro lugar de su día (§48.9): no cambia horas ni entrega. */
  const reorder = (m: Moving, iso: string, spot: DropSpot) => {
    const hours = spot.entries.find((e) => e.id === m.task.id)?.hours || 0;
    const r = placeInDay(spot.entries, { id: m.task.id, title: m.task.title, hours }, spot.beforeId, clock(iso));
    if (r.ok && r.same) return;
    if (!r.ok) {
      const at = r.meeting.time ? `la reunión de las ${timeLabel(r.meeting.time)}` : `«${r.meeting.title}»`;
      setMoved({
        refused: true,
        title: `No hay espacio antes de ${at}`,
        detail: { 'day-start': `El día empieza a las ${timeLabel(DAY_START)}.`, started: 'Ya empezó.', 'no-gap': 'Ponla después, o antes de otra reunión.' }[r.reason]
      });
      return;
    }
    if (!m.fromId || !onOrderDay) return;
    onOrderDay({ userId: m.fromId, iso, order: r.order });
    const name = (e: DayEntry) => (e.kind === 'meeting' && e.time ? `la reunión de las ${timeLabel(e.time)}` : `«${e.title}»`);
    setMoved({
      title: r.next ? `«${m.task.title}» quedó antes de ${name(r.next)}` : r.prev ? `«${m.task.title}» quedó después de ${name(r.prev)}` : `«${m.task.title}» cambió de lugar`,
      detail: [r.fits ? '' : 'No cabe completa: sigue después de la reunión.', iso === todayIsoP && m.fromId === currentUser?.id ? 'Mi Día queda en este orden.' : ''].filter(Boolean).join(' ') || undefined
    });
  };
  const placeOf = (task: TaskItem, fromId: string | null, personId: string, iso: string): Placement => {
    const lead = Boolean(canReassignTask?.(task));
    const u = effectiveUsers.find((x) => x.id === personId);
    if (!u || (personId !== fromId && !lead)) return 'not-yours';
    if (task.spreadEvenly) return personId === fromId ? 'whole-month' : 'ok';
    const daily = (u.capacityHours || DEFAULT_FALLBACK_WEEKLY_HOURS) / 5;
    return placementOn(task, iso, { todayIso: todayIsoP, allTasks: tasks, dayOff: isHolidayIn(iso, task.holidayCalendar || calendarOf(u.id)) || absenceHoursOn(u.id, iso, daily) >= daily });
  };
  const canDrop = (task: TaskItem, fromId: string | null, personId: string, iso: string) => {
    const spot = placeOf(task, fromId, personId, iso);
    return spot === 'ok' || (spot === 'after-due' && Boolean(canReassignTask?.(task)));
  };
  /** Horas libres de una persona desde hoy hasta la entrega (o esta semana, si ya venció). */
  const freeUntilDue = (userId: string, task: TaskItem) => {
    const m = teamMembersData.find((x) => x.id === userId);
    const due = (task.dueDate || '').slice(0, 10);
    const last = due >= todayIsoP ? due : weekDays[4].fullDate;
    return m && !m.inactive ? roomIn(userId, m.agenda, businessDaysInRange(todayIsoP, last), m.weeklyHours / 5).free : 0;
  };
  /** Un solo paso a la vez: primero el rol, después la entrega y al final si cabe ese día. */
  const dropOn = (task: TaskItem, fromId: string | null, personId: string, iso: string, roleOk = false) => {
    const spot = placeOf(task, fromId, personId, iso);
    if (canDrop(task, fromId, personId, iso)) {
      const to = effectiveUsers.find((u) => u.id === personId)!;
      const other = roleOk || personId === fromId ? null : roleMismatch(task, to, effectiveUsers, (id) => freeUntilDue(id, task), fromId);
      if (other) { setAskRole({ task, fromId, toId: personId, iso, ...other }); return; }
      if (task.spreadEvenly) handOverMonth(task, fromId, personId);
      else if (spot === 'after-due') setAskDue({ task, fromId, toId: personId, iso });
      else tryMove(task, fromId, personId, iso);
      return;
    }
    const near = (d?: string | null) => (d?.slice(0, 10) === todayIsoP ? 'hoy' : formatNearDate((d || '').slice(0, 10), todayIsoP));
    setMoved({
      refused: true,
      title: `«${task.title}» se queda donde estaba`,
      detail: {
        ok: '',
        past: 'Ese día ya pasó.',
        off: isHolidayIn(iso, task.holidayCalendar || calendarOf(personId)) ? 'Ese día es festivo.' : 'Ese día la persona no está disponible.',
        waiting: `Espera a que termine: ${waitingLabel(task, tasks)}.`,
        'whole-month': 'Es de todo el mes: ECO pone una parte cada día. Puedes pasarla a otra persona.',
        'after-due': `Se entrega ${near(task.dueDate)}. Para dejarla más tarde, pídele a tu líder que mueva la entrega.`,
        'not-yours': 'Solo la reasigna quien lidera el proyecto o a la persona que la tiene.'
      }[spot]
    });
  };
  const move: MoveApi = {
    moving,
    // «Todo el mes» solo se mueve entre personas: en «Mi semana» no hay a quién pasarla
    canMove: (t) => Boolean(onMoveTask) && isMovable(t) && (t.spreadEvenly ? perspective === 'org' && Boolean(canReassignTask?.(t)) : Boolean(canPlanTask?.(t))),
    start: (m) => { spotRef.current = null; setMoved(null); setAskDue(null); setAskSplit(null); setAskRole(null); setMoving(m); },
    cancel: () => setMoving(null),
    place: (personId, iso) => {
      const m = movingRef.current;
      return m ? placeOf(m.task, m.fromId, personId, iso) : 'not-yours';
    },
    allowed: (personId, iso) => {
      const m = movingRef.current;
      return Boolean(m && canDrop(m.task, m.fromId, personId, iso));
    },
    canPlace: (iso, spot) => {
      const m = movingRef.current;
      const r = m && onOrderDay && placeInDay(spot.entries, { id: m.task.id, title: m.task.title, hours: 0 }, spot.beforeId, clock(iso));
      return Boolean(r && r.ok && !r.same);
    },
    drop: (personId, iso, spot) => {
      const m = movingRef.current;
      if (!m) return;
      setMoving(null);
      // En su mismo día solo cambia de lugar
      if (personId === m.fromId && iso === m.fromIso) { if (spot) reorder(m, iso, spot); return; }
      spotRef.current = spot ? { ...spot, personId, iso } : null;
      dropOn(m.task, m.fromId, personId, iso);
    }
  };
  const roleQuestion = askRole && (() => {
    const { task, fromId, toId, iso, role, best } = askRole;
    const first = (id: string) => callName(effectiveUsers.find((u) => u.id === id)?.name || '', effectiveUsers);
    const to = effectiveUsers.find((u) => u.id === toId)!;
    const go = (id: string) => () => {
      setAskRole(null);
      // Si a la persona propuesta no le sirve ese día, va al primero en que pueda antes de la entrega
      const last = (task.dueDate || iso).slice(0, 10);
      const day = placeOf(task, fromId, id, iso) === 'ok' ? iso : businessDaysInRange(todayIsoP, last).find((d) => placeOf(task, fromId, id, d) === 'ok') || iso;
      dropOn(task, fromId, id, day, true);
    };
    const keep = { label: `${fromId ? 'Pasarla' : 'Asignarla'} a ${first(toId)}`, onClick: go(toId) };
    return (
      <EcoNotice
        testId="ask-role"
        onDismiss={() => setAskRole(null)}
        title={`«${task.title}» pide ${role}`}
        detail={`${first(toId)} es ${userRoleLabel(to, 'de otro rol')}. ${best ? `${first(best.user.id)} tiene ${best.own ? 'ese rol' : 'un rol afín'} y ${formatWorkedTime(best.free)} libres antes de la entrega.` : 'Nadie de ese rol tiene espacio antes de la entrega.'}`}
        secondary={best ? keep : { label: 'No moverla', onClick: () => setAskRole(null) }}
        primary={best ? { label: `Pasarla a ${first(best.user.id)}`, onClick: go(best.user.id) } : keep}
      />
    );
  })();
  const splitQuestion = askSplit && (() => {
    const { task, fromId, toId, iso, due, over, mayMoveDue, other } = askSplit;
    const plan = other?.plan || askSplit.plan;
    const reaches = plan && (!plan.due || mayMoveDue);
    const split = Boolean(plan?.dayHours);
    const parts = plan?.parts.map((x) => `${formatWorkedTime(x.hours)} ${on(x.day)}`) || [];
    const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : parts[0];
    const done = (go?: () => void) => () => { setAskSplit(null); go?.(); };
    const asIs = { label: 'Dejarla así', onClick: done(() => commitMove(task, fromId, toId, iso, due)) };
    return (
      <EcoNotice
        testId="ask-split"
        onDismiss={done()}
        title={`${on(iso).replace(/^./, (c) => c.toUpperCase())} queda con ${formatWorkedTime(over)} de más`}
        detail={reaches
          ? `${split ? '¿Reparto esta?' : 'No cabe. ¿La paso a otro día?'} «${(other?.task || task).title}»: ${list}.${plan!.due ? ` La entrega pasa ${on(plan!.due).replace(/^el /, 'al ')}.` : ''}`
          : `«${task.title}» no cabe antes de su entrega. Para repartirla, pídele a tu líder que mueva la entrega.`}
        secondary={asIs}
        primary={reaches
          ? { label: split ? 'Repartir' : 'Pasarla', onClick: done(() => other ? commitMove(task, fromId, toId, iso, due, undefined, { taskId: other.task.id, day: iso, dayHours: other.plan.dayHours! }) : commitMove(task, fromId, toId, plan!.day, plan!.due || due, split ? plan!.dayHours : undefined)) }
          : { label: 'No moverla', onClick: done() }}
      />
    );
  })();
  const moveNotice = (askRole || askDue || askSplit || moved) && (
    <div className="fixed z-40 top-20 lg:top-auto lg:bottom-20 left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[min(680px,calc(100vw-2rem))] sm:pointer-events-none sm:[&>*]:pointer-events-auto">
      {roleQuestion || (askDue ? (
        <EcoNotice
          testId="ask-due"
          onDismiss={() => setAskDue(null)}
          title={`«${askDue.task.title}» se entrega ${formatNearDate(askDue.task.dueDate!.slice(0, 10), todayIsoP)}`}
          detail={`¿Mueves también la entrega para ${formatNearDate(askDue.iso, todayIsoP)}?`}
          secondary={{ label: 'No, dejarla', onClick: () => setAskDue(null) }}
          primary={{ label: 'Sí, mover entrega', onClick: () => { tryMove(askDue.task, askDue.fromId, askDue.toId, askDue.iso, askDue.iso); setAskDue(null); } }}
        />
      ) : splitQuestion || (
        <EcoNotice testId="moved" lasts={6} primary={{ label: 'Ok', onClick: () => setMoved(null) }} title={moved!.title} detail={moved!.detail} onClose={() => setMoved(null)} secondary={moved!.refused ? undefined : { label: 'Deshacer', onClick: () => { onUndoMove?.(); setMoved(null); } }} />
      ))}
    </div>
  );

  const areaFilter = (
    <label className="flex items-center gap-2 shrink-0">
      <Filter className="w-4 h-4 text-[#64748b]" aria-hidden="true" />
      <select
        value={selectedDepartment}
        onChange={(e) => setSelectedDepartment(e.target.value)}
        aria-label="A quién ver"
        className="h-11 md:h-10 bg-white border border-[#cbd5e1] px-3 rounded-xl text-sm font-semibold text-[#0f172a] focus:outline-none focus:border-[#501f92] cursor-pointer"
      >
        <option value="all">Todas las áreas</option>
        {myTeamMembers.length > 0 && <option value="team">Mi equipo</option>}
        <option value="Área Creatividad">Área Creatividad</option>
        <option value="Área Producto">Área Producto</option>
        <option value="Área Growth">Área Growth</option>
        <option value="Área Comercial">Área Comercial</option>
        <option value="Área Administrativa">Área Administrativa</option>
        <option value="C-Level">C-Level / Dirección</option>
      </select>
    </label>
  );

  /** Qué periodo se ve: dentro de la tarjeta, encima de lo que cambia. En lo propio, «Hoy» es Mi Día. */
  const mine = perspective === 'personal';
  const periodBar = (
    <PeriodBar
      view={timeframe}
      title={period.title}
      dates={period.dates}
      offset={offset}
      onOffset={timeframe === 'month' ? setMonthOffset : setWeekOffset}
      onView={(v) => (v === 'today' && mine ? onNavigateToMyDay?.() : changeView(v))}
      showToday={!mine || Boolean(onNavigateToMyDay)}
      todayHint={mine ? 'Abre Mi Día' : undefined}
    />
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <PageHeader
        title="Capacidad"
        description="Disponibilidad y carga"
        actions={showOrgTab && (
          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2">
            {perspective === 'org' && areaFilter}
            <Tabs label="De quién" value={perspective} onChange={setPerspective} options={[{ key: 'personal', label: 'Mi Capacidad' }, { key: 'org', label: 'Organización' }]} />
          </div>
        )}
      />

      {perspective === 'org' && (timeframe === 'today' && periodDays.length === 0 ? (
        <div data-tour="capacidad-equipo" className="bg-white p-6 rounded-2xl border border-[#e2e8f0] shadow-xs space-y-4">
          {periodBar}
          <p className="text-base text-[#0f172a]">Hoy no es día hábil.</p>
        </div>
      ) : (
        <TeamWeekBoard
          view={timeframe}
          people={boardPeople}
          unassigned={boardUnassigned}
          todayIso={todayIsoP}
          header={periodBar}
          move={move}
          toneOf={toneOf}
          notesOf={boardNotes}
          hoursOf={(t) => Math.max(0, agendaWork(t).hours - agendaWork(t).logged)}
          onOpenTask={onOpenTaskDetail}
          onOpenPerson={setSelectedUserDetail}
          onOpenWeek={openPersonWeek}
          focusId={focusId}
          onFocus={setFocusId}
        />
      ))}

      {moveNotice}

      {/* 3. VISTA SEGÚN PERSPECTIVA SELECCIONADA */}

      {/* PERSPECTIVA A: MI CAPACIDAD (VISTA INDIVIDUAL COLABORADOR) */}
      {perspective === 'personal' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Columna Izquierda / Central: Matriz de la Semana (Lunes a Viernes) */}
          <div data-tour="capacidad-detalle" className="lg:col-span-3 bg-white p-4 sm:p-5 rounded-2xl border border-[#e2e8f0] shadow-xs space-y-4">
            {periodBar}
            <div>
              <p data-testid="my-phrase" className="text-base text-[#334155]">
                {periodPhrase(period.when, { logged: myExecutedHours, pending: myPendingHours, meetings: myMeetingHours, free: myRoom.free, over: Math.max(0, myRoom.load - myRoom.cap), closed: remainingDays.length === 0, away: myRoom.cap <= 0.05 })}
                <InfoTip label="Cuánto se planea por día" hover>
                    Tu jornada es de {formatWorkedTime(myDailyCapacity)} por día ({myConfiguredWeeklyHours} h por semana). ECO planea hasta {formatWorkedTime(myDailyCapacity * AGENDA_FILL_RATIO)} por día; el resto queda para correos, chats y reuniones. Si las reuniones pasan de ese resto, caben menos tareas. «Libre» es lo que todavía se puede planear; «Lleno», que pasó de esa medida y todavía cabe en la jornada.
                  </InfoTip>
              </p>
              {toLogBeforeClosing > 0 && (
                <p className="text-sm font-semibold text-[#92400e] mt-1">Para cerrar la semana te falta cargar {formatWorkedTime(toLogBeforeClosing)} de los días que ya pasaron.</p>
              )}
            </div>

            {/* 5 Columnas de Días */}
            {(() => {
              const activeDay = gridDays.find((d) => d.iso === activeDayIso);
              const activeDayName = activeDay ? `${activeDay.dayName.toLowerCase()} ${activeDay.label}` : 'día';
              const workLogs = workLogsOf(currentUser || null);
              const dayPlan = (iso: string) =>
                planDay(iso, { todayIso: todayIsoP, myTasks, allTasks: tasks, hoursOf: (id, d) => myAgenda.byTask.get(id)?.get(d) || 0, logs: workLogs, order: dayOrders?.[dayOrderKey(currentUser?.id || '', iso)] });
              const dayEntries = workedOn(activeDayIso, workLogs, tasks);
              const totalDayHours = dayEntries.reduce((sum, x) => sum + x.hours, 0);
              const scheduled = timeframe === 'month' && activeDayIso >= todayIsoP ? dayPlan(activeDayIso) : [];
              const dayMeets = (timeframe === 'month' && activeDayIso >= todayIsoP && currentUser && meetingsOn?.(currentUser.id, activeDayIso)) || [];

              // Estado de un día: «Libre» = lo que todavía se puede planear (hasta el 80 %), igual que la agenda.
              const dayState = (iso: string) => stateOf(iso, currentUser?.id, myDailyCapacity, plannedOn(iso), loggedOn(iso), myAgenda);

              return (
                <>
                  {timeframe === 'month' ? (
                    <div>
                      <div className="grid grid-cols-5 gap-1.5 mb-1.5">
                        {['Lun', 'Mar', 'Mié', 'Jue', 'Vie'].map((n) => (
                          <span key={n} className="text-xs font-bold text-[#475569] text-center">{n}</span>
                        ))}
                      </div>
                      <div className="grid grid-cols-5 gap-1.5" data-testid="capacity-month-grid">
                        {Array.from({ length: Math.max(0, (gridDays[0]?.weekday || 1) - 1) }).map((_, i) => (
                          <div key={`pad-${i}`} />
                        ))}
                        {gridDays.map((day) => {
                          const st = dayState(day.iso);
                          const isToday = day.iso === todayIsoP;
                          const isSelected = day.iso === activeDayIso;
                          const isPast = day.iso < todayIsoP;
                          // Días pasados = historia (lo que se trabajó), en morado; desde hoy, el semáforo del plan
                          const color = st.absent ? 'bg-[#cbd5e1]' : isPast ? 'bg-[#8a4dff]' : st.isOver ? 'bg-[#dc2626]' : st.isFull ? 'bg-[#f59e0b]' : 'bg-[#10b981]';
                          return (
                            <button
                              key={day.iso}
                              type="button"
                              onClick={() => setSelectedDayIso(day.iso)}
                              title={`${day.dayName} ${day.label}: plan ${formatWorkedTime(st.load)} · cargado ${formatWorkedTime(st.done)}`}
                              className={`p-1.5 sm:p-2 rounded-lg border text-left transition-all cursor-pointer min-w-0 ${
                                isSelected
                                  ? 'bg-[#faf5ff] border-[#501f92] ring-2 ring-[#501f92]/20'
                                  : isToday
                                  ? 'bg-[#fcfaff] border-[#8a4dff]'
                                  : st.isOver && !isPast
                                  ? 'bg-[#fffbfa] border-[#fecdd3]'
                                  : 'bg-[#f8fafc] border-[#e2e8f0] hover:border-[#cbd5e1]'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className={`text-xs font-bold ${isPast ? 'text-[#64748b]' : 'text-[#0f172a]'}`}>{day.dayNum}</span>
                                {isToday && <span className="w-1.5 h-1.5 rounded-full bg-[#8a4dff]" title="Hoy" />}
                              </div>
                              <div className="text-xs font-bold text-[#0f172a] leading-tight mt-0.5">{st.holiday && st.absent ? 'Festivo' : st.absent ? 'No disponible' : st.load > 0 ? formatWorkedTime(st.load) : '—'}</div>
                              <div className="h-1 w-full bg-[#e2e8f0] rounded-full overflow-hidden mt-1">
                                <div className={`h-full ${color}`} style={{ width: `${st.plannable > 0 ? Math.min(100, (st.load / st.plannable) * 100) : 0}%` }} />
                              </div>
                              <div className={`hidden sm:block text-xs mt-0.5 ${isPast ? 'text-[#475569]' : st.isOver ? 'text-[#b91c1c] font-semibold' : st.isFull ? 'text-[#92400e] font-semibold' : 'text-[#475569]'}`}>
                                {st.absent ? '' : st.holidayFor && !isPast ? `Festivo, solo ${st.holidayFor}` : isPast ? (st.done > 0 ? 'Cargado' : 'Sin horas') : st.isOver ? `${formatWorkedTime(st.over)} de más` : st.isFull ? 'Lleno' : `${formatWorkedTime(st.free)} libres`}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-3 flex-wrap text-xs text-[#475569] mt-3">
                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#10b981]" /> Con espacio</span>
                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#f59e0b]" /> Lleno</span>
                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#dc2626]" /> De más</span>
                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#cbd5e1]" /> No disponible</span>
                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#8a4dff]" /> Ya pasó: lo cargado</span>
                        <span>Toca un día para ver sus tareas y tiempos.</span>
                      </div>
                    </div>
                  ) : (<>
                    <div className="flex items-center justify-between gap-3">
                      <p className="hidden lg:block text-sm text-[#5b6779]">Arrastra una tarea a otro día, o antes o después de una reunión.</p>
                      {onOpenCalendar && (
                        <button type="button" onClick={onOpenCalendar} className="min-h-11 lg:min-h-9 px-3 -mx-3 lg:ml-auto lg:mr-0 inline-flex items-center gap-1.5 rounded-xl text-sm font-medium text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer">
                          {calendarConnected ? <CheckCircle2 className="w-4 h-4 text-[#059669]" aria-hidden="true" /> : <CalendarClock className="w-4 h-4" aria-hidden="true" />}
                          {calendarConnected ? 'Calendario conectado' : 'Conectar mi calendario'}
                        </button>
                      )}
                    </div>
                    <MovingBar move={move} />
                    <WeekCalendar
                      days={gridDays.map((d) => {
                        const st = dayState(d.iso);
                        return { iso: d.iso, name: d.dayName, num: d.dayNum, order: dayOrders?.[dayOrderKey(currentUser?.id || '', d.iso)], items: dayPlan(d.iso), meetings: st.meetings, plan: st.plan, pending: st.pending, done: st.done, free: st.free, over: st.over, full: st.isFull, holiday: st.holiday, holidayFor: st.holidayFor, absent: st.absent };
                      })}
                      todayIso={todayIsoP}
                      selectedIso={activeDayIso}
                      toneOf={toneOf}
                      personId={currentUser?.id || ''}
                      move={move}
                      lateNoteOf={(taskId, iso) => lateNoteFrom(myAgenda, taskId, iso)}
                      onSelectDay={setSelectedDayIso}
                      onOpenTask={onOpenTaskDetail}
                    />
                  </>)}

                  {/* Mes: los cuadros no muestran las tareas, así que van aquí las del día elegido */}
                  {timeframe === 'month' && activeDayIso >= todayIsoP && (
                    <div className="pt-3">
                      <Group title={`Tareas del ${activeDayName}`} total={scheduled.length + dayMeets.length > 0 ? formatWorkedTime([...dayMeets, ...scheduled].reduce((a, x) => a + x.hours, 0)) : undefined}>
                        {dayMeets.map((m) => <Row key={m.id} tile={<Tile icon={CalendarClock} />} title={m.title} meta={`${m.time ? timeLabel(m.time) : 'Reunión'}${m.asks ? ' · Elegir proyecto' : ''}`} duration={formatWorkedTime(m.hours)} onOpen={m.open} muted={m.logged} />)}
                        {scheduled.length + dayMeets.length === 0 && <li className="p-4 text-sm text-[#64748b]">No tienes tareas ese día.</li>}
                        {scheduled.map((x) => x.task && (
                          <Row
                            key={x.id}
                            tile={<TaskTile task={x.task} tone={toneOf(x.task)} />}
                            title={x.title}
                            meta={[x.task.projectName || x.task.clientName, x.done ? 'terminada' : isoOk(x.task.dueDate) ? `entrega ${formatNearDate(x.task.dueDate!.slice(0, 10), todayIsoP)}` : ''].filter(Boolean).join(' · ')}
                            duration={formatWorkedTime(x.hours)}
                            onOpen={() => x.task && onOpenTaskDetail?.(x.task)}
                            muted={x.done}
                          />
                        ))}
                      </Group>
                    </div>
                  )}

                  {/* Tiempos registrados del día elegido */}
                  <div className="pt-3">
                    <Group title={activeDayIso === todayIsoP ? 'Tiempos registrados hoy' : `Tiempos registrados el ${activeDayName}`} total={formatWorkedTime(totalDayHours)} hint={timeframe === 'month' ? undefined : 'Toca otro día del calendario para ver los suyos.'}>
                      {dayEntries.length === 0 && <li className="p-4 text-sm text-[#64748b]">Todavía no hay tiempos registrados.</li>}
                      {dayEntries.map((x) => (
                        <Row
                          key={x.id}
                          tile={x.task ? <TaskTile task={x.task} tone={toneOf(x.task)} /> : <Tile icon={Clock} />}
                          title={x.title}
                          meta={x.task?.projectName || x.task?.clientName}
                          duration={formatWorkedTime(x.hours)}
                          onOpen={x.task ? () => onOpenTaskDetail?.(x.task!) : undefined}
                        />
                      ))}
                    </Group>
                  </div>
                </>
              );
            })()}
          </div>

        </div>
      )}

      {/* 4. DRAWER LATERAL DE DETALLE (SLIDE-OVER AL HACER CLIC EN UN COLABORADOR) */}
      {selectedMemberObj && (
        <div
          onClick={() => setSelectedUserDetail(null)}
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs animate-in fade-in duration-150 cursor-pointer"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Semana de ${selectedMemberObj.name}`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white h-full shadow-2xl p-6 overflow-y-auto space-y-5 animate-in slide-in-from-right duration-200 cursor-default"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar name={selectedMemberObj.name} initials={selectedMemberObj.initials} avatarBg={selectedMemberObj.avatarBg} avatarUrl={selectedMemberObj.avatarUrl} size="xl" className="w-14 h-14 rounded-2xl text-base font-bold shrink-0" />
                <div className="min-w-0">
                  <h3 className="font-bold text-lg leading-snug text-[#0f172a]">{selectedMemberObj.name}</h3>
                  <p className="text-sm text-[#475569]">{selectedMemberObj.role}</p>
                </div>
              </div>
              <button type="button" onClick={() => setSelectedUserDetail(null)} className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-[#475569] hover:bg-[#f1f5f9] cursor-pointer" aria-label="Cerrar">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <p data-testid="person-phrase" className="text-base text-[#334155]">
                {periodPhrase(period.when, { logged: selectedMemberObj.executed, pending: selectedMemberObj.pending, meetings: selectedMemberObj.inMeetings, free: selectedMemberObj.free, over: selectedMemberObj.overTotal, closed: remainingDays.length === 0, away: selectedMemberObj.away }, 'other')}
              </p>
              {/* Solo las vacaciones se nombran; de lo demás, nunca el motivo */}
              {selectedMemberObj.activeAbsence && selectedMemberObj.absenceDeduction > 0 && (
                <p className="text-sm font-semibold text-[#92400e]">
                  {selectedMemberObj.activeAbsence.type === 'vacation' ? 'Vacaciones' : 'No disponible'}: {formatDateRange(selectedMemberObj.activeAbsence.startDate, selectedMemberObj.activeAbsence.endDate)}
                </p>
              )}
            </div>

            {/* Solo las tareas con horas en el periodo elegido, con sus horas de ese periodo (28 Nov 2026) */}
            {selectedMemberObj.periodTasks.length > 0 && (
              <Group title="Sus tareas" hint="Toca una para abrirla o pasarla a otra persona.">
                {selectedMemberObj.periodTasks.map(({ id, hours }) => {
                  const task = tasks.find((t) => t.id === id);
                  return task && (
                    <Row
                      key={id}
                      tile={<TaskTile task={task} tone={toneOf(task)} />}
                      title={task.title}
                      meta={[task.projectName || task.clientName, isWithClient(task) ? CLIENT_STATUS_LABEL : getTaskStatusLabel(task.status)].filter(Boolean).join(' · ')}
                      duration={formatWorkedTime(hours)}
                      onOpen={() => { setSelectedUserDetail(null); onOpenTaskDetail?.(task); }}
                    />
                  );
                })}
              </Group>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
