import { lateText } from './schedule/teamNeeds';
import { isOpportunityInMyDay } from './newbusiness/opportunityMyDay';
import { clientAskedChanges } from './newbusiness/hubspotStatus';
import { scopeTimeLeft, useScopeClock } from './newbusiness/scopeDeadline';
import { streakLabel } from './time/dayStreak';
import { TeamStreakPanel } from './colonia/TeamStreakPanel';
import React, { useState, useMemo } from 'react';
import { callName, formatDate, formatDateRange, formatNearDate, formatWorkedTime } from '../../utils/formatters';
import { PageHeader } from './PageHeader';
import { CalendarClock, CalendarDays, Check, CheckCircle2, Clock, GraduationCap, Inbox, Lock, Receipt, RotateCcw, Target, Timer, X, type LucideIcon } from 'lucide-react';
import {
  TaskItem,
  ActiveTimerState,
  OrbitView,
  UserItem,
  TimeLog,
  ProjectSummaryItem,
  ProjectDependency,
  TeamAbsenceEvent
} from './types';
import { getUserAccessLevel, can } from './auth/permissions';
import { makePersonMatcher, getTaskRelation, isTaskOwner, isProjectResponsible, makeTaskProjectResolver, isScheduledForDay, makeTaskComparator, taskScheduleDate } from './auth/taskVisibility';
import { initialUsers, initialAbsenceEvents } from './mockData';
import { buildLoadContext } from './schedule/teamLoadAdvisor';
import { delayText, inheritedDelay, inheritedDelayText } from './tasks/taskDelay';
import { PLANNING_RATIO, todayLocalIso } from './schedule/scheduleEngine';
import { isWaitingOnDependencies, pendingPredecessors } from './tasks/taskDependencies';
import { processTeamLifeEvents } from './copilot/teamLifeEngine';
import { calculateBusinessDays, nextColombianHoliday } from './health/projectHealthEngine';
import { TeamHumanProfileModal } from './copilot/TeamHumanProfileModal';
import { UserAvatar } from './UserAvatar';
import { TeamRadar, type RadarItem } from './TeamRadar';
import { getOperationalQuote } from './newbusiness/quoteRules';
import { NewYearCard } from './seasonal/NewYearCard';
import { FirstStepsCard, type FirstStepsCardProps } from './onboarding/FirstStepsCard';
import { isNewArrival } from './onboarding/welcome';
import { STREAK_MIN_RATIO } from './time/dayStreak';
import type { CommentThread } from './tasks/taskComments';
import { DayMeetings, type DayMeetingsProps } from './meetings/DayMeetings';
import { timeLabel } from './meetings/teamMeetings';
import type { DayOrder } from './schedule/dayOrder';
import { DayBlocksCard, DeliveredList, UnsavedTimeCard, unsavedDelivery } from './DayBlocksCard';
import { MIN_ROOM_HOURS, compareForDay, planDayBlocks } from './schedule/dayBlocks';
import { myDayTasks } from './schedule/nextUp';
import { approvalTitle } from './tasks/taskWin';
import { DoneCheck } from './EcoNotice';
import { directReports, dueSoonDays, dueSoonText, reportsTo, planNoticeInSight, seesPlanNotices } from './schedule/teamAttention';
import { Group, PlayAction, Row, RowAction, TaskTile, Tile, makeProjectTones } from './TaskLook';

export interface MiDiaViewProps {
  tasks: TaskItem[];
  currentUser?: UserItem;
  users?: UserItem[];
  absenceEvents?: TeamAbsenceEvent[];
  timeLogs?: TimeLog[];
  onDeleteTimeLog?: (id: string) => void;
  activeTimer: ActiveTimerState | null;
  onStartTimer: (task: TaskItem) => void;
  onPauseResumeTimer?: () => void;
  onStopTimer: () => void;
  onOpenTaskDetail: (taskId: string) => void;
  onOpenManualLog: (taskId?: string) => void;
  onToggleTask: (taskId: string) => void;
  onQuickLogHours: (hours: number, label: string, category?: 'client' | 'internal', projectName?: string) => void;
  loggedHoursToday?: number;
  configuredCapacityHours?: number;
  targetDayHours?: number;
  onNavigateToView?: (view: OrbitView, target?: string) => void;
  /** Abre un negocio de New Business en la pestaña indicada. */
  onOpenOpportunity?: (opportunityId: string, tab: 'resumen' | 'scoping' | 'cotizacion') => void;
  /** Abre un proyecto concreto (Insumos por gestionar). */
  onOpenProject?: (projectId: string) => void;
  opportunities?: any[];
  projects?: any[];
  clients?: any[];
  onUpdateUser?: (updatedUser: UserItem) => void;
  /** Racha de días cargados (dayStreak.ts) y cierre del día con ECO. */
  streakDays?: number;
  streakTodayCounts?: boolean;
  isDayClosedToday?: boolean;
  onOpenDayClose?: () => void;
  /** Bienvenida, inducción y capacitación (§42.6), mientras le falte algo. */
  firstSteps?: FirstStepsCardProps | null;
  /** La guía o la bienvenida está abierta encima de Mi Día. */
  guideOpen?: boolean;
  /** Un video por ver, para cuando le queda tiempo y no hay más tareas (§62). */
  learn?: { title: string; detail: string; onOpen: () => void } | null;
  /** Comentarios sin leer de sus tareas (§47.2). */
  commentThreads?: CommentThread[];
  /** La tarea que acaba de entregar, hasta que arranque otra (§47.1). */
  justDeliveredId?: string | null;
  /** El reloj de «Trabajando en esto» está a la vista: el otro cronómetro se esconde (§50.5). */
  onClockVisible?: (visible: boolean) => void;
  /** Reuniones de su calendario (§63). */
  calendar?: DayMeetingsProps;
  /** El orden de hoy, elegido en Capacidad (§48.9). */
  dayOrder?: DayOrder;
}

