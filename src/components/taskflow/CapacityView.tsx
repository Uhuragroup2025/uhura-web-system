import React, { useState, useMemo, useEffect, useRef } from 'react';
import { compareForDay, dueLabel, inReview } from './schedule/dayBlocks';
import { planPersonAgenda, AGENDA_FILL_RATIO, type AgendaResult } from './schedule/personalAgenda';
import { makeKeyOf, personWork } from './schedule/teamLoadAdvisor';
import { STREAK_MIN_RATIO } from './time/dayStreak';
import { earliestStartAfterDependencies, waitingLabel } from './tasks/taskDependencies';
import { callName, formatDateRange, formatNearDate, formatWorkedTime } from '../../utils/formatters';
import { PageHeader } from './PageHeader';
import { isColombianHoliday } from './health/projectHealthEngine';
import { Clock, Filter, ListTodo, X } from 'lucide-react';
import { TaskItem, TimeLog, ActiveTimerState, UserItem, TeamAbsenceEvent } from './types';
import { initialUsers, initialAbsenceEvents } from './mockData';
import { UserAvatar } from './UserAvatar';
import { getUserAccessLevel } from './auth/permissions';
import { userRoleLabel } from './userRoleLabel';
import { InfoTip } from './ui/InfoTip';
import { isOnVacationOn } from './copilot/teamLifeEngine';
import { agendaWork, getTaskStatusLabel } from './tasks/taskEngine';
import { planDay, workedOn } from './schedule/weekPlan';
import { WeekCalendar, type WeekDay } from './WeekCalendar';
import { TeamWeekBoard, type BoardPerson } from './TeamWeekBoard';
import { personNeeds } from './schedule/teamNeeds';
import { periodPhrase } from './schedule/periodPhrase';
import { monthOffsetOfWeek, monthWeekdaysOf, periodName, weekOffsetOfMonth } from './schedule/capacityPeriod';
import { PeriodBar, Tabs } from './PeriodBar';
import { MovingBar, type MoveApi, type Moving } from './MoveTask';
import { isMovable, isUnassigned, moveOutcome, placementOn, reassign } from './schedule/moveTask';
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
  /** ¿Puede cambiarla de día? Lo propio siempre; lo del equipo, quien lo lidera. */
  canPlanTask?: (task: TaskItem) => boolean;
  /** ¿Puede pasarla a otra persona o mover su entrega? */
  canReassignTask?: (task: TaskItem) => boolean;
}

