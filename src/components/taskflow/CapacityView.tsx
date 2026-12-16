import React, { useState, useMemo, useEffect } from 'react';
import { planPersonAgenda, agendaHoursIn, AGENDA_FILL_RATIO, type AgendaResult } from './schedule/personalAgenda';
import { earliestStartAfterDependencies } from './tasks/taskDependencies';
import { formatDate, formatDateRange } from '../../utils/formatters';
import { PageHeader } from './PageHeader';
import { nextColombianHoliday, isColombianHoliday } from './health/projectHealthEngine';
import {
  Clock,
  User,
  Users,
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  Sparkles,
  Filter,
  Play,
  Pause,
  ArrowUpRight,
  Briefcase,
  Layers,
  ArrowRight,
  Info,
  X,
  Plus,
  Flame,
  BatteryCharging,
  SlidersHorizontal,
  ChevronDown
} from 'lucide-react';
import { TaskItem, TimeLog, ActiveTimerState, UserItem, TeamAbsenceEvent } from './types';
import { initialUsers, initialAbsenceEvents } from './mockData';
import { UserAvatar } from './UserAvatar';
import { getUserAccessLevel, ROLE_PERMISSIONS_MATRIX } from './auth/permissions';
import { userRoleLabel } from './userRoleLabel';
import { InfoTip } from './ui/InfoTip';
import { isOnVacationOn } from './copilot/teamLifeEngine';
import { getTaskStatusLabel } from './tasks/taskEngine';

export type CapacityTimeframe = 'today' | 'week' | 'month';
export type CapacityPerspective = 'personal' | 'team' | 'org';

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
}