export const MiDiaView: React.FC<MiDiaViewProps> = ({
  firstSteps,
  guideOpen = false,
  learn,
  commentThreads = [],
  justDeliveredId = null,
  onClockVisible,
  calendar,
  dayOrder,
  tasks,
  currentUser,
  users,
  absenceEvents,
  timeLogs = [],
  onDeleteTimeLog,
  activeTimer,
  onStartTimer,
  onPauseResumeTimer,
  onStopTimer,
  onOpenTaskDetail,
  onOpenManualLog,
  onToggleTask,
  onQuickLogHours,
  loggedHoursToday = 5.5,
  configuredCapacityHours = 8,
  targetDayHours = 8.0,
  onNavigateToView,
  onOpenOpportunity,
  onOpenProject,
  streakDays = 0,
  streakTodayCounts = false,
  isDayClosedToday = false,
  onOpenDayClose,
  opportunities = [],
  projects = [],
  clients = [],
  onUpdateUser
}) => {
  // El plazo del alcance se recalcula solo cada 5 minutos («Quedan ~N h hábiles»)
  const scopeNow = useScopeClock();
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isHumanProfileModalOpen, setIsHumanProfileModalOpen] = useState(false);
  /** Ficha de una persona recién llegada, abierta desde el Radar. */
  const [viewingArrival, setViewingArrival] = useState(false);
  const [selectedTeamUserId, setSelectedTeamUserId] = useState<string | undefined>(undefined);
  const [isAccountHandoffModalOpen, setIsAccountHandoffModalOpen] = useState(false);

  // 1. RBAC & Identity Resolution
  const accessLevel = currentUser ? getUserAccessLevel(currentUser) : 'leader';
  const currentUserName = currentUser?.name || 'Paola Monsalve';
  const currentUserId = currentUser?.id || 'u-2';

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  // 2. Visibilidad (regla única, ver auth/taskVisibility.ts):
  // - Lo de hoy: solo tareas donde el usuario es responsable de ejecución
  //   (assignee / collaborators) con fecha hoy, ventana en curso o vencida; las que debe
  //   revisar (revisor, o líder del proyecto si no hay revisor) y la del timer activo.
  // - Seguidores: se ven en Tareas › «Siguiendo», no aquí (§69.4).
  // - Excepciones de equipo (bloqueos, desvíos, insumos): solo de proyectos de los que el
  //   usuario es responsable (líder o responsable de cuenta). Nadie ve las de toda la organización aquí.
  const effectiveUserList = users && users.length > 0 ? users : initialUsers;
  const identity = currentUser || effectiveUserList.find((u) => u.id === currentUserId);
  const matchesMe = useMemo(() => makePersonMatcher(identity, effectiveUserList), [identity, effectiveUserList]);
  const projectOfTask = useMemo(() => makeTaskProjectResolver(projects), [projects]);
  // #147 + decisión de Uhura (07 Nov 2026): Mi Día es personal para TODOS, incluida Dirección.
  // La vista de toda la organización vive en Tareas → Equipo y Capacidad → Organización.
  const isGlobalViewer = false;
  const myProjectIds = useMemo(
    () => new Set(projects.filter((p) => isProjectResponsible(p, identity, matchesMe)).map((p) => p.id)),
    [projects, identity, matchesMe]
  );
  const inMyScope = (t: TaskItem) => {
    if (isGlobalViewer) return true;
    const p = projectOfTask(t);
    return Boolean(p && myProjectIds.has(p.id));
  };

  const todayIsoForTasks = todayLocalIso();
  // Mi Día = solo lo que el cronograma pone para hoy (incluye ventana en curso y vencidas).
  // La prioridad «urgente» no mete una tarea al día: solo la ordena primero.
  // Orden de Mi Día = orden de la agenda (27 Nov 2026): vencidas, luego prioridad (Urgente → Baja), luego entrega
  const compareTasks = useMemo(() => compareForDay(todayIsoForTasks), [todayIsoForTasks]);
  const toneOf = useMemo(() => makeProjectTones(tasks), [tasks]);

  // Lo de hoy y «Si alcanzas» (§62), con la misma regla del aviso «Sigue» (§50.6)
  const { today: activeUserTasks, upcoming: upcomingTasks } = useMemo(
    () => myDayTasks(tasks, { relationOf: (t) => getTaskRelation(t, identity, matchesMe), activeTaskId: activeTimer?.taskId, todayIso: todayIsoForTasks }),
    [tasks, identity, matchesMe, activeTimer?.taskId, todayIsoForTasks]
  );

  // En espera: mis tareas que se habilitan cuando terminen otras (27 Nov 2026)
  const waitingTasks = useMemo(
    () =>
      tasks
        .filter((t) => !t.isArchived && getTaskRelation(t, identity, matchesMe) === 'owner' && isWaitingOnDependencies(t, tasks))
        .sort(compareTasks),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, identity, matchesMe, compareTasks]
  );

  // 3. MATRIZ DE PERSPECTIVA POR ROL — EVALUACIÓN DE ELEMENTOS DE ATENCIÓN
  // Lo propio de hoy va en los bloques «Ahora» y «Después» (§44) con sus señales; aquí queda solo lo demás.
  const inMyDay = useMemo(() => new Set(activeUserTasks.map((t) => t.id)), [activeUserTasks]);

  // Retrabajos / Ajustes: los propios; quien es responsable del proyecto ve los de sus proyectos
  const reworkTasks = useMemo(() => {
    if (!['collaborator', 'leader', 'client_relationship', 'executive', 'system_admin'].includes(accessLevel)) {
      return [];
    }
    const pool = accessLevel === 'collaborator' ? activeUserTasks : tasks.filter((t) => inMyScope(t) || activeUserTasks.includes(t));
    // Lo que se devolvió por un ajuste interno ya está en la agenda de quien la hace: no pide nada más (§65.1)
    return pool.filter((t) => !t.completed && !inMyDay.has(t.id) && t.reworks?.slice(-1)[0]?.origin !== 'internal' && (t.isRework || (t.reworkRound && t.reworkRound > 0)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessLevel, activeUserTasks, tasks, myProjectIds]);

  // Bloqueos propios
  const ownBlockedTasks = useMemo(
    () =>
      activeUserTasks.filter(
        (t) => !t.completed && activeTimer?.taskId !== t.id && getTaskRelation(t, identity, matchesMe) === 'owner' && t.status !== 'Review' && Boolean(t.isBlocked || t.blockedReason)
      ),
    [activeUserTasks, activeTimer?.taskId, identity, matchesMe]
  );

  // Bloqueos de equipo: solo de los proyectos de los que soy responsable (#147: Mi Día personal).
  // Ronda 2: también al Comercial responsable y a Relación con clientes de la cuenta, no solo al líder.
  const teamBlockedTasks = useMemo(() => {
    if (!['leader', 'commercial', 'client_relationship', 'executive', 'system_admin'].includes(accessLevel)) {
      return [];
    }
    return tasks.filter((t) => !t.completed && Boolean(t.isBlocked || t.blockedReason) && inMyScope(t) && !activeUserTasks.includes(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessLevel, tasks, myProjectIds, activeUserTasks]);

  // Desvíos de presupuesto (horas ejecutadas > presupuestadas)
  // Colaborador: en sus tareas. Comercial / líder / Dirección: en los proyectos de los que es responsable.
  const overtimeRisks = useMemo(() => {
    if (!['collaborator', 'leader', 'commercial', 'client_relationship', 'executive', 'system_admin'].includes(accessLevel)) {
      return [];
    }
    const pool = accessLevel === 'collaborator' ? activeUserTasks : tasks.filter((t) => inMyScope(t) || activeUserTasks.includes(t));
    return pool.filter((t) => {
      if (t.completed || inMyDay.has(t.id)) return false;
      const consumedHrs = (t.consumedSeconds || 0) / 3600;
      const budgeted = t.budgetedHours || 0;
      return budgeted > 0 && consumedHrs > budgeted;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessLevel, activeUserTasks, tasks, myProjectIds]);

  // Agenda de cada persona (27 Nov 2026): cuánto le toca hoy a cada tarea y qué no cabe antes de su entrega
  const loadCtx = useMemo(
    () => buildLoadContext({ allTasks: tasks, users: effectiveUserList, absences: absenceEvents && absenceEvents.length > 0 ? absenceEvents : initialAbsenceEvents, timeLogs }),
    [tasks, effectiveUserList, absenceEvents, timeLogs]
  );
  const myKey = identity?.id || '';
  const agendaToday = (t: TaskItem) => Number((loadCtx.agendaOf(myKey).byTask.get(t.id)?.get(todayIsoForTasks) || 0).toFixed(1));
  // No cabe antes de la entrega: las propias y las de su equipo, según el «Líder directo» de cada perfil (§57.4)
  interface LateTask { task: TaskItem; missingHours: number; due: string; overdue: boolean; dayOff?: boolean; mine: boolean; person?: UserItem }
  const lateTasks = useMemo(() => {
    const out: LateTask[] = [];
    loadCtx.agendas.forEach((ag, key) => {
      ag.late.forEach((l) => {
        const t = loadCtx.taskById.get(l.id);
        if (!t || t.isArchived) return;
        const mine = key === myKey;
        const person = effectiveUserList.find((u) => u.id === key);
        if (!mine && !reportsTo(person, myKey)) return;
        out.push({ task: t, missingHours: l.missingHours, due: l.due, overdue: l.overdue, dayOff: l.dayOff, mine, person });
      });
    });
    return out.sort((a, b) => Number(b.mine) - Number(a.mine) || a.due.localeCompare(b.due));
  }, [loadCtx, myKey, effectiveUserList]);

  const lateNoteOf = (taskId: string) => {
    const l = lateTasks.find((x) => x.mine && x.task.id === taskId);
    return l && !l.overdue && l.missingHours > 0 && planNoticeInSight(l.due, todayIsoForTasks) ? lateText(l, todayIsoForTasks) : null;
  };

  // Lo que cabe hoy: 80 % de la jornada, sin ausencias y sin lo que ya se trabajó (§49.1)
  // Si puso algo en hoy a mano, vale la jornada completa, igual que en Capacidad (§48.1)
  const pickedToday = activeUserTasks.some((t) => !t.completed && t.plannedDay === todayIsoForTasks && getTaskRelation(t, identity, matchesMe) === 'owner');
  const roomLeft = (ratio: number) => Math.max(0, loadCtx.roomOf(myKey, todayIsoForTasks, ratio) - (loggedHoursToday - (loadCtx.meetingOn(myKey, todayIsoForTasks)?.logged || 0)));
  const roomToday = roomLeft(pickedToday ? 1 : PLANNING_RATIO);
  /** El 80 % es para planear; «no caben» se dice solo si pasa de la jornada completa (§71). */
  const fullRoomToday = roomLeft(1);
  /** Entregada con el tiempo sin guardar: esas horas ya se trabajaron aunque falte guardarlas (§62.1). */
  const unsavedHours = activeTimer && tasks.some((t) => t.id === activeTimer.taskId && (t.completed || t.status === 'Review')) ? activeTimer.elapsedSeconds / 3600 : 0;
  /** Primer día, después de hoy, en que la agenda pone la tarea. */
  const agendaDayOf = (t: TaskItem) => [...(loadCtx.agendaOf(myKey).byTask.get(t.id)?.keys() || [])].filter((d) => d > todayIsoForTasks).sort()[0];

  /** «Antes de la reunión de las 12:00 p. m.» (§48.9), mientras esa reunión no haya empezado. */
  const placeNoteOf = (taskId: string) => {
    const slot = dayOrder?.before[taskId];
    const next = slot && calendar?.connected ? calendar.meetings.filter((m) => m.time && m.time >= slot).sort((a, b) => a.time!.localeCompare(b.time!))[0] : undefined;
    return next && next.time! > new Date().toTimeString().slice(0, 5) ? `Antes de la reunión de las ${timeLabel(next.time!)}` : null;
  };

  // Mi Día por bloques (§44)
  const dayBlocks = planDayBlocks(activeUserTasks, upcomingTasks, {
    relationOf: (t) => getTaskRelation(t, identity, matchesMe),
    hoursTodayOf: agendaToday,
    activeTaskId: activeTimer?.taskId,
    todayIso: todayIsoForTasks,
    tightOf: (t) => Boolean(lateNoteOf(t.id)),
    // Con el día cerrado ya no se le sugiere más trabajo
    roomHours: isDayClosedToday ? 0 : Math.max(0, roomToday - unsavedHours),
    dayOf: agendaDayOf,
    order: dayOrder
  });
  const pendingToday = (dayBlocks.now ? 1 : 0) + dayBlocks.next.length;
  /** Lo que no me cabe se dice en la misma tarea si ya está en los bloques; en la atención queda lo demás. */
  const lateElsewhere = lateTasks.filter((l) => !(l.mine && (inMyDay.has(l.task.id) || [...dayBlocks.soon, ...dayBlocks.ahead].some((b) => b.task.id === l.task.id))));
  // Por vencer: desde 3 días hábiles antes. Lo propio que ya está en «Ahora», «Después», «Empieza pronto» o «Si alcanzas» no se repite
  const dueSoon = useMemo(() => {
    const people = identity ? [identity as UserItem, ...directReports(effectiveUserList, myKey)] : [];
    return people.flatMap((person): LateTask[] => {
      const matches = makePersonMatcher(person, effectiveUserList);
      return tasks
        .filter((t) => dueSoonDays(t, todayIsoForTasks) !== null && getTaskRelation(t, person, matches) === 'owner')
        .map((task) => ({
          task, person, mine: person.id === myKey, overdue: false, due: taskScheduleDate(task)!,
          missingHours: lateTasks.find((l) => l.task.id === task.id && l.person?.id === person.id)?.missingHours || 0
        }));
    });
  }, [tasks, identity, effectiveUserList, myKey, todayIsoForTasks, lateTasks]);
  const shownToday = new Set([dayBlocks.now, ...dayBlocks.next, ...dayBlocks.soon, ...dayBlocks.ahead].map((b) => b?.task.id));
  const dueSoonIds = new Set(dueSoon.map((l) => l.task.id));
  // Lo vencido y lo que vence en 3 días pide atención. Lo demás que no alcanza es del plan: va aparte y en gris (§57)
  const lateAttention = [...lateElsewhere.filter((l) => l.overdue), ...dueSoon.filter((l) => !(l.mine && shownToday.has(l.task.id)))]
    .sort((a, b) => Number(b.mine) - Number(a.mine) || a.due.localeCompare(b.due));
  const planLate = seesPlanNotices(accessLevel) ? lateElsewhere.filter((l) => !l.overdue && !dueSoonIds.has(l.task.id) && planNoticeInSight(l.due, todayIsoForTasks)) : [];

  // New Business que requiere acción (cotizaciones pendientes de aprobación o briefs por dimensionar)
  const newBusinessActions = useMemo(() => {
    if (!['leader', 'commercial', 'executive', 'system_admin'].includes(accessLevel)) {
      return [];
    }
    return opportunities.filter((o) => isOpportunityInMyDay(o, { id: currentUserId, name: currentUserName, accessLevel }, scopeTimeLeft(o, scopeNow).tone === 'late'));
  }, [accessLevel, opportunities, currentUserId, currentUserName, scopeNow]);

  // Formalizaciones administrativas pendientes (proyectos ganados sin NIT o datos de facturación)
  const fiscalPendingActions = useMemo(() => {
    // Formalización fiscal: función directa de Administrativa (#147: los demás perfiles ven solo lo suyo)
    if (accessLevel !== 'administrative') {
      return [];
    }
    return clients.filter((c) => !c.nit || c.nit.includes('Por definir'));
  }, [accessLevel, clients]);

  // Pendientes de Cliente (Insumos, Accesos, Aprobaciones de Gates)
  // Insumos por gestionar (ronda 2): solo los que importan hoy, no todas las dependencias.
  // - Entran los vencidos y los que se necesitan en los próximos 5 días hábiles.
  // - Orden: vencidos primero (más días de atraso arriba), luego bloqueantes, luego por la fecha en
  //   que empieza la fase que los necesita.
  // - Solo de los proyectos de los que soy responsable (líder, Comercial o Relación con clientes).
  const DEP_WINDOW_DAYS = 5;
  const { clientDependencies, laterDependenciesCount } = useMemo(() => {
    if (!['client_relationship', 'commercial', 'leader', 'executive', 'system_admin'].includes(accessLevel)) {
      return { clientDependencies: [], laterDependenciesCount: 0 };
    }
    const todayStr = todayLocalIso();
    const allDeps: Array<ProjectDependency & { projectId: string; projectName: string; clientName: string; phaseName?: string; delayDays: number; daysLeft: number }> = [];
    let later = 0;

    projects.forEach((proj: ProjectSummaryItem) => {
      if (!isGlobalViewer && !myProjectIds.has(proj.id)) return;
      (proj.dependencies || []).forEach((dep) => {
        if (dep.ownerType !== 'client' || dep.status !== 'pending') return;
        const expected = dep.expectedDate || todayStr;
        const delayDays = todayStr > expected ? calculateBusinessDays(expected, todayStr) : 0;
        const daysLeft = todayStr <= expected ? calculateBusinessDays(todayStr, expected) : 0;
        if (delayDays === 0 && daysLeft > DEP_WINDOW_DAYS) {
          later++;
          return;
        }
        allDeps.push({
          ...dep,
          projectId: proj.id,
          projectName: proj.name,
          clientName: proj.clientName,
          phaseName: (proj.deliverables || []).find((d) => d.id === dep.deliverableId)?.name,
          delayDays,
          daysLeft
        });
      });
    });

    allDeps.sort((a, b) => {
      if ((a.delayDays > 0) !== (b.delayDays > 0)) return a.delayDays > 0 ? -1 : 1;
      if (a.delayDays !== b.delayDays) return b.delayDays - a.delayDays;
      if (a.blocking !== b.blocking) return a.blocking ? -1 : 1;
      return (a.expectedDate || '').localeCompare(b.expectedDate || '');
    });
    return { clientDependencies: allDeps, laterDependenciesCount: later };
  }, [accessLevel, projects, isGlobalViewer, myProjectIds]);

  // Total de elementos accionables de atención
  const totalAttentionCount =
    reworkTasks.length +
    clientDependencies.length +
    ownBlockedTasks.length +
    (accessLevel !== 'collaborator' ? teamBlockedTasks.length : 0) +
    overtimeRisks.length +
    lateAttention.length +
    newBusinessActions.length +
    fiscalPendingActions.length;

  const hasAttentionItems = totalAttentionCount > 0;

  // Con trabajo propio para hoy, la atención va debajo; sin él, es lo primero. Siempre completa, sin desplegar.

  // Referencia de registro del día = 80 % de la jornada (la misma de la racha y del cierre del día)
  const logGoalHours = Number(((currentUser?.capacityHours ? currentUser.capacityHours / 5 : targetDayHours) * STREAK_MIN_RATIO).toFixed(1));

  const isExecutive = accessLevel === 'executive';

  // Contexto humano del equipo ("Hoy en el equipo" & Ausencias)
  const effectiveUsers = useMemo(() => {
    return users && users.length > 0 ? users : initialUsers;
  }, [users]);

  const effectiveAbsences = useMemo(() => {
    return absenceEvents && absenceEvents.length > 0 ? absenceEvents : initialAbsenceEvents;
  }, [absenceEvents]);

  // Fecha de referencia canónica de ECO UAT actual: 19 de Octubre 2026
  const referenceDateStr = todayLocalIso(); // fecha real de hoy (hora local)

  // Radar de ausencias próximas (próximos 14 días o activas)
  const upcomingVacations = useMemo(() => {
    const list: Array<{
      id: string;
      userId: string;
      userName: string;
      user?: UserItem;
      startDate: string;
      endDate: string;
      daysRemaining: number;
      title: string;
      notes?: string;
      isUrgent: boolean;
      daysDuration: number;
    }> = [];

    effectiveAbsences.forEach((abs) => {
      if (abs.status !== 'active') return;
      const targetUser = effectiveUsers.find((u) => u.id === abs.userId);
      const diffDays = Math.ceil(
        (new Date(abs.startDate).getTime() - new Date(referenceDateStr).getTime()) / (1000 * 60 * 60 * 24)
      );

      const endDateEffective = abs.endDate || abs.startDate;
      const duration = Math.ceil(
        (new Date(endDateEffective).getTime() - new Date(abs.startDate).getTime()) / (1000 * 60 * 60 * 24)
      ) + 1;

      // Las que empiezan en los próximos 14 días y las que ya están en curso (antes solo las futuras)
      const ongoing = diffDays < 0 && endDateEffective >= referenceDateStr;
      if ((diffDays >= 0 && diffDays <= 14) || ongoing) {
        list.push({
          id: abs.id,
          userId: abs.userId,
          userName: targetUser?.name || abs.userName || 'Colaborador',
          user: targetUser,
          startDate: abs.startDate,
          endDate: endDateEffective,
          daysRemaining: ongoing ? -1 : diffDays,
          title: abs.title,
          notes: abs.notes,
          isUrgent: diffDays <= 3,
          daysDuration: duration
        });
      }
    });

    return list.sort((a, b) => a.daysRemaining - b.daysRemaining);
  }, [effectiveAbsences, effectiveUsers]);

  const newArrivals = effectiveUsers.filter((u) => u.id !== currentUser?.id && isNewArrival(u));
  // Próximos cumpleaños (próximos 14 días de Octubre)
  // Fechas del equipo con la fecha REAL de hoy (antes estaba fija al 19 de octubre): próximos 30 días,
  // cruzando meses y año. Radar del equipo = vacaciones/ausencias + cumpleaños + aniversarios.
  const upcomingTeamDates = (field: 'birthDate' | 'anniversaryDate', windowDays = 30) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return effectiveUsers
      .filter((u) => u.status !== 'Inactive' && /^\d{4}-\d{2}-\d{2}/.test(u[field] || ''))
      .map((u) => {
        const [y, m, d] = (u[field] as string).slice(0, 10).split('-').map(Number);
        let next = new Date(today.getFullYear(), m - 1, d);
        if (next < today) next = new Date(today.getFullYear() + 1, m - 1, d);
        const daysRemaining = Math.round((next.getTime() - today.getTime()) / 86400000);
        return {
          user: u,
          day: d,
          daysRemaining,
          years: next.getFullYear() - y,
          dateFormatted: next.toLocaleDateString('es-CO', { day: 'numeric', month: 'long' })
        };
      })
      .filter((x) => x.daysRemaining <= windowDays)
      .sort((a, b) => a.daysRemaining - b.daysRemaining);
  };
  const upcomingBirthdays = useMemo(() => upcomingTeamDates('birthDate'), [effectiveUsers]);
  const upcomingAnniversaries = useMemo(() => upcomingTeamDates('anniversaryDate').filter((x) => x.years > 0), [effectiveUsers]);

  /** Radar: festivo, ausencias, aniversarios y cumpleaños en una sola lista, de lo más cercano a lo más lejano. */
  const inDays = (n: number) => (n === 0 ? '¡Hoy!' : n === 1 ? 'Mañana' : `En ${n} días`);
  const holidayIso = nextColombianHoliday(todayLocalIso());
  const datedItems: RadarItem[] = [
    ...(holidayIso
      ? [{
          key: 'festivo',
          kind: 'holiday' as const,
          days: Math.round((Date.parse(holidayIso) - Date.parse(todayLocalIso())) / 86400000),
          title: 'Se viene semana corta',
          when: `El ${new Date(`${holidayIso}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' })} es festivo`
        }]
      : []),
    ...upcomingVacations.map((v) => ({
      key: `aus-${v.id}`,
      kind: 'absence' as const,
      days: Math.max(0, v.daysRemaining),
      user: v.user,
      name: v.userName,
      title: `${v.userName} ${v.daysRemaining <= 0 ? 'está ausente' : 'estará ausente'}`,
      when: v.startDate === v.endDate ? formatDate(v.startDate) : `Del ${formatDate(v.startDate)} al ${formatDate(v.endDate)}`
    })),
    ...upcomingAnniversaries.map((x) => ({ key: `aniv-${x.user.id}`, kind: 'anniversary' as const, days: x.daysRemaining, user: x.user, title: `${callName(x.user.name, effectiveUsers)} cumple ${x.years} año${x.years === 1 ? '' : 's'} en Uhura`, when: `${inDays(x.daysRemaining)}, ${x.dateFormatted}` })),
    ...upcomingBirthdays.map((x) => ({ key: `cumple-${x.user.id}`, kind: 'birthday' as const, days: x.daysRemaining, user: x.user, title: `Cumpleaños de ${callName(x.user.name, effectiveUsers)}`, when: `${inDays(x.daysRemaining)}, ${x.dateFormatted}` }))
  ].sort((a, b) => a.days - b.days);
  // Primero las personas nuevas que ya hicieron la bienvenida (§42.6)
  const radarItems: RadarItem[] = [
    ...newArrivals.map((u) => ({ key: `new-${u.id}`, kind: 'arrival' as const, days: 0, user: u, title: `Llegó ${u.name}`, when: 'Dale la bienvenida' })),
    ...datedItems
  ];

  // Cuentas de Relación con clientes para coordinar traspasos
  const relationshipAccounts = useMemo(() => {
    return clients.filter((c) => {
      const mgr = (c.accountManagerName || '').toLowerCase();
      return mgr.includes('relación con clientes') || c.accountManagerId === 'u-3' || c.accountManagerId === 'u-18';
    });
  }, [clients]);

  /** Todo lo de la atención con la misma forma: qué es, qué le pasa y un solo botón. Lo vencido o bloqueado, primero. */
  interface AttentionItem { key: string; icon: LucideIcon; /** Asunto de una persona: su foto en lugar del ícono. */ person?: UserItem; title: string; status: string; detail?: string; late?: boolean; action: string; onOpen: () => void; onStart?: () => void; running?: boolean }
  const join = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' · ');
  /** Tareas vencidas, por vencer o que no alcanzan: un asunto por persona, no uno por tarea (§50.3). */
  const lateItems = (list: typeof lateTasks): AttentionItem[] => {
    const groups = new Map<string, typeof lateTasks>();
    list.forEach((l) => { const key = !l.mine && l.person ? l.person.id : `t-${l.task.id}`; groups.set(key, [...(groups.get(key) || []), l]); });
    return Array.from(groups.values()).map((g): AttentionItem => {
      const { task: t, person, mine, overdue, missingHours, due, dayOff } = g[0];
      const offText = dayOff ? lateText(g[0], todayIsoForTasks) : '';
      const soon = dueSoonIds.has(t.id);
      const waits = isWaitingOnDependencies(t, tasks);
      if (person && g.length > 1) {
        const late = g.filter((l) => l.overdue).length;
        const nearDues = g.filter((l) => dueSoonIds.has(l.task.id) && !l.overdue).map((l) => l.due).sort();
        const near = nearDues.length;
        return {
          key: `late-person-${late + near > 0}-${person.id}`,
          icon: CalendarClock,
          person,
          title: person.name,
          status: late + near > 0
            ? [late && `${late} ${late === 1 ? 'tarea vencida' : 'tareas vencidas'}`, near && `${near} ${late ? '' : near === 1 ? 'tarea ' : 'tareas '}por vencer`].filter(Boolean).join(' y ')
            : `${g.length} tareas no le alcanzan`,
          // Cuáles son se ve en su semana; aquí, solo cuándo vence la primera (§61.2)
          detail: !late && near > 0 ? `la primera ${dueSoonText(nearDues[0], todayIsoForTasks, formatNearDate).replace('Vence ', '')}` : undefined,
          late: late > 0,
          action: 'Ver su semana',
          onOpen: () => onNavigateToView?.('capacidad', 'equipo')
        };
      }
      const who = (person?.name || t.assignee?.name || '').split(' ')[0];
      const from = inheritedDelay(t, tasks, todayIsoForTasks);
      return {
        key: `late-${t.id}`,
        icon: CalendarClock,
        title: t.title,
        status: overdue ? 'Vencida' : offText || `${mine ? 'No alcanza' : `A ${who} no le alcanza`} para ${formatNearDate(due, todayIsoForTasks)}`,
        detail: offText ? (mine ? undefined : `la hace ${who}`) : `${mine ? 'te' : overdue ? `a ${who} le` : ''} faltan ${formatWorkedTime(missingHours)}`.trim(),
        late: overdue,
        action: mine ? 'Mover fecha' : 'Reasignar o mover',
        onOpen: () => onOpenTaskDetail(t.id),
        ...(soon && !overdue && {
          status: dueSoonText(due, todayIsoForTasks, formatNearDate),
          detail: join(!mine && `la hace ${who}`, waits ? 'espera otra tarea' : offText ? offText.replace(/^.*, que/, 'ese día') : missingHours > 0 && `faltan ${formatWorkedTime(missingHours)}`),
          onStart: mine && !waits ? () => onStartTimer(t) : undefined,
          running: activeTimer?.taskId === t.id
        }),
        // El atraso es de la tarea anterior: se dice cuál y esta no sale en rojo (§64.2)
        ...(from && { ...(overdue && { status: 'Por mover' }), detail: inheritedDelayText(from, mine ? undefined : who).replace(/\.$/, ''), late: false })
      };
    });
  };
  const attentionItems: AttentionItem[] = [
    ...clientDependencies.map((dep) => ({
      key: `dep-${dep.id}`,
        icon: Inbox,
      title: dep.title,
      status: dep.delayDays > 0 ? `Vencido hace ${dep.delayDays} ${dep.delayDays === 1 ? 'día hábil' : 'días hábiles'}` : dep.daysLeft === 0 ? 'Se necesita hoy' : `Se necesita en ${dep.daysLeft} día${dep.daysLeft === 1 ? '' : 's'} hábil${dep.daysLeft === 1 ? '' : 'es'}`,
      detail: dep.clientName, // qué frena y las notas se leen al abrir (§61.2)
      late: dep.delayDays > 0,
      action: 'Gestionar',
      onOpen: () => { if (onOpenProject) onOpenProject(dep.projectId); else onNavigateToView?.('proyectos'); }
    })),
    ...ownBlockedTasks.map((t) => ({ key: `blocked-${t.id}`, icon: Lock, title: t.title, status: 'Bloqueada', detail: t.blockedReason || undefined, late: true, action: 'Ver bloqueo', onOpen: () => onOpenTaskDetail(t.id) })),
    ...(accessLevel !== 'collaborator' ? teamBlockedTasks : []).map((t) => ({
      key: `team-blocked-${t.id}`, icon: Lock, title: t.title, status: 'Bloqueada', detail: join(t.assignee?.name, t.blockedReason || t.projectName || t.clientName), late: true, action: 'Ver bloqueo', onOpen: () => onOpenTaskDetail(t.id)
    })),
    ...newBusinessActions.map((opp) => {
      const scopingTask = tasks.find(
        (t) =>
          t.id === opp.preventaTimeLogTaskId ||
          (opp.title && t.title.includes(opp.title) && (t.clientName === 'UHURA Group' || t.board === 'New Business' || t.projectId === 'prj-uhu-3'))
      );
      const left = scopeTimeLeft(opp, scopeNow);
      const status =
        opp.scopeUpdateNotice && accessLevel !== 'leader'
          ? `Alcance actualizado${opp.scopeUpdateNotice.added.length ? ` (+ ${opp.scopeUpdateNotice.added.join(', ')})` : ''}: actualiza la cotización`
          : opp.scopeChangeRequest
          ? `Ajustar alcance: ${opp.scopeChangeRequest.note}`
          : accessLevel === 'leader'
          ? 'Alcance por armar'
          : opp.status === 'quoted' && clientAskedChanges((getOperationalQuote(opp)?.commercialStructure || []).map((s) => s.hubspotDealStage))
          ? 'El cliente pidió ajustes a la propuesta'
          : opp.status === 'quoted' || (opp.status === 'internal_review' && (getOperationalQuote(opp)?.commercialVersions?.length || 0) > 0)
          ? 'Falta enviar la propuesta'
          : opp.status === 'internal_review'
          ? 'Alcance listo, por cotizar'
          : 'En alcance con el líder';
      // Con el alcance abierto lo tiene el líder; después, Comercial
      const nbOwner = opp.status === 'discovery' || opp.status === 'quoting' ? opp.leadUserName || opp.commercialOwner : opp.commercialOwner;
      return {
        key: `nb-${opp.id}`,
        icon: Target,
        title: `${opp.prospectAccountName || opp.clientName || 'Nuevo prospecto'}: ${opp.title}`,
        status: left.tone === 'late' ? left.label : status,
        // Dirección ve lo frenado de otros: dice de quién es
        detail: join(
          left.tone === 'late' ? status : left.tone !== 'done' ? left.label : undefined,
          accessLevel === 'executive' && nbOwner && !nbOwner.toLowerCase().includes((currentUserName || '').toLowerCase()) ? nbOwner : undefined
        ),
        late: left.tone === 'late',
        action: 'Abrir',
        onOpen: () => {
          if (!onOpenOpportunity) { onNavigateToView?.('new-business'); return; }
          // Comercial va a Cotización si hay algo que cotizar (alcance listo o actualizado)
          const commercialUpdate = accessLevel !== 'leader' && (Boolean(opp.scopeUpdateNotice) || opp.status === 'internal_review');
          onOpenOpportunity(opp.id, commercialUpdate ? 'cotizacion' : accessLevel === 'leader' ? 'scoping' : 'resumen');
        },
        onStart: scopingTask ? () => onStartTimer(scopingTask) : undefined,
        running: Boolean(scopingTask && activeTimer?.taskId === scopingTask.id)
      };
    }),
    ...reworkTasks.map((t) => ({ key: `rework-${t.id}`, icon: RotateCcw, title: t.title, status: t.reworkRound ? `Ajuste, ronda ${t.reworkRound}` : 'Ajuste', detail: join(t.assignee?.name, t.reworkReason), action: 'Ver ajuste', onOpen: () => onOpenTaskDetail(t.id) })),
    ...lateItems(lateAttention),
    ...overtimeRisks.map((t) => ({
      key: `overtime-${t.id}`, icon: Timer, title: t.title, status: `Lleva ${formatWorkedTime((t.consumedSeconds || 0) / 3600)} de ${formatWorkedTime(t.budgetedHours || 0)}`, detail: t.assignee?.name, action: 'Ajustar', onOpen: () => onOpenTaskDetail(t.id)
    })),
    ...fiscalPendingActions.map((c) => ({ key: `fiscal-${c.id}`, icon: Receipt, title: c.name, status: 'Faltan datos de facturación', action: 'Completar', onOpen: () => onNavigateToView?.('clientes') }))
  ].sort((a: AttentionItem, b: AttentionItem) => Number(Boolean(b.late)) - Number(Boolean(a.late)));

  const attentionBlock = hasAttentionItems && (
    <div data-tour="midia-atencion">
      <Group title="Requiere tu atención">
        {attentionItems.map((item) => (
          <Row
            key={item.key}
            tile={item.person ? <UserAvatar user={item.person} size="lg" className="w-10 h-10 rounded-xl shrink-0" /> : <Tile icon={item.icon} tone={item.late ? { soft: '#fef2f2', text: '#b91c1c' } : undefined} />}
            title={item.title}
            meta={<><span className={item.late ? 'text-[#b91c1c] font-medium' : undefined}>{item.status}</span>{item.detail && ` · ${item.detail}`}</>}
            oneLine
            chevron={!item.onStart}
            label={`${item.title}. ${join(item.status, item.detail)}. ${item.action}`}
            onOpen={item.onOpen}
            inlineAction
            action={item.onStart && <PlayAction onClick={item.onStart} disabled={item.running} title={item.title} />}
          />
        ))}
      </Group>
      {clientDependencies.length > 0 && laterDependenciesCount > 0 && (
        <p className="text-xs text-[#475569] pt-2 px-1">
          Hay {laterDependenciesCount} insumo{laterDependenciesCount === 1 ? '' : 's'} más para después. Los ves en cada proyecto, en Dependencias.
        </p>
      )}
    </div>
  );

  const planBlock = planLate.length > 0 && (
    <Group title="Próximos días" quiet testId="day-plan">
      {lateItems(planLate).map((item) => (
        <Row
          key={item.key}
          tile={item.person ? <UserAvatar user={item.person} size="lg" className="w-10 h-10 rounded-xl shrink-0" /> : <Tile icon={item.icon} />}
          title={item.title}
          meta={[item.status, item.detail].filter(Boolean).join(' · ')}
          oneLine
          chevron
          label={`${item.title}. ${join(item.status, item.detail)}. ${item.action}`}
          onOpen={item.onOpen}
        />
      ))}
    </Group>
  );

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
  /** Lo de hoy no cabe: lo dice el saludo y el enlace de la derecha lleva a moverlo (§61.1). */
  const over = dayBlocks.totalHours - fullRoomToday;
  const dayIsOver = Boolean(dayBlocks.now) && over > 0.05;
  const FINISHED = 'Terminaste tus tareas de hoy';
  const hasRoom = dayBlocks.freeHours >= MIN_ROOM_HOURS;
  /** Sin nada más por hacer ni por adelantar, y con tiempo: aprender algo (§62). «Tus primeros pasos» ya lo ofrece. */
  const showLearn = Boolean(learn) && !firstSteps && hasRoom && !dayBlocks.now && dayBlocks.soon.length + dayBlocks.ahead.length === 0;
  const daySummary = (() => {
    const d = new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
    const nothing = isExecutive && activeUserTasks.length === 0 && upcomingTasks.length === 0 ? 'No tienes tareas propias para hoy' : 'No tienes tareas para hoy';
    const load = dayBlocks.now
      ? `${pendingToday === 1 ? '1 tarea' : `${pendingToday} tareas`}${dayBlocks.totalHours > 0 ? `, ${formatWorkedTime(dayBlocks.totalHours)}` : ''}`
      : ownBlockedTasks.length > 0 ? 'Lo de hoy está bloqueado'
      : dayBlocks.delivered.length > 0 ? FINISHED
      : loggedHoursToday > 0 && roomToday <= 0.05 ? 'Por hoy ya está' : nothing;
    return (
      <span data-testid="day-summary">
        {d.charAt(0).toUpperCase()}{d.slice(1)} · {load === FINISHED ? <><span className="font-medium text-[#047857]">{load}</span>{hasRoom && ` · te quedan ${formatWorkedTime(dayBlocks.freeHours)}`}</> : load}
        {dayIsOver && (
          <span className="text-[#b45309]"> · {fullRoomToday > 0.05 ? `${formatWorkedTime(over)} no caben` : 'tu día ya está lleno'}</span>
        )}
      </span>
    );
  })();

  const justDelivered = justDeliveredId ? tasks.find((t) => t.id === justDeliveredId && (t.completed || t.status === 'Review')) || null : null;

  const unsaved = unsavedDelivery(dayBlocks, activeTimer);
  /** Nada que hacer ni que resolver: una sola frase en vez de la pantalla vacía (§61.1). */
  const allClear = !dayBlocks.now && !hasAttentionItems && !unsaved && !firstSteps && !showLearn && commentThreads.length + planLate.length + waitingTasks.length + dayBlocks.soon.length + dayBlocks.ahead.length + dayBlocks.delivered.length === 0;

  /** Lo que alguien escribió y no he leído. Se quita solo al abrir la tarea. */
  const commentRows = commentThreads.map((c) => ({ ...c, task: tasks.find((t) => t.id === c.taskId) })).filter((c) => c.task);
  /** Le aprobaron lo suyo (§66.2): con su propio título, para que no se confunda con un comentario. */
  const isPraise = (c: (typeof commentRows)[number]) => Boolean(c.last.approval) && isTaskOwner(c.task!, identity, matchesMe);
  const commentRow = ({ taskId, last, count, task }: (typeof commentRows)[number]) => (
    <Row
      key={taskId}
      tile={last.approval ? <DoneCheck className="w-10 h-10" /> : <TaskTile task={task!} tone={toneOf(task!)} />}
      title={last.approval ? approvalTitle(last.author, task!.title, last.approval.first, last.approval.byClient) : `${last.author.split(' ')[0]}: ${last.text}`}
      meta={[last.approval ? last.approval.praise || task!.projectName : task!.title, count > 1 ? `${count} sin leer` : ''].filter(Boolean).join(' · ')}
      oneLine={!last.approval}
      chevron
      onOpen={() => onOpenTaskDetail(taskId)}
    />
  );
  /** Un solo grupo para lo que pasó en mis tareas (§69.4): primero lo que me aprobaron, después lo que escribieron. */
  const news = [...commentRows.filter(isPraise), ...commentRows.filter((c) => !isPraise(c))];
  const newsBlock = news.length > 0 && <Group title="Novedades" testId="day-news">{news.map(commentRow)}</Group>;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Un saludo y una línea: qué día es, cuánto hay y si no cabe (§51.2) */}
      <PageHeader
        title={`${greeting}, ${currentUserName.split(' ')[0]}`}
        description={daySummary}
        actions={onNavigateToView && (
          <button type="button" onClick={() => onNavigateToView('capacidad', 'mi-semana')} className="inline-flex items-center gap-2 min-h-11 sm:px-3 rounded-xl text-sm font-medium text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer">
            <CalendarDays className="w-4 h-4" aria-hidden="true" /> {dayIsOver ? 'Mover una tarea' : 'Ver mi semana'}
          </button>
        )}
      />
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-[#0f172a] text-white text-xs font-semibold shadow-xl border border-white/10 animate-in slide-in-from-bottom-2">
          <Check className="w-4 h-4 text-[#d4ff4a]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ==================================================================== */}
      {/* CONTENEDOR 2 COLUMNAS: EJECUCIÓN OPERATIVA + SIDEBAR DE RADAR HUMANO */}
      {/* ==================================================================== */}
      <div className="max-w-7xl mx-auto flex flex-col xl:flex-row gap-6 items-start">
        {/* COLUMNA PRINCIPAL DE EJECUCIÓN (NIVELES 1, 2 Y 3) */}
        <div className="flex-1 min-w-0 space-y-9 w-full">

          <NewYearCard key={currentUserId} userId={currentUserId} wait={guideOpen} />

          {firstSteps && <FirstStepsCard {...firstSteps} />}

          {newsBlock}

          {unsaved && activeTimer && <UnsavedTimeCard task={unsaved} seconds={activeTimer.elapsedSeconds} solid={!dayBlocks.now} onSave={onStopTimer} />}

          {calendar && <DayMeetings {...calendar} currentUserId={currentUserId} />}

          {!dayBlocks.now && attentionBlock}

          {/* NIVEL 2: ¿QUÉ TENGO QUE HACER HOY? (PROTAGONISTA). Lo que no hay se dice en la línea del saludo (§61.1) */}
          {(dayBlocks.now || dayBlocks.soon.length + dayBlocks.ahead.length > 0) && (
            <div data-tour="midia-hoy">
              <h2 className="sr-only">Lo de hoy</h2>
              <DayBlocksCard
                blocks={dayBlocks}
                todayIso={todayIsoForTasks}
                activeTimer={activeTimer}
                toneOf={toneOf}
                lateNoteOf={lateNoteOf}
                placeNoteOf={placeNoteOf}
                inheritedOf={(t) => { const x = inheritedDelay(t, tasks, todayIsoForTasks); return x && inheritedDelayText(x).replace(/\.$/, ''); }}
                onStartTimer={onStartTimer}
                onPauseResumeTimer={onPauseResumeTimer}
                onStopTimer={onStopTimer}
                onOpenTask={onOpenTaskDetail}
                justDelivered={justDelivered}
                currentUserId={currentUserId}
                onClockVisible={onClockVisible}
              />
            </div>
          )}

          {showLearn && learn && (
            <Group title="¿Qué tal si aprendes algo?" quiet testId="day-learn">
              <Row tile={<Tile icon={GraduationCap} tone={{ soft: '#ede9fe', text: '#501f92' }} />} title={learn.title} meta={learn.detail} chevron onOpen={learn.onOpen} label={`Ver el video ${learn.title}. ${learn.detail}`} />
            </Group>
          )}

          {dayBlocks.now && attentionBlock}

          {planBlock}

          {/* En espera: se habilitan cuando terminen otras tareas; llega «Ya puedes empezar» */}
          {waitingTasks.length > 0 && (
            <Group title="En espera" quiet>
              {waitingTasks.map((t) => (
                <Row
                  key={t.id}
                  tile={<TaskTile task={t} tone={toneOf(t)} />}
                  title={t.title}
                  meta={<>Empieza cuando termine {pendingPredecessors(t, tasks).map((p) => `«${p.title}»${p.assignee?.name && p.assignee.name !== '-' ? ` (${p.assignee.name.split(' ')[0]})` : ''}${delayText(p, todayIsoForTasks) ? `, que ${delayText(p, todayIsoForTasks)!.toLowerCase()}` : ''}`).join(' y ')}</>}
                  onOpen={() => onOpenTaskDetail(t.id)}
                />
              ))}
            </Group>
          )}

          {allClear && (
            <div data-testid="day-all-clear" className="py-16 flex flex-col items-center gap-3 text-center">
              <CheckCircle2 className="w-9 h-9 text-[#059669]" strokeWidth={1.5} aria-hidden="true" />
              <p className="text-lg font-semibold tracking-tight text-[#0f172a]">Todo al día</p>
            </div>
          )}

          <DeliveredList tasks={dayBlocks.delivered} onOpenTask={onOpenTaskDetail} />

          {/* NIVEL 3: ¿CÓMO VOY? (BALANCE COMPACTO, TIMER, CARGA RÁPIDA Y LOGS DE HOY) */}
          {!isExecutive && (
            <section data-tour="midia-como-voy" data-testid="day-hours" aria-label="Mis horas de hoy" className="bg-white rounded-2xl p-4 sm:p-5 border border-[#e2e8f0] flex flex-wrap items-center gap-x-6 gap-y-3">
              <div className="flex-1 basis-60 min-w-0">
                <p className="text-sm text-[#475569]">
                  Llevas <span className="font-medium text-[#0f172a]">{formatWorkedTime(loggedHoursToday)}</span> de {formatWorkedTime(logGoalHours)}.
                  {loggedHoursToday >= logGoalHours && ' Tu día ya está cargado.'}
                  {streakDays > 0 && ` Tu racha: ${streakLabel(streakDays)} 🔥`}
                </p>
                <div className="mt-2 w-full h-1.5 bg-[#e2e8f0] rounded-full overflow-hidden">
                  <div
                    style={{ width: `${Math.min(100, (loggedHoursToday / (logGoalHours || 1)) * 100)}%` }}
                    className={`h-full rounded-full transition-all duration-300 ${loggedHoursToday >= logGoalHours ? 'bg-[#10b981]' : 'bg-[#8a4dff]'}`}
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center -mx-3 sm:mx-0 sm:-mr-3">
                <RowAction onClick={() => onOpenManualLog()} label="Cargar horas"><Clock className="w-4 h-4" aria-hidden="true" /> Cargar horas</RowAction>
                {onOpenDayClose && (
                  <RowAction onClick={onOpenDayClose} label={isDayClosedToday ? 'Día cerrado, ver' : 'Cerrar mi día'}>
                    <CheckCircle2 className={`w-4 h-4 ${isDayClosedToday ? 'text-[#047857]' : ''}`} aria-hidden="true" /> {isDayClosedToday ? 'Día cerrado · Ver' : 'Cerrar mi día'}
                  </RowAction>
                )}
              </div>
            </section>
          )}
        </div>

        {/* ==================================================================== */}
        {/* SIDEBAR DERECHO: RADAR DEL EQUIPO (PRÓXIMAS VACACIONES Y CULTURA) */}
        {/* ==================================================================== */}
        <aside className="w-full xl:w-84 shrink-0 space-y-4">
          <TeamRadar
            items={radarItems}
            onOpenPerson={(item) => { setSelectedTeamUserId(item.user!.id); setViewingArrival(item.kind === 'arrival'); setIsHumanProfileModalOpen(true); }}
            onOpenColonia={onNavigateToView ? () => onNavigateToView('la-colonia') : undefined}
          />

          {/* En racha: aparece sola cuando alguien cumple la racha (o el equipo la tiene) */}
          <TeamStreakPanel variant="card" users={users || []} timeLogs={timeLogs} absenceEvents={absenceEvents || []} currentUser={currentUser} />
        </aside>
      </div>

      {/* MODAL DE COORDINACIÓN DE TRASPASO POR VACACIONES DE RELACIÓN CON CLIENTES */}
      {isAccountHandoffModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-5 border border-[#e2e8f0] shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#f1f5f9]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#fffbeb] border border-[#fde68a] flex items-center justify-center text-xl">
                  🏖️
                </div>
                <div>
                  <h3 className="font-bold text-[#0f172a] text-sm">
                    Traspaso de cuentas — Vacaciones de Relación con clientes
                  </h3>
                  <p className="text-xs text-[#64748b]">
                    Del 21 al 28 de Octubre 2026 (8 días de descanso aprobados)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAccountHandoffModalOpen(false)}
                className="w-8 h-8 rounded-xl bg-[#f1f5f9] hover:bg-[#e2e8f0] text-[#64748b] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <p className="text-[#334155] leading-relaxed">
                Antes de salir el <strong>miércoles 21 de Octubre</strong>, estas son las cuentas activas asignadas a la ejecutiva de Relación con clientes en ECO:
              </p>

              <div className="space-y-2">
                {relationshipAccounts.map((c) => (
                  <div
                    key={c.id}
                    className="p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] flex items-center justify-between"
                  >
                    <div>
                      <span className="font-bold text-[#0f172a]">{c.name}</span>
                      <span className="text-[10px] text-[#64748b] block mt-0.5">
                        Líder de cuenta: Relación con clientes • NIT: {c.nit || 'Activo'}
                      </span>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#ecfdf5] text-[#059669]">
                      {c.receivableStatus || 'Al día'}
                    </span>
                  </div>
                ))}
              </div>

              <div className="p-3.5 rounded-2xl bg-[#fffbeb] border border-[#fde68a] space-y-2">
                <span className="font-bold text-[#78350f] block text-[11px] uppercase tracking-wider">
                  ✓ Checklist de preparación para el equipo:
                </span>
                <ul className="space-y-1.5 text-[11px] text-[#78350f]">
                  <li className="flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-[#059669]" />
                    <span>Designar contacto de soporte para sus clientes durante su ausencia.</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-[#059669]" />
                    <span>Revisar entregables críticos de la semana antes del martes 20 Oct.</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-[#059669]" />
                    <span>Consultas operativas con Lu antes del cierre del martes a las 18:00 hs.</span>
                  </li>
                </ul>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#f1f5f9]">
              <button
                type="button"
                onClick={() => {
                  setSelectedTeamUserId('u-3');
                  setIsAccountHandoffModalOpen(false);
                  setIsHumanProfileModalOpen(true);
                }}
                className="px-4 py-2 rounded-xl bg-[#faf5ff] border border-[#ddd6fe] text-[#501f92] text-xs font-bold hover:bg-[#ede9fe] transition-colors cursor-pointer"
              >
                Ver ficha
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsAccountHandoffModalOpen(false);
                  showToast('Coordinación de vacaciones registrada.');
                }}
                className="px-4 py-2 rounded-xl bg-[#501f92] hover:bg-[#381566] text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Entendido / Coordinado
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE FICHA HUMANA & GUSTOS DEL EQUIPO UHURA */}
      <TeamHumanProfileModal
        isOpen={isHumanProfileModalOpen}
        onClose={() => { setIsHumanProfileModalOpen(false); setViewingArrival(false); }}
        users={users && users.length > 0 ? users : initialUsers}
        selectedUserId={selectedTeamUserId}
        onUpdateUser={onUpdateUser}
        currentUser={currentUser}
        singleUserMode={!viewingArrival}
      />
    </div>
  );
};
