import { isOpportunityInMyDay } from './newbusiness/opportunityMyDay';
import { scopeTimeLeft, SCOPE_TONE_CLASS, useScopeClock } from './newbusiness/scopeDeadline';
import { streakLabel } from './time/dayStreak';
import { TeamStreakPanel } from './colonia/TeamStreakPanel';
import React, { useState, useMemo } from 'react';
import { formatDate, formatDateRange, formatWorkedTime } from '../../utils/formatters';
import { PageHeader } from './PageHeader';
import {
  Clock,
  CheckCircle2,
  Circle,
  Play,
  Pause,
  Square,
  Plus,
  AlertTriangle,
  AlertOctagon,
  ShieldCheck,
  Check,
  MessageSquare,
  X,
  Send,
  Layers,
  ChevronRight,
  ChevronDown,
  Repeat,
  Flame,
  Trash2,
  ArrowRight,
  Briefcase,
  Building2,
  Sparkles,
  UserCheck,
  ExternalLink,
  Info,
  Users,
  Hourglass,
  Calendar,
  Gift,
  Heart
} from 'lucide-react';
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
import { makePersonMatcher, getTaskRelation, isProjectResponsible, makeTaskProjectResolver, isScheduledForDay, makeTaskComparator, isUrgentTask, taskScheduleDate } from './auth/taskVisibility';
import { initialUsers, initialAbsenceEvents } from './mockData';
import { buildLoadContext } from './schedule/teamLoadAdvisor';
import { priorityRank } from './schedule/personalAgenda';
import { PLANNING_RATIO, todayLocalIso } from './schedule/scheduleEngine';
import { isWaitingOnDependencies, pendingPredecessors } from './tasks/taskDependencies';
import { processTeamLifeEvents } from './copilot/teamLifeEngine';
import { calculateBusinessDays, nextColombianHoliday } from './health/projectHealthEngine';
import { TeamHumanProfileModal } from './copilot/TeamHumanProfileModal';
import { UserAvatar } from './UserAvatar';
import { getOperationalQuote } from './newbusiness/quoteRules';
import { userRoleLabel } from './userRoleLabel';
import { FirstStepsCard, type FirstStepsCardProps } from './onboarding/FirstStepsCard';
import { isNewArrival } from './onboarding/welcome';
import { STREAK_MIN_RATIO } from './time/dayStreak';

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
  onNavigateToView?: (view: OrbitView) => void;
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
}