// Festivos Oficiales Colombia 2026 (Ley Emiliani)
const COLOMBIA_HOLIDAYS_2026: { date: string; name: string; month: number; day: number }[] = [
  { date: '2026-01-01', name: 'Año Nuevo', month: 1, day: 1 },
  { date: '2026-01-12', name: 'Reyes Magos', month: 1, day: 12 },
  { date: '2026-03-23', name: 'San José', month: 3, day: 23 },
  { date: '2026-04-02', name: 'Jueves Santo', month: 4, day: 2 },
  { date: '2026-04-03', name: 'Viernes Santo', month: 4, day: 3 },
  { date: '2026-05-01', name: 'Día del Trabajo', month: 5, day: 1 },
  { date: '2026-05-18', name: 'Ascensión del Señor', month: 5, day: 18 },
  { date: '2026-06-08', name: 'Corpus Christi', month: 6, day: 8 },
  { date: '2026-06-15', name: 'Sagrado Corazón', month: 6, day: 15 },
  { date: '2026-06-29', name: 'San Pedro y San Pablo', month: 6, day: 29 },
  { date: '2026-07-20', name: 'Día de la Independencia', month: 7, day: 20 },
  { date: '2026-08-07', name: 'Batalla de Boyacá', month: 8, day: 7 },
  { date: '2026-08-17', name: 'Asunción de la Virgen', month: 8, day: 17 },
  { date: '2026-10-12', name: 'Día de la Raza', month: 10, day: 12 },
  { date: '2026-11-02', name: 'Todos los Santos', month: 11, day: 2 },
  { date: '2026-11-16', name: 'Independencia de Cartagena', month: 11, day: 16 },
  { date: '2026-12-08', name: 'Inmaculada Concepción', month: 12, day: 8 },
  { date: '2026-12-25', name: 'Navidad', month: 12, day: 25 },
];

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
  onNavigateToProjects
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
  const showPersonalTab = true; // Todo el mundo ve su capacidad individual
  const showOrgTab = !isCollaborator;   // Organización disponible para líderes, comercial, administrativa, executive, CRS y admin

  // Perspectiva inicial según rol
  const getInitialPerspective = (): CapacityPerspective => {
    if (isExecutive) return 'org';
    return 'personal';
  };

  const [timeframe, setTimeframe] = useState<CapacityTimeframe>('week');
  const [perspective, setPerspective] = useState<CapacityPerspective>(getInitialPerspective);
  const [selectedDepartment, setSelectedDepartment] = useState<string>('all');
  const [selectedUserDetail, setSelectedUserDetail] = useState<string | null>(null);
  /** Día elegido en «Mi Capacidad» (AAAA-MM-DD). Sin elegir: hoy, o el día más cercano del periodo. */
  const [selectedDayIso, setSelectedDayIso] = useState<string | null>(null);
  // Semanas futuras (27 Nov 2026): 0 = esta semana; 1 = la próxima… Un líder que asigna trabajo para la
  // semana siguiente necesita ver si a esa persona le cabe. No se navega hacia atrás: lo pasado está en Tiempos.
  const [weekOffset, setWeekOffset] = useState(0);
  const isFutureWeek = timeframe === 'week' && weekOffset > 0;
  useEffect(() => {
    if (timeframe !== 'week') setWeekOffset(0);
  }, [timeframe]);

  // Sincronizar perspectiva si cambia el usuario en sesión (ej. DevQaRoleSimulator)
  useEffect(() => {
    if (isExecutive) {
      setPerspective('org'); // vista inicial; puede cambiar a «Mi Capacidad»
    } else if (isCollaborator) {
      setPerspective('personal');
    }
  }, [userAccessLevel, isExecutive, isCollaborator]);

  // Usuario actual en sesión
  const currentUserName = currentUser ? currentUser.name : 'Paola Monsalve';
  const currentUserRole = currentUser ? userRoleLabel(currentUser) : 'Product Lead';

  // Semana laboral vigente (Lunes a Viernes de la semana actual)
  const { weekDays, todayIdx, weekRangeLabel } = useMemo(() => {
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

    // fin de semana o semana futura: ninguna columna es «hoy»
    const currentIdx = weekOffset === 0 && jsDay >= 1 && jsDay <= 5 ? jsDay - 1 : -1;
    const first = days[0];
    const last = days[4];
    const year = monday.getFullYear();
    const label = `Semana ${first.date} - ${last.date} ${year}`;

    return { weekDays: days, todayIdx: currentIdx, weekRangeLabel: label };
  }, [weekOffset]);

  // Ronda 3: demanda sin asignar (tareas abiertas sin responsable). No es carga de nadie todavía,
  // pero es trabajo vendido que hay que cubrir: se muestra por rol cotizado en «Organización».
  const unassignedDemand = useMemo(() => {
    const monday = weekDays[0]?.fullDate || '';
    const friday = weekDays[4]?.fullDate || '';
    const byRole = new Map<string, { role: string; pending: number; week: number; tasks: number; projects: Set<string> }>();
    tasks.forEach((t) => {
      if (t.status === 'Done' || (t as any).completed) return;
      // Sin responsable = sin id NI nombre (las tareas creadas desde «Nueva tarea» traen el nombre, no el id)
      const who = (t.assignee?.name || '').trim();
      const unassigned = (!t.assigneeIds || t.assigneeIds.length === 0) && !t.assignee?.id && (!who || who === '-' || /^sin asignar/i.test(who));
      if (!unassigned) return;
      const pending = Math.max(0, (t.budgetedHours || 0) - (t.consumedSeconds || 0) / 3600);
      if (pending <= 0) return;
      const role = t.budgetedRole || t.assignee?.role || 'Sin rol cotizado';
      const start = (t.scheduledDate || t.dueDate || '').slice(0, 10);
      const end = (t.dueDate || t.scheduledDate || '').slice(0, 10);
      const inWeek = Boolean(start && end && start <= friday && end >= monday);
      const line = byRole.get(role) || { role, pending: 0, week: 0, tasks: 0, projects: new Set<string>() };
      line.pending += pending;
      if (inWeek) line.week += pending;
      line.tasks += 1;
      line.projects.add(t.projectName || t.board || '');
      byRole.set(role, line);
    });
    const rows = Array.from(byRole.values()).sort((a, b) => b.pending - a.pending);
    return {
      rows,
      total: rows.reduce((s, r) => s + r.pending, 0),
      week: rows.reduce((s, r) => s + r.week, 0),
      tasks: rows.reduce((s, r) => s + r.tasks, 0)
    };
  }, [tasks, weekDays]);

  // ── Periodo elegido, en días hábiles (28 Nov 2026) ──────────────────────────────────────────
  // Todas las tarjetas (balance, disponibilidad, avance) y el mapa de personas usan los MISMOS días:
  // Hoy = hoy (si es hábil) · Semana = lunes a viernes de la semana elegida · Mes = días hábiles del mes en curso.
  // Antes el mes era «42 h × 4,2» y las asignadas eran todas las tareas, de cualquier fecha.
  const isoLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayIsoP = isoLocal(new Date());
  /** Lunes a viernes del mes en curso (con festivos, para dibujar el calendario completo). */
  const monthWeekdays = useMemo(() => {
    const [y, m] = todayIsoP.split('-').map(Number);
    const out: string[] = [];
    const d = new Date(y, m - 1, 1, 12);
    while (d.getMonth() === m - 1) { if (d.getDay() !== 0 && d.getDay() !== 6) out.push(isoLocal(d)); d.setDate(d.getDate() + 1); }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayIsoP]);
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

  // Capacidad del periodo = días hábiles del periodo × jornada (capacidad semanal del perfil ÷ 5)
  const getUserConfiguredCapacity = (configuredWeeklyHours: number, _period?: CapacityTimeframe) =>
    Number((periodDays.length * (configuredWeeklyHours / 5)).toFixed(1));

  // Disponibilidad configurada para el usuario actual desde su perfil
  const myConfiguredWeeklyHours = currentUser?.capacityHours || DEFAULT_FALLBACK_WEEKLY_HOURS;
  const periodLegalCapacity = getUserConfiguredCapacity(myConfiguredWeeklyHours, timeframe);
  const myDailyCapacity = Number((myConfiguredWeeklyHours / 5).toFixed(1));

  // Deducción de ausencias para el usuario actual, día por día del periodo
  const myAbsenceDeduction = useMemo(() => {
    if (!currentUser) return 0;
    const daily = myConfiguredWeeklyHours / 5;
    return Number(periodDays.reduce((sum, d) => sum + absenceHoursOn(currentUser.id, d, daily), 0).toFixed(1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser, allAbsences, myConfiguredWeeklyHours, periodDays]);

  const myNetCapacity = Math.max(0, periodLegalCapacity - myAbsenceDeduction);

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
    return tasks.filter(t => 
      t.assignee?.id?.toLowerCase() === cId ||
      t.assignee?.name?.toLowerCase().includes(cName) ||
      t.collaborators?.some(c => c.name?.toLowerCase().includes(cName))
    );
  }, [tasks, currentUser]);

  // Horas registradas (28 Nov 2026): una sola fuente para el balance, los días y la lista. Antes el balance
  // sumaba todo lo cargado desde siempre (p. ej. 25,5 h de septiembre a hoy) y los días leían otro registro,
  // así que la semana salía vacía con «61 % ejecutado». Ahora: registros generales + los de cada tarea.
  const allLogs = useMemo(() => {
    const seen = new Set<string>();
    const out: TimeLog[] = [];
    [...(timeLogs || []), ...tasks.flatMap((t) => t.timeLogs || [])].forEach((l) => {
      if (!l || seen.has(l.id)) return;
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
  /** ¿El día cae en el periodo elegido (hoy, la semana elegida o el mes en curso)? */
  const inPeriod = (iso: string) => Boolean(iso) && periodDaySet.has(iso);
  const myTimeLogs = useMemo(() => logsOf(currentUser || null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allLogs, currentUser]);

  // Helper: horas planificadas que corresponden a un usuario en una tarea (respeta assigneeAllocations o prorratea bolsa)
  const getUserTaskPlannedHours = (t: TaskItem, u?: { id: string; name: string }): number => {
    const totalTaskHours = t.budgetedHours || t.estimatedHours || 0;
    if (!u) return totalTaskHours;
    if (t.assigneeAllocations && t.assigneeAllocations.length > 0) {
      const uName = u.name.toLowerCase();
      const uFirst = uName.split(' ')[0];
      const alloc = t.assigneeAllocations.find(
        (a) =>
          (a.userId && a.userId === u.id) ||
          (a.userName && a.userName.toLowerCase() === uName) ||
          (a.userName && uFirst && a.userName.toLowerCase().startsWith(uFirst))
      );
      if (alloc) return Number((alloc.estimatedHours || 0).toFixed(1));
    }
    const uniqueCollabs = new Set(
      [t.assignee?.name, ...(t.collaborators || []).map((c) => c?.name)]
        .filter((n): n is string => Boolean(n && n !== '-'))
        .map((n) => n.toLowerCase())
    );
    const count = Math.max(1, uniqueCollabs.size);
    return Number((totalTaskHours / count).toFixed(1));
  };

  // Agenda de una persona (27 Nov 2026, `personalAgenda.ts`): lo más prioritario primero y cada tarea en
  // los primeros días con espacio antes de su entrega. La entrega es el límite, no el día de trabajo.
  const agendaIso = (v?: string | null) => Boolean(v && /^\d{4}-\d{2}-\d{2}/.test(v));
  const agendaFor = (list: TaskItem[], u: { id: string; name: string } | undefined, dailyCap: number): AgendaResult =>
    planPersonAgenda(
      list.map((t) => ({
        id: t.id,
        hours: getUserTaskPlannedHours(t, u),
        loggedHours: (t.consumedSeconds || 0) / 3600,
        start: earliestStartAfterDependencies(t, tasks) || (agendaIso(t.scheduledDate) ? t.scheduledDate : t.dueDate),
        due: agendaIso(t.dueDate) ? t.dueDate : t.scheduledDate,
        priority: String(t.priority || ''),
        spread: Boolean(t.spreadEvenly), // «Todo el mes» del fee: parejo (§37.13)
        done: Boolean(t.completed) || t.status === 'Done' || t.status === 'completed',
        // Terminadas: en los días en que se registraron sus horas
        actualByDay: (() => {
          const m = new Map<string, number>();
          logsOf(u || null).filter((l) => l.taskId === t.id).forEach((l) => { const iso = logIso(l); if (iso) m.set(iso, (m.get(iso) || 0) + (l.durationSeconds || 0) / 3600); });
          return m;
        })()
      })),
      // Jornada del día menos ausencias (vacaciones, permisos); los festivos ya no son días hábiles
      { capacityOf: (d) => (u ? Math.max(0, dailyCap - absenceHoursOn(u.id, d, dailyCap)) : dailyCap), todayIso: todayIsoP }
    );
  const myAgenda = useMemo(
    () => agendaFor(myTasks, currentUser || undefined, (currentUser?.capacityHours || DEFAULT_FALLBACK_WEEKLY_HOURS) / 5),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [myTasks, currentUser, allLogs, allAbsences, todayIsoP]
  );

  // Horas asignadas (presupuestadas de tareas activas/pendientes)
  // Vista semanal: solo lo que el cronograma pone en ESTA semana (mismo reparto que el motor:
  // desde el día de trabajo hasta la fecha límite). QA 22 Nov 2026: antes sumaba todas las tareas
  // asignadas, de cualquier fecha, contra la capacidad de una semana (119 % «de sobrecarga» sin plan).
  const myAssignedHours = useMemo(() => {
    // Lo que la agenda pone en los días del periodo (hoy, la semana elegida o el mes)
    return agendaHoursIn(myAgenda.byDay, periodDays);
  }, [myAgenda, periodDays]);

  // Horas ejecutadas (horas reales consumidas/trackeadas)
  // Solo lo registrado en el periodo elegido (hoy, la semana elegida o el mes en curso)
  const myExecutedHours = useMemo(
    () => Number(myTimeLogs.filter((l) => inPeriod(logIso(l))).reduce((acc, l) => acc + (l.durationSeconds || 0) / 3600, 0).toFixed(1)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [myTimeLogs, timeframe, weekDays]
  );

  // Carga ejecutada y asignada real
  const myCurrentExecuted = useMemo(() => {
    return isFutureWeek ? 0 : myExecutedHours;
  }, [myExecutedHours, isFutureWeek]);

  const myCurrentAssigned = useMemo(() => {
    return Number(myAssignedHours.toFixed(1));
  }, [myAssignedHours]);

  // Cálculos de salud de capacidad
  const myUtilizationPercent = myNetCapacity > 0 ? Math.round((myCurrentAssigned / myNetCapacity) * 100) : 0;
  const myExecutedPercent = myNetCapacity > 0 ? Math.round((myCurrentExecuted / myNetCapacity) * 100) : 0;
  // Disponibilidad (28 Nov 2026): lo que queda para planear hasta el 85 % (como la agenda y los días).
  // Entre el 85 % y el 100 % la jornada está «llena»; por encima del 100 % hay horas de más.
  const myPlannable = Number((myNetCapacity * AGENDA_FILL_RATIO).toFixed(1));
  // Lo que se puede planear se cuenta desde hoy: los días que ya pasaron no tienen espacio para planear
  const remainingDays = periodDays.filter((d) => d >= todayIsoP);
  const myRemainingPlannable = Number(remainingDays.reduce((sum, d) => {
    const daily = myConfiguredWeeklyHours / 5;
    return sum + Math.max(0, daily - (currentUser ? absenceHoursOn(currentUser.id, d, daily) : 0)) * AGENDA_FILL_RATIO;
  }, 0).toFixed(1));
  const myRemainingAssigned = agendaHoursIn(myAgenda.byDay, remainingDays);
  const myAvailableHours = Number(Math.max(0, myRemainingPlannable - myRemainingAssigned).toFixed(1));
  const periodClosed = periodDays.length > 0 && remainingDays.length === 0;
  const myOverHours = Number(Math.max(0, myCurrentAssigned - myNetCapacity).toFixed(1));
  const isOverloaded = myCurrentAssigned > myNetCapacity;
  const isFullPlan = !isOverloaded && !periodClosed && myRemainingPlannable > 0 && myAvailableHours <= 0.05;

  // Avance personal: horas cargadas vs. la meta del 80 % de la jornada en los días hábiles ya cerrados
  // del periodo (la misma meta de la racha y de Bucky). Hoy no cuenta hasta que termine.
  const myProgress = useMemo(() => {
    const closed = periodDays.filter((d) => d < todayIsoP);
    const closedSet = new Set(closed);
    const daily = myConfiguredWeeklyHours / 5;
    const expected = closed.reduce((s, d) => s + Math.max(0, daily - (currentUser ? absenceHoursOn(currentUser.id, d, daily) : 0)) * 0.8, 0);
    const logged = myTimeLogs.filter((l) => closedSet.has(logIso(l))).reduce((s, l) => s + (l.durationSeconds || 0) / 3600, 0);
    const today = myTimeLogs.filter((l) => logIso(l) === todayIsoP).reduce((s, l) => s + (l.durationSeconds || 0) / 3600, 0);
    return { closedDays: closed.length, expected: Number(expected.toFixed(1)), logged: Number(logged.toFixed(1)), today: Number(today.toFixed(1)), todayInPeriod: periodDaySet.has(todayIsoP) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodDays, periodDaySet, todayIsoP, myTimeLogs, myConfiguredWeeklyHours, currentUser, allAbsences]);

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
    // 4. Área Comercial (Catalina Tejada, Luisa Fernanda Urazán)
    if (
      name.includes('catalina') ||
      name.includes('luisa') ||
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

  // Distribución del equipo completo conectado con UserItem y TeamAbsenceEvent (Google Calendar / ECO)
  const teamMembersData = useMemo(() => {
    const effectiveUsers = users && users.length > 0 ? users : initialUsers;
    const effectiveAbsences = absenceEvents && absenceEvents.length > 0 ? absenceEvents : initialAbsenceEvents;

    return effectiveUsers.map(user => {
      const dept = resolveUserDept(user);
      const memberWeeklyHours = user.capacityHours || DEFAULT_FALLBACK_WEEKLY_HOURS;
      const baseCap = getUserConfiguredCapacity(memberWeeklyHours, timeframe);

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

      // Capacidad neta disponible tras deducir ausencias
      const netCapacity = vacationAll ? 0 : Math.max(0, Number((baseCap - absenceDeduction).toFixed(1)));

      // Carga planificada/asignada desde tareas reales (Staffing)
      const userTasks = tasks.filter(t => 
        t.assignee?.id === user.id ||
        t.assignee?.name?.toLowerCase().includes(user.name.toLowerCase()) ||
        t.collaborators?.some(c => c.name?.toLowerCase().includes(user.name.toLowerCase()))
      );
      // Semana: solo lo que el cronograma pone en la semana elegida (como «Mi Capacidad»). Antes sumaba todas
      // sus tareas, de cualquier fecha, y por eso la semana siguiente se veía igual que esta.
      const memberAgenda = agendaFor(userTasks, user, memberWeeklyHours / 5);
      const tasksBudgeted = agendaHoursIn(memberAgenda.byDay, periodDays);
      let assigned = Number(tasksBudgeted.toFixed(1));

      // Horas ejecutadas reales (TimeLogs del usuario o consumedSeconds de sus tareas)
      // Solo lo registrado en el periodo elegido (misma fuente que «Mi Capacidad»)
      const executed = isFutureWeek ? 0 : Number(logsOf(user).filter((l) => inPeriod(logIso(l))).reduce((acc, l) => acc + (l.durationSeconds || 0) / 3600, 0).toFixed(1));

      // Si está en período de vacaciones completo, su carga planificada activa es 0h. Lo que haya cargado sí
      // cuenta: son horas reales (antes se borraban y «Ejecutado» no cuadraba con «Avance del equipo»).
      if (netCapacity === 0 && (absenceDeduction > 0 || vacationAll)) {
        assigned = 0;
      }


      const effectiveLoad = Number(Math.max(assigned, executed).toFixed(1));
      const utilPercent = netCapacity > 0 ? Math.round((effectiveLoad / netCapacity) * 100) : 0;
      const diffHours = Number((netCapacity - effectiveLoad).toFixed(1));
      // Lo que todavía se puede planear (hasta el 85 %, como la agenda y los días de «Mi Capacidad»)
      // Lo que se puede planear desde hoy (los días pasados ya no tienen espacio), menos ausencias
      const memberRemaining = periodDays.filter((d) => d >= todayIsoP);
      const remainingPlannable = vacationAll ? 0 : memberRemaining.reduce((sum, d) => sum + Math.max(0, memberDaily - absenceHoursOn(user.id, d, memberDaily)) * AGENDA_FILL_RATIO, 0);
      const planFree = Number(Math.max(0, remainingPlannable - agendaHoursIn(memberAgenda.byDay, memberRemaining)).toFixed(1));
      // Avance: horas cargadas vs. la meta del 80 % de la jornada en los días hábiles YA cerrados del periodo
      const closedDays = periodDays.filter((d) => d < todayIsoP);
      const expectedLogged = Number(closedDays.reduce((sum, d) => sum + Math.max(0, memberDaily - absenceHoursOn(user.id, d, memberDaily)) * 0.8, 0).toFixed(1));
      const closedSet = new Set(closedDays);
      const loggedClosed = Number(logsOf(user).filter((l) => closedSet.has(logIso(l))).reduce((acc, l) => acc + (l.durationSeconds || 0) / 3600, 0).toFixed(1));

      // Estado de capacidad (30 Nov 2026): se planea hasta el 80 % de la jornada (32 h de 40 h).
      // - available: < 70 % · optimal: 70–80 % (En ritmo) · tight: 80–100 % (Al límite) · overloaded: > 100 %
      // El estado se mide desde hoy (como «Lleno» y «para planear» en Mi Capacidad, 1 Dic 2026); un periodo ya
      // cerrado se mide completo. Antes una persona podía estar «Lleno» en su vista y «con disponibilidad» aquí.
      const remCap = memberRemaining.reduce((sum, d) => sum + Math.max(0, memberDaily - absenceHoursOn(user.id, d, memberDaily)), 0);
      const useRemaining = memberRemaining.length > 0 && remCap > 0;
      const statusLoad = useRemaining ? agendaHoursIn(memberAgenda.byDay, memberRemaining) : effectiveLoad;
      const statusCap = useRemaining ? remCap : netCapacity;
      let status: 'optimal' | 'available' | 'overloaded' | 'tight' = 'optimal';
      if (periodDays.length === 0 || (netCapacity === 0 && (absenceDeduction > 0 || vacationAll))) {
        status = 'available'; // En descanso aprobado, o el periodo no tiene días hábiles (fin de semana)
      } else if (statusLoad > statusCap + 0.05) {
        status = 'overloaded';
      } else if (statusLoad >= statusCap * AGENDA_FILL_RATIO - 0.05) {
        status = 'tight'; // ya se planeó todo lo que cabe: «Lleno»
      } else if (statusLoad < statusCap * (AGENDA_FILL_RATIO - 0.1)) {
        status = 'available';
      } else {
        status = 'optimal';
      }

      return {
        id: user.id,
        name: user.name,
        role: userRoleLabel(user, 'Equipo Uhura'),
        initials: user.initials,
        avatarBg: user.avatarBg,
        avatarUrl: user.avatarUrl,
        dept,
        weeklyHours: memberWeeklyHours,
        assigned,
        executed,
        capacity: netCapacity,
        configuredWeeklyHours: memberWeeklyHours,
        absenceDeduction: Number(absenceDeduction.toFixed(1)),
        activeAbsence,
        utilPercent,
        overHours: Number(Math.max(0, statusLoad - statusCap).toFixed(1)),
        diffHours,
        planFree,
        // Tareas con horas en el periodo elegido (para el detalle de la persona)
        periodTasks: Array.from(memberAgenda.byTask.entries())
          .map(([id, m]) => ({ id, hours: agendaHoursIn(m, periodDays) }))
          .filter((x) => x.hours > 0)
          .sort((a, b) => b.hours - a.hours),
        expectedLogged,
        loggedClosed,
        status
      };
    });
  }, [users, absenceEvents, tasks, timeframe, weekDays, isFutureWeek, allLogs]);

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
    return teamMembersData.filter(m => m.dept === selectedDepartment);
  }, [teamMembersData, selectedDepartment]);

  // Miembros visualizados según la perspectiva activa
  const displayedMembers = useMemo(() => {
    if (perspective === 'team') return myTeamMembers;
    return organizationMembers;
  }, [perspective, myTeamMembers, organizationMembers]);

  // Resumen cuantitativo para los KPIs según la perspectiva activa
  const currentSummary = useMemo(() => {
    const list = displayedMembers;
    const totalMembers = list.length;
    const totalCapacity = Number(list.reduce((acc, m) => acc + m.capacity, 0).toFixed(0));
    const totalAssigned = Number(list.reduce((acc, m) => acc + m.assigned, 0).toFixed(0));
    const totalExecuted = Number(list.reduce((acc, m) => acc + m.executed, 0).toFixed(0));
    const totalAvailable = Number((totalCapacity - totalAssigned).toFixed(0));
    const totalExpectedLogged = Number(list.reduce((acc, m) => acc + (m.expectedLogged || 0), 0).toFixed(1));
    const totalLoggedClosed = Number(list.reduce((acc, m) => acc + (m.loggedClosed || 0), 0).toFixed(1));
    const executedPercent = totalCapacity > 0 ? Math.round((totalExecuted / totalCapacity) * 100) : 0;
    const avgUtilization = totalCapacity > 0 ? Math.round((totalAssigned / totalCapacity) * 100) : 0;
    const overloadedCount = list.filter(m => m.status === 'overloaded').length;
    const tightCount = list.filter(m => m.status === 'tight').length;
    const availableCount = list.filter(m => m.status === 'available').length;
    const optimalCount = list.filter(m => m.status === 'optimal').length;

    return {
      totalMembers,
      totalCapacity,
      totalAssigned,
      totalExecuted,
      totalAvailable,
      totalExpectedLogged,
      totalLoggedClosed,
      executedPercent,
      avgUtilization,
      overloadedCount,
      tightCount,
      availableCount,
      optimalCount
    };
  }, [displayedMembers]);

  // Desglose por proyecto / concentración de carga personal
  // Concentración real: horas planificadas de mis tareas abiertas, agrupadas por proyecto.
  const projectConcentration = useMemo(() => {
    const palette = ['#501f92', '#8a4dff', '#0284c7', '#64748b', '#059669', '#d97706'];
    const byProject = new Map<string, { name: string; client: string; hours: number; type: string }>();
    myTasks
      .filter((t) => !t.completed)
      .forEach((t) => {
        const hours = getUserTaskPlannedHours(t, currentUser);
        if (hours <= 0) return;
        const name = t.projectName || t.board || 'Sin proyecto';
        const prev = byProject.get(name);
        byProject.set(name, {
          name,
          client: t.clientName || '',
          hours: Number(((prev?.hours || 0) + hours).toFixed(1)),
          type: t.categoryType === 'internal' ? 'Interno' : 'Proyecto'
        });
      });
    return Array.from(byProject.values())
      .sort((x, y) => y.hours - x.hours)
      .slice(0, 5)
      .map((p, i) => ({ ...p, color: palette[i % palette.length] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myTasks, currentUser]);
  const concentrationTotal = projectConcentration.reduce((sum, p) => sum + p.hours, 0);

  // Plan real por día: reparte las horas de cada tarea abierta entre los días hábiles de su ventana
  // (inicio → vencimiento). Tareas sin fechas no se ubican en ningún día (no se inventan fechas).
  const isoOk = (v?: string | null) => Boolean(v && /^\d{4}-\d{2}-\d{2}/.test(v));
  // Plan de cada día = lo que la agenda pone ese día: abiertas (desde hoy, por prioridad y entrega) y
  // terminadas (donde se trabajaron), así los días pasados no salen vacíos.
  const loggedOn = (iso: string) =>
    Number(myTimeLogs.filter((l) => logIso(l) === iso).reduce((sum, l) => sum + (l.durationSeconds || 0) / 3600, 0).toFixed(1));
  // Días pasados: lo trabajado es la historia del día (incluye horas cargadas en tareas de otros), así un día
  // pasado nunca dice «Plan 0 h · Hecho N h».
  const plannedOn = (iso: string) => {
    const plan = myTasks.reduce((sum, t) => sum + (myAgenda.byTask.get(t.id)?.get(iso) || 0), 0);
    return Number((iso < todayIsoP ? Math.max(plan, loggedOn(iso)) : plan).toFixed(1));
  };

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
    return past.length ? past[past.length - 1].iso : gridDays[0]?.iso || '';
  }, [selectedDayIso, gridDays, todayIsoP]);
  const monthGridLabel = (() => { const [y, m] = todayIsoP.split('-').map(Number); return `${MONTHS_LONG[m - 1]} ${y}`; })();

  // Detalle del usuario seleccionado en drawer
  const selectedMemberObj = useMemo(() => {
    if (!selectedUserDetail) return null;
    return teamMembersData.find(m => m.id === selectedUserDetail);
  }, [selectedUserDetail, teamMembersData]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <PageHeader title="Capacidad" description={`Disponibilidad y carga · ${timeframe === 'month' ? monthGridLabel.charAt(0).toUpperCase() + monthGridLabel.slice(1) : timeframe === 'today' ? `Hoy, ${Number(todayIsoP.slice(8))} ${MONTHS_ES[Number(todayIsoP.slice(5, 7)) - 1]}` : weekRangeLabel}`} />
      {/* 1. Header Superior de Control de Capacidad */}
      <div data-tour="capacidad-controles" className="bg-white p-3 sm:p-4 rounded-2xl border border-[#e2e8f0] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
        {/* Izquierda: Selector de Perspectiva (Mi Capacidad vs Equipo vs Organización) */}
        <div className="flex items-center overflow-x-auto pb-1 md:pb-0 scrollbar-none w-full md:w-auto">
          <div className="flex items-center bg-[#f1f5f9] p-1 rounded-xl text-xs font-bold shrink-0 w-full sm:w-auto justify-between sm:justify-start gap-1">
            {/* Pestaña 1: Mi Capacidad (todos los perfiles) */}
            {showPersonalTab && (
              <button
                onClick={() => setPerspective('personal')}
                className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer whitespace-nowrap text-center ${
                  perspective === 'personal'
                    ? 'bg-white text-[#0f172a] shadow-xs'
                    : 'text-[#64748b] hover:text-[#0f172a]'
                }`}
              >
                <User className="w-3.5 h-3.5 shrink-0" />
                <span>Mi Capacidad</span>
              </button>
            )}

            {/* Pestaña 2: Organización (Disponible para Líderes, Comercial, Administrativa, Executive, CRS y Admins) */}
            {showOrgTab && (
              <button
                onClick={() => setPerspective('org')}
                className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer whitespace-nowrap text-center ${
                  perspective === 'org'
                    ? 'bg-white text-[#0f172a] shadow-xs'
                    : 'text-[#64748b] hover:text-[#0f172a]'
                }`}
              >
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span>Organización</span>
              </button>
            )}
          </div>
        </div>

        {/* Derecha: Selector de Temporalidad (Hoy · Semana · Mes) + Badge Legal */}
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap sm:flex-nowrap justify-between md:justify-end w-full md:w-auto">
          {/* Timeframe Tabs */}
          <div className="flex items-center bg-[#f1f5f9] p-1 rounded-xl text-xs font-bold shrink-0">
            <button
              onClick={() => setTimeframe('today')}
              className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                timeframe === 'today' ? 'bg-white text-[#0f172a] shadow-xs' : 'text-[#64748b] hover:text-[#0f172a]'
              }`}
            >
              Hoy
            </button>
            <button
              onClick={() => setTimeframe('week')}
              className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                timeframe === 'week' ? 'bg-white text-[#0f172a] shadow-xs' : 'text-[#64748b] hover:text-[#0f172a]'
              }`}
            >
              Semana (L-V)
            </button>
            <button
              onClick={() => setTimeframe('month')}
              className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                timeframe === 'month' ? 'bg-white text-[#0f172a] shadow-xs' : 'text-[#64748b] hover:text-[#0f172a]'
              }`}
            >
              Mes
            </button>
          </div>

          {/* Navegar semanas (27 Nov 2026): ver si a alguien le cabe lo que se le asigna para más adelante */}
          {timeframe === 'week' && (
            <div className="flex items-center bg-[#f1f5f9] p-1 rounded-xl text-xs font-bold shrink-0" role="group" aria-label="Cambiar de semana">
              <button
                type="button"
                onClick={() => setWeekOffset((w) => Math.max(0, w - 1))}
                disabled={weekOffset === 0}
                className="p-1.5 rounded-lg text-[#334155] hover:bg-white disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default"
                aria-label="Semana anterior"
                title="Semana anterior"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setWeekOffset(0)}
                className={`px-2 py-1 rounded-lg whitespace-nowrap cursor-pointer ${weekOffset === 0 ? 'text-[#0f172a]' : 'text-[#501f92] hover:bg-white'}`}
                title={weekOffset === 0 ? weekRangeLabel : 'Volver a esta semana'}
              >
                {weekOffset === 0 ? 'Esta semana' : weekOffset === 1 ? 'Próxima semana' : `En ${weekOffset} semanas`}
              </button>
              <button
                type="button"
                onClick={() => setWeekOffset((w) => w + 1)}
                className="p-1.5 rounded-lg text-[#334155] hover:bg-white cursor-pointer"
                aria-label="Semana siguiente"
                title="Semana siguiente"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 2. KPIs Esenciales de Capacidad (3 Tarjetas Clave sin Ruido) */}
      <div data-tour="capacidad-kpis" className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* KPI 1: Balance de Capacidad */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#e2e8f0] shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#64748b] uppercase tracking-wider">
              {perspective === 'personal'
                ? 'Mi Balance de Horas'
                : 'Capacidad Global'}
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#f2ecfb] text-[#501f92] flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>

          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-extrabold text-[#0f172a] font-mono">
                {perspective === 'personal' ? myCurrentAssigned.toFixed(1) : currentSummary.totalAssigned}h
              </span>
              <span className="text-xs text-[#64748b] font-medium">
                asignadas de <strong className="text-[#0f172a] font-mono">{perspective === 'personal' ? myNetCapacity.toFixed(1) : currentSummary.totalCapacity}h</strong> disponibles
              </span>
            </div>
            <p className="text-xs text-[#64748b] mt-0.5">
              <strong className="text-[#501f92] font-mono">{perspective === 'personal' ? myCurrentExecuted.toFixed(1) : currentSummary.totalExecuted}h</strong> ya ejecutadas/cargadas ({perspective === 'personal' ? myExecutedPercent : currentSummary.executedPercent}%)
            </p>
          </div>

          {/* Barra Termométrica Doble Segmento */}
          <div className="space-y-1.5 pt-1">
            <div className="h-3 w-full bg-[#f1f5f9] rounded-full overflow-hidden flex relative">
              {/* Segmento 1: Ejecutado (Morado Sólido) */}
              <div
                style={{ width: `${Math.min(100, perspective === 'personal' ? myExecutedPercent : Math.round((currentSummary.totalExecuted / (currentSummary.totalCapacity || 1)) * 100))}%` }}
                className="bg-[#501f92] h-full transition-all duration-300 relative"
                title={`Ejecutado: ${perspective === 'personal' ? myCurrentExecuted : currentSummary.totalExecuted}h`}
              />
              {/* Segmento 2: Asignado Pendiente (Lila) */}
              <div
                style={{
                  width: `${Math.max(0, Math.min(100 - (perspective === 'personal' ? myExecutedPercent : Math.round((currentSummary.totalExecuted / (currentSummary.totalCapacity || 1)) * 100)), (perspective === 'personal' ? myUtilizationPercent - myExecutedPercent : currentSummary.avgUtilization - Math.round((currentSummary.totalExecuted / (currentSummary.totalCapacity || 1)) * 100))))}%`
                }}
                className="bg-[#c9b7ff] h-full transition-all duration-300"
                title="Asignado pendiente por ejecutar"
              />
            </div>
            <div className="flex justify-between items-center text-[10px] text-[#64748b]">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#501f92]" /> Ejecutado
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#c9b7ff]" /> Pendiente
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#e2e8f0]" /> Libre
              </span>
            </div>
          </div>
        </div>

        {/* KPI 2: Disponibilidad Neta / Sobrecarga */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#e2e8f0] shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#64748b] uppercase tracking-wider">
              {perspective === 'personal'
                ? (
                  <span className="inline-flex items-center gap-1">
                    Disponibilidad Neta
                    <InfoTip label="Disponibilidad neta" hover>
                      Horas que todavía puedes planear en el periodo. ECO planea hasta el {Math.round(AGENDA_FILL_RATIO * 100)} % de tu jornada ({myPlannable}h de {myNetCapacity}h, sin ausencias); el resto queda para correos, chats y reuniones.
                    </InfoTip>
                  </span>
                )
                : perspective === 'team'
                ? 'Estado de Carga de Mi Equipo'
                : 'Estado de Carga de la Organización'}
            </span>
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
              (perspective === 'personal' ? isOverloaded : currentSummary.overloadedCount > 0)
                ? 'bg-[#fef2f2] text-[#dc2626]'
                : 'bg-[#ecfdf5] text-[#10b981]'
            }`}>
              {(perspective === 'personal' ? isOverloaded : currentSummary.overloadedCount > 0) ? (
                <AlertTriangle className="w-4 h-4" />
              ) : (
                <BatteryCharging className="w-4 h-4" />
              )}
            </div>
          </div>

          <div>
            {perspective === 'personal' ? (
              <div>
                <div className="flex items-baseline gap-2">
                  <span className={`text-2xl font-extrabold font-mono ${
                    isOverloaded ? 'text-[#dc2626]' : isFullPlan ? 'text-[#d97706]' : 'text-[#10b981]'
                  }`}>
                    {periodDays.length === 0 || periodClosed || (myRemainingPlannable <= 0 && !isOverloaded) ? '—' : isOverloaded ? `+${myOverHours}h de más` : isFullPlan ? 'Lleno' : `${myAvailableHours}h`}
                  </span>
                  {/* Mismo cálculo que «Lleno»: lo agendado desde hoy contra lo que se puede planear desde hoy */}
                  {!periodClosed && myRemainingPlannable > 0 && (
                    <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-[#f8fafc] border border-[#e2e8f0] text-[#334155]">
                      {Math.round((myRemainingAssigned / myRemainingPlannable) * 100)}% planeado
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#64748b] mt-1">
                  {periodDays.length === 0
                    ? (timeframe === 'today' ? 'Hoy no es día hábil.' : 'No hay días hábiles en este periodo.')
                    : periodClosed
                    ? 'Este periodo ya pasó: no queda nada por planear.'
                    : myRemainingPlannable <= 0 && !isOverloaded
                    ? 'No tienes días disponibles en este periodo (vacaciones o permisos).'
                    : isOverloaded
                    ? `Tienes ${myCurrentAssigned}h agendadas y tu jornada del periodo es de ${myNetCapacity}h. Habla con tu líder para mover o repartir.`
                    : isFullPlan
                    ? 'Ya no queda espacio para planear más en este periodo.'
                    : `Puedes planear ${myAvailableHours}h más en este periodo.`}
                </p>
              </div>
            ) : (
              <div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-extrabold text-[#0f172a] font-mono">
                    {currentSummary.avgUtilization}%
                  </span>
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-lg border ${
                    currentSummary.overloadedCount > 0
                      ? 'bg-[#fef2f2] text-[#dc2626] border-[#fecdd3]'
                      : 'bg-[#ecfdf5] text-[#059669] border-[#a7f3d0]'
                  }`}>
                    {currentSummary.overloadedCount > 0 ? 'Sobrecarga Detectada' : 'Capacidad Saludable'}
                  </span>
                </div>
                <div className="flex items-center gap-2 mt-2 text-xs flex-wrap">
                  <span className="text-[#dc2626] font-bold">⚠️ {currentSummary.overloadedCount} con horas de más</span>
                  {currentSummary.tightCount > 0 && (
                    <>
                      <span className="text-[#64748b]">·</span>
                      <span className="text-[#d97706] font-bold">{currentSummary.tightCount} {currentSummary.tightCount === 1 ? "lleno" : "llenos"}</span>
                    </>
                  )}
                  <span className="text-[#64748b]">·</span>
                  <span className="text-[#059669] font-semibold">{currentSummary.availableCount + currentSummary.optimalCount} con espacio para planear</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* KPI 3: Tu avance / Avance del equipo (28 Nov 2026)
            Misma regla para la persona y para el equipo: horas cargadas en los días hábiles YA cerrados del
            periodo vs. la meta del 80 % de la jornada (la de la racha y Bucky), descontando ausencias. Hoy no
            cuenta hasta que termine. Antes el equipo se medía con «día de la semana × 20 %» contra el 85 % y
            no cambiaba con Hoy/Semana/Mes, y la persona se medía contra un plan que no era el de su agenda. */}
        {(() => {
          const isPersonal = perspective === 'personal';
          const title = isPersonal ? 'Tu avance' : 'Avance del equipo';
          const expected = isPersonal ? myProgress.expected : currentSummary.totalExpectedLogged;
          const logged = isPersonal ? myProgress.logged : currentSummary.totalLoggedClosed;
          const closedDays = isPersonal ? myProgress.closedDays : periodDays.filter((d) => d < todayIsoP).length;
          const pct = expected > 0 ? Math.round((logged / expected) * 100) : 0;
          const missing = Number(Math.max(0, expected - logged).toFixed(1));
          const header = (
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#64748b] uppercase tracking-wider">{title}</span>
              <div className="w-8 h-8 rounded-xl bg-[#eff6ff] text-[#2563eb] flex items-center justify-center">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
          );
          if (isFutureWeek) {
            const planned = isPersonal ? myCurrentAssigned : currentSummary.totalAssigned;
            return (
              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#e2e8f0] shadow-xs space-y-3">
                {header}
                <div>
                  <span className="text-2xl font-extrabold text-[#0f172a]">Semana futura</span>
                  <p className="text-xs text-[#64748b] mt-1 leading-relaxed">
                    Planeado para esa semana: <strong className="font-mono text-[#0f172a]">{planned}h</strong>. El avance se mide cuando empiece.
                  </p>
                </div>
              </div>
            );
          }
          if (closedDays === 0 || expected <= 0) {
            const todayLogged = isPersonal
              ? myProgress.today
              : Number(displayedMembers.reduce((s, m) => s + logsOf(m).filter((l) => logIso(l) === todayIsoP).reduce((a, l) => a + (l.durationSeconds || 0) / 3600, 0), 0).toFixed(1));
            return (
              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#e2e8f0] shadow-xs space-y-3">
                {header}
                <div>
                  <span className="text-2xl font-extrabold text-[#0f172a]">{closedDays > 0 ? 'Sin meta en el periodo' : 'Día en curso'}</span>
                  <p className="text-xs text-[#64748b] mt-1 leading-relaxed">
                    {periodDays.length === 0 ? 'Hoy no es día hábil. ' : closedDays > 0 ? 'Los días cerrados del periodo fueron ausencias (vacaciones o permisos): no hay horas por cargar. ' : 'Todavía no hay días cerrados en este periodo. '}
                    {periodDays.includes(todayIsoP) && (
                      <>Hoy {isPersonal ? 'llevas' : 'el equipo lleva'} <strong className="font-mono text-[#0f172a]">{todayLogged}h</strong> cargadas. El avance se mide al cerrar el día (meta: 80 % de la jornada).</>
                    )}
                  </p>
                </div>
              </div>
            );
          }
          const onTrack = pct >= 90;
          const label = onTrack ? (isPersonal ? 'Vas al día' : 'Equipo al día') : (isPersonal ? 'Tienes horas por cargar' : 'Faltan horas por cargar');
          const badge = onTrack ? 'text-[#059669] bg-[#ecfdf5] border-[#a7f3d0]' : 'text-[#d97706] bg-[#fffbeb] border-[#fde68a]';
          return (
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#e2e8f0] shadow-xs space-y-3">
              {header}
              <div>
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-2xl font-extrabold text-[#0f172a]">{label}</span>
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-lg border ${badge}`}>{pct}% de la meta</span>
                </div>
                <p className="text-xs text-[#64748b] mt-1 leading-relaxed">
                  {closedDays === 1 ? '1 día cerrado' : `${closedDays} días cerrados`}: {isPersonal ? 'cargaste' : 'el equipo cargó'} <strong className="font-mono text-[#0f172a]">{logged}h</strong> de <strong className="font-mono text-[#0f172a]">{expected}h</strong> (meta: 80 % de la jornada, sin ausencias).
                  {missing > 0 && !onTrack && <> Faltan <strong className="font-mono text-[#0f172a]">{missing}h</strong>.</>}
                </p>
                <div className="h-1.5 w-full bg-[#f1f5f9] rounded-full overflow-hidden mt-2">
                  <div className={`h-full ${onTrack ? 'bg-[#10b981]' : 'bg-[#f59e0b]'}`} style={{ width: `${Math.min(100, pct)}%` }} />
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* 3. VISTA SEGÚN PERSPECTIVA SELECCIONADA */}

      {/* PERSPECTIVA A: MI CAPACIDAD (VISTA INDIVIDUAL COLABORADOR) */}
      {perspective === 'personal' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Columna Izquierda / Central: Matriz de la Semana (Lunes a Viernes) */}
          <div data-tour="capacidad-detalle" className="lg:col-span-2 bg-white p-5 rounded-2xl border border-[#e2e8f0] shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#f1f5f9]">
              <div>
                <h3 className="text-sm font-bold text-[#0f172a] inline-flex items-center gap-1">
                  {timeframe === 'month' ? `Distribución de carga · ${monthGridLabel}` : 'Distribución de carga semanal'}
                  <InfoTip label="Cuánto se planea por día" hover>
                    Tu jornada es de {myDailyCapacity}h por día ({myConfiguredWeeklyHours}h por semana). ECO planea hasta {Number((myDailyCapacity * AGENDA_FILL_RATIO).toFixed(1))}h por día; el resto queda para correos, chats y reuniones. «Libre» es lo que todavía se puede planear; «Lleno», que ya no cabe más ese día.
                  </InfoTip>
                </h3>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-[#f8fafc] border border-[#e2e8f0] text-[#334155]">
                {timeframe === 'month' ? `${periodDays.length} días hábiles` : weekRangeLabel}
              </span>
            </div>

            {/* 5 Columnas de Días */}
            {(() => {
              const activeDay = gridDays.find((d) => d.iso === activeDayIso);
              const activeDayName = activeDay ? `${activeDay.dayName.toLowerCase()} ${activeDay.label}` : 'día';
              const dayLogs = myTimeLogs.filter((l) => logIso(l) === activeDayIso);

              const groupedByTask = new Map<
                string,
                { taskId: string; title: string; hours: number; taskObj?: TaskItem }
              >();

              dayLogs.forEach((l) => {
                const key = l.taskId || l.taskTitle || l.id;
                const prev = groupedByTask.get(key);
                const hrs = (l.durationSeconds || 0) / 3600;
                const matchedTask = tasks.find(
                  (t) => t.id === l.taskId || t.title.toLowerCase() === (l.taskTitle || '').toLowerCase()
                );
                groupedByTask.set(key, {
                  taskId: matchedTask?.id || l.taskId,
                  title: matchedTask?.title || l.taskTitle || 'Registro de tiempo',
                  hours: Number(((prev?.hours || 0) + hrs).toFixed(1)),
                  taskObj: matchedTask
                });
              });

              const dayEntries = Array.from(groupedByTask.values());
              const totalDayHours = Number(
                dayEntries.reduce((sum, item) => sum + item.hours, 0).toFixed(1)
              );

              // Estado de un día: «Libre» = lo que todavía se puede planear (hasta el 85 %), igual que la agenda.
              const dayState = (iso: string) => {
                const plan = plannedOn(iso);
                const holiday = isColombianHoliday(iso);
                const absent = holiday ? myDailyCapacity : currentUser ? absenceHoursOn(currentUser.id, iso, myDailyCapacity) : 0;
                const cap = Math.max(0, myDailyCapacity - absent);
                const plannable = cap * AGENDA_FILL_RATIO;
                const isOver = plan > cap + 0.05;
                const isFull = !isOver && plan >= plannable - 0.05;
                return { plan, done: loggedOn(iso), cap, plannable, isOver, isFull, holiday, absent: cap === 0, free: Number(Math.max(0, plannable - plan).toFixed(1)), over: Number(Math.max(0, plan - cap).toFixed(1)) };
              };

              return (
                <>
                  {timeframe === 'month' ? (
                    <div>
                      <div className="grid grid-cols-5 gap-1.5 mb-1.5">
                        {['Lun', 'Mar', 'Mié', 'Jue', 'Vie'].map((n) => (
                          <span key={n} className="text-[10px] font-bold text-[#64748b] uppercase tracking-wider text-center">{n}</span>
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
                              title={`${day.dayName} ${day.label}: plan ${st.plan}h · hecho ${st.done}h`}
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
                                <span className={`text-[11px] font-bold ${isPast ? 'text-[#94a3b8]' : 'text-[#0f172a]'}`}>{day.dayNum}</span>
                                {isToday && <span className="w-1.5 h-1.5 rounded-full bg-[#8a4dff]" title="Hoy" />}
                              </div>
                              <div className="text-[10px] font-mono font-bold text-[#0f172a] leading-tight mt-0.5">{st.holiday ? 'Festivo' : st.absent ? 'Ausente' : `${st.plan}h`}</div>
                              <div className="h-1 w-full bg-[#e2e8f0] rounded-full overflow-hidden mt-1">
                                <div className={`h-full ${color}`} style={{ width: `${st.plannable > 0 ? Math.min(100, (st.plan / st.plannable) * 100) : 0}%` }} />
                              </div>
                              <div className={`hidden sm:block text-[9px] mt-0.5 truncate ${isPast ? 'text-[#64748b]' : st.isOver ? 'text-[#dc2626] font-semibold' : st.isFull ? 'text-[#b45309] font-semibold' : 'text-[#64748b]'}`}>
                                {st.absent ? '' : isPast ? (st.done > 0 ? `Hecho ${st.done}h` : 'Sin registro') : st.isOver ? `+${st.over}h de más` : st.isFull ? 'Lleno' : `${st.free}h libre`}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-3 flex-wrap text-[10px] text-[#64748b] mt-2">
                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#10b981]" /> Con espacio</span>
                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#f59e0b]" /> Lleno</span>
                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#dc2626]" /> De más</span>
                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#cbd5e1]" /> Ausencia</span>
                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#8a4dff]" /> Ya pasó (lo trabajado)</span>
                        <span>Toca un día para ver qué tiene agendado y lo registrado.</span>
                      </div>
                    </div>
                  ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                    {gridDays.map((day) => {
                      const st = dayState(day.iso);
                      const dayAssigned = st.plan;
                      const dayExecuted = st.done; // solo horas registradas reales
                      const { isOver, isFull } = st;
                      const isToday = day.iso === todayIsoP;

                      const isPastDay = day.iso < todayIsoP;
                      const dayBarColor = isPastDay
                        ? 'bg-[#8a4dff]'
                        : isOver
                        ? 'bg-[#dc2626]'
                        : isFull
                        ? 'bg-[#f59e0b]'
                        : isToday
                        ? 'bg-[#8a4dff]'
                        : 'bg-[#10b981]';

                      const isSelected = activeDayIso === day.iso;

                      return (
                        <div
                          key={day.iso}
                          onClick={() => setSelectedDayIso(day.iso)}
                          className={`p-3 rounded-xl border transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-[#faf5ff] border-[#501f92] shadow-xs ring-2 ring-[#501f92]/20'
                              : isToday
                              ? 'bg-[#fcfaff] border-[#8a4dff] shadow-xs ring-1 ring-[#8a4dff]/20'
                              : isOver
                              ? 'bg-[#fffbfa] border-[#fecdd3]'
                              : 'bg-[#f8fafc] border-[#e2e8f0] hover:border-[#cbd5e1]'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-xs font-bold text-[#0f172a]">{day.dayName}</span>
                            {isToday && (
                              <span className="w-2 h-2 rounded-full bg-[#8a4dff] animate-pulse" title="Hoy" />
                            )}
                          </div>
                          <p className="text-[11px] text-[#64748b] mb-2">{day.label}</p>

                          {/* Barra del Día */}
                          <div className="space-y-1">
                            <div className="flex justify-between text-[10px] font-mono">
                              <span className="text-[#64748b]">Plan:</span>
                              <span className={`font-bold ${isOver ? 'text-[#dc2626]' : 'text-[#0f172a]'}`}>
                                {st.holiday ? 'Festivo' : st.absent ? 'Ausente' : `${dayAssigned}h`}
                              </span>
                            </div>
                            <div className="h-2 w-full bg-[#e2e8f0] rounded-full overflow-hidden">
                              <div
                                style={{ width: `${st.plannable > 0 ? Math.min(100, (dayAssigned / st.plannable) * 100) : 0}%` }}
                                className={`h-full rounded-full transition-all duration-300 ${dayBarColor}`}
                              />
                            </div>
                            <div className="flex justify-between text-[9px] text-[#64748b] pt-0.5">
                              <span>{st.holiday ? '' : dayExecuted > 0 ? `Hecho: ${dayExecuted}h` : isPastDay ? 'Sin registro' : st.absent ? 'Ausencia' : 'Pendiente'}</span>
                              {/* Día pasado = historia: no se muestra espacio libre ni «de más» */}
                              <span className={isPastDay ? 'text-[#94a3b8]' : isOver ? 'text-[#dc2626] font-semibold' : isFull ? 'text-[#b45309] font-semibold' : 'text-[#059669]'}>
                                {st.absent || isPastDay ? '' : isOver ? `+${st.over}h de más` : isFull ? 'Lleno' : `+${st.free}h libre`}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  )}

                  {/* Agendado para el día seleccionado: para ver qué viene y adelantar trabajo */}
                  {(() => {
                    const dayIso = activeDayIso;
                    const scheduled = myTasks
                      .map((t) => ({ task: t, hours: Number((myAgenda.byTask.get(t.id)?.get(dayIso) || 0).toFixed(1)) }))
                      .filter((x) => x.hours > 0)
                      .sort((a, b) => b.hours - a.hours);
                    return (
                      <div className="pt-3 border-t border-[#f1f5f9] space-y-2">
                        <div className="flex items-center justify-between">
                          <h4 className="text-xs font-bold text-[#0f172a] uppercase tracking-wider">
                            Tareas agendadas
                          </h4>
                          <span className="text-xs font-mono font-bold text-[#64748b]">
                            {scheduled.reduce((a, x) => a + x.hours, 0).toFixed(1)}h planeadas
                          </span>
                        </div>
                        {scheduled.length === 0 ? (
                          <p className="text-xs text-[#94a3b8] py-2.5 text-center bg-[#f8fafc] rounded-xl border border-[#e2e8f0]">
                            No hay tareas agendadas el {activeDayName}.
                          </p>
                        ) : (
                          <div className="space-y-1.5">
                            {scheduled.map(({ task, hours }) => (
                              <button
                                key={task.id}
                                type="button"
                                onClick={() => onOpenTaskDetail?.(task)}
                                className="w-full p-2.5 rounded-xl bg-white hover:bg-[#f2ecfb]/60 border border-[#e2e8f0] hover:border-[#8a4dff]/40 flex items-center justify-between gap-3 transition-colors cursor-pointer text-left group"
                              >
                                <span className="min-w-0">
                                  <span className="block text-xs font-semibold text-[#0f172a] group-hover:text-[#501f92] truncate">
                                    {task.title}
                                    {(task.completed || task.status === 'Done') && <span className="ml-1.5 text-[10px] font-bold text-[#059669]">✓ Terminada</span>}
                                  </span>
                                  <span className="block text-[10.5px] text-[#64748b] truncate">{task.projectName || task.clientName || ''}{isoOk(task.dueDate) ? ` · entrega ${Number(task.dueDate!.slice(8, 10))} ${MONTHS_ES[Number(task.dueDate!.slice(5, 7)) - 1]}` : ''}</span>
                                </span>
                                <span className="font-mono text-xs font-bold text-[#334155] bg-[#f8fafc] px-2 py-0.5 rounded-lg border border-[#e2e8f0] shrink-0">
                                  {hours.toFixed(1)}h
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Timesheets del día seleccionado (clickeable por día y por tarea) */}
                  <div className="pt-3 border-t border-[#f1f5f9] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Clock className="w-3.5 h-3.5 text-[#501f92]" />
                        <h4 className="text-xs font-bold text-[#0f172a] uppercase tracking-wider">
                          Tiempos registrados
                        </h4>
                      {activeDayIso === todayIsoP && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#f2ecfb] text-[#501f92]">
                          Hoy
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-mono font-bold text-[#501f92]">
                      {totalDayHours.toFixed(1)}h registradas
                    </span>
                  </div>

                  {dayEntries.length === 0 ? (
                    <p className="text-xs text-[#94a3b8] py-3 text-center bg-[#f8fafc] rounded-xl border border-[#e2e8f0]">
                      Sin tiempos registrados el {activeDayName}.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {dayEntries.map((entry) => (
                        <button
                          key={entry.taskId}
                          type="button"
                          onClick={() => {
                            if (entry.taskObj && onOpenTaskDetail) {
                              onOpenTaskDetail(entry.taskObj);
                            }
                          }}
                          className="w-full p-2.5 rounded-xl bg-[#f8fafc] hover:bg-[#f2ecfb]/60 border border-[#e2e8f0] hover:border-[#8a4dff]/40 flex items-center justify-between gap-3 transition-colors cursor-pointer text-left group"
                        >
                          <span className="text-xs font-semibold text-[#0f172a] group-hover:text-[#501f92] truncate">
                            {entry.title}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-xs font-bold text-[#501f92] bg-white px-2 py-0.5 rounded-lg border border-[#e2e8f0]">
                              {entry.hours.toFixed(1)}h
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 text-[#94a3b8] group-hover:text-[#501f92] transition-colors" />
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                  </div>
                </>
              );
            })()}
          </div>

          {/* Columna Derecha: Concentración de Carga por Proyecto y Clientes */}
          <div data-tour="capacidad-proyectos" className="bg-white p-5 rounded-2xl border border-[#e2e8f0] shadow-xs space-y-4">
            <div className="pb-3 border-b border-[#f1f5f9]">
              <h3 className="text-sm font-bold text-[#0f172a]">Concentración de Horas</h3>
              <p className="text-xs text-[#64748b]">¿En qué proyectos se concentra mi tiempo?</p>
            </div>

            <div className="space-y-3">
              {projectConcentration.length === 0 && (
                <p className="text-xs text-[#94a3b8] p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
                  Aún no tienes horas planificadas en tareas abiertas.
                </p>
              )}
              {projectConcentration.map((item) => {
                const percent = concentrationTotal > 0 ? Math.round((item.hours / concentrationTotal) * 100) : 0;
                return (
                  <div key={item.name} className="p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#0f172a] truncate max-w-[170px]" title={item.name}>
                        {item.name}
                      </span>
                      <span className="font-mono font-bold text-[#501f92]">{item.hours}h ({percent}%)</span>
                    </div>

                    <div className="h-1.5 w-full bg-[#e2e8f0] rounded-full overflow-hidden">
                      <div
                        style={{ width: `${percent}%`, backgroundColor: item.color }}
                        className="h-full rounded-full"
                      />
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-[#64748b]">
                      <span>{item.client}</span>
                      <span className="px-1.5 py-0.5 rounded bg-white border border-[#e2e8f0] font-semibold">
                        {item.type}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

          </div>
        </div>
      )}

      {/* Demanda sin asignar (solo Organización) */}
      {perspective === 'org' && unassignedDemand.rows.length > 0 && (
        <div data-tour="capacidad-sin-asignar" className="bg-white p-5 rounded-2xl border border-[#fde68a] shadow-xs space-y-3" aria-label="Horas sin asignar">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[#b45309] mt-0.5 shrink-0" />
              <div>
                <h3 className="text-sm font-bold text-[#0f172a]">Horas sin asignar</h3>
                <p className="text-xs text-[#64748b]">
                  Trabajo vendido en tareas abiertas que aún no tienen responsable. No suma a la carga de nadie hasta asignarlo.
                </p>
              </div>
            </div>
            <div className="flex gap-4 text-xs shrink-0">
              <span><strong className="text-base text-[#b45309]">{unassignedDemand.total.toFixed(1).replace('.', ',')} h</strong> en {unassignedDemand.tasks} tareas</span>
              <span><strong className="text-base text-[#0f172a]">{unassignedDemand.week.toFixed(1).replace('.', ',')} h</strong> esta semana</span>
            </div>
          </div>
          <div className="divide-y divide-[#f1f5f9] text-xs">
            {unassignedDemand.rows.map((r) => (
              <div key={r.role} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <span className="font-semibold text-[#0f172a]">{r.role}</span>
                  <span className="text-[#64748b]"> · {r.tasks} tarea{r.tasks === 1 ? '' : 's'} en {r.projects.size} proyecto{r.projects.size === 1 ? '' : 's'}</span>
                </div>
                <span className="whitespace-nowrap text-[#334155]">
                  <strong>{r.pending.toFixed(1).replace('.', ',')} h</strong>
                  {r.week > 0 && <span className="text-[#b45309]"> · {r.week.toFixed(1).replace('.', ',')} h esta semana</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PERSPECTIVA B: MI EQUIPO / ORGANIZACIÓN */}
      {(perspective === 'team' || perspective === 'org') && (
        <div data-tour="capacidad-detalle" className="bg-white p-5 rounded-2xl border border-[#e2e8f0] shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#f1f5f9]">
            <div>
              <h3 className="text-sm font-bold text-[#0f172a]">
                {perspective === 'team'
                  ? `Mi Equipo (${myTeamMembers.length} colaboradores directos)`
                  : `Mapa General de la Organización (${displayedMembers.length} colaboradores)`}
              </h3>
              <p className="text-xs text-[#64748b]">
                {perspective === 'team'
                  ? `Monitoreo de colaboradores que te reportan directamente como líder (${currentUser?.name || currentUserName})`
                  : 'Visión agregada de talento por especialidades y áreas de toda la organización'}
              </p>
            </div>

            {/* Filtro por Especialidad/Área (Exclusivo en perspectiva Organización) */}
            {perspective === 'org' && (
              <div className="flex items-center gap-2">
                <Filter className="w-3.5 h-3.5 text-[#64748b]" />
                <select
                  value={selectedDepartment}
                  onChange={(e) => setSelectedDepartment(e.target.value)}
                  className="bg-white border border-[#cbd5e1] px-3 py-1.5 rounded-xl text-xs font-semibold text-[#0f172a] focus:outline-none focus:border-[#501f92] cursor-pointer"
                >
                  <option value="all">Todas las áreas ({teamMembersData.length})</option>
                  <option value="Área Creatividad">Área Creatividad</option>
                  <option value="Área Producto">Área Producto</option>
                  <option value="Área Growth">Área Growth</option>
                  <option value="Área Comercial">Área Comercial</option>
                  <option value="Área Administrativa">Área Administrativa</option>
                  <option value="C-Level">C-Level / Dirección</option>
                </select>
              </div>
            )}
          </div>

          {/* Estado vacío si no hay colaboradores en la perspectiva */}
          {displayedMembers.length === 0 ? (
            <div className="p-8 text-center bg-[#f8fafc] rounded-xl border border-dashed border-[#cbd5e1] space-y-2">
              <Users className="w-8 h-8 text-[#94a3b8] mx-auto" />
              <h4 className="text-sm font-bold text-[#0f172a]">
                {perspective === 'team'
                  ? 'No tienes colaboradores que te reporten directamente'
                  : 'No se encontraron colaboradores'}
              </h4>
              <p className="text-xs text-[#64748b] max-w-sm mx-auto">
                {perspective === 'team'
                  ? 'Los colaboradores cuyo líder directo seas tú en Equipo & Accesos (campo leaderId / reportsTo) aparecerán automáticamente aquí.'
                  : 'Prueba cambiando los filtros seleccionados para ver más resultados.'}
              </p>
            </div>
          ) : (
            /* Grid / Lista de Miembros con Barras de Capacidad */
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-3.5">
              {displayedMembers.map((member) => {
                const isOver = member.status === 'overloaded';
                const isTight = member.status === 'tight';
                const isAvailable = member.status === 'available';

                const barColor = isOver
                  ? 'bg-[#dc2626]'
                  : isTight
                  ? 'bg-[#d97706]'
                  : isAvailable
                  ? 'bg-[#3b82f6]' // Azul capacidad disponible
                  : 'bg-[#10b981]'; // Verde en ritmo (70 %–80 %)

                const isAbsent = member.absenceDeduction > 0 && member.capacity === 0;

                const statusBadgeBg = isAbsent
                  ? 'bg-[#fef3c7] text-[#92400e] border-[#fde68a]'
                  : isOver
                  ? 'bg-[#fee2e2] text-[#b91c1c] border-[#fca5a5]'
                  : isTight
                  ? 'bg-[#fffbeb] text-[#b45309] border-[#fde68a]'
                  : isAvailable
                  ? 'bg-[#eff6ff] text-[#1d4ed8] border-[#bfdbfe]'
                  : 'bg-[#ecfdf5] text-[#047857] border-[#a7f3d0]';

                const statusLabel = isAbsent
                  ? (member.activeAbsence?.type === 'vacation' ? '🌴 En Vacaciones' : 'Ausencia Aprobada')
                  // Mismas palabras que «Mi Capacidad»: «+N h de más», «Lleno», «N h para planear»
                  : isOver
                  ? `⚠️ +${member.overHours}h de más`
                  : isTight
                  ? 'Lleno'
                  : isAvailable
                  ? `+${member.planFree}h para planear`
                  : `En ritmo · +${member.planFree}h para planear`;

                return (
                  <div
                    key={member.id}
                    onClick={() => setSelectedUserDetail(member.id)}
                    className={`p-4 rounded-xl border transition-all cursor-pointer hover:shadow-xs ${
                      isAbsent
                        ? 'bg-[#fffdf7] border-[#fef3c7] hover:border-[#fde68a]'
                        : isOver
                        ? 'bg-[#fffbfa] border-[#fecdd3] hover:border-[#fda4af]'
                        : isTight
                        ? 'bg-[#fffdf7] border-[#fde68a] hover:border-[#fcd34d]'
                        : isAvailable
                        ? 'bg-[#fcfdff] border-[#e2e8f0] hover:border-[#bfdbfe]'
                        : 'bg-white border-[#e2e8f0] hover:border-[#a7f3d0]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar
                          name={member.name}
                          initials={member.initials}
                          avatarBg={member.avatarBg}
                          avatarUrl={member.avatarUrl}
                          size="lg"
                          className="w-9 h-9 rounded-xl text-xs font-bold shrink-0 shadow-2xs"
                        />
                        <div className="min-w-0">
                          <h4 className="font-bold text-sm text-[#0f172a] truncate">{member.name}</h4>
                          <p className="text-xs text-[#64748b] truncate">{member.role}</p>
                        </div>
                      </div>

                      {/* Chip de Estado */}
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-lg whitespace-nowrap shrink-0 border ${statusBadgeBg}`}>
                        {statusLabel}
                      </span>
                    </div>

                    {/* Banner de Ausencia Estructurada (Google Calendar / ECO) */}
                    {member.absenceDeduction > 0 && (
                      <div className="mt-2.5 flex items-center justify-between text-[11px] px-2.5 py-1 rounded-lg bg-[#fffbeb] border border-[#fef3c7] text-[#92400e]">
                        <span className="flex items-center gap-1.5 font-medium truncate">
                          <Calendar className="w-3.5 h-3.5 text-[#d97706] shrink-0" />
                          {member.activeAbsence?.title || 'Ausencia'} (-{member.absenceDeduction}h)
                        </span>
                        {member.activeAbsence?.source === 'google_calendar' && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-white border border-[#fde68a] font-semibold text-[#b45309] shrink-0">
                            Google Calendar
                          </span>
                        )}
                      </div>
                    )}

                    {/* Barras de Capacidad del Colaborador: 1. Planificado | 2. Ejecutado */}
                    <div className="mt-3 space-y-2.5">
                      {/* Barra 1: Planificado */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-mono">
                          <span className="text-[#64748b]">
                            Planificado: <strong className="text-[#0f172a]">{member.assigned}h</strong> / {member.capacity}h
                          </span>
                          <span className={`font-bold ${
                            isOver ? 'text-[#dc2626]' : isAvailable ? 'text-[#1d4ed8]' : 'text-[#059669]'
                          }`}>
                            {member.capacity > 0 ? Math.round((member.assigned / member.capacity) * 100) : 0}%
                          </span>
                        </div>
                        <div
                          className="h-2 w-full bg-[#f1f5f9] rounded-full overflow-hidden"
                          title={`Planificado: ${member.assigned}h de ${member.capacity}h`}
                        >
                          <div
                            style={{ width: `${member.capacity > 0 ? Math.min(100, (member.assigned / member.capacity) * 100) : 0}%` }}
                            className={`h-full transition-all duration-300 rounded-full ${barColor}`}
                          />
                        </div>
                      </div>

                      {/* Barra 2: Ejecutado (Amarillo) */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-mono">
                          <span className="text-[#64748b]">
                            Ejecutado: <strong className="text-[#0f172a]">{member.executed}h</strong> / {member.capacity}h
                          </span>
                          <span className="font-bold text-[#d97706]">
                            {member.capacity > 0 ? Math.round((member.executed / member.capacity) * 100) : 0}%
                          </span>
                        </div>
                        <div
                          className="h-2 w-full bg-[#f1f5f9] rounded-full overflow-hidden"
                          title={`Ejecutado / Registrado: ${member.executed}h de ${member.capacity}h`}
                        >
                          <div
                            style={{ width: `${member.capacity > 0 ? Math.min(100, (member.executed / member.capacity) * 100) : 0}%` }}
                            className="h-full bg-[#f59e0b] transition-all duration-300 rounded-full"
                          />
                        </div>
                      </div>

                      {/* Pie: Horas Libres */}
                      <div className="flex items-center justify-between text-[11px] pt-1 border-t border-[#f1f5f9]">
                        <span className={member.diffHours >= 0 ? 'text-[#059669] font-bold' : 'text-[#dc2626] font-bold'}>
                          Libre: {member.diffHours >= 0 ? `${member.planFree}h para planear` : `0h (+${Math.abs(member.diffHours)}h de más)`}
                        </span>
                        <span className="text-[#501f92] font-semibold hover:underline">Ver tareas →</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 4. DRAWER LATERAL DE DETALLE (SLIDE-OVER AL HACER CLIC EN UN COLABORADOR) */}
      {selectedMemberObj && (
        <div
          onClick={() => setSelectedUserDetail(null)}
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs animate-in fade-in duration-150 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white h-full shadow-2xl p-6 overflow-y-auto space-y-5 animate-in slide-in-from-right duration-200 cursor-default"
          >
            {/* Header del Drawer */}
            <div className="flex items-start justify-between pb-4 border-b border-[#e2e8f0]">
              <div className="flex items-center gap-3">
                <UserAvatar
                  name={selectedMemberObj.name}
                  initials={selectedMemberObj.initials}
                  avatarBg={selectedMemberObj.avatarBg}
                  avatarUrl={selectedMemberObj.avatarUrl}
                  size="xl"
                  className="w-11 h-11 rounded-2xl text-sm font-bold shadow-sm"
                />
                <div>
                  <h3 className="font-bold text-base text-[#0f172a]">{selectedMemberObj.name}</h3>
                  <p className="text-xs text-[#64748b]">{selectedMemberObj.role} · {selectedMemberObj.dept}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedUserDetail(null)}
                className="p-1.5 rounded-lg text-[#64748b] hover:bg-[#f1f5f9] cursor-pointer"
                aria-label="Cerrar detalle"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Banner de Ausencia en Drawer */}
            {selectedMemberObj.absenceDeduction > 0 && (
              <div className="p-3 bg-[#fffbeb] border border-[#fde68a] rounded-xl text-xs text-[#92400e] flex items-start gap-2.5">
                <Calendar className="w-4 h-4 text-[#d97706] mt-0.5 shrink-0" />
                <div className="space-y-0.5">
                  <p className="font-bold text-[#78350f]">
                    {selectedMemberObj.activeAbsence?.title || 'Ausencia Aprobada'} (-{selectedMemberObj.absenceDeduction}h)
                  </p>
                  <p className="text-[11px] text-[#92400e]">
                    Período: {formatDate(selectedMemberObj.activeAbsence?.startDate)} al {formatDate(selectedMemberObj.activeAbsence?.endDate)}
                    {selectedMemberObj.activeAbsence?.source === 'google_calendar' && ' · Sincronizado vía Google Calendar'}
                  </p>
                </div>
              </div>
            )}

            {/* Resumen Numérico */}
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="p-3 bg-[#f8fafc] rounded-xl border border-[#e2e8f0]">
                <p className="text-[10px] text-[#64748b] uppercase font-bold">Disponibilidad Configurada</p>
                <p className="text-base font-extrabold font-mono text-[#0f172a]">{selectedMemberObj.capacity}h</p>
                <p className="text-[9px] text-[#64748b] mt-0.5">({selectedMemberObj.configuredWeeklyHours}h/sem)</p>
              </div>
              <div className="p-3 bg-[#f8fafc] rounded-xl border border-[#e2e8f0]">
                <p className="text-[10px] text-[#64748b] uppercase font-bold">Asignado</p>
                <p className="text-base font-extrabold font-mono text-[#501f92]">{selectedMemberObj.assigned}h</p>
              </div>
              <div className="p-3 bg-[#f8fafc] rounded-xl border border-[#e2e8f0]">
                <p className="text-[10px] text-[#64748b] uppercase font-bold">Ejecutado</p>
                <p className="text-base font-extrabold font-mono text-[#059669]">{selectedMemberObj.executed}h</p>
              </div>
            </div>

            {/* Tareas Asignadas a este Colaborador */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-[#0f172a] uppercase tracking-wider">
                  Tareas del periodo
                </h4>
                <span className="text-[11px] text-[#501f92] font-semibold">{timeframe === 'month' ? monthGridLabel.charAt(0).toUpperCase() + monthGridLabel.slice(1) : timeframe === 'today' ? 'Hoy' : weekRangeLabel}</span>
              </div>

              {/* Solo las tareas con horas en el periodo elegido, con sus horas de ese periodo (28 Nov 2026) */}
              <div className="space-y-2">
                {selectedMemberObj.periodTasks.length === 0 && (
                  <p className="text-xs text-[#94a3b8] p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">No tiene tareas en este periodo.</p>
                )}
                {selectedMemberObj.periodTasks.map(({ id, hours }) => {
                  const task = tasks.find((t) => t.id === id);
                  if (!task) return null;
                  return (
                    <div
                      key={task.id}
                      onClick={() => {
                        setSelectedUserDetail(null);
                        onOpenTaskDetail && onOpenTaskDetail(task);
                      }}
                      className="p-3 rounded-xl bg-[#f8fafc] hover:bg-[#f1f5f9] border border-[#e2e8f0] space-y-1.5 transition-colors cursor-pointer group"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#0f172a] group-hover:text-[#501f92] truncate">{task.title}</span>
                        <span className="font-mono text-[11px] font-bold text-[#501f92]">{hours}h</span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-[#64748b]">
                        <span>{task.projectName || task.clientName || 'Proyecto'}</span>
                        <span className="px-1.5 py-0.5 rounded bg-white border border-[#e2e8f0] font-medium">
                          {getTaskStatusLabel(task.status)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Guía de reasignación directa (sin el botón roto) */}
            <div className="pt-3 border-t border-[#e2e8f0] bg-[#f8fafc] p-3 rounded-xl border border-[#e2e8f0] space-y-1">
              <p className="text-xs font-bold text-[#0f172a] flex items-center gap-1.5">
                <span>🔄</span> Reasignar tareas o ajustar carga
              </p>
              <p className="text-[11px] text-[#64748b] leading-relaxed">
                Haz clic directamente en cualquiera de las tareas asignadas arriba para abrir su modal de edición y cambiar el colaborador. La capacidad se actualizará automáticamente en tiempo real.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
