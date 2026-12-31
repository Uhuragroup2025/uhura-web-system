import React, { useState, useMemo } from 'react';
import { deliverablesInMonth } from '../schedule/monthPlan';
import { Tooltip } from '../../ui/Tooltip';
import { formatDate, formatDayMonth, formatWorkedTime } from '../../../utils/formatters';
import { CLIENT_STATUS_LABEL, clientWaitText, isWithClient } from '../tasks/clientWait';
import { delayText, inheritedDelay, inheritedDelayText } from '../tasks/taskDelay';
import { planProjectSchedule } from '../schedule/scheduleEngine';
import {
  ProjectSummaryItem,
  TaskItem,
  TaskStatus,
  ProjectDeliverable,
  UserItem,
  ActiveTimerState,
  isInternalProject
} from '../types';
import {
  normalizeTaskStatus,
  getTaskStatusLabel,
  getTaskStatusBadgeClass,
  calculateTaskEstimatedHours,
  getTaskConsumedHours,
  getTaskRiskAnalysis,
  createTaskBuckyEvent,
  reserveHours,
  reserveLeft
} from '../tasks/taskEngine';
import { UserAvatar } from '../UserAvatar';
import {
  Plus,
  Search,
  AlertTriangle,
  Layers,
  BookOpen,
  X,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Trash2,
  Flag,
  SquareKanban,
  List
} from 'lucide-react';
import { initialUsers } from '../mockData';
import { can } from '../auth/permissions';
import { isTaskFinished } from '../tasks/taskDependencies';
import { ProjectDependenciesSection } from './ProjectDependenciesSection';
import { TimerControls } from '../time/TimerControls';
import { taskDeleteBlock } from '../deletePermissions';
import { todayLocalIso } from '../schedule/scheduleEngine';
import { ProjectCatalogImportBar, scopeFromTemplate } from './ProjectScopeImporter';
import type { ProductBacklogTemplate } from '../types';
import { MeetingRow, ProjectMeetings, deliverableMeetingHours, type ProjectMeetingsApi } from '../meetings/ProjectMeetings';
import { canSeeMeeting, meetingDeliverableId, meetingsShownIn, type TeamMeeting } from '../meetings/teamMeetings';

interface ProjectTasksTabProps {
  project: ProjectSummaryItem;
  tasks: TaskItem[];
  allProjects?: ProjectSummaryItem[];
  users?: UserItem[];
  currentUser?: UserItem | null;
  /** Puede guardar y eliminar en este proyecto (líderes: solo si están en él, 21 Dic 2026, §39). */
  canManageProject?: boolean;
  activeTimer?: ActiveTimerState | null;
  onStartTimer?: (task: TaskItem) => void;
  onPauseResumeTimer?: () => void;
  onStopTimer?: () => void;
  onOpenTaskDetail?: (task: TaskItem) => void;
  /** `projectPatch`: cambios del proyecto que van en el MISMO guardado (p. ej. entregables), para que no se pisen. */
  onUpdateTasks?: (tasks: TaskItem[], projectPatch?: Partial<ProjectSummaryItem>) => void;
  onUpdateProject?: (project: ProjectSummaryItem) => void;
  /** Todas las tareas de ECO (de todos los proyectos), para saber si alguien ya tiene el día lleno. */
  allTasks?: TaskItem[];
  /** Un insumo se marcó recibido (para revisar si llegó tarde y corre el cronograma). */
  onDependencyReceived?: (depId: string, updatedProject: ProjectSummaryItem) => void;
  /** Catálogo de servicios para «Importar alcance» (§37.14). */
  templates?: ProductBacklogTemplate[];
  /** «+ Tarea» de un entregable: abre la misma «Nueva tarea» de todo ECO (§69.3). */
  onCreateTask?: (deliverable: ProjectDeliverable) => void;
  /** Reuniones del proyecto (§56.7 y §60.4). */
  meetings?: ProjectMeetingsApi;
}