export interface TaskMove { taskId: string; day: string; fromId: string | null; toId: string; due?: string }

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
  canPlanTask,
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

  // Semana laboral vigente (Lunes a Viernes de la semana actual)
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
  }, [weekOffset]);

  // ── Periodo elegido, en días hábiles (28 Nov 2026) ──────────────────────────────────────────
  // Todas las tarjetas (balance, disponibilidad, avance) y el mapa de personas usan los MISMOS días:
  // Hoy = hoy (si es hábil) · Semana = lunes a viernes de la semana elegida · Mes = días hábiles del mes elegido.
  // Antes el mes era «42 h × 4,2» y las asignadas eran todas las tareas, de cualquier fecha.
  const isoLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayIsoP = isoLocal(new Date());
  /** Lunes a viernes del mes elegido (con festivos, para dibujar el calendario completo). */
  const monthWeekdays = useMemo(() => monthWeekdaysOf(todayIsoP, monthOffset), [todayIsoP, monthOffset]);
  /** Cambiar entre Hoy, Semana y Mes sin perder el lugar: de la semana del 4 de enero se pasa a enero, y al revés. */
  const changeView = (next: CapacityTimeframe) => {
    if (next === timeframe) return;
    setMonthOffset(next === 'month' && timeframe === 'week' ? monthOffsetOfWeek(todayIsoP, weekOffset) : 0);
    setWeekOffset(next === 'week' && timeframe === 'month' ? weekOffsetOfMonth(todayIsoP, monthOffset) : 0);
    setTimeframe(next);
  };
  const periodDays = useMemo(() => {
    const isWeekend = (iso: string) => { const g = new Date(`${iso}T12:00:00`).getDay(); return g === 0 || g === 6; };
    // Días hábiles = lunes a viernes sin festivos de Colombia
    if (timeframe === 'today') return isWeekend(todayIsoP) || isColombianHoliday(todayIsoP) ? [] : [todayIsoP];
    if (timeframe === 'week') return weekDays.map((d) => d.fullDate).filter((iso) => !isColombianHoliday(iso));
    return monthWeekdays.filter((iso) => !isColombianHoliday(iso));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeframe, weekDays, todayIsoP, monthWeekdays]);
  const periodDaySet = useMemo(() => new Set(periodDays), [periodDays]);
  const allAbsences = absenceEvents && absenceEvents.length > 0 ? absenceEvents : initialAbsenceEvents;
  /** Horas de ausencia de una persona en un día (vacaciones, incapacidad, permiso…). */
  const absenceHoursOn = (userId: string, iso: string, daily: number) =>
    Math.min(daily, allAbsences
      .filter((a) => a.userId === userId && a.status === 'active' && iso >= a.startDate && iso <= a.endDate)
      .reduce((sum, a) => sum + ((a as { allDay?: boolean }).allDay ? daily : (a.impactHoursPerDay || daily)), 0));

  /** Lo ya ocupado de un día: el plan y, hoy, también lo que ya se trabajó (regla 9 de la agenda). */
  const loadOn = (agenda: AgendaResult, iso: string) => (agenda.byDay.get(iso) || 0) + (iso === todayIsoP ? agenda.spentToday : 0);
  /** Jornada, carga y espacio de una persona en unos días. El espacio es la suma de lo libre de cada día. */
  const roomIn = (userId: string | undefined, agenda: AgendaResult, days: string[], daily: number) =>
    days.reduce((out, d) => {
      const cap = Math.max(0, daily - (userId ? absenceHoursOn(userId, d, daily) : 0));
      const load = loadOn(agenda, d);
      return { cap: out.cap + cap, load: out.load + load, free: out.free + Math.max(0, cap * AGENDA_FILL_RATIO - load), over: out.over + Math.max(0, load - cap) };
    }, { cap: 0, load: 0, free: 0, over: 0 });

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
  const agendaFor = (list: TaskItem[], u: { id: string; name: string } | undefined, dailyCap: number): AgendaResult =>
    planPersonAgenda(
      list.map((t) => { const work = (u && personWork(t, keyOf, u.id)) || { hours: 0, logged: 0 }; return {
        id: t.id,
        hours: work.hours,
        plannedDay: t.plannedDay, // día elegido en el calendario (§48)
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
      { capacityOf: (d) => (u ? Math.max(0, dailyCap - absenceHoursOn(u.id, d, dailyCap)) : dailyCap), todayIso: todayIsoP, workedToday: hoursOn(u, todayIsoP) }
    );
  const myAgenda = useMemo(
    () => agendaFor(myTasks, currentUser || undefined, (currentUser?.capacityHours || DEFAULT_FALLBACK_WEEKLY_HOURS) / 5),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [myTasks, currentUser, allLogs, allAbsences, todayIsoP]
  );

  // Lo del periodo (§49.2): lo ya registrado y lo que falta por hacer. Lo libre se cuenta desde hoy, día por día.
  const myExecutedHours = isFuture ? 0 : myTimeLogs.filter((l) => inPeriod(logIso(l))).reduce((acc, l) => acc + (l.durationSeconds || 0) / 3600, 0);
  const myPendingHours = periodDays.reduce((sum, d) => sum + (myAgenda.pending.get(d) || 0), 0);
  const remainingDays = periodDays.filter((d) => d >= todayIsoP);
  const myRoom = roomIn(currentUser?.id, myAgenda, remainingDays, myConfiguredWeeklyHours / 5);

  // Al cierre de la semana (§34.33): lo que falta por registrar de los días que ya pasaron, con la referencia del 80 %
  const toLogBeforeClosing = (() => {
    const lastDay = periodDays[periodDays.length - 1];
    if (timeframe !== 'week' || weekOffset !== 0 || !lastDay || todayIsoP < lastDay) return 0;
    const daily = myConfiguredWeeklyHours / 5;
    const closed = periodDays.filter((d) => d < todayIsoP);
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

      const pending = periodDays.reduce((sum, d) => sum + (memberAgenda.pending.get(d) || 0), 0);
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
  }, [users, absenceEvents, tasks, periodDays, isFuture, allLogs]);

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
    const holiday = isColombianHoliday(iso);
    const absent = holiday ? daily : userId ? absenceHoursOn(userId, iso, daily) : 0;
    const cap = Math.max(0, daily - absent);
    const plannable = cap * AGENDA_FILL_RATIO;
    // Hoy, lo ya trabajado también ocupa
    const load = plan + (iso === todayIsoP ? agenda.spentToday : 0);
    const isOver = load > cap + 0.05;
    const isFull = !isOver && load >= plannable - 0.05;
    return { plan, load, pending: agenda.pending.get(iso) || 0, done, cap, plannable, isOver, isFull, holiday, absent: cap === 0, free: Math.max(0, plannable - load), over: Math.max(0, load - cap) };
  };
  const workLogsOf = (u?: { id: string; name: string } | null) => logsOf(u).map((l) => ({ iso: logIso(l), taskId: l.taskId, title: l.taskTitle || '', hours: (l.durationSeconds || 0) / 3600 }));

  // ── La semana del equipo (§48.2, §50.1): los mismos días y la misma agenda de «Mi semana», una sola vista por persona ──
  const boardDays = timeframe === 'month' ? [] : timeframe === 'today' ? gridDays.filter((d) => d.iso === todayIsoP) : gridDays;
  /** «Mes»: una columna por semana, con sus días de este mes. */
  const boardWeeks = useMemo(() => {
    if (timeframe !== 'month') return [];
    const mondayOf = (iso: string) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoLocal(d); };
    const thisMonday = mondayOf(todayIsoP);
    const byMonday = new Map<string, string[]>();
    monthWeekdays.forEach((iso) => { const k = mondayOf(iso); byMonday.set(k, [...(byMonday.get(k) || []), iso]); });
    // Una semana de solo festivos (el viernes 1 de enero) no dice nada del mes
    return Array.from(byMonday).filter(([, days]) => days.some((d) => !isColombianHoliday(d))).map(([key, days]) => {
      const offset = Math.round((Date.parse(`${key}T00:00:00Z`) - Date.parse(`${thisMonday}T00:00:00Z`)) / (7 * 86400000));
      const [from, to] = [days[0], days[days.length - 1]].map((d) => Number(d.slice(8)));
      return { key, offset, days, past: days[days.length - 1] < todayIsoP, label: from === to ? `El ${from}` : `Del ${from} al ${to}` };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeframe, monthWeekdays, todayIsoP]);
  const isOverdue = (t: TaskItem) => !t.completed && t.status !== 'Done' && !inReview(t) && isoOk(t.dueDate) && t.dueDate!.slice(0, 10) < todayIsoP;
  /** Hasta qué día importa que algo no alcance: el último del periodo; en «Hoy», el de la semana. */
  const boardLast = (timeframe === 'month' ? monthWeekdays[monthWeekdays.length - 1] : weekDays[4]?.fullDate) || todayIsoP;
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
        const items = planDay(d.iso, { todayIso: todayIsoP, myTasks: m.tasks.filter((t) => !t.isArchived), allTasks: tasks, hoursOf: (id, iso) => m.agenda.byTask.get(id)?.get(iso) || 0, logs });
        return { iso: d.iso, name: d.dayName, num: d.dayNum, items, plan: st.plan, pending: st.pending, done: st.done, free: st.free, over: st.over, full: st.isFull, holiday: st.holiday, absent: st.absent };
      });
      const weeks = boardWeeks.map((w) => {
        const room = roomIn(m.id, m.agenda, w.days.filter((d) => d >= todayIsoP && !isColombianHoliday(d)), daily);
        return {
          key: w.key, label: w.label, offset: w.offset, past: w.past,
          away: !w.past && room.cap <= 0.05, free: room.free,
          pending: w.days.reduce((s, d) => s + (m.agenda.pending.get(d) || 0), 0),
          done: w.days.reduce((s, d) => s + hoursAt(d), 0)
        };
      });
      const timer = activeTimer && m.id === currentUser?.id ? activeTimer.taskTitle : '';
      const today = loggedAt(todayIsoP);
      const overdue = !isFuture ? m.tasks.filter((t) => isOverdue(t) && personWork(t, keyOf, m.id)).length : 0;
      return {
        id: m.id, name: m.name, initials: m.initials, avatarBg: m.avatarBg, avatarUrl: m.avatarUrl, days, weeks, working: Boolean(timer),
        live: timer ? `Ahora en «${timer}»` : today > 0 ? `Hoy lleva ${formatWorkedTime(today)}` : '',
        needs: personNeeds(m.agenda, { firstIso: boardFirst, lastIso: boardLast, overdue, over: m.over }),
        busy: m.pending > 0.05 || days.some((d) => d.items.length > 0),
        free: m.free,
        away: m.away
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perspective, displayedMembers, gridDays, boardWeeks, timeframe, tasks, allLogs, activeTimer?.taskId, currentUser?.id]);

  /** Todo lo que no tiene responsable y falta por hacer, de cualquier fecha: es trabajo vendido y se dice una sola vez. */
  const boardUnassigned = useMemo(
    () => tasks.filter((t) => !t.isArchived && isMovable(t) && isUnassigned(t) && agendaWork(t).hours > agendaWork(t).logged).sort(compareForDay(todayIsoP)),
    [tasks, todayIsoP]
  );

  const lateNoteFrom = (agenda: AgendaResult | undefined, taskId: string, iso: string) => {
    // Lo mismo que dice Mi Día, en el último día en que la tarea tiene horas
    const l = agenda?.late.find((x) => x.id === taskId && !x.overdue && x.missingHours > 0);
    const last = Array.from(agenda?.byTask.get(taskId)?.keys() || []).sort().pop();
    return l && last === iso ? `No alcanza para ${formatNearDate(l.due, todayIsoP)}: faltan ${formatWorkedTime(l.missingHours)}` : null;
  };
  const boardNotes = (t: TaskItem, iso: string, personId: string | null) => {
    const due = dueLabel(t, todayIsoP, (d) => formatNearDate(d, todayIsoP));
    const late = personId ? lateNoteFrom(teamMembersData.find((m) => m.id === personId)?.agenda, t.id, iso) : null;
    return [
      ...(due && (personId ? due.tone === 'late' && iso === todayIsoP : true) ? [{ text: due.text, late: due.tone === 'late', plain: due.tone !== 'late' }] : []),
      ...(!personId && t.budgetedRole ? [{ text: `Rol: ${t.budgetedRole}`, plain: true }] : []),
      ...(t.adjustment || t.isRework ? [{ text: t.reworkRound ? `Ajuste, ronda ${t.reworkRound}` : 'Ajuste' }] : []),
      ...(late ? [{ text: late }] : [])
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
  const [moved, setMoved] = useState<{ title: string; detail?: string; refused?: boolean } | null>(null);
  // El aviso y «Deshacer» son de quien movió
  useEffect(() => { setMoved(null); setAskDue(null); setMoving(null); }, [currentUser?.id]);
  useEffect(() => {
    if (!moving) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMoving(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moving]);

  const commitMove = (task: TaskItem, fromId: string | null, toId: string, iso: string, due?: string) => {
    const member = teamMembersData.find((m) => m.id === toId);
    const target = effectiveUsers.find((u) => u.id === toId);
    if (!onMoveTask || !member || !target) return;
    const from = effectiveUsers.find((u) => u.id === fromId) || null;
    const changed = fromId !== toId;
    const after = { ...task, plannedDay: iso, ...(due ? { dueDate: due } : {}), ...(changed ? reassign(task, from, target) : {}) } as TaskItem;
    const out = moveOutcome(member.agenda, agendaFor([...member.tasks.filter((t) => t.id !== task.id), after], target, member.weeklyHours / 5), task.id, iso);
    onMoveTask({ taskId: task.id, day: iso, fromId, toId, due });
    const first = callName(target.name, effectiveUsers);
    const on = (d: string) => (d === todayIsoP ? 'hoy' : formatNearDate(d, todayIsoP));
    const to = (d: string) => (d === todayIsoP ? 'a hoy' : formatNearDate(d, todayIsoP).replace(/^(el )?/, 'al '));
    const pushed = out.pushed.map((p) => `«${tasks.find((t) => t.id === p.id)?.title || 'Otra tarea'}» ya no alcanza para ${on(p.due)}.`);
    setMoved({
      title: changed ? `«${task.title}» ahora es de ${first}, para ${on(out.landed)}` : `«${task.title}» pasó ${to(out.landed)}`,
      detail: [
        out.landed !== iso ? 'El día que elegiste ya está lleno.' : '',
        out.goesOn.length ? `No cabe todo ese día: sigue ${out.goesOn.map(on).join(' y ')}.` : '',
        out.missing > 0 ? `Faltan ${formatWorkedTime(out.missing)} para alcanzar la entrega.` : '',
        ...pushed.slice(0, 2),
        toId !== currentUser?.id ? `${first} ya tiene el aviso.` : ''
      ].filter(Boolean).join(' ')
    });
  };
  const move: MoveApi = {
    moving,
    canMove: (t) => Boolean(onMoveTask) && isMovable(t) && Boolean(canPlanTask?.(t)),
    start: (m) => { setMoved(null); setAskDue(null); setMoving(m); },
    cancel: () => setMoving(null),
    place: (personId, iso) => {
      const m = movingRef.current;
      if (!m) return 'not-yours';
      const { task, fromId } = m;
      const lead = Boolean(canReassignTask?.(task));
      const u = effectiveUsers.find((x) => x.id === personId);
      if (!u || (personId !== fromId && !lead)) return 'not-yours';
      const daily = (u.capacityHours || DEFAULT_FALLBACK_WEEKLY_HOURS) / 5;
      return placementOn(task, iso, { todayIso: todayIsoP, allTasks: tasks, dayOff: isColombianHoliday(iso) || absenceHoursOn(u.id, iso, daily) >= daily });
    },
    allowed: (personId, iso) => {
      const spot = move.place(personId, iso);
      return spot === 'ok' || (spot === 'after-due' && Boolean(movingRef.current && canReassignTask?.(movingRef.current.task)));
    },
    drop: (personId, iso) => {
      const m = movingRef.current;
      if (!m) return;
      const { task, fromId } = m;
      // La soltó donde estaba
      if (personId === fromId && iso === m.fromIso) { setMoving(null); return; }
      const spot = move.place(personId, iso);
      const allowed = move.allowed(personId, iso);
      setMoving(null);
      if (spot === 'ok') { commitMove(task, fromId, personId, iso); return; }
      if (allowed) { setAskDue({ task, fromId, toId: personId, iso }); return; }
      const near = (d?: string | null) => (d?.slice(0, 10) === todayIsoP ? 'hoy' : formatNearDate((d || '').slice(0, 10), todayIsoP));
      setMoved({
        refused: true,
        title: `«${task.title}» se queda donde estaba`,
        detail: {
          past: 'Ese día ya pasó.',
          off: isColombianHoliday(iso) ? 'Ese día es festivo.' : 'Ese día la persona no está disponible.',
          waiting: `Espera a que termine: ${waitingLabel(task, tasks)}.`,
          'after-due': `Se entrega ${near(task.dueDate)}. Para dejarla más tarde, pídele a tu líder que mueva la entrega.`,
          'not-yours': 'Solo la reasigna quien lidera el proyecto o a la persona que la tiene.'
        }[spot]
      });
    }
  };
  const moveNotice = (askDue || moved) && (
    <div className="fixed z-40 top-20 lg:top-auto lg:bottom-20 left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[520px]">
      {askDue ? (
        <EcoNotice
          testId="ask-due"
          title={`«${askDue.task.title}» se entrega ${formatNearDate(askDue.task.dueDate!.slice(0, 10), todayIsoP)}`}
          detail={`¿Mueves también la entrega para ${formatNearDate(askDue.iso, todayIsoP)}?`}
          secondary={{ label: 'No, dejarla', onClick: () => setAskDue(null) }}
          primary={{ label: 'Sí, mover entrega', onClick: () => { commitMove(askDue.task, askDue.fromId, askDue.toId, askDue.iso, askDue.iso); setAskDue(null); } }}
        />
      ) : (
        <EcoNotice testId="moved" title={moved!.title} detail={moved!.detail} onClose={() => setMoved(null)} secondary={moved!.refused ? undefined : { label: 'Deshacer', onClick: () => { onUndoMove?.(); setMoved(null); } }} />
      )}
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
          onOpenWeek={(week) => { setTimeframe('week'); setWeekOffset(week); setMonthOffset(0); }}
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
                {periodPhrase(period.when, { logged: myExecutedHours, pending: myPendingHours, free: myRoom.free, over: Math.max(0, myRoom.load - myRoom.cap), closed: remainingDays.length === 0, away: myRoom.cap <= 0.05 })}
                <InfoTip label="Cuánto se planea por día" hover>
                    Tu jornada es de {formatWorkedTime(myDailyCapacity)} por día ({myConfiguredWeeklyHours} h por semana). ECO planea hasta {formatWorkedTime(myDailyCapacity * AGENDA_FILL_RATIO)} por día; el resto queda para correos, chats y reuniones. «Libre» es lo que todavía se puede planear; «Lleno», que ya no cabe más ese día.
                  </InfoTip>
              </p>
              {toLogBeforeClosing > 0 && (
                <p className="text-sm font-semibold text-[#92400e] mt-1">Para cerrar la semana te falta registrar {formatWorkedTime(toLogBeforeClosing)} de los días que ya pasaron.</p>
              )}
            </div>

            {/* 5 Columnas de Días */}
            {(() => {
              const activeDay = gridDays.find((d) => d.iso === activeDayIso);
              const activeDayName = activeDay ? `${activeDay.dayName.toLowerCase()} ${activeDay.label}` : 'día';
              const workLogs = workLogsOf(currentUser || null);
              const dayPlan = (iso: string) =>
                planDay(iso, { todayIso: todayIsoP, myTasks, allTasks: tasks, hoursOf: (id, d) => myAgenda.byTask.get(id)?.get(d) || 0, logs: workLogs });
              const dayEntries = workedOn(activeDayIso, workLogs, tasks);
              const totalDayHours = dayEntries.reduce((sum, x) => sum + x.hours, 0);
              const scheduled = timeframe === 'month' && activeDayIso >= todayIsoP ? dayPlan(activeDayIso) : [];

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
                              title={`${day.dayName} ${day.label}: plan ${formatWorkedTime(st.load)} · registrado ${formatWorkedTime(st.done)}`}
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
                              <div className="text-xs font-bold text-[#0f172a] leading-tight mt-0.5">{st.holiday ? 'Festivo' : st.absent ? 'No disponible' : st.load > 0 ? formatWorkedTime(st.load) : '—'}</div>
                              <div className="h-1 w-full bg-[#e2e8f0] rounded-full overflow-hidden mt-1">
                                <div className={`h-full ${color}`} style={{ width: `${st.plannable > 0 ? Math.min(100, (st.load / st.plannable) * 100) : 0}%` }} />
                              </div>
                              <div className={`hidden sm:block text-xs mt-0.5 ${isPast ? 'text-[#475569]' : st.isOver ? 'text-[#b91c1c] font-semibold' : st.isFull ? 'text-[#92400e] font-semibold' : 'text-[#475569]'}`}>
                                {st.absent ? '' : isPast ? (st.done > 0 ? 'Registrado' : 'Sin registro') : st.isOver ? `${formatWorkedTime(st.over)} de más` : st.isFull ? 'Lleno' : `${formatWorkedTime(st.free)} libres`}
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
                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#8a4dff]" /> Ya pasó: lo registrado</span>
                        <span>Toca un día para ver sus tareas y tiempos.</span>
                      </div>
                    </div>
                  ) : (<>
                    <p className="hidden lg:block text-sm text-[#64748b]">Arrastra una tarea para pasarla a otro día.</p>
                    <MovingBar move={move} />
                    <WeekCalendar
                      days={gridDays.map((d) => {
                        const st = dayState(d.iso);
                        return { iso: d.iso, name: d.dayName, num: d.dayNum, items: dayPlan(d.iso), plan: st.plan, pending: st.pending, done: st.done, free: st.free, over: st.over, full: st.isFull, holiday: st.holiday, absent: st.absent };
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
                      <Group icon={ListTodo} title={`Tareas del ${activeDayName}`} total={scheduled.length > 0 ? formatWorkedTime(scheduled.reduce((a, x) => a + x.hours, 0)) : undefined}>
                        {scheduled.length === 0 && <li className="p-4 text-sm text-[#64748b]">No tienes tareas ese día.</li>}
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
                    <Group icon={Clock} title={activeDayIso === todayIsoP ? 'Tiempos registrados hoy' : `Tiempos registrados el ${activeDayName}`} total={formatWorkedTime(totalDayHours)} hint={timeframe === 'month' ? undefined : 'Toca otro día del calendario para ver los suyos.'}>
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
                {periodPhrase(period.when, { logged: selectedMemberObj.executed, pending: selectedMemberObj.pending, free: selectedMemberObj.free, over: selectedMemberObj.overTotal, closed: remainingDays.length === 0, away: selectedMemberObj.away }, 'other')}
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
              <Group icon={ListTodo} title="Sus tareas" hint="Toca una para abrirla o pasarla a otra persona.">
                {selectedMemberObj.periodTasks.map(({ id, hours }) => {
                  const task = tasks.find((t) => t.id === id);
                  return task && (
                    <Row
                      key={id}
                      tile={<TaskTile task={task} tone={toneOf(task)} />}
                      title={task.title}
                      meta={[task.projectName || task.clientName, getTaskStatusLabel(task.status)].filter(Boolean).join(' · ')}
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