export const MiDiaView: React.FC<MiDiaViewProps> = ({
  firstSteps,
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
  const [isLogsAccordionOpen, setIsLogsAccordionOpen] = useState(false);
  const [isHumanProfileModalOpen, setIsHumanProfileModalOpen] = useState(false);
  /** Ficha de una persona recién llegada, abierta desde el Radar. */
  const [viewingArrival, setViewingArrival] = useState(false);
  const [selectedTeamUserId, setSelectedTeamUserId] = useState<string | undefined>(undefined);
  const [isAccountHandoffModalOpen, setIsAccountHandoffModalOpen] = useState(false);
  const [isSidebarMinimized, setIsSidebarMinimized] = useState(false);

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
  // - «Qué tengo que hacer hoy»: solo tareas donde el usuario es responsable de ejecución
  //   (assignee / collaborators) con fecha hoy, ventana en curso o vencida; las que debe
  //   revisar (revisor, o líder del proyecto si no hay revisor) y la del timer activo.
  // - Seguidores: van a «Siguiendo», sin urgencia ni conteo.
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
  const isTodayOrDue = (t: TaskItem) => isScheduledForDay(t, todayIsoForTasks);
  // Orden de Mi Día = orden de la agenda (27 Nov 2026): vencidas, luego prioridad (Urgente → Baja), luego entrega
  const compareTasks = useMemo(() => {
    const byDate = makeTaskComparator(todayIsoForTasks);
    return (a: TaskItem, b: TaskItem) => {
      if (Boolean(a.completed) !== Boolean(b.completed)) return a.completed ? 1 : -1;
      const overdue = (t: TaskItem) => { const d = taskScheduleDate(t); return d && d < todayIsoForTasks && !t.completed ? 0 : 1; };
      return overdue(a) - overdue(b) || priorityRank(String(a.priority || '')) - priorityRank(String(b.priority || '')) || byDate(a, b);
    };
  }, [todayIsoForTasks]);

  const assignedTasks = useMemo(() => {
    return tasks
      .filter((t) => {
        if (t.isArchived) return false;
        if (activeTimer?.taskId === t.id) return true;
        const relation = getTaskRelation(t, identity, matchesMe);
        if (relation === 'reviewer') return true;
        // «Se habilita cuando termine…»: mientras espera, va en «En espera», no en lo de hoy
        if (relation === 'owner' && isTodayOrDue(t) && !isWaitingOnDependencies(t, tasks)) return true;
        return false;
      })
      .sort(compareTasks);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, identity, matchesMe, activeTimer?.taskId, compareTasks]);

  const activeUserTasks = assignedTasks;

  // Si la persona no tiene nada agendado hoy, se le sugieren sus siguientes tareas
  // por cercanía de fecha y prioridad (no se «adelantan» al día: se muestran como próximas).
  const upcomingTasks = useMemo(() => {
    if (activeUserTasks.some((t) => !t.completed && getTaskRelation(t, identity, matchesMe) === 'owner')) return [];
    return tasks
      .filter((t) => !t.completed && !t.isArchived && t.status !== 'Review' && getTaskRelation(t, identity, matchesMe) === 'owner' && !activeUserTasks.includes(t) && !isWaitingOnDependencies(t, tasks)) // entregadas (en revisión) no se «adelantan»
      .sort(compareTasks)
      .slice(0, 5);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, activeUserTasks, identity, matchesMe, compareTasks]);

  // Tareas que sigo: informativas, sin urgencia (no suman a pendientes, atención ni capacidad)
  const followedTasks = useMemo(
    () =>
      tasks.filter(
        (t) => !t.completed && !t.isArchived && getTaskRelation(t, identity, matchesMe) === 'follower' && (isTodayOrDue(t) || t.status === 'Review')
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, identity, matchesMe]
  );
  const [showFollowed, setShowFollowed] = useState(false);

  // En espera: mis tareas que se habilitan cuando terminen otras (27 Nov 2026)
  const waitingTasks = useMemo(
    () =>
      tasks
        .filter((t) => !t.isArchived && getTaskRelation(t, identity, matchesMe) === 'owner' && isWaitingOnDependencies(t, tasks))
        .sort(compareTasks),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, identity, matchesMe, compareTasks]
  );
  const [showWaiting, setShowWaiting] = useState(true);

  // 3. MATRIZ DE PERSPECTIVA POR ROL — EVALUACIÓN DE ELEMENTOS DE ATENCIÓN
  // #146 (en producción, orbit-00092-jns): tareas propias abiertas urgentes, que inician hoy o
  // vencen hoy van de primeras en la atención, con su prioridad y fecha actualizadas.
  const urgentTodayTasks = useMemo(() => {
    return activeUserTasks
      .filter((t) => {
        if (t.completed || t.isArchived) return false;
        if (getTaskRelation(t, identity, matchesMe) !== 'owner') return false;
        const start = (t.scheduledDate || '').slice(0, 10);
        const due = (t.dueDate || '').slice(0, 10);
        return isUrgentTask(t) || start === todayIsoForTasks || due === todayIsoForTasks;
      })
      .sort(compareTasks);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUserTasks, identity, matchesMe, todayIsoForTasks, compareTasks]);

  // Retrabajos / Ajustes: los propios; quien es responsable del proyecto ve los de sus proyectos
  const reworkTasks = useMemo(() => {
    if (!['collaborator', 'leader', 'client_relationship', 'executive', 'system_admin'].includes(accessLevel)) {
      return [];
    }
    const pool = accessLevel === 'collaborator' ? activeUserTasks : tasks.filter((t) => inMyScope(t) || activeUserTasks.includes(t));
    return pool.filter((t) => !t.completed && (t.isRework || (t.reworkRound && t.reworkRound > 0)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessLevel, activeUserTasks, tasks, myProjectIds]);

  // Revisiones pendientes: solo las que me corresponde revisar
  const reviewTasks = useMemo(() => {
    if (!['leader', 'client_relationship', 'system_admin'].includes(accessLevel)) {
      return [];
    }
    return tasks.filter((t) => !t.completed && getTaskRelation(t, identity, matchesMe) === 'reviewer');
  }, [accessLevel, tasks, identity, matchesMe]);

  // Bloqueos propios
  const ownBlockedTasks = useMemo(() => {
    if (!['collaborator', 'leader', 'client_relationship', 'commercial', 'administrative', 'system_admin'].includes(accessLevel)) {
      return [];
    }
    return activeUserTasks.filter((t) => !t.completed && Boolean(t.isBlocked || t.blockedReason));
  }, [accessLevel, activeUserTasks]);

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
      if (t.completed) return false;
      const consumedHrs = (t.consumedSeconds || 0) / 3600;
      const budgeted = t.budgetedHours || 0;
      return budgeted > 0 && consumedHrs > budgeted;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessLevel, activeUserTasks, tasks, myProjectIds]);

  // Agenda de cada persona (27 Nov 2026): cuánto le toca hoy a cada tarea y qué no cabe antes de su entrega
  const loadCtx = useMemo(
    () => buildLoadContext({ allTasks: tasks, users: effectiveUserList, absences: absenceEvents && absenceEvents.length > 0 ? absenceEvents : initialAbsenceEvents }),
    [tasks, effectiveUserList, absenceEvents]
  );
  const myKey = identity?.id || '';
  const agendaToday = (t: TaskItem) => Number((loadCtx.agendaOf(myKey).byTask.get(t.id)?.get(todayIsoForTasks) || 0).toFixed(1));
  // No cabe antes de la entrega: las propias y, para quien lidera, las de sus proyectos
  const lateTasks = useMemo(() => {
    const out: { task: TaskItem; missingHours: number; due: string; overdue: boolean; mine: boolean; person: string }[] = [];
    loadCtx.agendas.forEach((ag, key) => {
      ag.late.forEach((l) => {
        const t = loadCtx.taskById.get(l.id);
        if (!t || t.isArchived) return;
        const mine = key === myKey;
        if (!mine && (accessLevel === 'collaborator' || !inMyScope(t))) return;
        out.push({ task: t, missingHours: l.missingHours, due: l.due, overdue: l.overdue, mine, person: t.assignee?.name || '' });
      });
    });
    return out.sort((a, b) => Number(b.mine) - Number(a.mine) || a.due.localeCompare(b.due));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadCtx, myKey, accessLevel, myProjectIds]);

  // New Business que requiere acción (cotizaciones pendientes de aprobación o briefs por dimensionar)
  const newBusinessActions = useMemo(() => {
    if (!['leader', 'commercial', 'executive', 'system_admin'].includes(accessLevel)) {
      return [];
    }
    return opportunities.filter((o) => isOpportunityInMyDay(o, { id: currentUserId, name: currentUserName, accessLevel }));
  }, [accessLevel, opportunities, currentUserId, currentUserName]);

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
    urgentTodayTasks.length +
    reworkTasks.length +
    reviewTasks.length +
    clientDependencies.length +
    ownBlockedTasks.length +
    (accessLevel !== 'collaborator' ? teamBlockedTasks.length : 0) +
    overtimeRisks.length +
    lateTasks.length +
    newBusinessActions.length +
    fiscalPendingActions.length;

  const hasAttentionItems = totalAttentionCount > 0;

  // 4. Time Logs de hoy para este usuario
  const todayLogs = useMemo(() => {
    return timeLogs.filter((l) => {
      const matchUser =
        !currentUser ||
        l.userId === currentUserId ||
        l.userName?.toLowerCase().includes(currentUserName.toLowerCase()) ||
        l.userName?.toLowerCase().includes('paola');
      return matchUser;
    });
  }, [timeLogs, currentUser, currentUserId, currentUserName]);

  // Horas asignadas de tareas activas
  // Carga de hoy = lo que la agenda pone hoy (antes: 2 h por tarea sin horas y la tarea completa en un día)
  const assignedHoursToday = useMemo(() => {
    return Number((loadCtx.agendaOf(myKey).byDay.get(todayIsoForTasks) || 0).toFixed(1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadCtx, myKey]);

  // Lo que se planea en un día = 85 % de la jornada de la persona (regla global). Antes: 8 h fijas.
  const dayJornada = currentUser?.capacityHours ? currentUser.capacityHours / 5 : configuredCapacityHours;
  const plannableToday = Number((dayJornada * PLANNING_RATIO).toFixed(1));
  const availableCapacityHours = Math.max(0, plannableToday - assignedHoursToday);
  const isOverCapacity = assignedHoursToday > plannableToday + 0.05;
  // Meta de registro del día = 80 % de la jornada (la misma de la racha y del cierre del día)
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

  // Cuentas de Relación con clientes para coordinar traspasos
  const relationshipAccounts = useMemo(() => {
    return clients.filter((c) => {
      const mgr = (c.accountManagerName || '').toLowerCase();
      return mgr.includes('relación con clientes') || c.accountManagerId === 'u-3' || c.accountManagerId === 'u-18';
    });
  }, [clients]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <PageHeader
        title="Mi Día"
        description={(() => {
          const d = new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
          return `${d.charAt(0).toUpperCase()}${d.slice(1)} · ${currentUserName.split(' ')[0]}, esto es lo tuyo para hoy`;
        })()}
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
        <div className="flex-1 min-w-0 space-y-6 w-full">

          {firstSteps && <FirstStepsCard {...firstSteps} />}

          {/* NIVEL 1: ¿QUÉ REQUIERE MI ATENCIÓN? (CONDICIONAL ESTRICTO: 0 SI NO HAY ACCIONES) */}
          {hasAttentionItems && (
            <div data-tour="midia-atencion" className="bg-white rounded-2xl p-5 border border-[#e2e8f0] shadow-xs space-y-3.5">
              <div className="flex items-center justify-between pb-2 border-b border-[#f1f5f9]">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#f59e0b]/20 text-[#b45309] flex items-center justify-center">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-[#0f172a]">
                      ¿Qué requiere mi atención?
                    </h2>
                    <p className="text-[11px] text-[#64748b]">
                      {totalAttentionCount} asunto{totalAttentionCount > 1 ? 's' : ''} que demanda{totalAttentionCount > 1 ? 'n' : ''} acción o decisión hoy
                    </p>
                  </div>
                </div>

                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#fffbeb] text-[#b45309] border border-[#fde68a]">
                  {totalAttentionCount}
                </span>
              </div>

              {/* Lista lineal de alertas de atención */}
              <div className="space-y-2">
                {/* 0. Urgentes, que inician hoy o vencen hoy (#146): van de primeras */}
                {urgentTodayTasks.map((t) => (
                  <div
                    key={`urgent-${t.id}`}
                    onClick={() => onOpenTaskDetail(t.id)}
                    className="p-3 rounded-xl bg-white border border-[#e2e8f0] hover:border-[#fca5a5] hover:bg-[#fef2f2]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs cursor-pointer transition-all group shadow-2xs"
                  >
                    <div className="flex items-start gap-2.5">
                      <Flame className="w-4 h-4 text-[#dc2626] shrink-0 mt-0.5" />
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-[#0f172a] group-hover:text-[#dc2626] transition-colors">{t.title}</span>
                          {isUrgentTask(t) && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#fee2e2] text-[#991b1b]">Urgente</span>
                          )}
                        </div>
                        <span className="text-[11px] text-[#64748b] block mt-0.5">
                          {t.clientName || 'Cliente'} • {(t.dueDate || '').slice(0, 10) === todayIsoForTasks ? 'Entrega hoy' : (t.scheduledDate || '').slice(0, 10) === todayIsoForTasks ? 'Inicia hoy' : `Entrega ${formatDate(t.dueDate)}`}
                        </span>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg text-[#dc2626] group-hover:bg-[#fef2f2] font-semibold text-xs transition-colors self-start sm:self-auto shrink-0 inline-flex items-center gap-1">
                      <span>Ver tarea</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                ))}

                {/* 1. Retrabajos / Ajustes urgentes */}
                {reworkTasks.map((t) => (
                  <div
                    key={`rework-${t.id}`}
                    onClick={() => onOpenTaskDetail(t.id)}
                    className="p-3 rounded-xl bg-white border border-[#e2e8f0] hover:border-[#dc2626] hover:bg-[#fef2f2]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs cursor-pointer transition-all group shadow-2xs"
                  >
                    <div className="flex items-start gap-2.5">
                      <Repeat className="w-4 h-4 text-[#dc2626] shrink-0 mt-0.5" />
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-[#0f172a] group-hover:text-[#dc2626] transition-colors">{t.title}</span>
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-[#fee2e2] text-[#991b1b]">
                            Ajuste Ronda {t.reworkRound || 1}
                          </span>
                        </div>
                        <span className="text-[11px] text-[#64748b] block mt-0.5">
                          {t.clientName || 'Cliente'} • {t.reworkReason || 'Ajustes requeridos'}
                        </span>
                      </div>
                    </div>

                    <span className="px-2.5 py-1 rounded-lg text-[#dc2626] group-hover:bg-[#fef2f2] font-semibold text-xs transition-colors self-start sm:self-auto shrink-0 inline-flex items-center gap-1">
                      <span>Atender ajuste</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                ))}

                {/* 2. Revisiones pendientes */}
                {reviewTasks.map((t) => (
                  <div
                    key={`review-${t.id}`}
                    onClick={() => onOpenTaskDetail(t.id)}
                    className="p-3 rounded-xl bg-white border border-[#e2e8f0] hover:border-[#8a4dff] hover:bg-[#faf5ff]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs cursor-pointer transition-all group shadow-2xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <ShieldCheck className="w-4 h-4 text-[#8a4dff] shrink-0" />
                      <span className="font-bold text-[#0f172a] group-hover:text-[#501f92] transition-colors">{t.title}</span>
                    </div>

                    <span className="px-2.5 py-1 rounded-lg text-[#501f92] group-hover:bg-[#f5f3ff] font-semibold text-xs transition-colors self-start sm:self-auto shrink-0 inline-flex items-center gap-1">
                      <span>Listo para revisar</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                ))}

                {/* 2.5 Pendientes de Cliente (Insumos, Accesos, Aprobaciones de Gates) */}
                {clientDependencies.map((dep) => (
                  <div
                    key={`client-dep-${dep.id}`}
                    onClick={() => {
                      if (onOpenProject) onOpenProject(dep.projectId);
                      else if (onNavigateToView) onNavigateToView('proyectos');
                    }}
                    className={`p-3 rounded-xl bg-white border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs cursor-pointer transition-all group shadow-2xs ${
                      dep.delayDays > 0
                        ? 'border-[#fecaca] hover:border-[#fca5a5]'
                        : 'border-[#e2e8f0] hover:border-[#64748b] hover:bg-[#f8fafc]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <Hourglass className={`w-4 h-4 shrink-0 mt-0.5 ${dep.delayDays > 0 ? 'text-[#dc2626]' : 'text-[#f59e0b]'}`} />
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-[#0f172a] group-hover:text-[#501f92] transition-colors">{dep.title}</span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#eff6ff] text-[#1d4ed8]">
                            {dep.clientName}
                          </span>
                          {dep.blocking && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-[#fee2e2] text-[#991b1b]">
                              Bloqueante
                            </span>
                          )}
                          {dep.delayDays > 0 ? (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-[#fef2f2] text-[#b91c1c] border border-[#fecaca]">
                              Vencido: +{dep.delayDays} días
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#ecfdf5] text-[#059669]">
                              Esperado: {formatDate(dep.expectedDate)}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#64748b] mt-0.5">
                          {dep.projectName}
                          {dep.phaseName ? ` · para ${dep.phaseName}` : ''}
                          {dep.delayDays > 0
                            ? dep.blocking
                              ? ' · está frenando ese entregable'
                              : ' · vencido'
                            : dep.daysLeft === 0
                              ? ' · se necesita hoy'
                              : ` · faltan ${dep.daysLeft} día${dep.daysLeft === 1 ? '' : 's'} hábil${dep.daysLeft === 1 ? '' : 'es'}${dep.blocking ? ' para que bloquee' : ''}`}
                        </p>
                      </div>
                    </div>

                    <span className="px-2.5 py-1 rounded-lg text-[#334155] group-hover:bg-[#f1f5f9] group-hover:text-[#0f172a] font-semibold text-xs transition-colors shrink-0 self-start sm:self-auto inline-flex items-center gap-1">
                      <span>Gestionar insumo</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                ))}
                {clientDependencies.length > 0 && laterDependenciesCount > 0 && (
                  <p className="text-[11px] text-[#64748b] px-1">
                    + {laterDependenciesCount} insumo{laterDependenciesCount === 1 ? '' : 's'} más adelante (se necesitan en más de {DEP_WINDOW_DAYS} días hábiles). Los ves en Dependencias de cada proyecto.
                  </p>
                )}

                {/* 3. Bloqueos de tareas */}
                {ownBlockedTasks.map((t) => (
                  <div
                    key={`blocked-${t.id}`}
                    onClick={() => onOpenTaskDetail(t.id)}
                    className="p-3 rounded-xl bg-white border border-[#e2e8f0] hover:border-[#fca5a5] hover:bg-[#fef2f2]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs cursor-pointer transition-all group shadow-2xs"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertOctagon className="w-4 h-4 text-[#ef4444] shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold text-[#0f172a] group-hover:text-[#dc2626] transition-colors">{t.title}</span>
                        <span className="text-[11px] text-[#991b1b] block mt-0.5">
                          Tarea bloqueada por dependencias o insumos de cliente
                        </span>
                      </div>
                    </div>

                    <span className="px-2.5 py-1 rounded-lg text-[#dc2626] group-hover:bg-[#fef2f2] font-semibold text-xs transition-colors self-start sm:self-auto shrink-0 inline-flex items-center gap-1">
                      <span>Ver bloqueo</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                ))}

                {/* 3b. Bloqueos de tareas del equipo en mis proyectos (líder, Comercial y Relación con clientes) */}
                {accessLevel !== 'collaborator' && teamBlockedTasks.map((t) => (
                  <div
                    key={`team-blocked-${t.id}`}
                    onClick={() => onOpenTaskDetail(t.id)}
                    className="p-3 rounded-xl bg-white border border-[#e2e8f0] hover:border-[#fca5a5] hover:bg-[#fef2f2]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs cursor-pointer transition-all group shadow-2xs"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertOctagon className="w-4 h-4 text-[#ef4444] shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold text-[#0f172a] group-hover:text-[#dc2626] transition-colors">{t.title}</span>
                        <span className="text-[11px] text-[#991b1b] block mt-0.5">
                          Bloqueada · {t.projectName || t.clientName || 'Proyecto'}
                          {t.assignee?.name ? ` · ${t.assignee.name}` : ''}
                          {t.blockedReason ? ` — ${t.blockedReason}` : ''}
                        </span>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg text-[#dc2626] group-hover:bg-[#fef2f2] font-semibold text-xs transition-colors self-start sm:self-auto shrink-0 inline-flex items-center gap-1">
                      <span>Ver bloqueo</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                ))}

                {/* 4. Desvíos presupuestales activos */}
                {overtimeRisks.map((t) => {
                  const consumedHrs = ((t.consumedSeconds || 0) / 3600).toFixed(1);
                  return (
                    <div
                      key={`overtime-${t.id}`}
                      onClick={() => onOpenTaskDetail(t.id)}
                      className="p-3 rounded-xl bg-white border border-[#e2e8f0] hover:border-[#fdba74] hover:bg-[#fff7ed]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs cursor-pointer transition-all group shadow-2xs"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-wrap">
                        <Flame className="w-4 h-4 text-[#ea580c] shrink-0" />
                        <span className="font-bold text-[#0f172a] group-hover:text-[#ea580c] transition-colors truncate">
                          {t.title}
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-[#fff7ed] text-[#c2410c] font-bold border border-[#fed7aa] text-[10px] inline-flex items-center gap-1 shrink-0">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Desvío {consumedHrs}h / {t.budgetedHours}h cotizadas</span>
                        </span>
                      </div>

                      <span className="px-2.5 py-1 rounded-lg text-[#ea580c] group-hover:bg-[#fff7ed] text-xs font-semibold transition-colors self-start sm:self-auto shrink-0 inline-flex items-center gap-1">
                        <span>Ajustar tarea</span>
                        <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </div>
                  );
                })}

                {/* 4b. No cabe antes de la entrega (agenda, 27 Nov 2026) */}
                {lateTasks.map(({ task: t, missingHours, due, overdue, mine, person }) => (
                  <div
                    key={`late-${t.id}`}
                    onClick={() => onOpenTaskDetail(t.id)}
                    className="p-3 rounded-xl bg-white border border-[#e2e8f0] hover:border-[#fca5a5] hover:bg-[#fef2f2]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs cursor-pointer transition-all group shadow-2xs"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <Clock className="w-4 h-4 text-[#dc2626] shrink-0" />
                      <span className="font-bold text-[#0f172a] group-hover:text-[#dc2626] transition-colors truncate">{t.title}</span>
                      <span className="px-2 py-0.5 rounded-lg bg-[#fef2f2] text-[#b91c1c] font-bold border border-[#fecaca] text-[10px] shrink-0">
                        {overdue
                          ? `Vencida · ${mine ? 'te faltan' : 'faltan'} ${missingHours} h`
                          : `${mine ? 'No te cabe' : `A ${person.split(' ')[0]} no le cabe`} antes del ${formatDate(due)} · faltan ${missingHours} h`}
                      </span>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg text-[#dc2626] group-hover:bg-[#fef2f2] text-xs font-semibold transition-colors self-start sm:self-auto shrink-0 inline-flex items-center gap-1">
                      <span>{mine ? 'Mover fecha o avisar' : 'Reasignar o mover'}</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                ))}

                {/* 5. New business: Brief asignado / Scoping pendiente */}
                {newBusinessActions.map((opp) => {
                  const scopingTask = tasks.find(
                    (t) =>
                      t.id === opp.preventaTimeLogTaskId ||
                      (opp.title && t.title.includes(opp.title) && (t.clientName === 'UHURA Group' || t.board === 'New Business' || t.projectId === 'prj-uhu-3'))
                  );
                  const isTimerRunningOnScoping = activeTimer?.taskId === scopingTask?.id;
                  const isAssignedToCurrentUser =
                    opp.leadUserId === currentUserId ||
                    (Array.isArray(opp.leadUserIds) && opp.leadUserIds.includes(currentUserId)) ||
                    (opp.leadUserName && opp.leadUserName.toLowerCase().includes(currentUserName.toLowerCase()));
                  const assignedLeadDisplay = opp.leadUserName?.split('·')[0]?.trim() || 'Líder Asignado';

                  return (
                    <div
                      key={`nb-${opp.id}`}
                      className="p-3.5 rounded-2xl bg-white border border-[#c084fc] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-2xs"
                    >
                      <div className="flex items-start gap-2.5">
                        <div className="w-7 h-7 rounded-xl bg-[#501f92]/10 text-[#501f92] flex items-center justify-center shrink-0 mt-0.5">
                          <Sparkles className="w-4 h-4 text-[#8a4dff]" />
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-extrabold text-[#0f172a]">
                              {opp.prospectAccountName || opp.clientName || 'Nuevo Prospecto'} · {opp.title}
                            </span>
                            {opp.scopeUpdateNotice && accessLevel !== 'leader' ? (
                              <span className="px-2 py-0.2 rounded-full text-[10px] font-bold bg-[#fef3c7] text-[#92400e]">
                                🔁 Alcance actualizado{opp.scopeUpdateNotice.added.length ? `: + ${opp.scopeUpdateNotice.added.join(', ')}` : ''} · actualiza la cotización
                              </span>
                            ) : (
                              <span className={`px-2 py-0.2 rounded-full text-[10px] font-bold ${opp.scopeChangeRequest ? 'bg-[#fef3c7] text-[#92400e]' : 'bg-[#501f92]/10 text-[#501f92]'}`}>
                                {opp.scopeChangeRequest
                                  ? `🔁 Ajustar alcance: ${opp.scopeChangeRequest.note}`
                                  : accessLevel === 'leader'
                                    ? '🟣 Nuevo brief asignado'
                                    // Comercial / Dirección: qué le falta a su lado del negocio
                                    : opp.status === 'quoted'
                                      ? '📨 Cotizado · enviar la propuesta'
                                      : opp.status === 'internal_review'
                                      ? ((getOperationalQuote(opp)?.commercialVersions?.length || 0) > 0 ? '📨 Lista para enviar la propuesta' : '💰 Alcance listo · por cotizar')
                                      : '⏳ En alcance con el líder'}
                              </span>
                            )}
                            {(() => {
                              const left = scopeTimeLeft(opp, scopeNow);
                              return (
                                <span className={`text-[10px] font-semibold ${SCOPE_TONE_CLASS[left.tone]}`} title={left.title}>
                                  {left.label}
                                </span>
                              );
                            })()}
                          </div>
                          <span className="text-[11px] text-[#64748b] block mt-0.5">
                            {isAssignedToCurrentUser
                              ? 'Comercial te asignó el scoping'
                              : `Asignado a: ${assignedLeadDisplay}`}{' '}
                            • Imputación de horas a: <strong>UHURA Group → New Business</strong>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                        {scopingTask && (
                          <button
                            type="button"
                            onClick={() => onStartTimer(scopingTask)}
                            className={`w-8 h-8 rounded-xl transition-colors cursor-pointer flex items-center justify-center ${
                              isTimerRunningOnScoping
                                ? 'bg-[#ef4444] text-white animate-pulse'
                                : 'bg-[#f1f5f9] hover:bg-[#e2e8f0] text-[#501f92]'
                            }`}
                            title={isTimerRunningOnScoping ? 'Timer de preventa corriendo' : 'Iniciar timer de preventa (horas a UHURA Group · New Business)'}
                            aria-label={isTimerRunningOnScoping ? 'Timer de preventa corriendo' : 'Iniciar timer de preventa'}
                          >
                            <Play className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {(onOpenOpportunity || onNavigateToView) && (
                          <button
                            onClick={() => {
                              if (onOpenOpportunity) {
                                // Comercial va a Cotización si hay algo que cotizar (alcance listo o actualizado)
                                const commercialUpdate = accessLevel !== 'leader' && (Boolean(opp.scopeUpdateNotice) || opp.status === 'internal_review');
                                onOpenOpportunity(opp.id, commercialUpdate ? 'cotizacion' : accessLevel === 'leader' ? 'scoping' : 'resumen');
                              } else onNavigateToView?.('new-business');
                            }}
                            className="px-3.5 py-1.5 rounded-xl bg-[#f5f3ff] text-[#501f92] border border-[#ddd6fe] hover:bg-[#ede9fe] font-semibold text-xs transition-colors cursor-pointer"
                            title="Abrir el negocio"
                          >
                            Abrir →
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* 6. Formalizaciones fiscales */}
                {fiscalPendingActions.slice(0, 2).map((c) => (
                  <div
                    key={`fiscal-${c.id}`}
                    className="p-3 rounded-xl bg-white border border-[#e2e8f0] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-start gap-2.5">
                      <Building2 className="w-4 h-4 text-[#64748b] shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold text-[#0f172a]">{c.name}</span>
                        <span className="text-[11px] text-[#64748b] block mt-0.5">
                          Cliente ganado pendiente de NIT y formalización fiscal para facturación
                        </span>
                      </div>
                    </div>

                    {onNavigateToView && (
                      <button
                        onClick={() => onNavigateToView('clientes')}
                        className="px-3 py-1.5 rounded-xl bg-[#f1f5f9] text-[#0f172a] font-bold hover:bg-[#e2e8f0] transition-colors self-start sm:self-auto cursor-pointer"
                      >
                        Completar datos
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* NIVEL 2: ¿QUÉ TENGO QUE HACER HOY? (PROTAGONISTA) */}
          <div data-tour="midia-hoy" className="bg-white rounded-2xl p-5 sm:p-6 border border-[#e2e8f0] shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#f1f5f9]">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base sm:text-lg font-bold text-[#0f172a] tracking-tight">
                    ¿Qué tengo que hacer hoy?
                  </h2>
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#f1f5f9] text-[#0f172a]">
                    {activeUserTasks.filter((t) => !t.completed).length} pendiente{activeUserTasks.filter((t) => !t.completed).length !== 1 ? 's' : ''}
                  </span>
                </div>
                <p className="text-xs text-[#64748b] mt-0.5">
                  Tus misiones y entregables con fecha comprometida para hoy
                </p>
              </div>

              {/* Indicador sutil de carga/disponibilidad personal */}
              <div className="flex items-center gap-2">
                <span
                  className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${
                    isOverCapacity
                      ? 'bg-[#fef2f2] text-[#dc2626] border-[#fecaca]'
                      : 'bg-[#ecfdf5] text-[#059669] border-[#a7f3d0]'
                  }`}
                >
                  {isOverCapacity
                    ? `⚠️ Carga alta: ${assignedHoursToday.toFixed(1)}h planificadas`
                    : `🟢 Carga saludable: ${assignedHoursToday.toFixed(1)}h / ${plannableToday}h`}
                </span>
              </div>
            </div>

            {/* Caso Executive sin tareas asignadas */}
            {isExecutive && activeUserTasks.length === 0 ? (
              <div className="p-6 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] text-center space-y-2">
                <div className="w-10 h-10 rounded-xl bg-[#ecfdf5] text-[#059669] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-[#0f172a]">
                  No tienes tareas propias para hoy
                </h3>
                <p className="text-xs text-[#64748b] max-w-md mx-auto">
                  Mi Día muestra solo lo tuyo. Para ver la operación de toda la organización, entra a Tareas → Equipo o a Capacidad → Organización.
                </p>
                {onNavigateToView && (
                  <button
                    type="button"
                    onClick={() => onNavigateToView('tareas')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer"
                  >
                    Ver tareas del equipo <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : activeUserTasks.length === 0 ? (
              <div className="space-y-3">
                <div className="p-4 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] text-center space-y-1">
                  <p className="text-xs font-semibold text-[#64748b]">No tienes tareas agendadas para hoy.</p>
                  <p className="text-[11px] text-[#94a3b8]">
                    {upcomingTasks.length > 0 ? 'Puedes adelantar tus próximas tareas, ordenadas por fecha y prioridad.' : 'Puedes registrar horas de soporte libre o revisar el backlog de Proyectos.'}
                  </p>
                </div>
                {upcomingTasks.length > 0 && (
                  <ul className="space-y-1.5" aria-label="Próximas tareas">
                    {upcomingTasks.map((t) => (
                      <li key={t.id}>
                        <button
                          type="button"
                          onClick={() => onOpenTaskDetail(t.id)}
                          className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl border border-[#e2e8f0] bg-white hover:border-[#cbd5e1] text-left text-xs cursor-pointer"
                        >
                          {isUrgentTask(t) && <span className="shrink-0 px-1.5 py-0.5 rounded-lg bg-[#fef2f2] text-[#dc2626] text-[10px] font-bold">Urgente</span>}
                          <span className="flex-1 min-w-0 truncate font-semibold text-[#0f172a]">{t.title}</span>
                          <span className="shrink-0 text-[#64748b]">{taskScheduleDate(t) || t.dueText || 'Sin fecha'}</span>
                          <ChevronRight className="w-4 h-4 text-[#94a3b8] shrink-0" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeUserTasks.map((task) => {
                  const isTimerActiveForThisTask = activeTimer?.taskId === task.id;
                  const consumedHrs = ((task.consumedSeconds || 0) / 3600).toFixed(1);
                  const budgetedHrs = (task.budgetedHours || 2).toFixed(1);
                  const isOverBudget = Number(consumedHrs) > Number(budgetedHrs);

                  return (
                    <div
                      key={task.id}
                      className={`group p-3.5 sm:p-4 rounded-2xl border transition-all ${
                        task.completed
                          ? 'bg-[#f8fafc] border-[#e2e8f0] opacity-60'
                          : isTimerActiveForThisTask
                          ? 'bg-[#fbf9ff] border-2 border-[#8a4dff] shadow-sm'
                          : 'bg-white border-[#e2e8f0] hover:border-[#cbd5e1] hover:shadow-xs'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        {/* Titulo + Metadatos */}
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3
                                onClick={() => onOpenTaskDetail(task.id)}
                                className={`text-xs sm:text-sm font-bold truncate cursor-pointer hover:text-[#501f92] ${
                                  task.completed ? 'line-through text-[#64748b]' : 'text-[#0f172a]'
                                }`}
                              >
                                {task.title}
                              </h3>

                              {isTimerActiveForThisTask && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#f2ecfb] text-[#501f92] border border-[#8a4dff]/30">
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                      activeTimer?.isPaused ? 'bg-[#f59e0b]' : 'bg-[#501f92] animate-pulse'
                                    }`}
                                  />
                                  En curso
                                </span>
                              )}

                              {!task.completed && agendaToday(task) > 0 && (
                                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-[#eff6ff] text-[#1d4ed8] border border-[#bfdbfe]" title="Horas que tu agenda pone hoy para esta tarea (por prioridad y entrega)">
                                  Hoy ~{agendaToday(task)} h
                                </span>
                              )}

                              {task.isRework && (
                                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-[#fee2e2] text-[#991b1b]">
                                  Ajuste R{task.reworkRound || 1}
                                </span>
                              )}

                              {isOverBudget && !task.completed && (
                                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-[#fff7ed] text-[#c2410c] border border-[#fed7aa]">
                                  Desvío {consumedHrs}h/{budgetedHrs}h
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Botones de acción directa: Timer & Detalle */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isTimerActiveForThisTask ? (
                            <>
                              {onPauseResumeTimer && (
                                <button
                                  onClick={onPauseResumeTimer}
                                  className={`p-2 rounded-xl text-white flex items-center justify-center shadow-xs transition-all cursor-pointer ${
                                    activeTimer?.isPaused
                                      ? 'bg-[#10b981] hover:bg-[#059669]'
                                      : 'bg-[#f59e0b] hover:bg-[#d97706]'
                                  }`}
                                  title={activeTimer?.isPaused ? 'Reanudar' : 'Pausar'}
                                  aria-label={activeTimer?.isPaused ? 'Reanudar' : 'Pausar'}
                                >
                                  {activeTimer?.isPaused ? (
                                    <Play className="w-3.5 h-3.5 fill-current" />
                                  ) : (
                                    <Pause className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                              <button
                                onClick={onStopTimer}
                                className="p-2 rounded-xl bg-[#dc2626] hover:bg-[#b91c1c] text-white flex items-center justify-center shadow-xs transition-all cursor-pointer"
                                title="Detener y registrar"
                                aria-label="Detener y registrar"
                              >
                                <Square className="w-3.5 h-3.5 fill-current" />
                              </button>
                            </>
                          ) : !task.completed ? (
                            <button
                              onClick={() => onStartTimer(task)}
                              className="px-3 py-1.5 rounded-xl bg-[#501f92] hover:bg-[#381566] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                              title="Iniciar timer para esta tarea"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span className="hidden sm:inline">Iniciar</span>
                            </button>
                          ) : null}

                          <button
                            onClick={() => onOpenTaskDetail(task.id)}
                            className="p-1.5 rounded-lg text-[#94a3b8] hover:text-[#0f172a] hover:bg-[#f1f5f9] transition-colors cursor-pointer"
                            title="Ver detalles de la tarea"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* En espera: se habilitan cuando terminen otras tareas; llega «Ya puedes empezar» */}
            {waitingTasks.length > 0 && (
              <div className="pt-3 border-t border-[#f1f5f9]">
                <button
                  type="button"
                  onClick={() => setShowWaiting(!showWaiting)}
                  className="w-full flex items-center justify-between text-xs font-semibold text-[#92400e] hover:text-[#0f172a] cursor-pointer"
                  aria-expanded={showWaiting}
                >
                  <span>En espera · {waitingTasks.length} tarea{waitingTasks.length !== 1 ? 's' : ''} que se habilita{waitingTasks.length !== 1 ? 'n' : ''} cuando terminen otras</span>
                  <ChevronRight className={`w-4 h-4 transition-transform ${showWaiting ? 'rotate-90' : ''}`} />
                </button>
                {showWaiting && (
                  <ul className="mt-2 space-y-1.5">
                    {waitingTasks.map((t) => (
                      <li key={t.id}>
                        <button
                          type="button"
                          onClick={() => onOpenTaskDetail(t.id)}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-[#fffbeb] hover:bg-[#fef3c7] text-left text-xs cursor-pointer"
                        >
                          <span className="flex-1 min-w-0 truncate text-[#334155] font-semibold">{t.title}</span>
                          <span className="shrink-0 text-[#92400e] truncate max-w-[55%]">
                            Espera: {pendingPredecessors(t, tasks).map((p) => `${p.title}${p.assignee?.name && p.assignee.name !== '-' ? ` (${p.assignee.name.split(' ')[0]})` : ''}`).join(' · ')}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Siguiendo: tareas donde soy seguidor. Informativas, sin urgencia ni conteo. */}
            {followedTasks.length > 0 && (
              <div className="pt-3 border-t border-[#f1f5f9]">
                <button
                  type="button"
                  onClick={() => setShowFollowed(!showFollowed)}
                  className="w-full flex items-center justify-between text-xs font-semibold text-[#64748b] hover:text-[#0f172a] cursor-pointer"
                  aria-expanded={showFollowed}
                >
                  <span>Siguiendo · {followedTasks.length} tarea{followedTasks.length !== 1 ? 's' : ''} de otras personas para que estés al tanto</span>
                  <ChevronRight className={`w-4 h-4 transition-transform ${showFollowed ? 'rotate-90' : ''}`} />
                </button>
                {showFollowed && (
                  <ul className="mt-2 space-y-1.5">
                    {followedTasks.map((t) => (
                      <li key={t.id}>
                        <button
                          type="button"
                          onClick={() => onOpenTaskDetail(t.id)}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-[#f8fafc] hover:bg-[#f1f5f9] text-left text-xs cursor-pointer"
                        >
                          <span className="flex-1 min-w-0 truncate text-[#334155]">{t.title}</span>
                          <span className="shrink-0 text-[#94a3b8] truncate max-w-[40%]">
                            {t.assignee?.name} · {t.projectName || t.board}
                          </span>
                          {t.status === 'Review' && <span className="shrink-0 text-[10px] font-bold text-[#501f92]">En revisión</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* NIVEL 3: ¿CÓMO VOY? (BALANCE COMPACTO, TIMER, CARGA RÁPIDA Y LOGS DE HOY) */}
          {!isExecutive && (
            <div data-tour="midia-como-voy" className="bg-white rounded-2xl p-5 sm:p-6 border border-[#e2e8f0] shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#f1f5f9]">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-[#0f172a] tracking-tight">
                    ¿Cómo voy?
                  </h2>
                  <p className="text-xs text-[#64748b] mt-0.5">
                    Balance de jornada y registro de tiempo activo
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {onOpenDayClose && (
                    <button
                      type="button"
                      onClick={onOpenDayClose}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                        isDayClosedToday
                          ? 'bg-[#ecfdf5] border border-[#a7f3d0] text-[#047857]'
                          : 'bg-[#501f92] hover:bg-[#381566] text-white shadow-2xs'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{isDayClosedToday ? 'Día cerrado' : 'Cerrar mi día'}</span>
                    </button>
                  )}
                  <button
                    onClick={() => onOpenManualLog()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#cbd5e1] hover:border-[#501f92] text-[#334155] hover:text-[#501f92] text-xs font-semibold shadow-2xs transition-all cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#501f92]" />
                    <span>Cargar horas</span>
                  </button>
                </div>
              </div>

              {/* Barra de progreso de la jornada */}
              <div className="p-4 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#0f172a]">
                    Horas registradas hoy: <span className="font-mono text-sm text-[#501f92]">{formatWorkedTime(loggedHoursToday)}</span> / {formatWorkedTime(logGoalHours)}
                  </span>
                  <span className="text-[#64748b] font-medium text-[11px]">
                    {loggedHoursToday >= logGoalHours
                      ? '✓ Referencia del día cumplida'
                      : `${formatWorkedTime(logGoalHours - loggedHoursToday)} para la referencia del día`}
                  </span>
                </div>

                <div className="w-full h-2.5 bg-[#e2e8f0] rounded-full overflow-hidden">
                  <div
                    style={{ width: `${Math.min(100, (loggedHoursToday / (logGoalHours || 1)) * 100)}%` }}
                    className={`h-full rounded-full transition-all duration-300 ${
                      loggedHoursToday >= logGoalHours ? 'bg-[#10b981]' : 'bg-[#8a4dff]'
                    }`}
                  />
                </div>
                <p
                  className={`text-[11px] font-semibold ${streakDays > 0 ? 'text-[#c2410c]' : 'text-[#64748b]'}`}
                  title="Días hábiles seguidos con al menos el 80 % de tu jornada registrada. Fines de semana, festivos y ausencias no rompen la racha."
                >
                  🔥 {streakDays > 0 ? `Tu racha: ${streakLabel(streakDays)}` : 'Empieza tu racha hoy: carga al menos el 80 % de tu jornada'}
                </p>
              </div>

              {/* Link directo a Capacidad para ver tiempos de hoy y de la semana */}
              {onNavigateToView && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => onNavigateToView('capacidad')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold text-[#501f92] hover:bg-[#f5f3ff] transition-colors cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Ver mis tiempos de hoy</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ==================================================================== */}
        {/* SIDEBAR DERECHO: RADAR DEL EQUIPO (PRÓXIMAS VACACIONES Y CULTURA) */}
        {/* ==================================================================== */}
        <aside className="w-full xl:w-84 shrink-0 space-y-4">
          {/* Próximo festivo (antes en Capacidad): ayuda a planear la semana */}
          {(() => {
            const next = nextColombianHoliday(todayLocalIso());
            if (!next) return null;
            const label = new Date(`${next}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
            return (
              <div className="p-4 rounded-2xl bg-[#eff6ff] border border-[#bfdbfe] text-xs text-[#1e40af] space-y-1">
                <p className="font-bold flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" /> Se viene semana corta</p>
                <p className="text-[11px] text-[#1d4ed8]">El <strong>{label}</strong> es festivo. Planea tus entregas y avisa si algo no alcanza.</p>
              </div>
            );
          })()}
          {/* Tarjeta Principal del Radar de Ausencias */}
          <div className="bg-white rounded-2xl p-5 border border-[#e2e8f0] shadow-xs space-y-4 transition-all">
            {/* Header del Sidebar */}
            <div className="flex items-center justify-between pb-3 border-b border-[#f1f5f9]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#faf5ff] border border-[#ede9fe] flex items-center justify-center text-[#501f92]">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-[#0f172a] uppercase tracking-wider">
                    Radar del Equipo
                  </h3>
                  <span className="text-[11px] text-[#64748b] block">
                    Ausencias y fechas clave
                  </span>
                </div>
              </div>

              {upcomingVacations.length > 0 && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#fffbeb] text-[#b45309] border border-[#fde68a]">
                  {upcomingVacations.length} {upcomingVacations.length === 1 ? 'ausencia próxima' : 'ausencias próximas'}
                </span>
              )}
            </div>

            {/* Personas nuevas que ya hicieron la bienvenida (§42.6) */}
            {newArrivals.map((u) => (
              <button
                key={u.id} type="button" onClick={() => { setSelectedTeamUserId(u.id); setViewingArrival(true); setIsHumanProfileModalOpen(true); }}
                className="w-full p-3 rounded-2xl bg-[#faf5ff] border border-[#ddd6fe] hover:border-[#8a4dff] flex items-center gap-3 text-left cursor-pointer transition-colors"
              >
                <UserAvatar user={u} size="lg" className="shrink-0" />
                <span className="min-w-0">
                  <span className="block text-xs font-bold text-[#0f172a]">Llegó {u.name} 🎉</span>
                  <span className="block text-[11px] text-[#64748b] mt-0.5">Dale la bienvenida y conoce su ficha</span>
                </span>
              </button>
            ))}

            {/* CASO ESPECIAL VACACIONES DE RELACIÓN CON CLIENTES / ALERTAS PRÓXIMAS */}
            {upcomingVacations.length > 0 ? (
              <div className="space-y-3">
                {upcomingVacations.map((vac) => {
                  const isSoon = vac.daysRemaining <= 2; // resalta solo por cercanía, nunca por persona
                  const daysBadgeText = vac.daysRemaining < 0
                    ? 'En curso'
                    : vac.daysRemaining === 0
                    ? 'Inicia hoy'
                    : vac.daysRemaining === 1
                    ? 'Mañana'
                    : vac.daysRemaining === 2
                    ? 'En 2 días'
                    : `En ${vac.daysRemaining} días`;

                  return (
                    <div
                      key={vac.id}
                      className={`p-4 rounded-2xl border transition-all ${
                        isSoon
                          ? 'bg-[#fffbeb] border-[#fde68a]'
                          : 'bg-[#f8fafc] border-[#e2e8f0]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${
                          isSoon
                            ? 'bg-[#fffbeb] text-[#b45309] border border-[#fde68a]'
                            : 'bg-[#0284c7]/10 text-[#0284c7]'
                        }`}>
                          {daysBadgeText}
                        </span>
                        <span className="text-[10px] font-mono text-[#64748b]">
                          {vac.daysDuration} días
                        </span>
                      </div>

                      <div className="flex items-start gap-3">
                        {/* Foto de la persona, como en Equipo & Accesos; sin foto, sus iniciales (§37.1). */}
                        <UserAvatar user={vac.user} name={vac.userName} size="lg" className="shrink-0 shadow-2xs" />
                        <div className="min-w-0 flex-1">
                          <h4 className="text-xs font-bold text-[#0f172a] truncate">
                            {vac.userName}
                          </h4>
                          <p className="text-[11px] text-[#64748b] truncate mt-0.5">
                            {userRoleLabel(vac.user)}
                          </p>
                          <p className="text-[11px] font-medium text-[#334155] mt-1">
                            <strong>{formatDate(vac.startDate)} al {formatDate(vac.endDate)}</strong>
                          </p>
                        </div>
                      </div>

                      {/* Prompt funcional y empático */}
                      <div className="mt-3 text-[11px] text-[#475569] leading-relaxed">
                        <strong className="text-[#0f172a]">Para tener en cuenta:</strong> {vac.daysRemaining < 0 ? `${vac.userName.split(' ')[0]} está ausente ahora. Si compartes tareas o clientes, coordina con su líder hasta que regrese.` : `${vac.userName.split(' ')[0]} estará ausente. Si compartes tareas o clientes, coordina entregas antes de esa fecha.`}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] text-center text-xs text-[#64748b]">
                <p className="font-semibold text-[#0f172a]">Toda la colonia disponible</p>
                <p className="text-[11px] text-[#94a3b8] mt-0.5">
                  Sin ausencias ni vacaciones programadas esta semana.
                </p>
              </div>
            )}

            {/* PRÓXIMOS ANIVERSARIOS EN UHURA (fecha de ingreso) */}
            {upcomingAnniversaries.length > 0 && (
              <div className="pt-2 border-t border-[#f1f5f9] space-y-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#501f92] block">
                  🏅 Aniversarios en Uhura
                </span>
                {upcomingAnniversaries.map((item) => (
                  <div key={item.user.id} className="p-3 rounded-2xl bg-[#faf5ff] border border-[#ede9fe] flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-[#0f172a] truncate">{item.user.name}</p>
                      <p className="text-[10px] text-[#64748b] truncate">{item.dateFormatted} · {item.years} {item.years === 1 ? 'año' : 'años'}</p>
                    </div>
                    <span className="text-[10.5px] font-semibold text-[#501f92] whitespace-nowrap">
                      {item.daysRemaining === 0 ? '¡Hoy!' : item.daysRemaining === 1 ? 'Mañana' : `En ${item.daysRemaining} días`}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* SECCIÓN DE PRÓXIMOS CUMPLEAÑOS */}
            {upcomingBirthdays.length > 0 && (
              <div className="pt-2 border-t border-[#f1f5f9] space-y-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#db2777] block">
                  🎂 Próximos Cumpleaños
                </span>
                {upcomingBirthdays.map((item) => (
                  <div
                    key={item.user.id}
                    className="p-3 rounded-2xl bg-[#fff1f2] border border-[#ffe4e6] flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar user={item.user} size="md" className="shrink-0" />
                      <div className="min-w-0">
                        <p className="font-bold text-[#0f172a] truncate">
                          {item.user.name}
                        </p>
                        <p className="text-[10px] text-[#64748b] truncate">
                          {item.dateFormatted}
                        </p>
                      </div>
                    </div>

                    <span className="text-[10.5px] font-semibold text-[#db2777] whitespace-nowrap">
                      {item.daysRemaining === 0 ? '¡Hoy! 🎉' : item.daysRemaining === 1 ? 'Mañana' : `En ${item.daysRemaining} días`}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* ACCESO DIRECTO A LA COLONIA UHUREÑA */}
            {onNavigateToView && (
              <div className="pt-2 border-t border-[#f1f5f9]">
                <button
                  type="button"
                  onClick={() => onNavigateToView('la-colonia')}
                  className="w-full p-2.5 rounded-2xl bg-[#faf5ff] hover:bg-[#ede9fe] border border-[#ddd6fe] text-[#501f92] text-xs font-bold transition-all flex items-center justify-between cursor-pointer group"
                >
                  <div className="flex items-center gap-2">
                    <span>Conoce La Colonia</span>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </button>
              </div>
            )}
          </div>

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
