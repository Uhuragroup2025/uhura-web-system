import React, { useEffect, useState, useMemo } from 'react';
import { Tooltip } from '../../ui/Tooltip';
import { evaluateRoleBag, quotedHoursByRole, fmtHours } from '../tasks/roleBag';
import { formatDate } from '../../../utils/formatters';
import { planProjectSchedule, toBusinessDay, businessDaysInRange } from '../schedule/scheduleEngine';
import {
  ProjectSummaryItem,
  TaskItem,
  TaskStatus,
  ProjectDeliverable,
  TaskPriority,
  UserItem,
  TaskAssigneeAllocation,
  ActiveTimerState,
  STANDARD_UHURA_ROLES,
  isInternalProject
} from '../types';
import {
  normalizeTaskStatus,
  getTaskStatusLabel,
  getTaskStatusBadgeClass,
  calculateTaskEstimatedHours,
  getTaskConsumedHours,
  getTaskRiskAnalysis,
  createTaskBuckyEvent
} from '../tasks/taskEngine';
import { UserAvatar } from '../UserAvatar';
import {
  CheckSquare,
  Plus,
  Search,
  Filter,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Play,
  Pause,
  Layers,
  BookOpen,
  Calendar,
  User,
  Users,
  AlertCircle,
  X,
  ChevronDown,
  ChevronRight,
  Shield,
  Eye,
  RotateCcw,
  Sparkles,
  Edit2,
  Trash2,
  ArrowRight,
  Flag,
  FolderKanban,
  Building2,
  Briefcase,
  Crown,
  SquareKanban,
  List,
} from 'lucide-react';
import { initialUsers, initialAbsenceEvents } from '../mockData';
import { CapacityAssignWarning } from '../CapacityAssignWarning';
import { bestPersonForRole } from '../schedule/teamLoadAdvisor';
import { findBestCandidateForRole, matchesQuotedRole, hasAffineRole } from '../newbusiness/teamCandidates';
import { can } from '../auth/permissions';
import { InfoTip } from '../ui/InfoTip';
import { DependsOnPicker } from '../tasks/DependsOnPicker';
import { dependencyIdsOf, isTaskFinished } from '../tasks/taskDependencies';
import { ProjectDependenciesSection } from './ProjectDependenciesSection';
import { TimerControls } from '../time/TimerControls';
import { useSubmitOnce } from '../ui/useSubmitOnce';
import { taskDeleteBlock } from '../deletePermissions';
import { userRoleLabel } from '../userRoleLabel';
import { todayLocalIso } from '../schedule/scheduleEngine';
import { addBusinessDays } from '../health/projectHealthEngine';
import { ProjectCatalogImportBar, scopeFromTemplate } from './ProjectScopeImporter';
import type { ProductBacklogTemplate } from '../types';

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
  templates = []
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

  // Modal para Crear / Editar Tarea
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  // Nuevo entregable (frente de trabajo); las tareas se crean desde «+ Tarea» de cada entregable
  const [isDeliverableModalOpen, setIsDeliverableModalOpen] = useState(false);
  const [newDeliverableName, setNewDeliverableName] = useState('');
  const [newDeliverableDescription, setNewDeliverableDescription] = useState('');
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);

  // Estado del Formulario
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formDeliverableId, setFormDeliverableId] = useState('');
  const [formRoleId, setFormRoleId] = useState('');
  const [formPriority, setFormPriority] = useState<TaskPriority>('Medium');
  const [formTargetDate, setFormTargetDate] = useState('');   // Fecha de entrega (obligatoria)
  // Ronda 2: «Crear tarea» siempre se puede pulsar; si falta algo, se resalta en rojo y se dice qué falta.
  const [taskFormAttempted, setTaskFormAttempted] = useState(false);
  const [formStartDate, setFormStartDate] = useState('');     // Fecha de inicio (obligatoria)
  const [formIsDeadlineStrict, setFormIsDeadlineStrict] = useState(false);
  const [formRequiresReview, setFormRequiresReview] = useState(true);
  // Fee (§37.13): «Todo el mes» se reparte parejo en el ciclo; «Con fecha» va a su fecha límite
  const [formSpread, setFormSpread] = useState(false);
  const isFeeProject = project.projectType === 'fee_monthly';
  // «Todo el mes» (§37.13): la fecha límite sigue al último día hábil del mes de inicio, aunque cambie el inicio
  useEffect(() => {
    if (!isFeeProject || !formSpread || !formStartDate) return;
    const [y, m] = formStartDate.slice(0, 7).split('-').map(Number);
    const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const days = businessDaysInRange(formStartDate, last);
    if (days.length && days[days.length - 1] !== formTargetDate) setFormTargetDate(days[days.length - 1]);
  }, [isFeeProject, formSpread, formStartDate]); // eslint-disable-line react-hooks/exhaustive-deps
  const [formDependsOn, setFormDependsOn] = useState<string[]>([]);
  // ¿La persona la eligió quien crea la tarea? Si sí, cambiar el rol ya no la reemplaza (28 Nov 2026)
  const [formPersonTouched, setFormPersonTouched] = useState(false);
  /** El líder del proyecto como persona real («Paola (Lead PM)» → Paola Monsalve). */
  const projectLeadUser = useMemo(() => {
    const base = (project.leadName || '').replace(/\s*\(.*?\)\s*/g, '').trim().toLowerCase();
    if (!base) return undefined;
    return users.find((u) => u.name.toLowerCase() === base) || users.find((u) => u.name.toLowerCase().startsWith(base));
  }, [project.leadName, users]);
  // Project Lead y Seguidores, como en producción y en «Nueva tarea» de Tareas (§37.9)
  const [formLeadId, setFormLeadId] = useState('');
  const [formFollowerIds, setFormFollowerIds] = useState<string[]>([]);
  const [formIsBlocked, setFormIsBlocked] = useState(false);
  const [formBlockedReason, setFormBlockedReason] = useState('');
  const [formIsRework, setFormIsRework] = useState(false);
  const [formReworkReason, setFormReworkReason] = useState<'client_feedback' | 'internal_qa' | 'brief_change'>('client_feedback');

  // Asignación de colaboradores: Simple vs Multi-colaborador
  const [isMultiAssignee, setIsMultiAssignee] = useState(false);
  const [formSingleUserId, setFormSingleUserId] = useState('');
  const [formSingleHours, setFormSingleHours] = useState(4);
  const [formAllocations, setFormAllocations] = useState<TaskAssigneeAllocation[]>([]);

  // Modal rápido de bloqueo
  const [blockingTask, setBlockingTask] = useState<TaskItem | null>(null);
  // Ronda 2: la fila de la tarea ya no tiene lápiz (se edita al abrirla); tiene eliminar con confirmación.
  // Solo líderes y administración eliminan; una tarea con horas registradas no se elimina (se archiva).
  const [taskPendingDelete, setTaskPendingDelete] = useState<TaskItem | null>(null);
  // Comité operativo: líderes, Comercial, Dirección y admin (26 Nov 2026)
  // Eliminar entregables: comité operativo (líderes, Comercial, Dirección) + system_admin. Tareas: además quien la
  // creó, mientras no tenga horas ni esté entregada (`taskDeleteBlock`, 26 Nov 2026).
  // Crear tareas y entregables: solo quien tiene «crear» en Tareas (27 Nov 2026)
  // Líderes: crean, editan y eliminan solo en los proyectos donde son responsables (22 Dic 2026, §39.4)
  const canCreateTasks = !currentUser || (can(currentUser, 'create', 'tareas') && canManageProject);
  // «Sin revisión» solo lo decide un líder o Dirección (§33.4)
  const canSkipReview = !currentUser || ['leader', 'executive', 'system_admin'].includes(currentUser.accessLevel || '');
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

  // Entregables del proyecto
  const deliverables = useMemo(() => {
    return project.deliverables || [];
  }, [project.deliverables]);

  // Entregables del proyecto. Sin entregable por defecto (16 Dic 2026, §37.14): antes, un proyecto sin
  // entregables mostraba uno falso «Ejecución General» con horas inventadas. Un proyecto manual nace vacío.
  const selectableDeliverables = deliverables;

  // Roles cotizables: SOLO el catálogo oficial de Uhura (STANDARD_UHURA_ROLES).
  // Se muestran primero los que tienen horas cotizadas en el entregable seleccionado.
  // Bolsa por rol del PROYECTO (todos los entregables), no del entregable (15 Dic, §37.10)
  const projectRoleBags = useMemo(() => quotedHoursByRole(deliverables, project.roleBudgets), [deliverables, project.roleBudgets]);
  const availableRolesForDeliverable = useMemo(() => {
    const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
    const quotedFor = (role: string) => projectRoleBags.get(norm(role))?.hours || 0;
    const list = STANDARD_UHURA_ROLES.map((role) => ({ id: role as string, name: role as string, quotedHours: quotedFor(role) }));
    // Compatibilidad: si una tarea existente usa un rol fuera del catálogo, se conserva visible para no perderlo
    if (formRoleId && !list.some((r) => r.id === formRoleId)) {
      list.push({ id: formRoleId, name: `${formRoleId} (fuera del catálogo)`, quotedHours: quotedFor(formRoleId) });
    }
    return list.sort((x, y) => Number(y.quotedHours > 0) - Number(x.quotedHours > 0));
  }, [projectRoleBags, formRoleId]);

  // Horas totales estimadas para el formulario actual
  const currentFormTotalHours = useMemo(() => {
    if (!isMultiAssignee) {
      return Number(formSingleHours) || 0;
    }
    return formAllocations.reduce((sum, a) => sum + (Number(a.estimatedHours) || 0), 0);
  }, [isMultiAssignee, formSingleHours, formAllocations]);

  // Medidor de la bolsa del rol (§37.10): en vivo mientras se escriben las horas. Guía, nunca bloquea.
  const roleBag = useMemo(() => {
    if (!formRoleId) return null;
    return evaluateRoleBag({
      project,
      deliverables,
      tasks,
      role: formRoleId,
      newTaskHours: currentFormTotalHours,
      editingTaskId: editingTask ? editingTask.id : undefined,
      taskDate: formStartDate || formTargetDate || null
    });
  }, [formRoleId, project, deliverables, tasks, currentFormTotalHours, editingTask, formStartDate, formTargetDate]);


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

  // Abrir modal de creación
  const handleOpenCreateModal = (preselectedDelId?: string) => {
    setTaskFormAttempted(false);
    setEditingTask(null);
    setFormTitle('');
    setFormDescription('');
    const defaultDelId = preselectedDelId || selectableDeliverables[0]?.id || '';
    setFormDeliverableId(defaultDelId);

    const del = selectableDeliverables.find((d) => d.id === defaultDelId);
    const quotedOfficial = (del?.roleBudgets || [])
      .map((rb) => rb.roleName || rb.roleId)
      .find((r) => (STANDARD_UHURA_ROLES as readonly string[]).includes(r));
    setFormRoleId(quotedOfficial || STANDARD_UHURA_ROLES[0]);

    setFormPriority('Medium');
    const todayIso = todayLocalIso();
    // Inicio en día hábil: el del proyecto si aún no empieza; si no, hoy o el siguiente hábil
    const defaultStart = toBusinessDay(project.startDate && project.startDate > todayIso ? project.startDate : todayIso);
    setFormStartDate(defaultStart);
    // Entrega por defecto a 5 días, igual que «Nueva tarea» (antes vacía, con un aviso sin sentido)
    // Entrega a 5 días hábiles (sin fines de semana ni festivos)
    setFormTargetDate(addBusinessDays(defaultStart, 5));
    setFormIsDeadlineStrict(false);
    setFormRequiresReview(true);
    setFormSpread(false);
    setFormDependsOn([]);
    // Sin líder del proyecto (proyecto manual, §37.14): viene quien crea la tarea
    setFormLeadId(projectLeadUser?.id || currentUser?.id || '');
    setFormFollowerIds([]);
    setFormIsBlocked(false);
    setFormBlockedReason('');
    setFormIsRework(false);
    setFormReworkReason('client_feedback');

    // Un asignado: la persona del rol con más espacio en esas fechas (antes: siempre la primera de la lista,
    // Ana María, aunque no tuviera el rol)
    setIsMultiAssignee(false);
    const defaultRole = quotedOfficial || STANDARD_UHURA_ROLES[0];
    const suggested = bestPersonForRole({ role: defaultRole, start: defaultStart, due: defaultStart, allTasks: allTasks && allTasks.length ? allTasks : tasks, users, absences: initialAbsenceEvents })
      || findBestCandidateForRole(defaultRole, users);
    const firstUser = suggested?.id || users[0]?.id || 'u-2';
    setFormPersonTouched(false);
    setFormSingleUserId(firstUser);
    setFormSingleHours(4);
    setFormAllocations([
      {
        userId: firstUser,
        estimatedHours: 4
      }
    ]);

    setIsTaskModalOpen(true);
  };

  // Abrir modal de edición
  const handleOpenEditModal = (task: TaskItem) => {
    setFormPersonTouched(true);
    setEditingTask(task);
    setFormTitle(task.title);
    setFormDescription(task.description || '');
    setFormDeliverableId(task.deliverableId || selectableDeliverables[0]?.id || '');
    setFormRoleId(task.budgetedRoleId || task.budgetedRole || STANDARD_UHURA_ROLES[0]);
    setFormStartDate(task.scheduledDate || task.startDate || task.date || '');
    setFormPriority(task.priority || 'Medium');
    setFormTargetDate(task.targetDate || task.dueDate || '');
    setFormIsDeadlineStrict(!!task.isDeadlineStrict);
    setFormRequiresReview(task.requiresReview !== false);
    setFormSpread(Boolean(task.spreadEvenly));
    setFormDependsOn(dependencyIdsOf(task));
    setFormLeadId(users.find((u) => u.name === task.projectLead?.name)?.id || projectLeadUser?.id || '');
    setFormFollowerIds((task.followers || []).map((f) => users.find((u) => u.name === f.name)?.id).filter((id): id is string => Boolean(id)));
    setFormIsBlocked(!!(task.isBlocked || task.blockerInfo?.isBlocked));
    setFormBlockedReason(task.blockedReason || task.blockerInfo?.reasonText || '');
    setFormIsRework(!!task.isRework);
    setFormReworkReason(
      (task.reworkReason as 'client_feedback' | 'internal_qa' | 'brief_change') || 'client_feedback'
    );

    if (task.assigneeAllocations && task.assigneeAllocations.length > 1) {
      setIsMultiAssignee(true);
      setFormAllocations(task.assigneeAllocations);
    } else {
      setIsMultiAssignee(false);
      const singleUserId = task.assigneeAllocations?.[0]?.userId || users.find((u) => u.name === task.assignee?.name)?.id || users[0]?.id;
      const singleHours = calculateTaskEstimatedHours(task);
      setFormSingleUserId(singleUserId);
      setFormSingleHours(singleHours);
      setFormAllocations([
        {
          userId: singleUserId,
          estimatedHours: singleHours
        }
      ]);
    }

    setIsTaskModalOpen(true);
  };

  // Guardar tarea (creación o edición)
  const taskFormMissing = [
    !formTitle.trim() ? 'el título' : '',
    !formDeliverableId ? 'el entregable' : '',
    !formLeadId ? 'el Project Lead' : '',
    !formRoleId ? 'el rol cotizado' : '',
    !formStartDate ? 'la fecha de inicio' : '',
    !formTargetDate ? 'la fecha de entrega' : '',
    formStartDate && formTargetDate && formTargetDate < formStartDate ? 'una fecha de entrega posterior al inicio' : ''
  ].filter(Boolean);
  const missingField = (empty: boolean) => taskFormAttempted && empty;

  const { busy, claim } = useSubmitOnce(); // evita el doble guardado (§34.17)
  // Rol ↔ persona (27 Nov 2026), igual que «Nueva tarea» de Tareas:
  // elegir el rol pone a la persona de ese rol con más espacio; elegir la persona pone su rol.
  const handleRolePick = (roleId: string) => {
    setFormRoleId(roleId);
    // Rol y persona siempre coinciden (28 Nov 2026): elegir el rol pone a alguien de ese rol. Solo se mantiene la
    // persona elegida a mano si tiene ese rol o uno afín (p. ej. Oscar cubre Digital Designer).
    if (isMultiAssignee) return;
    const current = users.find((u) => u.id === formSingleUserId);
    if (formPersonTouched && current && (matchesQuotedRole(current, roleId) || hasAffineRole(current, roleId))) return;
    const best = bestPersonForRole({
      role: roleId, start: formStartDate, due: formTargetDate,
      allTasks: allTasks && allTasks.length ? allTasks : tasks, users, absences: initialAbsenceEvents, excludeTaskId: editingTask?.id
    }) || findBestCandidateForRole(roleId, users);
    if (best) setFormSingleUserId(best.id);
  };
  const handlePersonPick = (userId: string) => {
    setFormSingleUserId(userId);
    setFormPersonTouched(true);
    const u = users.find((x) => x.id === userId);
    if (!u || (formRoleId && matchesQuotedRole(u, formRoleId))) return;
    const inDeliverable = availableRolesForDeliverable.find((r) => matchesQuotedRole(u, r.id));
    if (inDeliverable) { setFormRoleId(inDeliverable.id); return; }
    const own = [u.officialRole, ...(u.officialRoles || []), u.professionalRole, ...(u.professionalRoles || [])]
      .find((r) => r && STANDARD_UHURA_ROLES.some((x) => x.toLowerCase() === r.toLowerCase()));
    if (own) setFormRoleId(STANDARD_UHURA_ROLES.find((x) => x.toLowerCase() === own.toLowerCase()) || own);
  };

  const handleSaveTask = () => {
    setTaskFormAttempted(true);
    if (taskFormMissing.length > 0) return;
    if (!claim()) return; // doble clic: no guardar dos veces

    // Resolver asignaciones y horas estimadas
    let resolvedAllocations: TaskAssigneeAllocation[] = [];
    if (!isMultiAssignee) {
      const u = users.find((item) => item.id === formSingleUserId);
      resolvedAllocations = [
        {
          userId: formSingleUserId,
          userName: u?.name || 'Colaborador',
          userAvatarBg: u?.avatarBg || 'bg-[#501f92]',
          userInitials: u?.initials || 'CO',
          estimatedHours: Number(formSingleHours) || 1
        }
      ];
    } else {
      resolvedAllocations = formAllocations.map((a) => {
        const u = users.find((item) => item.id === a.userId);
        return {
          ...a,
          userName: u?.name || a.userName || 'Colaborador',
          userAvatarBg: u?.avatarBg || a.userAvatarBg || 'bg-[#501f92]',
          userInitials: u?.initials || a.userInitials || 'CO',
          estimatedHours: Number(a.estimatedHours) || 0
        };
      });
    }

    const totalHours = resolvedAllocations.reduce((sum, a) => sum + a.estimatedHours, 0);
    const primaryAssigneeUser = users.find((u) => u.id === resolvedAllocations[0]?.userId) || users[0];

    const isEdit = !!editingTask;
    const nowIso = new Date().toISOString();

    const savedTask: TaskItem = {
      id: isEdit ? editingTask!.id : `tsk-${Date.now()}`,
      title: formTitle.trim(),
      description: formDescription.trim(),
      department: 'Operaciones',
      board: 'General',
      projectId: project.id,
      projectName: project.name,
      clientId: project.clientId,
      clientName: project.clientName,
      deliverableId: formDeliverableId,
      frente: selectableDeliverables.find((d) => d.id === formDeliverableId)?.name,
      budgetedRoleId: formRoleId,
      budgetedRole: formRoleId,
      priority: formPriority,
      status: isEdit ? editingTask!.status : 'To Do',
      completed: isEdit ? editingTask!.completed : false,
      date: isEdit ? editingTask!.date : nowIso.split('T')[0],
      scheduledDate: formStartDate,
      startDate: formStartDate,
      dueDate: formTargetDate,
      targetDate: formTargetDate,
      isDeadlineStrict: formIsDeadlineStrict,
      dueStatus: 'normal',
      dueText: `Deadline: ${formTargetDate}`,
      requiresReview: formRequiresReview,
      spreadEvenly: isFeeProject && formSpread ? true : undefined,
      dependsOnTaskIds: formDependsOn.length ? formDependsOn : undefined,
      dependencyTaskId: formDependsOn[0],
      dependencyTaskTitle: formDependsOn[0] ? tasks.find((t) => t.id === formDependsOn[0])?.title : undefined,
      isBlocked: isEdit ? formIsBlocked : false,
      blockedReason: isEdit && formIsBlocked ? formBlockedReason : null,
      blockedAt: isEdit && formIsBlocked ? (editingTask?.blockedAt || nowIso) : null,
      isRework: isEdit ? formIsRework : false,
      reworkReason: isEdit && formIsRework ? formReworkReason : null,
      budgetedHours: totalHours,
      estimatedHours: totalHours,
      consumedSeconds: isEdit ? editingTask!.consumedSeconds : 0,
      createdByUserId: isEdit ? editingTask!.createdByUserId : currentUser?.id,
      createdByName: isEdit ? editingTask!.createdByName : currentUser?.name,
      createdAt: isEdit ? (editingTask as TaskItem & { createdAt?: string }).createdAt : new Date().toISOString(),
      assigneeAllocations: resolvedAllocations,
      assigneeIds: resolvedAllocations.map((a) => a.userId),
      // Líder del proyecto = quien revisa por defecto, con su nombre real (no el alias «Paola (Lead PM)»)
      // Project Lead elegido en el formulario (viene lleno con el líder del proyecto) y seguidores (§37.9)
      projectLead: (() => {
        const lead = users.find((u) => u.id === formLeadId);
        if (lead) return { name: lead.name, initials: lead.initials, avatarBg: lead.avatarBg, role: userRoleLabel(lead) };
        return isEdit ? editingTask!.projectLead : undefined;
      })(),
      followers: formFollowerIds
        .map((id) => users.find((u) => u.id === id))
        .filter((u): u is NonNullable<typeof u> => Boolean(u))
        .map((u) => ({ name: u.name, initials: u.initials, avatarBg: u.avatarBg, role: 'Seguidor', avatarUrl: u.avatarUrl ?? null })),
      assignee: {
        id: primaryAssigneeUser.id,
        name: primaryAssigneeUser.name,
        initials: primaryAssigneeUser.initials,
        avatarBg: primaryAssigneeUser.avatarBg,
        role: formRoleId
      },
      collaborators: resolvedAllocations.slice(1).map((a) => {
        const u = users.find((item) => item.id === a.userId);
        return {
          name: u?.name || a.userName || 'Colaborador',
          initials: u?.initials || a.userInitials || 'CO',
          avatarBg: u?.avatarBg || a.userAvatarBg || 'bg-[#501f92]',
          role: formRoleId
        };
      })
    };

    let updatedTasksList: TaskItem[] = [];
    if (isEdit) {
      updatedTasksList = tasks.map((t) => (t.id === editingTask!.id ? savedTask : t));
    } else {
      updatedTasksList = [savedTask, ...tasks];
    }

    if (onUpdateTasks) {
      onUpdateTasks(updatedTasksList);
    }

    // Evento para ECO
    createTaskBuckyEvent(isEdit ? 'TASK_STATUS_CHANGED' : 'TASK_CREATED', savedTask);

    setIsTaskModalOpen(false);
    setEditingTask(null);
  };

  // Cambio de estado directo (respetando si requiresReview)
  const handleQuickStatusChange = (task: TaskItem, newCanonicalStatus: TaskStatus) => {
    const isCompleted = newCanonicalStatus === 'completed' || newCanonicalStatus === 'Done';
    const nowIso = new Date().toISOString();

    const updatedTask: TaskItem = {
      ...task,
      status: newCanonicalStatus,
      completed: isCompleted,
      completedAt: isCompleted ? nowIso : undefined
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
            const delConsumed = delTasks.reduce((sum, t) => sum + getTaskConsumedHours(t), 0);
            const delQuotedTotal = del.roleBudgets?.reduce((sum, rb) => sum + rb.quotedHours, 0) || 0;
            const completedCount = delTasks.filter((t) => normalizeTaskStatus(t.status) === 'completed').length;
            const progressPercent = delTasks.length > 0 ? Math.round((completedCount / delTasks.length) * 100) : 0;
            const isExpanded = !!expandedDeliverables[del.id];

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
                        ({delTasks.length} tareas · {completedCount} completadas)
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
                    {canCreateTasks && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenCreateModal(del.id);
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
                            <button
                              onClick={(e) => {
                                // §15.3: el estado solo se mueve con el botón de la tarea (Entregar, Aprobar, Pedir ajustes)
                                e.stopPropagation();
                                onOpenTaskDetail?.(task);
                              }}
                              className={`w-5 h-5 rounded-lg border mt-0.5 flex items-center justify-center transition-colors ${
                                canonicalStatus === 'completed'
                                  ? 'bg-[#10b981] border-[#10b981] text-white'
                                  : 'border-[#cbd5e1] hover:border-[#501f92] text-transparent'
                              }`}
                              title={
                                canonicalStatus === 'completed'
                                  ? 'Terminada · abrir la tarea'
                                  : 'Abrir la tarea para entregarla'
                              }
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>

                            <div className="space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  className={`text-xs font-bold ${
                                    canonicalStatus === 'completed'
                                      ? 'line-through text-[#94a3b8]'
                                      : 'text-[#0f172a]'
                                  }`}
                                >
                                  {task.title}
                                </span>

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
                                    <span>Ajuste Cliente</span>
                                  </span>
                                )}
                              </div>

                              {task.blockedReason && (
                                <p className="text-[11px] text-[#dc2626]">
                                  Motivo: {task.blockedReason}
                                </p>
                              )}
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
                              <option value="in_review">En revisión</option>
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

                    {delTasks.length === 0 && (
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
                          {getTaskStatusLabel(canonical)}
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

      {isTaskModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#090513]/70 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={(e) => { if (e.target === e.currentTarget) setIsTaskModalOpen(false); }}
        >
          {/* Mismo modal que «Nueva tarea» de Tareas (27 Nov 2026): encabezado morado, mismo orden y mismos nombres.
              Aquí el cliente y el proyecto ya vienen dados porque la tarea se crea dentro del proyecto. */}
          <div className="bg-white rounded-2xl shadow-2xl border border-[#e2e8f0] w-full max-w-2xl max-h-[94vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95">
            <div className="p-5 bg-gradient-to-r from-[#140b24] via-[#2a134a] to-[#501f92] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <span className="p-2.5 rounded-xl bg-white text-[#501f92] shadow-sm flex items-center justify-center shrink-0">
                  <CheckSquare className="w-5 h-5 stroke-[2.2]" />
                </span>
                <div>
                  <h3 className="text-base font-extrabold tracking-tight">{editingTask ? 'Editar tarea' : 'Nueva tarea'}</h3>
                  <p className="text-[11px] text-white/75 mt-0.5">
                    Asociada a un proyecto: Cliente → Proyecto → Entregable → Tarea
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsTaskModalOpen(false)}
                className="text-white/60 hover:text-white p-1 rounded-lg transition-colors cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar">
            <div className="space-y-4 text-xs">
              {/* 1. Cliente y proyecto: fijos, porque la tarea se crea dentro del proyecto */}
              <div className="p-4 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] space-y-3">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#501f92] flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#501f92]" />
                  <span>1. Cliente y proyecto asociado</span>
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <p className="font-bold text-[#0f172a] mb-1">Cliente</p>
                    <p className="px-3 py-2 rounded-xl bg-white border border-[#e2e8f0] font-semibold text-[#334155] truncate">{project.clientName || 'UHURA Group'}</p>
                  </div>
                  <div>
                    <p className="font-bold text-[#0f172a] mb-1">Proyecto</p>
                    <p className="px-3 py-2 rounded-xl bg-white border border-[#e2e8f0] font-semibold text-[#334155] truncate">{project.name}</p>
                  </div>
                </div>
              </div>

              {/* Entregable */}
              <div className="p-3.5 rounded-2xl bg-[#f5f3ff]/60 border border-[#e9d5ff] space-y-2">
                <label htmlFor="pt-entregable" className="font-bold text-[#0f172a] text-xs flex items-center gap-1.5">
                  <FolderKanban className="w-3.5 h-3.5 text-[#501f92]" />
                  <span>Elige el entregable *</span>
                </label>
                <select
                  id="pt-entregable"
                  value={formDeliverableId}
                  onChange={(e) => setFormDeliverableId(e.target.value)}
                  className="w-full bg-white border border-[#8a4dff] text-[#501f92] px-3 py-2 rounded-xl text-xs font-bold focus:outline-none focus:ring-1 focus:ring-[#8a4dff] cursor-pointer"
                >
                  {selectableDeliverables.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Título */}
              <div>
                <label htmlFor="pt-titulo" className="block font-bold text-[#0f172a] mb-1">
                  Título de la tarea *
                </label>
                <input
                  id="pt-titulo"
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Ej: Diseñar 6 carruseles de producto para campaña de Navidad"
                  className={`w-full px-3.5 py-2 rounded-xl bg-white border text-[#0f172a] placeholder:text-[#7C8AA0] placeholder:font-normal font-medium focus:outline-none focus:border-[#8a4dff] ${missingField(!formTitle.trim()) ? 'border-[#ef4444] ring-1 ring-[#fecaca]' : 'border-[#cbd5e1]'}`}
                />
              </div>

              {/* Equipo: una tarea, un rol, una persona */}
              <div className="p-3.5 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] space-y-3">
                <span className="block font-bold text-[#0f172a] text-xs">Equipo & Responsabilidades</span>
                {/* Arriba Project Lead y Seguidores; abajo Colaborador y Rol cotizado (§34.14, §37.9) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="pt-lead" className="block font-bold text-[#0f172a] text-[11px] mb-1 flex items-center gap-1.5">
                      <Crown className="w-3.5 h-3.5 text-[#501f92]" />
                      <span>Project Lead *</span>
                      <InfoTip label="Project Lead">Aprueba o devuelve la tarea cuando se entrega. Viene el líder del proyecto; cámbialo si esta tarea la revisa otra persona.</InfoTip>
                    </label>
                    <select
                      id="pt-lead"
                      value={formLeadId}
                      onChange={(e) => setFormLeadId(e.target.value)}
                      className={`w-full px-3 py-2 rounded-xl bg-white border text-[#0f172a] font-semibold cursor-pointer ${missingField(!formLeadId) ? 'border-[#ef4444]' : 'border-[#cbd5e1]'}`}
                    >
                      <option value="">Elige quién revisa…</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} · {userRoleLabel(u)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="pt-seguidores" className="block font-bold text-[#0f172a] text-[11px] mb-1 flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 text-[#6366f1]" />
                      <span>Seguidores <span className="font-normal text-[#64748b]">(opcional)</span></span>
                      <InfoTip label="Seguidores">Quedan enterados de la tarea, sin urgencia: no suman horas, no reciben recordatorios de vencimiento y no la entregan.</InfoTip>
                    </label>
                    <select
                      id="pt-seguidores"
                      value=""
                      onChange={(e) => { const id = e.target.value; if (id) setFormFollowerIds((prev) => (prev.includes(id) ? prev : [...prev, id])); }}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-[#cbd5e1] text-[#0f172a] font-semibold cursor-pointer"
                    >
                      <option value="">{formFollowerIds.length ? '+ Agregar otro seguidor…' : 'Elige quién la sigue…'}</option>
                      {users
                        .filter((u) => !formFollowerIds.includes(u.id) && u.id !== formLeadId && u.id !== formSingleUserId)
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} · {userRoleLabel(u)}
                          </option>
                        ))}
                    </select>
                    {formFollowerIds.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-1.5">
                        {formFollowerIds.map((id) => {
                          const u = users.find((x) => x.id === id);
                          if (!u) return null;
                          return (
                            <span key={id} className="inline-flex items-center gap-1 pl-1 pr-1 py-0.5 rounded-full bg-[#eef2ff] border border-[#c7d2fe] text-[#4338ca] font-semibold text-[11px]">
                              <UserAvatar name={u.name} initials={u.initials} avatarBg={u.avatarBg} avatarUrl={u.avatarUrl} size="custom" className="w-4 h-4 rounded-full text-[8px]" />
                              {u.name.split(' ')[0]}
                              <button
                                type="button"
                                onClick={() => setFormFollowerIds((prev) => prev.filter((x) => x !== id))}
                                className="p-0.5 rounded-full hover:bg-[#e0e7ff] cursor-pointer"
                                aria-label={`Quitar a ${u.name} de seguidores`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-3 border-t border-[#e2e8f0]">
                  {!isMultiAssignee && (
                    <div>
                      <label htmlFor="pt-colaborador" className="block font-bold text-[#0f172a] text-[11px] mb-1 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#10b981]" />
                        <span>Colaborador *</span>
                      </label>
                      <select
                        id="pt-colaborador"
                        value={formSingleUserId}
                        onChange={(e) => handlePersonPick(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white border border-[#cbd5e1] text-[#0f172a] font-semibold cursor-pointer"
                      >
                        {users.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                      {/* Si ya tiene el día lleno en esas fechas: aviso y sugerencia de otra persona del rol */}
                      <CapacityAssignWarning
                        personName={users.find((u) => u.id === formSingleUserId)?.name}
                        role={formRoleId}
                        start={formStartDate}
                        due={formTargetDate}
                        hours={Number(formSingleHours) || 0}
                        priority={formPriority}
                        spread={isFeeProject && formSpread}
                        tasks={allTasks && allTasks.length ? allTasks : tasks}
                        users={users}
                        absences={initialAbsenceEvents}
                        excludeTaskId={editingTask?.id}
                        onPick={(u) => { setFormSingleUserId(u.id); setFormPersonTouched(true); }}
                      />
                    </div>
                  )}
                  <div>
                    <label htmlFor="pt-rol" className="block font-bold text-[#0f172a] text-[11px] mb-1 flex items-center gap-1.5">
                      <Briefcase className="w-3.5 h-3.5 text-[#0284c7]" />
                      <span>Rol cotizado *</span>
                    </label>
                    <select
                      id="pt-rol"
                      value={formRoleId}
                      onChange={(e) => handleRolePick(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-[#cbd5e1] text-[#0f172a] font-semibold cursor-pointer"
                    >
                      {availableRolesForDeliverable.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}{r.quotedHours > 0 ? ` · ${r.quotedHours} h aprobadas${project.projectType === 'fee_monthly' ? ' al mes' : ''}` : ' · sin horas aprobadas'}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Tareas antiguas con varias personas: se muestran para poder corregirlas, pero ya no se crean así */}
                {isMultiAssignee && (
                  <div className="space-y-2 pt-1">
                    <p className="text-[11px] text-[#92400e] bg-[#fffbeb] border border-[#fde68a] rounded-xl px-3 py-2 leading-snug">
                      Esta tarea tiene varias personas. La regla es <strong>una tarea, un rol, una persona</strong>: si la hacen dos roles, sepárala en dos tareas.
                    </p>
                    {formAllocations.map((alloc, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <select
                          value={alloc.userId}
                          onChange={(e) => {
                            const updated = [...formAllocations];
                            updated[idx].userId = e.target.value;
                            setFormAllocations(updated);
                          }}
                          className="flex-1 px-3 py-1.5 rounded-xl bg-white border border-[#cbd5e1] text-[#0f172a]"
                        >
                          {users.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min="0.25"
                          step="0.25"
                          value={alloc.estimatedHours}
                          onChange={(e) => {
                            const updated = [...formAllocations];
                            updated[idx].estimatedHours = Number(e.target.value);
                            setFormAllocations(updated);
                          }}
                          className="w-20 px-2 py-1.5 rounded-xl bg-white border border-[#cbd5e1] font-mono font-bold text-xs"
                        />
                        <span className="text-[11px] text-[#64748b]">h</span>
                        {formAllocations.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setFormAllocations(formAllocations.filter((_, i) => i !== idx))}
                            className="p-1 text-[#94a3b8] hover:text-[#dc2626]"
                            aria-label="Quitar persona"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        const first = formAllocations[0];
                        if (first) { setFormSingleUserId(first.userId); setFormSingleHours(currentFormTotalHours); }
                        setIsMultiAssignee(false);
                      }}
                      className="text-[11px] font-bold text-[#501f92] hover:underline cursor-pointer"
                    >
                      Dejar una sola persona
                    </button>
                  </div>
                )}
              </div>

              {/* Bolsa del rol (§37.10): siempre visible. Verde hay espacio, ámbar llega al 90 %, rojo suave se pasa. Nunca bloquea. */}
              {roleBag && (() => {
                const b = roleBag;
                const scope = b.isMonthly ? `este mes${b.cycleLabel ? ` (${b.cycleLabel})` : ''}` : 'en el proyecto';
                if (b.level === 'no_bag') {
                  return (
                    <p className="px-3 py-2 rounded-2xl border border-[#e2e8f0] bg-[#f8fafc] text-[11px] text-[#64748b]">
                      Este proyecto no tiene horas aprobadas por rol, así que no hay bolsa con qué comparar.
                    </p>
                  );
                }
                const tone = b.level === 'over' || b.level === 'unquoted'
                  ? { box: 'bg-[#fff1f2] border-[#fecdd3]', bar: 'bg-[#f43f5e]', text: 'text-[#9f1239]' }
                  : b.level === 'near'
                  ? { box: 'bg-[#fffbeb] border-[#fde68a]', bar: 'bg-[#f59e0b]', text: 'text-[#92400e]' }
                  : { box: 'bg-[#f0fdf4] border-[#bbf7d0]', bar: 'bg-[#10b981]', text: 'text-[#166534]' };
                const usedPct = b.quotedHours > 0 ? Math.min(100, (b.plannedHours / b.quotedHours) * 100) : 0;
                const taskPct = b.quotedHours > 0 ? Math.max(0, Math.min(100, (b.withTaskHours / b.quotedHours) * 100) - usedPct) : 0;
                return (
                  <div role="status" aria-live="polite" className={`p-3 rounded-2xl border text-xs space-y-1.5 ${tone.box}`}>
                    <p className={`font-semibold ${tone.text}`}>
                      <strong>{b.roleName}</strong>
                      {b.quotedHours > 0
                        ? <> · {fmtHours(b.plannedHours)} de {fmtHours(b.quotedHours)} usadas {scope} · te quedan {fmtHours(Math.max(0, b.quotedHours - b.plannedHours))}</>
                        : <> · sin horas aprobadas {scope}</>}
                    </p>
                    {b.quotedHours > 0 && (
                      <div className="h-2 rounded-full bg-white/80 border border-black/5 overflow-hidden flex" aria-hidden="true">
                        <div className={`${tone.bar} opacity-60`} style={{ width: `${usedPct}%` }} />
                        <div className={tone.bar} style={{ width: `${taskPct}%` }} />
                      </div>
                    )}
                    {b.newTaskHours > 0 && (
                      <p className={`text-[11px] leading-snug ${tone.text}`}>
                        {b.level === 'over'
                          ? <>Esta tarea pasa la bolsa del rol por <strong>{fmtHours(-b.remainingHours)}</strong> ({fmtHours(b.withTaskHours)} de {fmtHours(b.quotedHours)}). Puedes crearla igual.</>
                          : b.level === 'unquoted'
                          ? <>Este rol no tiene horas aprobadas: las {fmtHours(b.newTaskHours)} de esta tarea quedan por fuera de la bolsa. Puedes crearla igual.</>
                          : b.level === 'near'
                          ? <>Con esta tarea: {fmtHours(b.withTaskHours)} de {fmtHours(b.quotedHours)}. {b.remainingHours <= 0.05 ? <>Usa toda la bolsa del rol{scope ? ` ${scope}` : ''}: otra tarea de este rol la pasaría.</> : <>Quedan {fmtHours(b.remainingHours)} para otras tareas de este rol.</>} Es una guía; puedes crearla igual.</>
                          : <>Con esta tarea: {fmtHours(b.withTaskHours)} de {fmtHours(b.quotedHours)}.</>}
                      </p>
                    )}
                  </div>
                );
              })()}

              {/* Fee (§37.13): cómo se trabaja en el mes. Va ANTES de las fechas (16 Dic 2026): «Todo el mes» fija la fecha límite al fin de mes; «Con fecha» la deja elegir */}
              {isFeeProject && (() => {
                const spreadDays = formStartDate && formTargetDate && formTargetDate >= formStartDate ? businessDaysInRange(formStartDate, formTargetDate).length : 0;
                const perDay = spreadDays > 0 ? currentFormTotalHours / spreadDays : 0;
                const toMonthEnd = () => {
                  const base = formStartDate || todayLocalIso();
                  const [y, m] = base.slice(0, 7).split('-').map(Number);
                  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
                  const days = businessDaysInRange(base, last);
                  if (days.length) setFormTargetDate(days[days.length - 1]);
                };
                const opt = (active: boolean) => `flex-1 min-w-[12rem] text-left p-3 rounded-xl border cursor-pointer ${active ? 'border-[#501f92] bg-[#faf5ff] ring-1 ring-[#501f92]/30' : 'border-[#e2e8f0] bg-white hover:border-[#c4b5fd]'}`;
                return (
                  <div className="space-y-2">
                    <span className="block font-bold text-[#0f172a]">
                      ¿Cómo se trabaja en el mes?
                      <InfoTip label="Cómo se trabaja en el mes" hover>
                        «Todo el mes»: actividades del día a día (publicar, gestionar comentarios, pauta). ECO reparte sus horas parejo en los días hábiles hasta la fecha límite. «Con fecha»: algo que se entrega en una fecha (un informe, una campaña). ECO lo ubica en los primeros días con espacio antes de esa fecha.
                      </InfoTip>
                    </span>
                    <div role="radiogroup" aria-label="Cómo se trabaja en el mes" className="flex flex-wrap gap-2">
                      <button type="button" role="radio" aria-checked={formSpread} onClick={() => { setFormSpread(true); toMonthEnd(); }} className={opt(formSpread)}>
                        <span className="block text-xs font-bold text-[#0f172a]">Todo el mes</span>
                        <span className="block text-[11px] text-[#64748b]">Se reparte parejo por día hábil</span>
                      </button>
                      <button type="button" role="radio" aria-checked={!formSpread} onClick={() => { if (formSpread) { setFormSpread(false); setFormTargetDate(addBusinessDays(formStartDate || todayLocalIso(), 5)); } }} className={opt(!formSpread)}>
                        <span className="block text-xs font-bold text-[#0f172a]">Con fecha</span>
                        <span className="block text-[11px] text-[#64748b]">Se entrega en la fecha límite</span>
                      </button>
                    </div>
                    {formSpread && perDay > 0 && (
                      <p className="text-[11px] text-[#475569]">
                        ≈ {(Math.round(perDay * 10) / 10).toLocaleString('es-CO')} h por día durante {spreadDays} días hábiles, hasta fin de mes.
                      </p>
                    )}
                  </div>
                );
              })()}

              {/* Horas, prioridad y fechas: mismo orden que «Nueva tarea» */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="pt-horas" className="block font-bold text-[#0f172a] mb-1">
                    Horas cotizadas *
                  </label>
                  <div className="relative">
                    <Clock className="w-3.5 h-3.5 text-[#64748b] absolute left-3 top-1/2 -translate-y-1/2" />
                    {isMultiAssignee ? (
                      <p className="w-full bg-[#f8fafc] border border-[#e2e8f0] pl-8 pr-3 py-2 rounded-xl text-xs font-mono font-bold text-[#0f172a]">
                        {currentFormTotalHours.toFixed(1)} (suma de las personas)
                      </p>
                    ) : (
                      <input
                        id="pt-horas"
                        type="number"
                        min="0.25"
                        max="80"
                        step="0.25"
                        value={formSingleHours}
                        onChange={(e) => {
                          // Sin ceros a la izquierda («020» → «20», 16 Dic 2026)
                          if (/^0\d/.test(e.target.value)) e.target.value = String(Number(e.target.value));
                          setFormSingleHours(Number(e.target.value));
                        }}
                        className="w-full bg-[#f8fafc] border border-[#cbd5e1] pl-8 pr-3 py-2 rounded-xl text-xs font-mono font-bold text-[#0f172a] focus:outline-none focus:border-[#8a4dff]"
                      />
                    )}
                  </div>
                </div>
                <div>
                  <label htmlFor="pt-prioridad" className="block font-bold text-[#0f172a] mb-1">Prioridad *</label>
                  <select
                    id="pt-prioridad"
                    value={formPriority}
                    onChange={(e) => setFormPriority(e.target.value as TaskPriority)}
                    className="w-full bg-[#f8fafc] border border-[#cbd5e1] px-3 py-2 rounded-xl text-xs font-semibold text-[#0f172a] focus:outline-none focus:border-[#8a4dff] cursor-pointer"
                  >
                    <option value="Low">Baja</option>
                    <option value="Medium">Media</option>
                    <option value="High">Alta</option>
                    <option value="urgent">Urgente</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="pt-inicio" className="block font-bold text-[#0f172a] mb-1">
                    Inicio *
                  </label>
                  <div className="relative">
                    <Calendar className="w-3.5 h-3.5 text-[#64748b] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="pt-inicio"
                      type="date"
                      value={formStartDate}
                      onChange={(e) => setFormStartDate(e.target.value)}
                      className={`w-full bg-[#f8fafc] border pl-8 pr-3 py-2 rounded-xl text-xs font-bold text-[#0f172a] focus:outline-none focus:border-[#8a4dff] ${missingField(!formStartDate) ? 'border-[#ef4444] ring-1 ring-[#fecaca]' : 'border-[#cbd5e1]'}`}
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="pt-fecha-limite" className="block font-bold text-[#0f172a] mb-1">
                    Fecha límite *{isFeeProject && formSpread && <span className="font-normal text-[#64748b]"> · fin de mes</span>}
                  </label>
                  <div className="relative">
                    <Calendar className="w-3.5 h-3.5 text-[#64748b] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="pt-fecha-limite"
                      type="date"
                      value={formTargetDate}
                      min={formStartDate || undefined}
                      readOnly={isFeeProject && formSpread}
                      title={isFeeProject && formSpread ? '«Todo el mes» termina el último día hábil del mes. Para elegir otra fecha, usa «Con fecha».' : undefined}
                      onChange={(e) => setFormTargetDate(e.target.value)}
                      className={`w-full border pl-8 pr-3 py-2 rounded-xl text-xs font-bold focus:outline-none focus:border-[#8a4dff] ${isFeeProject && formSpread ? 'bg-[#f1f5f9] text-[#64748b] cursor-not-allowed' : 'bg-[#f8fafc] text-[#0f172a]'} ${
                        missingField(!formTargetDate) || (formTargetDate && formStartDate && formTargetDate < formStartDate) ? 'border-[#ef4444] ring-1 ring-[#fecaca]' : 'border-[#cbd5e1]'
                      }`}
                    />
                  </div>
                </div>
              </div>


              {/* «Se habilita cuando termine…» (27 Nov 2026) */}
              <DependsOnPicker
                options={tasks.filter((t) => !isTaskFinished(t) && t.id !== editingTask?.id)}
                value={formDependsOn}
                onChange={setFormDependsOn}
                emphasize={project.projectType === 'fee_monthly'}
                idPrefix="pt-dependencia"
              />

              {/* Revisión: regla 5 de la capacitación */}
              <div className="flex items-center gap-2 p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
                <input
                  type="checkbox"
                  id="reqReview"
                  checked={formRequiresReview}
                  disabled={!canSkipReview}
                  onChange={(e) => setFormRequiresReview(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#501f92] cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                  title={canSkipReview ? undefined : 'Solo un líder o Dirección decide qué tareas van sin revisión'}
                />
                <label htmlFor="reqReview" className="font-bold text-[#0f172a] cursor-pointer">Requiere validación</label>
                <InfoTip label="Requiere validación" hover>
                  Marcada: quien hace la tarea la entrega con «Entregar» y el líder la aprueba o pide ajustes. Sin marcar: quien la hace la cierra con «Terminar», sin revisión. Solo el líder decide qué tareas van sin revisión.
                </InfoTip>
              </div>

              {/* Decisión 5: Flag de Bloqueo y Retrabajo (solo al editar; una tarea nueva no nace bloqueada ni como retrabajo) */}
              {editingTask && (
              <div className="space-y-2 pt-1 border-t border-[#f1f5f9]">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-[#334155]">
                    <input
                      type="checkbox"
                      checked={formIsBlocked}
                      onChange={(e) => setFormIsBlocked(e.target.checked)}
                      className="w-4 h-4 text-[#dc2626] rounded accent-[#dc2626]"
                    />
                    <span>Tarea Bloqueada (Flag)</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer font-bold text-[#334155]">
                    <input
                      type="checkbox"
                      checked={formIsRework}
                      onChange={(e) => setFormIsRework(e.target.checked)}
                      className="w-4 h-4 text-[#c2410c] rounded accent-[#c2410c]"
                    />
                    <span>Ajuste / Retrabajo de Cliente</span>
                  </label>
                </div>

                {formIsBlocked && (
                  <input
                    type="text"
                    value={formBlockedReason}
                    onChange={(e) => setFormBlockedReason(e.target.value)}
                    placeholder="Motivo del bloqueo (Ej: esperando insumos o accesos del cliente)"
                    className="w-full px-3.5 py-1.5 rounded-xl bg-[#fff5f5] border border-[#fecaca] text-[#dc2626]"
                  />
                )}
              </div>
              )}
            </div>

            {taskFormAttempted && taskFormMissing.length > 0 && (
              <p role="alert" className="text-[11px] font-semibold text-[#dc2626] text-right">
                Falta {taskFormMissing.length > 1 ? `${taskFormMissing.slice(0, -1).join(', ')} y ${taskFormMissing[taskFormMissing.length - 1]}` : taskFormMissing[0]}.
              </p>
            )}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#f1f5f9]">
              <button
                type="button"
                onClick={() => setIsTaskModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#64748b] hover:bg-[#f1f5f9] transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveTask}
                disabled={busy}
                aria-busy={busy}
                className="px-5 py-2 rounded-xl bg-[#501f92] hover:bg-[#381566] disabled:opacity-60 disabled:cursor-wait text-white text-xs font-bold shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
              >
                {!editingTask && <Plus className="w-3.5 h-3.5" />}
                <span>{busy ? 'Guardando…' : editingTask ? 'Guardar cambios' : 'Crear tarea'}</span>
              </button>
            </div>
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
        const delTasks = tasks.filter((t) => t.deliverableId === deliverablePendingDelete.id);
        const withHours = delTasks.filter((t) => (t.consumedSeconds || 0) > 0);
        return (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
            onClick={(e) => e.target === e.currentTarget && setDeliverablePendingDelete(null)}
          >
            <div className="bg-white rounded-2xl max-w-sm w-full border border-[#e2e8f0] shadow-2xl p-5 space-y-3 text-xs">
              <h3 className="font-extrabold text-base text-[#0f172a]">Eliminar entregable</h3>
              {withHours.length > 0 ? (
                <>
                  <p className="text-[#475569]">
                    <strong>{deliverablePendingDelete.name}</strong> tiene {withHours.length} tarea{withHours.length === 1 ? '' : 's'} con horas registradas, así que no se puede eliminar: se perdería el registro de tiempo.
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
                  {project.isKickedOff && project.startDate && project.projectType !== 'fee_monthly' && (
                    <p className="text-[#64748b]">Las fechas de los demás entregables y sus tareas se recalcularán desde el inicio del proyecto.</p>
                  )}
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
                  <strong>{taskPendingDelete.title}</strong> tiene horas registradas, así que no se puede eliminar: se perdería el registro de tiempo. Puedes archivarla desde el detalle de la tarea (menú ···).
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
                {project.isKickedOff && project.startDate && project.projectType !== 'fee_monthly' && (
                  <p className="text-[#64748b]">Las fechas de las demás tareas se recalcularán desde el inicio del proyecto.</p>
                )}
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