export const ProjectTasksTab: React.FC<ProjectTasksTabProps> = ({
  onDependencyReceived,
  project,
  tasks = [],
  allProjects = [],
  users = initialUsers,
  currentUser,
  canManageProject = true,
  activeTimer,
  onStartTimer,
  onPauseResumeTimer,
  onStopTimer,
  onOpenTaskDetail,
  onUpdateTasks,
  onUpdateProject,
  allTasks,
  templates = [],
  onCreateTask,
  meetings
}) => {
  // Alcance del proyecto desde aquí (§37.14): lo arma cada líder, ya no «Nuevo proyecto». Sin ventana intermedia.
  const [isCatalogBarOpen, setIsCatalogBarOpen] = useState(false);
  // Modo de visualización: 'deliverables' (por frente), 'kanban' o 'list'
  const [viewMode, setViewMode] = useState<'deliverables' | 'kanban' | 'list'>('deliverables');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterRole, setFilterRole] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterBlockedOnly, setFilterBlockedOnly] = useState(false);

  // Estados de acordeón para entregables (por defecto chips cerrados para no sobrecargar la vista)
  const [expandedDeliverables, setExpandedDeliverables] = useState<Record<string, boolean>>({});

  // Nuevo entregable (frente de trabajo); las tareas se crean desde «+ Tarea» de cada entregable
  const [isDeliverableModalOpen, setIsDeliverableModalOpen] = useState(false);
  const [newDeliverableName, setNewDeliverableName] = useState('');
  const [newDeliverableDescription, setNewDeliverableDescription] = useState('');

  // Modal rápido de bloqueo
  const [blockingTask, setBlockingTask] = useState<TaskItem | null>(null);
  // Ronda 2: la fila de la tarea ya no tiene lápiz (se edita al abrirla); tiene eliminar con confirmación.
  // Solo líderes y administración eliminan; una tarea con horas cargadas no se elimina (se archiva).
  const [taskPendingDelete, setTaskPendingDelete] = useState<TaskItem | null>(null);
  // Comité operativo: líderes, Comercial, Dirección y admin (26 Nov 2026)
  // Eliminar entregables: comité operativo (líderes, Comercial, Dirección) + system_admin. Tareas: además quien la
  // creó, mientras no tenga horas ni esté entregada (`taskDeleteBlock`, 26 Nov 2026).
  // Crear tareas y entregables: solo quien tiene «crear» en Tareas (27 Nov 2026)
  // Líderes: crean, editan y eliminan solo en los proyectos donde son responsables (22 Dic 2026, §39.4)
  const canCreateTasks = !currentUser || (can(currentUser, 'create', 'tareas') && canManageProject);
  const canDeleteTasks = !currentUser || (['leader', 'commercial', 'executive', 'system_admin'].includes(currentUser.accessLevel || '') && canManageProject);
  const [deliverablePendingDelete, setDeliverablePendingDelete] = useState<ProjectDeliverable | null>(null);
  const [replanNotice, setReplanNotice] = useState<string | null>(null);

  /**
   * Al eliminar una tarea o un entregable de un proyecto ya iniciado, el cronograma se vuelve a
   * planear desde la fecha de inicio con lo que queda: los entregables restantes se reparten el
   * tiempo de producción (el espacio liberado queda para avanzar con ellos). Las tareas completadas
   * conservan sus fechas. Fee mensual: no aplica (sus tareas van por mes).
   */
  // Eliminar no reprograma lo demás (30 Nov 2026): antes se recalculaba sin aprobaciones ni insumos y las
  // tareas quedaban antes de un insumo que bloquea o después de la entrega. Para reprogramar: «Ajustar».
  const replanAfterRemoval = (remainingDels: ProjectDeliverable[], remainingTasks: TaskItem[]) => {
    const keepAll = true;
    if (keepAll || project.projectType === 'fee_monthly' || !project.isKickedOff || !project.startDate || remainingDels.length === 0) {
      return { deliverables: remainingDels, tasks: remainingTasks, replanned: false };
    }
    const plan = planProjectSchedule({
      startDate: project.startDate,
      productionWeeks: project.scheduleConfig?.productionWeeks || Math.max(1, Math.round((project.budgetedHours || 20) / 20)),
      config: project.scheduleConfig,
      isFee: false,
      deliverables: remainingDels.map((d) => ({ id: d.id, name: d.name, totalQuotedHours: d.totalQuotedHours })),
      tasks: remainingTasks.map((t) => ({ id: t.id, deliverableId: t.deliverableId, budgetedHours: t.budgetedHours }))
    });
    const byDel = new Map(plan.deliverables.map((d) => [d.id, d]));
    const deliverablesOut = remainingDels.map((d) => {
      const pd = byDel.get(d.id);
      return pd ? { ...d, startDate: pd.startDate, endDate: pd.endDate } : d;
    });
    const tasksOut = remainingTasks.map((t) => {
      const done = t.completed || t.status === 'Done';
      const slot = plan.tasks[t.id];
      if (done || !slot) return t;
      return {
        ...t,
        date: slot.scheduledDate,
        startDate: slot.scheduledDate,
        scheduledDate: slot.scheduledDate,
        dueDate: slot.dueDate,
        targetDate: slot.dueDate,
        dueText: `Deadline: ${formatDate(slot.dueDate)}`
      };
    });
    return { deliverables: deliverablesOut, tasks: tasksOut, replanned: true };
  };

  // Importar un servicio del catálogo directo al proyecto (§37.14): quien importa queda como Project Lead
  const importFromCatalog = (template: ProductBacklogTemplate) => {
    const cycleKey = (project as ProjectSummaryItem & { viewCycleKey?: string; activeCycleKey?: string }).viewCycleKey
      || (project as ProjectSummaryItem & { activeCycleKey?: string }).activeCycleKey || null;
    const res = scopeFromTemplate({ template, project, existingDeliverables: deliverables, users, currentUser, cycleKey });
    onUpdateTasks?.([...tasks, ...res.tasks], { deliverables: [...deliverables, ...res.deliverables] });
    setIsCatalogBarOpen(false);
    setReplanNotice(`«${template.name}» importado: ${res.deliverables.length} entregable${res.deliverables.length === 1 ? '' : 's'} y ${res.tasks.length} tarea${res.tasks.length === 1 ? '' : 's'}. Púlelos como necesites.`);
    setTimeout(() => setReplanNotice(null), 6000);
  };

  const confirmDeleteTask = () => {
    if (!taskPendingDelete) return;
    const remaining = tasks.filter((t) => t.id !== taskPendingDelete.id);
    const res = replanAfterRemoval(deliverables, remaining);
    // Un solo guardado (27 Nov 2026): antes el de las tareas pisaba al del proyecto con una copia vieja
    if (onUpdateTasks) onUpdateTasks(res.tasks, res.replanned ? { deliverables: res.deliverables } : undefined);
    else if (res.replanned) onUpdateProject?.({ ...project, deliverables: res.deliverables });
    setReplanNotice(res.replanned ? `Tarea eliminada. Las fechas de las demás tareas se recalcularon desde el inicio del proyecto (${formatDate(project.startDate)}).` : 'Tarea eliminada.');
    setTimeout(() => setReplanNotice(null), 6000);
    setTaskPendingDelete(null);
  };

  const confirmDeleteDeliverable = () => {
    if (!deliverablePendingDelete) return;
    const delId = deliverablePendingDelete.id;
    const remainingDels = deliverables.filter((d) => d.id !== delId);
    const remainingTasks = tasks.filter((t) => t.deliverableId !== delId);
    const res = replanAfterRemoval(remainingDels, remainingTasks);
    // Un solo guardado (27 Nov 2026): antes el de las tareas devolvía el entregable eliminado
    // La vista del cliente (cronograma) también deja de mostrar ese entregable
    const steps = (project as typeof project & { phaseSteps?: { id: string }[] }).phaseSteps;
    const stepsPatch = steps ? { phaseSteps: steps.filter((st) => st.id !== delId) } : {};
    if (onUpdateTasks) onUpdateTasks(res.tasks, { deliverables: res.deliverables, ...stepsPatch });
    else onUpdateProject?.({ ...project, deliverables: res.deliverables, ...stepsPatch });
    setReplanNotice(
      res.replanned
        ? `Entregable eliminado. El cronograma de los demás entregables y sus tareas se recalculó desde el inicio del proyecto (${formatDate(project.startDate)}).`
        : 'Entregable eliminado.'
    );
    setTimeout(() => setReplanNotice(null), 6000);
    setDeliverablePendingDelete(null);
  };
  const [quickBlockReason, setQuickBlockReason] = useState('');
  /** No facturable: nada de «cotizado» ni «vendido» (§41.3). */
  const internalProject = isInternalProject(project);

  // Entregables del proyecto
  const deliverables = useMemo(() => {
    return project.deliverables || [];
  }, [project.deliverables]);

  // Entregables del proyecto. Sin entregable por defecto (16 Dic 2026, §37.14): antes, un proyecto sin
  // entregables mostraba uno falso «Ejecución General» con horas inventadas. Un proyecto manual nace vacío.
  // Por meses, solo los de ese mes: «Enero 2027» no estorba al ver febrero (§56.6)
  const viewMonth = (project as { viewCycleKey?: string | null }).viewCycleKey;
  const selectableDeliverables = deliverablesInMonth(project, viewMonth, tasks);
  // Cada reunión va dentro de su entregable. Las que no tienen uno en ese mes salen debajo
  const placeOf = (m: TeamMeeting) => meetingDeliverableId(m, selectableDeliverables, deliverables, viewMonth || '');
  const shownMeetings = meetings ? meetingsShownIn(meetings.meetings, project.id, viewMonth, project.contractStartDate).filter((m) => canSeeMeeting(m, currentUser?.id)) : [];
  const looseMeetings = viewMode === 'deliverables' ? shownMeetings.filter((m) => !placeOf(m)) : shownMeetings;
  const everyTask = allTasks && allTasks.length ? allTasks : tasks;

  // Métricas de rollup del proyecto
  const totalEstimatedHours = useMemo(() => {
    return tasks.reduce((sum, t) => sum + calculateTaskEstimatedHours(t), 0);
  }, [tasks]);

  const totalConsumedHours = useMemo(() => {
    return tasks.reduce((sum, t) => sum + getTaskConsumedHours(t), 0);
  }, [tasks]);

  const statusCounts = useMemo(() => {
    const counts = { todo: 0, in_progress: 0, in_review: 0, completed: 0, blocked: 0, rework: 0 };
    tasks.forEach((t) => {
      const canonical = normalizeTaskStatus(t.status);
      counts[canonical]++;
      if (t.isBlocked || t.blockerInfo?.isBlocked) counts.blocked++;
      if (t.isRework) counts.rework++;
    });
    return counts;
  }, [tasks]);

  // Filtrado de tareas
  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      // Búsqueda por texto
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchTitle = task.title.toLowerCase().includes(q);
        const matchRole = (task.budgetedRoleId || task.budgetedRole || '').toLowerCase().includes(q);
        const matchAssignee = task.assignee?.name.toLowerCase().includes(q);
        if (!matchTitle && !matchRole && !matchAssignee) return false;
      }
      // Filtro por rol
      if (filterRole !== 'all') {
        const role = task.budgetedRoleId || task.budgetedRole;
        if (role !== filterRole) return false;
      }
      // Filtro por estado
      if (filterStatus !== 'all') {
        const canonical = normalizeTaskStatus(task.status);
        if (canonical !== filterStatus) return false;
      }
      // Filtro de bloqueadas
      if (filterBlockedOnly) {
        if (!task.isBlocked && !task.blockerInfo?.isBlocked) return false;
      }
      return true;
    });
  }, [tasks, searchTerm, filterRole, filterStatus, filterBlockedOnly]);

  const handleCreateDeliverable = () => {
    const name = newDeliverableName.trim();
    if (!name || !onUpdateProject) return;
    const current = project.deliverables || [];
    const newDel: ProjectDeliverable = {
      id: `del-${project.id}-${Date.now()}`,
      projectId: project.id,
      name,
      description: newDeliverableDescription.trim() || undefined,
      order: current.length + 1,
      monthKey: viewMonth || undefined,
      status: 'pending',
      roleBudgets: [],
      totalQuotedHours: 0,
      totalExecutedHours: 0,
      progressPercentage: 0
    };
    onUpdateProject({ ...project, deliverables: [...current, newDel] });
    setExpandedDeliverables((prev) => ({ ...prev, [newDel.id]: true }));
    setNewDeliverableName('');
    setNewDeliverableDescription('');
    setIsDeliverableModalOpen(false);
  };

  // Cambio de estado directo (respetando si requiresReview)
  const handleQuickStatusChange = (task: TaskItem, newCanonicalStatus: TaskStatus) => {
    // Devolver una tarea entregada o completada siempre pasa por «Devolver»: si no, ese tiempo no se cuenta (§65.1)
    const wasDelivered = ['in_review', 'completed'].includes(normalizeTaskStatus(task.status));
    const isMine = Boolean(currentUser && (task.assignee?.id === currentUser.id || task.assignee?.name === currentUser.name));
    if (wasDelivered && !isMine && ['todo', 'in_progress'].includes(normalizeTaskStatus(newCanonicalStatus))) {
      window.dispatchEvent(new CustomEvent('eco:open-task', { detail: { taskId: task.id, focus: 'devolver' } }));
      return;
    }
    const isCompleted = newCanonicalStatus === 'completed' || newCanonicalStatus === 'Done';
    const nowIso = new Date().toISOString();

    const updatedTask: TaskItem = {
      ...task,
      status: newCanonicalStatus,
      completed: isCompleted,
      completedAt: isCompleted ? nowIso : undefined,
      // Completarla mientras espera al cliente es que él la aprobó; cualquier otro cambio borra la espera (§70)
      clientReview: isCompleted ? task.clientReview : undefined
    };

    const updatedList = tasks.map((t) => (t.id === task.id ? updatedTask : t));
    if (onUpdateTasks) {
      onUpdateTasks(updatedList);
    }
  };

  // Marcar / Desmarcar bloqueo rápido
  const handleConfirmQuickBlock = () => {
    if (!blockingTask) return;
    const nowBlocked = !blockingTask.isBlocked;
    const nowIso = new Date().toISOString();

    const updatedTask: TaskItem = {
      ...blockingTask,
      isBlocked: nowBlocked,
      blockedReason: nowBlocked ? quickBlockReason : null,
      blockedAt: nowBlocked ? nowIso : null,
      blockerInfo: nowBlocked
        ? {
            isBlocked: true,
            reasonText: quickBlockReason,
            blockedAt: nowIso
          }
        : undefined
    };

    const updatedList = tasks.map((t) => (t.id === blockingTask.id ? updatedTask : t));
    if (onUpdateTasks) {
      onUpdateTasks(updatedList);
    }

    createTaskBuckyEvent(nowBlocked ? 'TASK_BLOCKED' : 'TASK_UNBLOCKED', updatedTask);
    setBlockingTask(null);
    setQuickBlockReason('');
  };

  // Helper para eliminar tarea
  const handleDeleteTask = (taskId: string) => {
    const updated = tasks.filter((t) => t.id !== taskId);
    if (onUpdateTasks) {
      onUpdateTasks(updated);
    }
  };

  return (
    <div className="space-y-6">
      {/* Alerta contextual única sólo si existen bloqueos reales */}
      {statusCounts.blocked > 0 && (
        <div className="p-3 rounded-2xl bg-[#fef2f2] border border-[#fecaca] flex items-center justify-between text-xs text-[#dc2626]">
          <div className="flex items-center gap-2 font-bold">
            <AlertTriangle className="w-4 h-4 text-[#dc2626]" />
            <span>{statusCounts.blocked} tarea{statusCounts.blocked !== 1 ? 's' : ''} bloqueada{statusCounts.blocked !== 1 ? 's' : ''} requieren atención</span>
          </div>
          <button
            onClick={() => setFilterBlockedOnly(!filterBlockedOnly)}
            className="font-bold underline text-xs cursor-pointer hover:text-[#b91c1c]"
          >
            {filterBlockedOnly ? 'Ver todas' : 'Filtrar bloqueadas'}
          </button>
        </div>
      )}

      {/* 3. BARRA DE CONTROL, VISTAS Y BÚSQUEDA (16 Dic 2026, más limpia): búsqueda, vistas con íconos,
          «Importar alcance» como ícono y una sola acción principal «+ Entregable». «Bloqueadas» solo aparece
          cuando hay tareas bloqueadas, con su número. Cada ícono dice qué es al pasar el mouse. */}
      <div className="flex flex-wrap items-center gap-2 bg-white p-3 rounded-2xl border border-[#e2e8f0] shadow-2xs">
        <div className="relative flex-1 min-w-[7rem]">
          <Search className="w-4 h-4 text-[#94a3b8] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar tarea, rol o persona…"
            aria-label="Buscar tarea, rol o persona"
            className="w-full h-9 pl-9 pr-3 text-xs rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-[#0f172a] focus:outline-none focus:border-[#501f92] focus:bg-white transition-all"
          />
        </div>

        {statusCounts.blocked > 0 && (
          <button
            type="button"
            onClick={() => setFilterBlockedOnly(!filterBlockedOnly)}
            aria-pressed={filterBlockedOnly}
            aria-label={`Ver solo bloqueadas (${statusCounts.blocked})`}
            title={filterBlockedOnly ? 'Ver todas las tareas' : 'Ver solo las bloqueadas'}
            className={`inline-flex items-center gap-1 h-9 px-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
              filterBlockedOnly ? 'bg-[#fef2f2] text-[#dc2626] border-[#fecaca]' : 'bg-[#f8fafc] text-[#64748b] border-[#e2e8f0] hover:bg-[#f1f5f9]'
            }`}
          >
            <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            <span>{statusCounts.blocked}</span>
          </button>
        )}

        {/* Vistas: solo íconos */}
        <div role="group" aria-label="Vista" className="inline-flex items-center h-9 p-0.5 rounded-xl bg-[#f1f5f9]">
          {([
            ['deliverables', 'Por entregable', Layers],
            ['kanban', 'Kanban', SquareKanban],
            ['list', 'Lista', List]
          ] as const).map(([mode, text, Icon]) => (
            <Tooltip key={mode} content={`Vista ${text.toLowerCase()}`} position="bottom" contextTheme="dark">
              <button
                type="button"
                onClick={() => setViewMode(mode)}
                aria-pressed={viewMode === mode}
                aria-label={`Vista ${text}`}
                className={`inline-flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer transition-all ${
                  viewMode === mode ? 'bg-white text-[#501f92] shadow-2xs' : 'text-[#64748b] hover:text-[#0f172a]'
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
              </button>
            </Tooltip>
          ))}
        </div>

        {canCreateTasks && onUpdateTasks && (deliverables.length > 0 || tasks.length > 0) && (
          <Tooltip content={isCatalogBarOpen ? 'Cerrar importar alcance' : 'Importar alcance'} position="bottom" contextTheme="dark">
          <button
            type="button"
            onClick={() => setIsCatalogBarOpen((v) => !v)}
            aria-expanded={isCatalogBarOpen}
            aria-label="Importar alcance del catálogo"
            className={`inline-flex items-center justify-center w-9 h-9 rounded-xl border cursor-pointer transition-colors ${
              isCatalogBarOpen ? 'bg-[#f5f3ff] border-[#501f92] text-[#501f92]' : 'bg-white border-[#cbd5e1] text-[#501f92] hover:bg-[#faf5ff] hover:border-[#501f92]'
            }`}
          >
            <BookOpen className="w-4 h-4" aria-hidden="true" />
          </button>
          </Tooltip>
        )}
        {canCreateTasks && (
          <button
            type="button"
            onClick={() => setIsDeliverableModalOpen(true)}
            disabled={!onUpdateProject}
            title="Nuevo entregable. Las tareas se crean con «+ Tarea» en cada entregable."
            aria-label="Nuevo entregable"
            className="inline-flex items-center justify-center gap-1.5 h-9 w-9 sm:w-auto sm:px-3.5 rounded-xl bg-[#501f92] hover:bg-[#3d1572] text-white text-xs font-bold whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Entregable</span>
          </button>
        )}
      </div>

      {/* Sin alcance todavía (§37.14): cada líder lo arma aquí, sin ventana intermedia */}
      {deliverables.length === 0 && tasks.length === 0 ? (
        // Mismo inicio que «Alcance» en New Business (16 Dic 2026): «Importar alcance» y «Crear alcance».
        // «Importar alcance» abre el desplegable del catálogo aquí mismo, sin ventana intermedia.
        <div className="p-6 sm:p-8 text-center bg-white rounded-2xl border-2 border-dashed border-[#cbd5e1] space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#501f92]/10 flex items-center justify-center mx-auto text-[#501f92]">
            <Layers className="w-7 h-7" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-extrabold text-[#0f172a]">¿Cómo quieres iniciar el alcance?</h3>
            <p className="text-xs text-[#64748b] max-w-md mx-auto">
              {canCreateTasks && onUpdateTasks
                ? 'Importa un alcance del catálogo de servicios y luego púlelo, o créalo desde cero. Cada líder puede armar sus entregables.'
                : 'Lo arma el líder de cada entregable.'}
            </p>
          </div>
          {canCreateTasks && onUpdateTasks && (
            isCatalogBarOpen ? (
              <ProjectCatalogImportBar templates={templates} onImport={importFromCatalog} onCancel={() => setIsCatalogBarOpen(false)} />
            ) : (
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                {templates.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setIsCatalogBarOpen(true)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold text-[#501f92] bg-[#501f92]/10 hover:bg-[#501f92]/20 border border-[#501f92]/30 rounded-2xl transition-colors cursor-pointer shadow-2xs"
                  >
                    <BookOpen className="w-4 h-4 text-[#501f92]" />
                    <span>Importar alcance</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsDeliverableModalOpen(true)}
                  disabled={!onUpdateProject}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-[#501f92] hover:bg-[#3d1572] rounded-2xl transition-colors cursor-pointer shadow-xs disabled:opacity-50"
                >
                  <Plus className="w-4 h-4 text-[#d4ff4a]" />
                  <span>Crear alcance</span>
                </button>
              </div>
            )
          )}
        </div>
      ) : isCatalogBarOpen && canCreateTasks && onUpdateTasks ? (
        <div className="rounded-2xl border border-[#e9d5ff] bg-[#faf5ff] p-3 space-y-2">
          <p className="text-[11px] text-[#475569]"><strong className="text-[#0f172a]">Importar alcance.</strong> Sus entregables y tareas se agregan a lo que ya hay; no borra nada.</p>
          <ProjectCatalogImportBar compact templates={templates} onImport={importFromCatalog} onCancel={() => setIsCatalogBarOpen(false)} />
        </div>
      ) : null}

      {/* 4. VISTA 1: AGRUPADA POR ENTREGABLE (MODO RECOMENDADO ECO) */}
      {viewMode === 'deliverables' && (
        <div className="space-y-4">
          {selectableDeliverables.map((del) => {
            const delTasks = filteredTasks.filter((t) => t.deliverableId === del.id);
            const delEstimated = delTasks.reduce((sum, t) => sum + calculateTaskEstimatedHours(t), 0);
            const delMeetings = shownMeetings.filter((m) => placeOf(m) === del.id);
            const delConsumed = delTasks.reduce((sum, t) => sum + getTaskConsumedHours(t), 0) + (meetings ? deliverableMeetingHours(meetings, project.id, placeOf, del, viewMonth || undefined) : 0);
            const delQuotedTotal = del.roleBudgets?.reduce((sum, rb) => sum + rb.quotedHours, 0) || 0;
            const completedCount = delTasks.filter((t) => normalizeTaskStatus(t.status) === 'completed').length;
            const progressPercent = delTasks.length > 0 ? Math.round((completedCount / delTasks.length) * 100) : 0;
            // En un proyecto interno llega abierto: las reuniones se buscan aquí
            const isExpanded = expandedDeliverables[del.id] ?? (internalProject && delMeetings.length > 0);

            return (
              <div key={del.id} className="bg-white rounded-2xl border border-[#e2e8f0] shadow-xs overflow-hidden">
                {/* Cabecera del Entregable (Chip / Banner limpio) */}
                <div
                  onClick={() =>
                    setExpandedDeliverables((prev) => ({ ...prev, [del.id]: !isExpanded }))
                  }
                  className="p-4 bg-[#f8fafc] border-b border-[#f1f5f9] flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:bg-[#f1f5f9] transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <button className="text-[#64748b]">
                      {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </button>
                    <div className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-[#501f92]" />
                      <h3 className="font-extrabold text-sm text-[#0f172a]">{del.name}</h3>
                      <span className="text-xs text-[#64748b]">
                        ({delTasks.length} {delTasks.length === 1 ? 'tarea' : 'tareas'}{delMeetings.length > 0 && ` · ${delMeetings.length} ${delMeetings.length === 1 ? 'reunión' : 'reuniones'}`} · {completedCount} {completedCount === 1 ? 'completada' : 'completadas'})
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 text-xs font-mono">
                    <div className="text-[#64748b]">
                      <span>Est: </span>
                      <span className="font-bold text-[#501f92]">{delEstimated.toFixed(1)}h</span>
                      {delQuotedTotal > 0 && (
                        <span> / Cot: {delQuotedTotal.toFixed(1)}h</span>
                      )}
                    </div>
                    <div className="text-[#0f172a]">
                      <span>Real: </span>
                      <span className="font-bold">{delConsumed.toFixed(1)}h</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-16 bg-[#e2e8f0] h-1.5 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#10b981] rounded-full"
                          style={{ width: `${progressPercent}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-bold text-[#15803d]">{progressPercent}%</span>
                    </div>

                    {canDeleteTasks && onUpdateProject && deliverables.some((d) => d.id === del.id) && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeliverablePendingDelete(del);
                        }}
                        className="p-1.5 text-[#94a3b8] hover:text-[#dc2626] hover:bg-[#fef2f2] rounded-lg cursor-pointer"
                        title="Eliminar entregable"
                        aria-label={`Eliminar entregable ${del.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {canCreateTasks && onCreateTask && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedDeliverables((prev) => ({ ...prev, [del.id]: true }));
                        onCreateTask(del);
                      }}
                      className="px-2.5 py-1 text-[11px] font-bold text-[#501f92] hover:bg-[#ede9fe] bg-white border border-[#ddd6fe] rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Tarea</span>
                    </button>
                    )}
                  </div>
                </div>

                {/* Lista de Tareas dentro de este Entregable */}
                {isExpanded && (
                  <div className="divide-y divide-[#f1f5f9]">
                    {meetings && delMeetings.map((m) => (
                      <MeetingRow key={m.id} meeting={m} users={users} tasks={everyTask} hours={meetings.meetingHours(m.id, viewMonth || undefined)} onOpen={() => meetings.onOpen(m.id)} className="p-3.5 px-5 hover:bg-[#fbfcfe]" />
                    ))}
                    {delTasks.map((task) => {
                      const canonicalStatus = normalizeTaskStatus(task.status);
                      const risk = getTaskRiskAnalysis(task);
                      const estHours = calculateTaskEstimatedHours(task);
                      const conHours = getTaskConsumedHours(task);
                      const isRunning = activeTimer?.taskId === task.id;

                      return (
                        <div
                          key={task.id}
                          onClick={() => onOpenTaskDetail?.(task)}
                          className="p-3.5 px-5 hover:bg-[#fbfcfe] transition-colors flex flex-wrap items-center justify-between gap-3 cursor-pointer group"
                        >
                          {/* Col 1: Título, Flags y Rol Presupuestado */}
                          <div className="flex items-start gap-3 min-w-[280px] flex-1">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <button
                                  type="button"
                                  // Sin círculo (§40.2): el nombre abre la tarea y el estado se ve en su columna
                                  onClick={(ev) => { ev.stopPropagation(); onOpenTaskDetail?.(task); }}
                                  className={`text-xs font-bold text-left cursor-pointer ${
                                    canonicalStatus === 'completed'
                                      ? 'line-through text-[#94a3b8]'
                                      : 'text-[#0f172a]'
                                  }`}
                                >
                                  {task.title}
                                </button>

                                {/* Rol Cotizado de Imputación */}
                                <span className="px-2 py-0.5 rounded-lg bg-[#f1f5f9] text-[#475569] text-[10px] font-bold border border-[#e2e8f0]">
                                  {task.budgetedRoleId || task.budgetedRole || 'Rol'}
                                </span>

                                {/* Flag de Bloqueo */}
                                {task.isBlocked && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-[#fef2f2] text-[#dc2626] text-[10px] font-bold border border-[#fecaca]">
                                    <AlertTriangle className="w-3 h-3" />
                                    <span>Bloqueada</span>
                                  </span>
                                )}

                                {/* Flag de Retrabajo */}
                                {task.isRework && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-[#fff7ed] text-[#c2410c] text-[10px] font-bold border border-[#ffedd5]">
                                    <RotateCcw className="w-3 h-3" />
                                    <span>{task.reworkRound ? `Ajuste, ronda ${task.reworkRound}` : 'Ajuste'}</span>
                                  </span>
                                )}
                              </div>

                              {task.blockedReason && (
                                <p className="text-[11px] text-[#dc2626]">
                                  Motivo: {task.blockedReason}
                                </p>
                              )}

                              {/* De quién es el atraso (§64.2): en la que se demoró, y en la siguiente solo lo que le queda */}
                              {(() => {
                                const from = inheritedDelay(task, allTasks?.length ? allTasks : tasks, todayLocalIso());
                                const own = from ? null : delayText(task, todayLocalIso());
                                const name = task.assignee?.name && !/^(-|sin )/i.test(task.assignee.name) ? task.assignee.name.split(' ')[0] : '';
                                if (isWithClient(task)) return <p className="text-xs text-[#075985]">{clientWaitText(task, todayLocalIso(), (iso) => `el ${formatDayMonth(iso)}`)}</p>;
                                return from
                                  ? <p className="text-xs text-[#475569]">{inheritedDelayText(from, name || 'quien la haga')}</p>
                                  : own ? <p className="text-xs text-[#b45309]">{own}</p> : null;
                              })()}
                            </div>
                          </div>

                          {/* Col 2: Colaboradores */}
                          <div className="flex items-center gap-1.5 min-w-[140px]">
                            {task.assigneeAllocations && task.assigneeAllocations.length > 0 ? (
                              <div className="flex items-center -space-x-1.5">
                                {task.assigneeAllocations.map((a, idx) => (
                                  <div
                                    key={idx}
                                    className={`w-6 h-6 rounded-full ${a.userAvatarBg || 'bg-[#501f92]'} text-white border-2 border-white flex items-center justify-center text-[9px] font-bold`}
                                    title={`${a.userName || 'Colaborador'}: ${a.estimatedHours}h estimadas`}
                                  >
                                    {a.userInitials || 'CO'}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <UserAvatar
                                  name={task.assignee?.name}
                                  initials={task.assignee?.initials || 'CO'}
                                  avatarBg={task.assignee?.avatarBg || 'bg-[#501f92]'}
                                  size="xs"
                                  className="w-6 h-6 rounded-full text-[9px]"
                                />
                                <span className="text-[11px] text-[#475569]">{task.assignee?.name}</span>
                              </div>
                            )}
                          </div>

                          {/* Col 3: Horas Estimadas vs. Reales */}
                          <div className="text-right font-mono min-w-[110px]">
                            <div className="text-xs font-bold text-[#0f172a]">
                              {conHours.toFixed(1)}h{' '}
                              <span className="text-[#64748b] font-normal">/ {estHours.toFixed(1)}h</span>
                            </div>
                            <span className="text-[10px] text-[#64748b]">
                              {estHours > 0 ? Math.round((conHours / estHours) * 100) : 0}% ejecutado
                            </span>
                            {reserveHours(task) > 0 && !isTaskFinished(task) && (
                              <span className="block font-sans text-xs text-[#475569]">{formatWorkedTime(reserveLeft(task))} para ajustes</span>
                            )}
                          </div>

                          {/* Col 4: Fecha Objetivo */}
                          <div className="text-xs text-[#64748b] min-w-[90px]">
                            {task.targetDate || task.dueDate ? (
                              <span className="text-[11px] font-medium text-[#334155]">
                                {formatDate(task.targetDate || task.dueDate)}
                              </span>
                            ) : (
                              <span className="text-[10px] text-[#94a3b8]">Ciclo</span>
                            )}
                          </div>

                          {/* Col 5: Timer y Estado */}
                          <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                            {onStartTimer && (
                              // Ronda 3: mismos controles que el detalle de la tarea. Antes la fila no
                              // distinguía «en pausa» y no tenía Detener: parecía que la pausa no funcionaba.
                              <TimerControls
                                size="sm"
                                isRunning={isRunning}
                                isPaused={isRunning && Boolean(activeTimer?.isPaused)}
                                onStart={() => onStartTimer(task)}
                                onPauseResume={onPauseResumeTimer}
                                onStop={onStopTimer}
                              />
                            )}

                            {/* Selector de Estado Canónico */}
                            <select
                              value={canonicalStatus}
                              onChange={(e) => handleQuickStatusChange(task, e.target.value as TaskStatus)}
                              className={`text-[11px] font-bold px-2 py-1 rounded-lg border focus:outline-none cursor-pointer ${getTaskStatusBadgeClass(
                                canonicalStatus
                              )}`}
                            >
                              <option value="todo">Por hacer</option>
                              <option value="in_progress">En proceso</option>
                              <option value="in_review">{isWithClient(task) ? CLIENT_STATUS_LABEL : 'En revisión'}</option>
                              <option value="completed">Completada</option>
                            </select>

                            {/* Botón rápido de Bloqueo */}
                            <button
                              onClick={() => {
                                setBlockingTask(task);
                                setQuickBlockReason(task.blockedReason || '');
                              }}
                              className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                                task.isBlocked
                                  ? 'bg-[#fef2f2] text-[#dc2626] border-[#fecaca]'
                                  : 'text-[#94a3b8] hover:text-[#dc2626] border-transparent hover:border-[#fecaca]'
                              }`}
                              title={task.isBlocked ? 'Ver/editar bloqueo' : 'Marcar tarea como bloqueada'}
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                            </button>

                            {typeof taskDeleteBlock(task, currentUser, [], canManageProject) === 'string' && (
                              <span className="p-1.5 text-[#cbd5e1] cursor-not-allowed" title={taskDeleteBlock(task, currentUser, [], canManageProject) as string} aria-label={taskDeleteBlock(task, currentUser, [], canManageProject) as string}>
                                <Trash2 className="w-3.5 h-3.5" />
                              </span>
                            )}
                            {taskDeleteBlock(task, currentUser, [], canManageProject) === null && (
                              <button
                                onClick={() => setTaskPendingDelete(task)}
                                className="p-1.5 text-[#94a3b8] hover:text-[#dc2626] rounded-lg cursor-pointer"
                                title="Eliminar tarea"
                                aria-label={`Eliminar tarea ${task.title}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {delTasks.length === 0 && delMeetings.length === 0 && (
                      <div className="p-6 text-center text-xs text-[#64748b]">
                        {canCreateTasks ? 'No hay tareas creadas para este entregable. Haz clic en «+ Tarea» para agregar una.' : 'Todavía no hay tareas en este entregable.'}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 4. VISTA 2: KANBAN CANÓNICO (4 COLUMNAS) */}
      {viewMode === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {(['todo', 'in_progress', 'in_review', 'completed'] as const).map((columnKey) => {
            const colTasks = filteredTasks.filter((t) => normalizeTaskStatus(t.status) === columnKey);
            const colHours = colTasks.reduce((sum, t) => sum + calculateTaskEstimatedHours(t), 0);

            return (
              <div key={columnKey} className="bg-[#f8fafc] rounded-2xl p-3.5 border border-[#e2e8f0] space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-[#e2e8f0]">
                  <div className="flex items-center gap-1.5">
                    <span className="font-extrabold text-xs text-[#0f172a]">
                      {getTaskStatusLabel(columnKey)}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-full bg-[#e2e8f0] text-[10px] font-bold text-[#475569]">
                      {colTasks.length}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] font-bold text-[#64748b]">{colHours.toFixed(1)}h</span>
                </div>

                <div className="space-y-2.5">
                  {colTasks.map((task) => {
                    const est = calculateTaskEstimatedHours(task);
                    const con = getTaskConsumedHours(task);
                    return (
                      <div
                        key={task.id}
                        onClick={() => onOpenTaskDetail?.(task)}
                        className="bg-white p-3 rounded-2xl border border-[#e2e8f0] shadow-2xs space-y-2 cursor-pointer hover:border-[#501f92] transition-all"
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="text-xs font-bold text-[#0f172a] line-clamp-2">{task.title}</span>
                          {task.isBlocked && <AlertTriangle className="w-3.5 h-3.5 text-[#dc2626] shrink-0" />}
                        </div>
                        {isWithClient(task) && <p className="text-[11px] font-semibold text-[#075985]">{clientWaitText(task, todayLocalIso(), (iso) => `el ${formatDayMonth(iso)}`)}</p>}

                        <div className="flex items-center justify-between text-[10px] text-[#64748b]">
                          <span className="px-1.5 py-0.5 rounded bg-[#f1f5f9] font-semibold text-[#475569]">
                            {task.budgetedRoleId || task.budgetedRole || 'Rol'}
                          </span>
                          <span className="font-mono font-bold text-[#0f172a]">
                            {con.toFixed(1)}h / {est.toFixed(1)}h
                          </span>
                        </div>

                        <div className="flex items-center justify-between pt-1 border-t border-[#f1f5f9] text-[10px]">
                          <div className="flex items-center gap-1">
                            <UserAvatar
                              name={task.assignee?.name}
                              initials={task.assignee?.initials || 'CO'}
                              avatarBg={task.assignee?.avatarBg || 'bg-[#501f92]'}
                              size="custom"
                              className="w-4 h-4 rounded-full text-[7px]"
                            />
                            <span className="text-[#64748b] truncate max-w-[80px]">{task.assignee?.name}</span>
                          </div>

                          <span className="text-[#94a3b8]">{task.dueDate || task.targetDate ? `${Number(String(task.dueDate || task.targetDate).slice(8, 10))} ${['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'][Number(String(task.dueDate || task.targetDate).slice(5, 7)) - 1] || ''}` : 'Sin fecha'}</span>
                        </div>
                      </div>
                    );
                  })}
                  {colTasks.length === 0 && (
                    <div className="py-6 text-center text-[11px] text-[#94a3b8] italic">Sin tareas</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 5. VISTA 3: LISTA TABULAR PLANA */}
      {viewMode === 'list' && (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] shadow-xs overflow-hidden">
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left text-xs min-w-[760px]">
              <thead>
                <tr className="border-b border-[#f1f5f9] text-[10px] font-bold text-[#64748b] uppercase tracking-wider bg-[#f8fafc]">
                  <th className="py-3 px-5">TAREA</th>
                  <th className="py-3 px-4">ENTREGABLE</th>
                  <th className="py-3 px-4">ROL COTIZADO</th>
                  <th className="py-3 px-4">COLABORADORES</th>
                  <th className="py-3 px-4 text-right">HORAS (REAL / EST)</th>
                  <th className="py-3 px-4 text-center">ESTADO</th>
                  <th className="py-3 px-5 text-right pr-6">ACCIONES</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f1f5f9]">
                {filteredTasks.map((task) => {
                  const canonical = normalizeTaskStatus(task.status);
                  const est = calculateTaskEstimatedHours(task);
                  const con = getTaskConsumedHours(task);
                  return (
                    <tr key={task.id} className="hover:bg-[#fbfcfe] transition-colors cursor-pointer" onClick={() => onOpenTaskDetail?.(task)}>
                      <td className="py-3.5 px-5">
                        <div className="font-bold text-[#0f172a] text-xs flex items-center gap-1.5">
                          {task.title}
                          {task.isBlocked && <AlertTriangle className="w-3.5 h-3.5 text-[#dc2626]" />}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#64748b]">
                        {selectableDeliverables.find((d) => d.id === task.deliverableId)?.name || 'General'}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-[#501f92]">
                        {task.budgetedRoleId || task.budgetedRole}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1">
                          <UserAvatar
                            name={task.assignee?.name}
                            initials={task.assignee?.initials || 'CO'}
                            avatarBg={task.assignee?.avatarBg || 'bg-[#501f92]'}
                            size="custom"
                            className="w-5 h-5 rounded-full text-[8px]"
                          />
                          <span className="text-xs text-[#334155]">{task.assignee?.name}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold">
                        {con.toFixed(1)}h <span className="text-[#64748b] font-normal">/ {est.toFixed(1)}h</span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${getTaskStatusBadgeClass(canonical)}`}>
                          {isWithClient(task) ? CLIENT_STATUS_LABEL : getTaskStatusLabel(canonical)}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right pr-6" onClick={(e) => e.stopPropagation()}>
                        {typeof taskDeleteBlock(task, currentUser, [], canManageProject) === 'string' && (
                          <span className="p-1 text-[#cbd5e1] cursor-not-allowed inline-flex" title={taskDeleteBlock(task, currentUser, [], canManageProject) as string} aria-label={taskDeleteBlock(task, currentUser, [], canManageProject) as string}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </span>
                        )}
                        {taskDeleteBlock(task, currentUser, [], canManageProject) === null && (
                          <button
                            onClick={() => setTaskPendingDelete(task)}
                            className="p-1 hover:bg-[#fef2f2] text-[#94a3b8] hover:text-[#dc2626] rounded cursor-pointer"
                            title="Eliminar tarea"
                            aria-label={`Eliminar tarea ${task.title}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5a. Las reuniones van dentro de su entregable. Aquí, debajo, solo las que no tienen uno en ese mes, o todas en el
          tablero y la lista. Un proyecto interno vacío la muestra para crear la primera (§60.4) */}
      {meetings && (looseMeetings.length > 0 || (internalProject && selectableDeliverables.length === 0)) && (
        <ProjectMeetings
          projectId={project.id}
          rows={looseMeetings}
          api={meetings}
          users={users}
          tasks={everyTask}
          canCreate={canCreateTasks}
          unplaced={viewMode === 'deliverables' && looseMeetings.length > 0 && selectableDeliverables.length > 0}
          canPlace={(m) => canCreateTasks || m.organizerId === currentUser?.id}
          monthKey={viewMonth || undefined}
        />
      )}

      {/* 5b. INSUMOS DEL CLIENTE: después de las tareas, para que no se confundan con ellas.
          Un proyecto interno no tiene cliente que entregue insumos: la sección no aparece (salvo que ya tenga). */}
      {(!isInternalProject(project) || (project.dependencies || []).length > 0) && (
        <ProjectDependenciesSection
          project={project}
          currentUser={currentUser}
          canManageDependencies={!currentUser || (can(currentUser, 'edit', 'proyectos') && canManageProject)}
          allUsers={users}
          onUpdateProject={onUpdateProject}
          onDependencyReceived={onDependencyReceived}
        />
      )}

      {/* 6. MODAL: CREAR O EDITAR TAREA CON VALIDACIÓN DE ROL Y MÚLTIPLES COLABORADORES */}
      {isDeliverableModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4" onClick={(e) => { if (e.target === e.currentTarget) setIsDeliverableModalOpen(false); }}>
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#e2e8f0] space-y-4">
            <div>
              <h3 className="font-extrabold text-base text-[#0f172a]">Nuevo entregable</h3>
              <p className="text-xs text-[#64748b] mt-0.5">Agrupa tareas. Sus horas son las de las tareas que le crees con «+ Tarea».</p>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="font-bold text-[#334155]">Nombre <span className="text-[#ef4444]">*</span></span>
              <input
                autoFocus
                value={newDeliverableName}
                onChange={(e) => setNewDeliverableName(e.target.value)}
                placeholder="Ej: Landing de temporada"
                className="w-full px-3.5 py-2 rounded-xl bg-[#f8fafc] border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#501f92]"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-bold text-[#334155]">Descripción <span className="font-normal text-[#94a3b8]">(opcional · se ve en el Resumen del proyecto)</span></span>
              <textarea
                rows={2}
                value={newDeliverableDescription}
                onChange={(e) => setNewDeliverableDescription(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-[#f8fafc] border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#501f92]"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#f1f5f9]">
              <button onClick={() => setIsDeliverableModalOpen(false)} className="px-4 py-2 text-xs font-bold text-[#64748b] hover:bg-[#f1f5f9] rounded-xl cursor-pointer">Cancelar</button>
              <button
                onClick={handleCreateDeliverable}
                disabled={!newDeliverableName.trim()}
                className="px-4 py-2 text-xs font-bold text-white bg-[#501f92] hover:bg-[#3f1675] disabled:opacity-50 rounded-xl cursor-pointer"
              >
                Crear entregable
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. MODAL RÁPIDO PARA BLOQUEAR / DESBLOQUEAR TAREA */}
      {blockingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-[#e2e8f0] space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-[#f1f5f9] pb-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-[#dc2626]" />
                <h3 className="font-extrabold text-sm text-[#0f172a]">
                  {blockingTask.isBlocked ? 'Resolver Bloqueo de Tarea' : 'Bloquear Tarea'}
                </h3>
              </div>
              <button onClick={() => setBlockingTask(null)} className="p-1 text-[#64748b] hover:bg-[#f1f5f9] rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#64748b]">
              {blockingTask.isBlocked
                ? '¿Deseas desmarcar el bloqueo de esta tarea para reactivar su flujo de trabajo?'
                : 'Indica el motivo por el cual la tarea está detenida (espera de insumos, feedback de cliente o dependencia técnica):'}
            </p>

            {!blockingTask.isBlocked && (
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">Motivo del Bloqueo</label>
                <input
                  type="text"
                  value={quickBlockReason}
                  onChange={(e) => setQuickBlockReason(e.target.value)}
                  placeholder="Ej: El cliente no ha compartido credenciales de la pasarela"
                  className="w-full px-3 py-2 text-xs rounded-xl bg-[#f8fafc] border border-[#cbd5e1] text-[#0f172a] placeholder:text-[#7C8AA0] placeholder:font-normal"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#f1f5f9]">
              <button onClick={() => setBlockingTask(null)} className="px-3.5 py-1.5 text-xs font-bold text-[#64748b]">
                Cancelar
              </button>
              <button
                onClick={handleConfirmQuickBlock}
                className={`px-4 py-1.5 text-xs font-bold text-white rounded-xl ${
                  blockingTask.isBlocked ? 'bg-[#10b981] hover:bg-[#059669]' : 'bg-[#dc2626] hover:bg-[#b91c1c]'
                }`}
              >
                {blockingTask.isBlocked ? 'Desbloquear tarea' : 'Confirmar bloqueo'}
              </button>
            </div>
          </div>
        </div>
      )}
      {replanNotice && (
        <div role="status" className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[1000] px-4 py-2.5 rounded-xl bg-[#0f172a] text-white text-xs font-semibold shadow-xl max-w-lg text-center">
          {replanNotice}
        </div>
      )}
      {deliverablePendingDelete && (() => {
        // Todos los meses, no solo el que se ve: en un fee, un entregable puede servir a varios
        const allDelTasks = everyTask.filter((t) => t.deliverableId === deliverablePendingDelete.id);
        const delTasks = tasks.filter((t) => t.deliverableId === deliverablePendingDelete.id);
        const withHours = allDelTasks.filter((t) => (t.consumedSeconds || 0) > 0);
        const inOtherMonths = allDelTasks.length > delTasks.length;
        const meetingTime = meetings ? deliverableMeetingHours(meetings, project.id, placeOf, deliverablePendingDelete) : 0;
        return (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
            onClick={(e) => e.target === e.currentTarget && setDeliverablePendingDelete(null)}
          >
            <div className="bg-white rounded-2xl max-w-sm w-full border border-[#e2e8f0] shadow-2xl p-5 space-y-3 text-xs">
              <h3 className="font-extrabold text-base text-[#0f172a]">Eliminar entregable</h3>
              {withHours.length > 0 || meetingTime > 0 || inOtherMonths ? (
                <>
                  <p className="text-[#475569]">
                    <strong>{deliverablePendingDelete.name}</strong> {withHours.length > 0
                      ? `tiene ${withHours.length} ${withHours.length === 1 ? 'tarea' : 'tareas'} con horas cargadas, así que no se puede eliminar: se perdería ese tiempo.`
                      : meetingTime > 0
                      ? 'tiene reuniones con tiempo cargado, así que no se puede eliminar: se perdería ese tiempo.'
                      : 'también tiene tareas en otro mes, así que no se puede eliminar. Primero muévelas a otro entregable.'}
                  </p>
                  <div className="flex justify-end">
                    <button type="button" onClick={() => setDeliverablePendingDelete(null)} className="px-4 py-2 rounded-xl border border-[#e2e8f0] bg-white text-[#334155] font-semibold cursor-pointer">Entendido</button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-[#475569]">
                    ¿Eliminar <strong>{deliverablePendingDelete.name}</strong>
                    {delTasks.length > 0 ? <> y sus <strong>{delTasks.length} tarea{delTasks.length === 1 ? '' : 's'}</strong></> : null}? No se puede deshacer.
                  </p>
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setDeliverablePendingDelete(null)} className="px-4 py-2 rounded-xl border border-[#e2e8f0] bg-white text-[#64748b] font-semibold cursor-pointer">Cancelar</button>
                    <button type="button" onClick={confirmDeleteDeliverable} className="px-4 py-2 rounded-xl bg-[#dc2626] hover:bg-[#b91c1c] text-white font-bold cursor-pointer">Eliminar entregable</button>
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}
      {taskPendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={(e) => e.target === e.currentTarget && setTaskPendingDelete(null)}
        >
          <div className="bg-white rounded-2xl max-w-sm w-full border border-[#e2e8f0] shadow-2xl p-5 space-y-3 text-xs">
            <h3 className="font-extrabold text-base text-[#0f172a]">Eliminar tarea</h3>
            {(taskPendingDelete.consumedSeconds || 0) > 0 ? (
              <>
                <p className="text-[#475569]">
                  <strong>{taskPendingDelete.title}</strong> tiene horas cargadas, así que no se puede eliminar: se perdería ese tiempo. Puedes archivarla desde el detalle de la tarea (menú ···).
                </p>
                <div className="flex justify-end">
                  <button type="button" onClick={() => setTaskPendingDelete(null)} className="px-4 py-2 rounded-xl border border-[#e2e8f0] bg-white text-[#334155] font-semibold cursor-pointer">Entendido</button>
                </div>
              </>
            ) : (
              <>
                <p className="text-[#475569]">
                  ¿Eliminar <strong>{taskPendingDelete.title}</strong>? No se puede deshacer.
                </p>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setTaskPendingDelete(null)} className="px-4 py-2 rounded-xl border border-[#e2e8f0] bg-white text-[#64748b] font-semibold cursor-pointer">Cancelar</button>
                  <button type="button" onClick={confirmDeleteTask} className="px-4 py-2 rounded-xl bg-[#dc2626] hover:bg-[#b91c1c] text-white font-bold cursor-pointer">Eliminar tarea</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
