import { addBusinessDays } from './health/projectHealthEngine';
import { dependencyIdsOf, dependencyOptions, isTaskFinished, pendingPredecessors, predecessorsOf } from './tasks/taskDependencies';
import { DependsOnPicker } from './tasks/DependsOnPicker';
import { isClientRound, nextClientRound, reworkLabel, reworkMessage, reworkTotals, reworkWorkedHours } from './tasks/rework';
import { ClientWaitForm } from './tasks/ClientWaitForm';
import { clientWaitText, isWithClient } from './tasks/clientWait';
import { ReturnTaskForm, type ReturnTaskData } from './tasks/ReturnTaskForm';
import { makePersonMatcher, taskReviewers } from './auth/taskVisibility';
import { coverFrom, reviewerGap } from './tasks/reviewerCover';
import { BlockerControl } from './BlockerControl';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { callName, formatDate, formatDayMonth, formatNearDate, formatWorkedTime } from '../../utils/formatters';
import { TimerControls } from './time/TimerControls';
import { EmojiPopover } from './ui/EmojiPopover';
import {
  X,
  Play,
  Pause,
  Square,
  Clock,
  CheckCircle2,
  Calendar,
  Link2,
  Hourglass,
  Send,
  Plus,
  Building2,
  Edit2,
  Check,
  ExternalLink,
  Sparkles,
  Paperclip,
  Smile,
  AtSign,
  UploadCloud,
  FileText,
  Copy,
  CopyPlus,
  Archive,
  Trash2,
  MoreHorizontal,
  FolderKanban,
  Flag,
  CheckSquare,
  Bot,
  Users,
  User,
  Star,
  ChevronDown,
  MessageSquare,
  RefreshCw,
  AlertTriangle,
  Briefcase,
  Crown,
  Eye,
  Hash,
  Download,
  Image as ImageIcon,
  ThumbsUp,
  Heart,
  Rocket,
  Flame,
  CornerDownRight,
  MessageCircle,
  MoreVertical,
  RotateCcw,
  ShieldCheck,
  ArrowRight,
  AlertCircle,
  Layers,
  Info
} from 'lucide-react';
import {
  TaskItem,
  ActiveTimerState,
  TaskDeliverable,
  TaskStatus,
  TaskPriority,
  ProjectPhase,
  TaskBlockerInfo,
  TaskRework,
  ProjectDeliverable,
  TaskCommentAttachment,
  TaskCommentReaction, TaskApproval,
  STANDARD_UHURA_ROLES,
  TaskActivityLogEntry,
  TaskActivityType,
  TaskAssigneeAllocation,
  TeamAbsenceEvent,
  UserItem
} from './types';
import { DropdownMenu, DropdownOption } from '../ui/DropdownMenu';
import { initialUsers, initialAbsenceEvents } from './mockData';
import { CapacityAssignWarning } from './CapacityAssignWarning';
import { canExecuteTask, roleFit, makeUserResolver } from './projects/teamFromTasks';

const resolveUserId = makeUserResolver(initialUsers);
import { checkAssigneeAvailability, isOnVacationOn } from './copilot/teamLifeEngine';
import { UserAvatar } from './UserAvatar';
import { userRoleLabel } from './userRoleLabel';
import { todayLocalIso } from './schedule/scheduleEngine';
import { can, isInTask } from './auth/permissions';
import { getTaskStatusLabel, makeHours, reserveHours, reserveLeft } from './tasks/taskEngine';
import { AdjustmentReserveField, reserveProblem } from './tasks/AdjustmentReserveField';
import { delayText, inheritedDelay, inheritedDelayText } from './tasks/taskDelay';
import { approvedFirstTime } from './tasks/taskWin';
import { PraiseStrip } from './tasks/PraiseStrip';
import { pendingHours } from './schedule/dayBlocks';

export interface TeamMemberProfile {
  name: string;
  initials: string;
  avatarBg: string;
  role: string;
  avatarUrl?: string | null;
}

const STATUS_CANON: Record<string, TaskStatus> = { todo: 'To Do', in_progress: 'In Progress', in_review: 'Review', completed: 'Done' };

/** Solo si no llegan usuarios (pruebas aisladas). En la app se usan los usuarios reales (`users`). */
const FALLBACK_MEMBERS_POOL: TeamMemberProfile[] = [
  { name: 'Diego Cadavid', initials: 'DC', avatarBg: 'bg-[#dc2626]', role: 'Creative Strategy Lead' },
  { name: 'Esmeralda Duque Ramírez', initials: 'ED', avatarBg: 'bg-[#8b5cf6]', role: 'Content Creator' },
  { name: 'Nayeliz Brunal', initials: 'NB', avatarBg: 'bg-[#14b8a6]', role: 'Digital Content Specialist' },
  { name: 'Laura Isabel Gómez', initials: 'LG', avatarBg: 'bg-[#0284c7]', role: 'Digital Designer' },
  { name: 'Catalina Tejada', initials: 'CT', avatarBg: 'bg-[#7c3aed]', role: 'Directora Comercial' },
  { name: 'Juan Sebastian', initials: 'JS', avatarBg: 'bg-[#10b981]', role: 'Trafficker Media' },
  { name: 'Paola Monsalve', initials: 'PM', avatarBg: 'bg-[#501f92]', role: 'Product Lead' },
  { name: 'Ana Giraldo', initials: 'AG', avatarBg: 'bg-[#501f92]', role: 'CEO' },
  { name: 'Oscar Cerpa', initials: 'OC', avatarBg: 'bg-[#f59e0b]', role: 'Front-End Dev' },
  { name: 'Sara Rivera', initials: 'SR', avatarBg: 'bg-[#ec4899]', role: 'Community Manager' },
  { name: 'Simón Vélez', initials: 'SV', avatarBg: 'bg-[#10b981]', role: 'Trafficker Media / DigiOps Specialist' },
  { name: 'Camilo Velez', initials: 'CV', avatarBg: 'bg-[#059669]', role: 'Growth Manager' },
  { name: 'Juan Camilo Torres', initials: 'JT', avatarBg: 'bg-[#6366f1]', role: 'Creative Designer' },
  { name: 'Diego Alejandro Flores Vargas', initials: 'DF', avatarBg: 'bg-[#06b6d4]', role: 'Creative Designer' },
  { name: 'Sara Mar L', initials: 'SM', avatarBg: 'bg-[#f43f5e]', role: 'Creative Designer' },
  { name: 'Laura Viviana Salazar Perez', initials: 'LS', avatarBg: 'bg-[#64748b]', role: 'Administrativa' }
];

const DEFAULT_CRITERIA = [
  { id: 'c-1', text: 'Diseño responsive y optimización de assets', completed: true },
  { id: 'c-2', text: 'Revisión de ortografía, copies y alineación a marca', completed: true },
  { id: 'c-3', text: 'Validación de links y exportación final en alta resolución', completed: false }
];

export const QUICK_EMOJIS = ['👍', '❤️', '🚀', '👀', '🎉', '🔥'];

export interface FormattedLink {
  type: 'drive' | 'figma' | 'github' | 'loom' | 'generic';
  title: string;
  url: string;
}

const approvalText = (first: boolean, byClient = false) => `✅ ${byClient ? 'El cliente aprobó' : 'Aprobó'} la tarea${first ? ' a la primera' : ''}.`;

export interface ChatMessage {
  id: string;
  authorName: string;
  authorRoleLabel?: string;
  authorInitials: string;
  authorAvatarBg?: string;
  timestamp: string;
  content: string;
  isInitialRequirement?: boolean;
  isSystem?: boolean;
  links?: FormattedLink[];
  attachedFile?: { name: string; size: string };
  attachments?: TaskCommentAttachment[];
  reactions?: TaskCommentReaction[];
  isEdited?: boolean;
  editedAt?: string;
  approval?: TaskApproval;
}

export type TaskPlacementPatch = Partial<Pick<TaskItem, 'deliverableId' | 'frente' | 'phase' | 'fase' | 'dependsOnTaskIds' | 'dependencyTaskId' | 'dependencyTaskTitle'>>;

interface TaskDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  task: TaskItem | null;
  currentUser?: UserItem;
  tasksList?: TaskItem[];
  onSelectTask?: (task: TaskItem) => void;
  activeTimer: ActiveTimerState | null;
  onStartTimer: (task: TaskItem) => void;
  onPauseResumeTimer?: () => void;
  onStopTimer?: () => void;
  onUpdateTitle?: (taskId: string, newTitle: string) => void;
  onAddRework?: (
    taskId: string,
    rework: Omit<TaskRework, 'id' | 'taskId' | 'date'>
  ) => void;
  /** Tarea de un proyecto interno: no hay cliente que pida cambios (§65.1). */
  isInternalTask?: boolean;
  /** Tarea de un fee mensual: los ajustes del cliente salen de la bolsa del mes, sin rondas (§65.1). */
  isFeeTask?: boolean;
  includedReworkRounds?: number;
  /** `reserve`: horas de esas que se apartan para ajustes (§64.1). */
  onUpdateBudgetHours?: (taskId: string, newHours: number, reserve?: number) => void;
  onUpdateTaskStatus?: (taskId: string, newStatus: TaskStatus) => void;
  onUpdateTaskPriority?: (taskId: string, newPriority: TaskPriority) => void;
  onUpdateDates?: (taskId: string, startDate: string, dueDate: string, dueText?: string) => void;
  onUpdateTeam?: (
    taskId: string,
    assignee: TaskItem['assignee'],
    collaborators: TaskItem['collaborators'],
    reviewer?: TaskItem['reviewer'],
    requestedBy?: string,
    budgetedRole?: string,
    requiresValidation?: boolean,
    projectLead?: TaskItem['projectLead'],
    followers?: TaskItem['followers'],
    assigneeAllocations?: TaskAssigneeAllocation[]
  ) => void;
  onUpdateCriteria?: (
    taskId: string,
    criteria: { id: string; text: string; completed: boolean }[]
  ) => void;
  onAddDeliverable?: (
    taskId: string,
    del: Omit<TaskDeliverable, 'id' | 'taskId' | 'submittedAt'>
  ) => void;
  onAddComment?: (taskId: string, commentText: string) => void;
  onUpdateComments?: (taskId: string, comments: any[]) => void;
  onRecalibrateDates?: (
    taskId: string,
    daysToAdd: number,
    reason: string,
    responsibleParty: string
  ) => void;
  onUpdateBlockerInfo?: (taskId: string, blockerInfo: TaskBlockerInfo | undefined) => void;
  /** Usuarios activos (para elegir revisores). */
  users?: UserItem[];
  /** Revisores de la tarea (término único «Revisor», §33.4). */
  onUpdateReviewers?: (taskId: string, reviewers: NonNullable<TaskItem['reviewer']>[]) => void;
  /** Abre la tarea directo en una sección (p. ej. desde Mi Día). */
  focusSection?: 'entregables' | 'devolver' | null;
  /** Después de entregar (Mi Día cierra la tarea y muestra la que sigue, §47.1). */
  onDelivered?: (taskId: string) => void;
  /** Pregunta corta de ECO, debajo del encabezado (§47.3). */
  notice?: React.ReactNode;
  /** Revisión (§33.4): «Sin revisión» y revisores elegidos a mano. */
  onUpdateReviewSettings?: (taskId: string, patch: { requiresReview?: boolean; reviewersManual?: boolean; reviewCover?: TaskItem['reviewCover'] }) => void;
  /** Deja quién aprobó y marca la entrega. */
  onApprove?: (taskId: string, by: string) => void;
  /** «Enviar al cliente» (§70) o cambiar el día en que debe responder. */
  onSendToClient?: (taskId: string, expectedDate: string) => void;
  /** Quien aprobó agregó un mensaje: llega en el mismo aviso de la aprobación (§66.2). */
  onPraise?: (taskId: string, commentId: string, text: string) => void;
  /** Ausencias del equipo (para avisar si el revisor no está). */
  absenceEvents?: TeamAbsenceEvent[];
  onUpdatePhase?: (taskId: string, phase: ProjectPhase) => void;
  /** Entregables del proyecto, para pasar la tarea de uno a otro (§55.3). */
  deliverables?: ProjectDeliverable[];
  /** Entregable o tareas de las que depende. */
  onUpdatePlacement?: (taskId: string, patch: TaskPlacementPatch) => void;
  onDeleteTask?: (taskId: string) => void;
  /** Si es quien la creó pero ya tiene horas o está entregada: el motivo (la opción se ve deshabilitada). */
  deleteBlockedReason?: string | null;
  onArchiveTask?: (taskId: string) => void;
  /** Duplica la tarea y reparte las horas cotizadas a la mitad (trabajo en paralelo). */
  onDuplicateTask?: (taskId: string) => void;
  onNavigateToClient?: (clientName: string) => void;
  /** Sin esta función la persona no ve el proyecto completo: el nombre sale como texto (§39.4). */
  onNavigateToProject?: (projectName: string) => void;
  /** Puede editar el proyecto de esta tarea. */
  canManageTaskProject?: boolean;
  onOpenManualLog?: (taskId: string) => void;
  onMoveTask?: (
    taskId: string,
    targetProject: string,
    targetClient?: string,
    targetStatus?: TaskStatus
  ) => void;
}

export const TaskDetailModal: React.FC<TaskDetailModalProps> = ({
  isOpen,
  onClose,
  task: rawTask,
  currentUser,
  tasksList = [],
  activeTimer,
  onStartTimer,
  onPauseResumeTimer,
  onStopTimer,
  onUpdateTitle,
  onAddRework,
  deliverables = [],
  onUpdatePlacement,
  onUpdateBudgetHours,
  onUpdateTaskStatus,
  onUpdateTaskPriority,
  onUpdateDates,
  onUpdateTeam,
  onUpdateCriteria,
  onAddDeliverable,
  onAddComment,
  onUpdateComments,
  onSelectTask,
  onDeleteTask,
  deleteBlockedReason,
  onArchiveTask,
  onDuplicateTask,
  onNavigateToClient,
  onNavigateToProject,
  canManageTaskProject = false,
  onOpenManualLog,
  onUpdateBlockerInfo,
  users = [],
  onUpdateReviewers,
  focusSection = null,
  onDelivered,
  notice,
  onUpdateReviewSettings,
  onApprove,
  onSendToClient,
  onPraise,
  isInternalTask,
  includedReworkRounds,
  isFeeTask = false,
  absenceEvents = initialAbsenceEvents
}) => {
  // Estados canónicos (`todo`, `in_progress`, `in_review`, `completed`) que usan la conversión de New Business
  // y los ciclos del fee: la tarea trabaja con los de §5 (QA 22 Nov 2026: sin esto, una tarea recién
  // convertida no mostraba «Iniciar tarea», «Entregar» ni «Aprobar»).
  // Memorizada: un objeto nuevo en cada render dispararía los efectos que dependen de `task` sin fin
  const task: TaskItem | null = useMemo(() => (rawTask ? (STATUS_CANON[String(rawTask.status)] ? { ...rawTask, status: STATUS_CANON[String(rawTask.status)] } : rawTask) : null), [rawTask]);
  // Personas: los usuarios activos reales (nombres y roles correctos); el listado fijo solo es respaldo
  const TEAM_MEMBERS_POOL: TeamMemberProfile[] = useMemo(
    () => (users.length
      ? users.filter((u) => u.status !== 'Inactive').map((u) => ({ name: u.name, initials: u.initials, avatarBg: u.avatarBg?.startsWith('bg-') ? u.avatarBg : 'bg-[#501f92]', role: userRoleLabel(u), avatarUrl: (u as UserItem & { avatarUrl?: string | null }).avatarUrl }))
      : FALLBACK_MEMBERS_POOL),
    [users]
  );
  const meName = currentUser?.name || 'Equipo';
  const meInitials = currentUser?.initials || meName.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  // Tabs: 'mensajes' | 'entregables' | 'actividad' | 'info' (info used on mobile)
  const [activeTab, setActiveTab] = useState<'mensajes' | 'entregables' | 'actividad' | 'info'>('mensajes');
  // Revisión (§33.4): por defecto sí; «Sin revisión» solo lo ponen el líder del proyecto o Dirección
  const [requiresReviewState, setRequiresReviewState] = useState<boolean>(task?.requiresReview !== false);
  // Entrega (§33.3): «¿Qué hiciste?» obligatorio; «Es un paso de otra tarea» opcional
  const [stepOfTaskId, setStepOfTaskId] = useState<string>('');
  const [isStepOf, setIsStepOf] = useState(false);
  const [changesOpen, setChangesOpen] = useState(false);
  const [clientFormOpen, setClientFormOpen] = useState(false);
  /** Recién aprobada: a quién se le puede decir algo, y en qué comentario queda (§66.2). */
  const [praising, setPraising] = useState<{ taskId: string; commentId: string; first: boolean; names: string[]; byClient?: boolean } | null>(null);
  useEffect(() => {
    if (isOpen && focusSection === 'entregables') setActiveTab('entregables');
  }, [isOpen, focusSection, task?.id]);
  const [localActivities, setLocalActivities] = useState<TaskActivityLogEntry[]>([]);

  // Menu and Toast
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => { if (!isMenuOpen) setConfirmDelete(false); }, [isMenuOpen]);
  // Esc cierra la tarea (si no hay un menú o una ventanita abierta encima)
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || isMenuOpen) return;
      if (changesOpen) { setChangesOpen(false); return; }
      if (clientFormOpen) { setClientFormOpen(false); return; }
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, isMenuOpen, changesOpen, onClose]);
  // El menú ··· se cierra al hacer clic afuera o con Esc (ronda 2).
  const menuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!isMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setIsMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [isMenuOpen]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Title inline edit state
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleInput, setTitleInput] = useState('');

  /** Cambiando de qué depende (§55.3). */
  const [depEditing, setDepEditing] = useState(false);
  useEffect(() => { setDepEditing(false); }, [rawTask?.id]);

  // Team Edit Popovers: 'assignee' | 'collaborators' | 'reviewer' | 'requestedBy' | 'budgetedRole' | null
  const [openTeamDropdown, setOpenTeamDropdown] = useState<'assignee' | 'collaborators' | 'reviewer' | 'requestedBy' | 'budgetedRole' | null>(null);

  // Local team & responsibility tracking
  const [projectLead, setProjectLead] = useState<TaskItem['projectLead']>(
    task?.projectLead
  );
  const [assignee, setAssignee] = useState<TaskItem['assignee']>(
    task?.assignee || { name: 'Catalina Tejada', initials: 'CT', avatarBg: 'bg-[#501f92]', role: 'Creative Designer' }
  );
  const [collaborators, setCollaborators] = useState<NonNullable<TaskItem['collaborators']>>(
    task?.collaborators || []
  );
  const [followers, setFollowers] = useState<NonNullable<TaskItem['followers']>>(
    task?.followers || []
  );
  const [reviewer, setReviewer] = useState<TaskItem['reviewer']>(task?.reviewer);
  const [reviewersList, setReviewersList] = useState<NonNullable<TaskItem['reviewer']>[]>(task?.reviewers || []);
  const [requestedBy, setRequestedBy] = useState<string>(task?.requestedBy || 'Paola Monsalve');
  const [budgetedRole, setBudgetedRole] = useState<string>(task?.budgetedRole || 'Creative Designer');
  const [requiresValidation, setRequiresValidation] = useState<boolean>(task?.requiresValidation ?? false);
  const [assigneeAllocations, setAssigneeAllocations] = useState<TaskAssigneeAllocation[]>(
    task?.assigneeAllocations || []
  );
  const [isEditingHoursSplit, setIsEditingHoursSplit] = useState<boolean>(false);
  const [showCollabTooltip, setShowCollabTooltip] = useState<boolean>(false);

  const buildEqualAllocations = (
    members: { name: string; initials: string; avatarBg: string; avatarUrl?: string | null }[],
    totalHours: number
  ): TaskAssigneeAllocation[] => {
    if (members.length === 0) return [];
    const safeTotal = Math.max(0, Number(totalHours) || 0);
    const baseShare = Math.round((safeTotal / members.length) * 10) / 10;
    return members.map((m, idx) => {
      const matchedUser = initialUsers.find(
        (u) =>
          u.name.toLowerCase() === m.name.toLowerCase() ||
          u.name.toLowerCase().startsWith(m.name.toLowerCase().split(' ')[0])
      );
      const isLast = idx === members.length - 1;
      const hours = isLast
        ? Math.max(0, Number((safeTotal - baseShare * (members.length - 1)).toFixed(1)))
        : baseShare;
      return {
        userId: matchedUser?.id || m.name.toLowerCase().replace(/\s+/g, '-'),
        userName: m.name,
        userInitials: m.initials,
        userAvatarBg: m.avatarBg,
        userAvatarUrl: m.avatarUrl ?? matchedUser?.avatarUrl ?? null,
        estimatedHours: hours
      };
    });
  };

  // ECO: Chequeo de colaboradores asignados en vacaciones
  const assignedVacationAlerts = useMemo(() => {
    const alerts: { name: string; message: string; returnDate?: string }[] = [];
    const assignedList = Array.from(new Set([assignee?.name, ...(collaborators || []).map((c) => c?.name)].filter(Boolean) as string[]));
    assignedList.forEach((name) => {
      const check = checkAssigneeAvailability(name, initialUsers);
      if (check.isOnVacation) {
        alerts.push({
          name,
          message: check.alertMessage || `${name} está de vacaciones.`,
          returnDate: check.returnDate
        });
      }
    });
    return alerts;
  }, [assignee, collaborators]);

  // Budget inline edit
  const [isEditingBudget, setIsEditingBudget] = useState(false);
  const [budgetValue, setBudgetValue] = useState('');
  /** Horas apartadas para ajustes (§64.1); null = no se apartan. */
  const [reserveText, setReserveText] = useState<string | null>(null);
  /** Horas del ajuste al pedirlo: vienen con lo que queda apartado. */

  // Date inline edit
  const [isEditingDates, setIsEditingDates] = useState(false);
  const [datesSaved, setDatesSaved] = useState(false);
  const [startDateInput, setStartDateInput] = useState('');
  const [dueDateInput, setDueDateInput] = useState('');

  // Message input & rich formatting state
  const [messageInput, setMessageInput] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [pendingAttachments, setPendingAttachments] = useState<TaskCommentAttachment[]>([]);
  const [showMentionMenu, setShowMentionMenu] = useState(false);
  const [showTaskMenu, setShowTaskMenu] = useState(false);
  const [quickEmojiMenuOpen, setQuickEmojiMenuOpen] = useState(false);

  // Autocomplete state (@ and #)
  const [autocompleteState, setAutocompleteState] = useState<{
    type: 'mention' | 'task';
    query: string;
    index: number;
  } | null>(null);

  // Link attachment popover
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [linkInputUrl, setLinkInputUrl] = useState('');
  const [linkInputTitle, setLinkInputTitle] = useState('');
  const [linkInputType, setLinkInputType] = useState<'figma' | 'drive' | 'loom' | 'github' | 'generic'>('generic');

  // Message edit / delete / reaction state
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingMessageContent, setEditingMessageContent] = useState('');
  const [deleteConfirmMessageId, setDeleteConfirmMessageId] = useState<string | null>(null);
  const [openMsgMenuId, setOpenMsgMenuId] = useState<string | null>(null);
  const [activeReactionPickerMsgId, setActiveReactionPickerMsgId] = useState<string | null>(null);

  // Lightbox Image Preview
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string } | null>(null);

  // Deliverable tab state
  const [deliverableUrl, setDeliverableUrl] = useState('');
  const [deliverableNotes, setDeliverableNotes] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);

  // Acceptance criteria
  const [criteria, setCriteria] = useState<{ id: string; text: string; completed: boolean }[]>(DEFAULT_CRITERIA);
  const [newCriterionInput, setNewCriterionInput] = useState('');
  const [isAddingCriterion, setIsAddingCriterion] = useState(false);

  // Conversation feed
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  useEffect(() => {
    if (task) {
      setProjectLead(
        task.projectLead
      );
      setAssignee(
        task.assignee || { name: 'Catalina Tejada', initials: 'CT', avatarBg: 'bg-[#501f92]', role: 'Creative Designer' }
      );
      setCollaborators(task.collaborators || []);
      setFollowers(task.followers || []);
      setReviewersList(task.reviewers || []);
      setRequiresReviewState(task.requiresReview !== false);
      setIsStepOf(false);
      setStepOfTaskId('');
      setChangesOpen(false);
      setClientFormOpen(false);
      setReviewer(task.reviewer);
      setRequestedBy(task.requestedBy || 'Paola Monsalve');
      setBudgetedRole(task.budgetedRole || 'Creative Designer');
      setRequiresValidation(task.requiresValidation ?? false);
      setAssigneeAllocations(task.assigneeAllocations || []);
      setIsEditingHoursSplit(false);
      setShowCollabTooltip(false);
      setOpenTeamDropdown(null);

      setBudgetValue((task.budgetedHours || 1).toString());
      setReserveText(task.adjustmentReserveHours ? String(task.adjustmentReserveHours) : null);
      setTitleInput(task.title);
      setIsEditingTitle(false);
      setStartDateInput(task.startDate || '');
      setDueDateInput(task.dueDate || '');

      const initialCriteria =
        task.acceptanceCriteria && task.acceptanceCriteria.length > 0
          ? task.acceptanceCriteria
          : DEFAULT_CRITERIA;
      setCriteria(initialCriteria);

      // Only load genuine messages if present on task, otherwise keep conversation clean
      const initialMsgs: ChatMessage[] = [];
      if (task.messages && task.messages.length > 0) {
        task.messages.forEach((m) => {
          const authName = m.authorName || 'Usuario';
          const computedInitials = authName
            .split(' ')
            .filter(Boolean)
            .map((n) => n[0])
            .join('')
            .slice(0, 2)
            .toUpperCase() || 'US';

          initialMsgs.push({
            id: m.id,
            authorName: authName,
            authorRoleLabel: 'Comentario',
            authorInitials: m.authorInitials || computedInitials,
            authorAvatarBg: m.authorAvatarBg || 'bg-[#501f92]',
            timestamp: m.timestamp,
            content: m.content,
            attachments: m.attachments,
            reactions: m.reactions,
            isEdited: m.isEdited,
            editedAt: m.editedAt
          });
        });
      }

      setChatMessages(initialMsgs);
    }
  }, [task]);
  // Llega de una lista al cambiar a mano el estado de algo ya entregado (§65.1). Va después de limpiar la ventana.
  useEffect(() => {
    if (isOpen && focusSection === 'devolver') setChangesOpen(true);
  }, [isOpen, focusSection, task?.id]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Valores de la actividad en español (estados y prioridades guardados en inglés)
  const activityValue = (type: string, v?: string) => {
    if (!v) return v;
    if (type === 'status_change') return getTaskStatusLabel(v as TaskItem['status']);
    if (type === 'priority_change') return ({ low: 'Baja', medium: 'Media', high: 'Alta', urgent: 'Urgente', critical: 'Urgente' } as Record<string, string>)[v.toLowerCase()] || v;
    return v;
  };

  const logActivity = (
    type: TaskActivityType,
    description: string,
    previousValue?: string,
    newValue?: string
  ) => {
    const entry: TaskActivityLogEntry = {
      id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      type,
      actorName: meName,
      actorInitials: currentUser?.initials || meName.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase(),
      actorAvatarBg: '#501f92',
      timestamp: new Date().toISOString(),
      description,
      previousValue,
      newValue
    };
    setLocalActivities((prev) => [entry, ...prev]);
  };

  // Historial consolidado de actividad y trazabilidad de auditoría
  const allActivities: TaskActivityLogEntry[] = useMemo(() => {
    if (!task) return [];
    const entries: TaskActivityLogEntry[] = [
      ...localActivities,
      ...(task.activityLog || [])
    ];

    // Sincronizar registros de tiempo existentes
    const ownerIds = new Set([task.assignee?.id, ...(task.assigneeAllocations || []).map((a) => a.userId)].filter(Boolean) as string[]);
    const ownerNames = new Set([task.assignee?.name, ...(task.assigneeAllocations || []).map((a) => a.userName)].filter(Boolean).map((n) => String(n).trim().toLowerCase()));
    const isOtherLogger = (tl: { userId?: string; userName?: string }) => {
      if (tl.userId && ownerIds.size > 0) return !ownerIds.has(tl.userId);
      if (tl.userName && ownerNames.size > 0) return !ownerNames.has(tl.userName.trim().toLowerCase());
      return false;
    };
    if (task.timeLogs && task.timeLogs.length > 0) {
      task.timeLogs.forEach((tl) => {
        const worked = formatWorkedTime(tl.durationSeconds / 3600);
        const exists = entries.some(
          (e) => e.type === 'time_logged' && (e.id === `tl-${tl.id}` || e.timestamp === tl.date)
        );
        if (!exists) {
          entries.push({
            id: `tl-${tl.id}`,
            type: 'time_logged',
            actorName: tl.userName || task.assignee?.name || 'Colaborador',
            actorInitials: tl.userName ? tl.userName.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase() : 'CO',
            actorAvatarBg: '#501f92',
            timestamp: /^\d{4}-\d{2}-\d{2}/.test(tl.date || '') ? formatDate(tl.date) : tl.date || '',
            // Si registra alguien que no es el colaborador, queda dicho en la actividad (§37.10)
            description: `Cargó ${worked} de ejecución${tl.note ? `: "${tl.note}"` : ''}${isOtherLogger(tl) ? ' · no es el colaborador asignado' : ''}`
          });
        }
      });
    }

    // Sincronizar retrabajos
    if (task.reworks && task.reworks.length > 0) {
      task.reworks.forEach((rw, i) => {
        const exists = entries.some((e) => e.id === `rw-${rw.id}`);
        if (!exists) {
          entries.push({
            id: `rw-${rw.id}`,
            type: 'rework_added',
            actorName: rw.requestedBy || 'Cliente / Revisor',
            actorInitials: 'RW',
            actorAvatarBg: '#ea580c',
            timestamp: rw.date || '',
            description: `Devolvió la tarea (${reworkLabel(task.reworks!, i)}): ${rw.reason}`
          });
        }
      });
    }

    // Sincronizar entregables
    if (task.deliverables && task.deliverables.length > 0) {
      task.deliverables.forEach((del) => {
        const exists = entries.some((e) => e.id === `del-${del.id}`);
        if (!exists) {
          entries.push({
            id: `del-${del.id}`,
            type: 'deliverable_change',
            actorName: del.submittedBy || task.assignee?.name || 'Colaborador',
            actorInitials: del.submittedBy ? del.submittedBy.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase() : 'DL',
            actorAvatarBg: '#10b981',
            timestamp: del.submittedAt || '',
            description: `Entregable subido: "${del.title || 'Entregable'}"${del.status === 'approved' ? ' (Aprobado)' : ''}`
          });
        }
      });
    }

    // Evento base de creación de la tarea
    const createExists = entries.some((e) => e.type === 'created');
    if (!createExists) {
      entries.push({
        id: `create-${task.id}`,
        type: 'created',
        // Quien la creó y cuándo se creó (antes: el líder y la fecha de inicio)
        actorName: (task as TaskItem & { createdByName?: string }).createdByName || task.requestedBy || (task.projectLead?.name || '').replace(/\s*\(.*?\)\s*/g, '') || 'ECO',
        actorInitials: ((task as TaskItem & { createdByName?: string }).createdByName || task.requestedBy || task.projectLead?.name || 'ECO').replace(/\s*\(.*?\)\s*/g, '').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase(),
        actorAvatarBg: '#501f92',
        timestamp: (task as TaskItem & { createdAt?: string }).createdAt || task.startDate || task.date || '',
        description: `Tarea creada y asignada inicialmente a ${task.assignee?.name || 'Colaborador'}`
      });
    }

    // Desduplicar por id
    const seen = new Set<string>();
    const uniqueEntries: TaskActivityLogEntry[] = [];
    for (const item of entries) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        uniqueEntries.push(item);
      }
    }
    // El mismo cambio registrado dos veces (tarea y detalle abierto) se muestra una sola vez
    const sameMinute = new Set<string>();
    const deduped = uniqueEntries.filter((e) => {
      const key = `${e.type}|${e.description}|${e.newValue || ''}|${String(e.timestamp).slice(0, 16)}`;
      if (sameMinute.has(key)) return false;
      sameMinute.add(key);
      return true;
    });
    uniqueEntries.length = 0;
    uniqueEntries.push(...deduped);

    // Ordenar cronológicamente descendente
    return uniqueEntries.sort((a, b) => {
      const timeA = new Date(a.timestamp).getTime();
      const timeB = new Date(b.timestamp).getTime();
      if (isNaN(timeA) || isNaN(timeB)) return 0;
      return timeB - timeA;
    });
  }, [task, localActivities]);

  if (!isOpen || !task) return null;

  const isRunning = activeTimer?.taskId === task.id;
  const consumedHours = (task.consumedSeconds || 0) / 3600;
  const budgetedHours = task.budgetedHours || 8;
  const remainingHours = Math.max(0, budgetedHours - consumedHours);
  const percentHours = Math.round((consumedHours / budgetedHours) * 100);

  // «Se habilita cuando termine…»: todas las que espera y las que faltan
  const currentDeliverable = deliverables.find((d) => d.id === task.deliverableId) || deliverables.find((d) => d.name === (task.frente || task.phase || task.fase));
  const deliverableName = currentDeliverable?.name || task.frente || task.phase || task.fase;
  const depAll = predecessorsOf(task, tasksList || []);
  const depPending = depAll.filter((p) => !isTaskFinished(p));
  const late = inheritedDelay(task, tasksList || [], todayLocalIso());
  const ownDelay = delayText(task, todayLocalIso());
  const assigneeFirst = task.assignee?.name && !/^(-|sin )/i.test(task.assignee.name) ? task.assignee.name.split(' ')[0] : '';
  // Check dependency status
  const depTask = tasksList?.find(
    (t) =>
      (task.dependencyTaskId && t.id === task.dependencyTaskId) ||
      (Boolean(t?.title && task?.dependencyTaskTitle) &&
        t.title.toLowerCase() === task.dependencyTaskTitle?.toLowerCase())
  );
  const isDepResolved = depTask
    ? depTask.completed || depTask.status === 'Done'
    : task.completed || task.status === 'Done';

  // Toggle criterion
  const handleToggleCriterion = (id: string) => {
    const updated = criteria.map((c) => (c.id === id ? { ...c, completed: !c.completed } : c));
    setCriteria(updated);
    if (onUpdateCriteria) {
      onUpdateCriteria(task.id, updated);
    }
  };

  // Add criterion
  const handleAddCriterion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCriterionInput.trim()) return;
    const newCrit = {
      id: `c-${Date.now()}`,
      text: newCriterionInput.trim(),
      completed: false
    };
    const updated = [...criteria, newCrit];
    setCriteria(updated);
    if (onUpdateCriteria) {
      onUpdateCriteria(task.id, updated);
    }
    setNewCriterionInput('');
    setIsAddingCriterion(false);
    showToast('Criterio de aceptación agregado');
  };

  // Autocomplete detection and input change
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    const cursorPos = e.target.selectionStart;
    setMessageInput(val);

    // Analyze token before cursor for autocomplete (@ or #)
    const textBeforeCursor = val.substring(0, cursorPos);
    const lastAt = textBeforeCursor.lastIndexOf('@');
    const lastHash = textBeforeCursor.lastIndexOf('#');

    // Check mention (@)
    if (lastAt >= 0 && (lastAt === 0 || /\s/.test(textBeforeCursor[lastAt - 1]))) {
      const query = textBeforeCursor.substring(lastAt + 1);
      if (!query.includes(' ') && !query.includes('\n')) {
        setAutocompleteState({ type: 'mention', query, index: lastAt });
        return;
      }
    }

    // Check task reference (#)
    if (lastHash >= 0 && (lastHash === 0 || /\s/.test(textBeforeCursor[lastHash - 1]))) {
      const query = textBeforeCursor.substring(lastHash + 1);
      if (!query.includes(' ') && !query.includes('\n')) {
        setAutocompleteState({ type: 'task', query, index: lastHash });
        return;
      }
    }

    setAutocompleteState(null);
  };

  // Menciones en «Comentario de entrega» (ronda 2): mismo listado de equipo que en Mensajes.
  const [deliveryMention, setDeliveryMention] = useState<{ query: string; index: number } | null>(null);
  const deliveryNotesRef = useRef<HTMLTextAreaElement | null>(null);
  const handleDeliveryNotesChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setDeliverableNotes(val);
    const before = val.substring(0, e.target.selectionStart);
    const at = before.lastIndexOf('@');
    if (at >= 0 && (at === 0 || /\s/.test(before[at - 1]))) {
      const query = before.substring(at + 1);
      if (!/[\s]/.test(query)) {
        setDeliveryMention({ query, index: at });
        return;
      }
    }
    setDeliveryMention(null);
  };
  const insertDeliveryMention = (name: string) => {
    if (!deliveryMention) return;
    const before = deliverableNotes.substring(0, deliveryMention.index);
    const after = deliverableNotes.substring(deliveryMention.index + deliveryMention.query.length + 1);
    setDeliverableNotes(`${before}@${name} ${after}`);
    setDeliveryMention(null);
    setTimeout(() => deliveryNotesRef.current?.focus(), 10);
  };

  // Insert mention into textarea
  const insertMention = (memberName: string) => {
    if (!autocompleteState || autocompleteState.type !== 'mention') {
      setMessageInput((prev) => `${prev} @${memberName} `);
      setShowMentionMenu(false);
      return;
    }
    const before = messageInput.substring(0, autocompleteState.index);
    const after = messageInput.substring(autocompleteState.index + autocompleteState.query.length + 1);
    const newText = `${before}@${memberName} ${after}`;
    setMessageInput(newText);
    setAutocompleteState(null);
    setShowMentionMenu(false);
    setTimeout(() => {
      inputRef.current?.focus();
    }, 10);
  };

  // Insert task reference into textarea
  const insertTaskReference = (targetTask: TaskItem) => {
    const refCode = `#${targetTask.id.toUpperCase()}`;
    if (!autocompleteState || autocompleteState.type !== 'task') {
      setMessageInput((prev) => `${prev} ${refCode} `);
      setShowTaskMenu(false);
      return;
    }
    const before = messageInput.substring(0, autocompleteState.index);
    const after = messageInput.substring(autocompleteState.index + autocompleteState.query.length + 1);
    const newText = `${before}${refCode} ${after}`;
    setMessageInput(newText);
    setAutocompleteState(null);
    setShowTaskMenu(false);
    setTimeout(() => {
      inputRef.current?.focus();
    }, 10);
  };

  // Markdown formatting tool

  // Attach files handler
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const filesArray = Array.from(e.target.files);
    
    const newAttachments: TaskCommentAttachment[] = filesArray.map((file) => {
      const isImg = file.type.startsWith('image/');
      const sizeFormatted = file.size > 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.round(file.size / 1024)} KB`;

      return {
        id: `att-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
        name: file.name,
        size: sizeFormatted,
        type: isImg ? 'image' : 'file',
        previewUrl: isImg ? URL.createObjectURL(file) : undefined
      };
    });

    setPendingAttachments((prev) => [...prev, ...newAttachments]);
    e.target.value = '';
  };

  // Attach link handler
  const handleSaveLinkAttachment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkInputUrl.trim()) return;

    let url = linkInputUrl.trim();
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = `https://${url}`;
    }

    let detectedType: 'figma' | 'drive' | 'loom' | 'github' | 'generic' = linkInputType;
    if (url.includes('figma.com')) detectedType = 'figma';
    else if (url.includes('drive.google.com') || url.includes('docs.google.com')) detectedType = 'drive';
    else if (url.includes('loom.com')) detectedType = 'loom';
    else if (url.includes('github.com')) detectedType = 'github';

    const newLinkAttachment: TaskCommentAttachment = {
      id: `link-${Date.now()}`,
      name: linkInputTitle.trim() || url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0],
      url,
      type: 'link'
    };

    setPendingAttachments((prev) => [...prev, newLinkAttachment]);
    setLinkInputUrl('');
    setLinkInputTitle('');
    setIsLinkModalOpen(false);
    showToast('Enlace adjuntado al comentario');
  };

  // Remove pending attachment
  const handleRemovePendingAttachment = (id: string) => {
    setPendingAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  // Send Chat Message with mentions auto-followers logic
  const handleSendMessage = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!messageInput.trim() && pendingAttachments.length === 0) return;
    ensureInProgressOnCollaboratorAction();

    const content = messageInput.trim();

    // 1. Detect mentions (@Nombre) and auto-add to followers if not already in followers
    const mentionMatches = content.match(/@([A-Za-zÁ-ÿ0-9_() ]+?)(?=[.,!?\s]|$)/g) || [];
    const mentionedNames: string[] = [];

    mentionMatches.forEach((match) => {
      const rawName = match.substring(1).trim();
      const foundMember = TEAM_MEMBERS_POOL.find(
        (m) =>
          m.name.toLowerCase() === rawName.toLowerCase() ||
          m.name.toLowerCase().startsWith(rawName.toLowerCase()) ||
          rawName.toLowerCase().startsWith(m.name.toLowerCase())
      );
      if (foundMember && !mentionedNames.includes(foundMember.name)) {
        mentionedNames.push(foundMember.name);
      }
    });

    // Auto-add mentioned users as followers
    if (mentionedNames.length > 0) {
      const newFollowers = [...followers];
      let followersAdded = 0;
      let addedName = '';

      mentionedNames.forEach((name) => {
        const isAlreadyFollower = newFollowers.some((f) => f.name === name);
        const isPrimaryAssignee = assignee.name === name;
        const isProjectLead = projectLead ? projectLead.name === name : false;

        if (!isAlreadyFollower && !isPrimaryAssignee && !isProjectLead) {
          const member = TEAM_MEMBERS_POOL.find((m) => m.name === name);
          if (member) {
            newFollowers.push({
              name: member.name,
              initials: member.initials,
              avatarBg: member.avatarBg,
              role: member.role
            });
            followersAdded++;
            addedName = member.name.split(' ')[0];
          }
        }
      });

      if (followersAdded > 0) {
        setFollowers(newFollowers);
        applyTeamUpdate(
          assignee,
          collaborators,
          reviewer,
          requestedBy,
          budgetedRole,
          requiresValidation,
          projectLead,
          newFollowers
        );
        showToast(
          followersAdded === 1
            ? `${addedName} añadido a Seguidores por mención`
            : `${followersAdded} miembros añadidos a Seguidores`
        );
      }
    }

    const newMessage: ChatMessage = {
      id: `msg-${Date.now()}`,
      authorName: meName,
      authorRoleLabel: isCurrentUserCollaborator ? 'Ejecutor' : effectiveReviewers.some((r) => matchesCurrentUser(r)) ? 'Revisor' : 'Comentario',
      authorInitials: meInitials,
      authorAvatarBg: 'bg-[#501f92]',
      timestamp: 'Ahora mismo',
      content: content,
      attachments: pendingAttachments.length > 0 ? [...pendingAttachments] : undefined,
      reactions: []
    };

    const updated = [...chatMessages, newMessage];
    setChatMessages(updated);

    if (onUpdateComments) {
      onUpdateComments(task.id, updated);
    } else if (onAddComment && content) {
      onAddComment(task.id, content);
    }

    setMessageInput('');
    setPendingAttachments([]);
    setAutocompleteState(null);
    setShowMentionMenu(false);
    setShowTaskMenu(false);
  };

  // Toggle Reaction on a comment
  const handleToggleReaction = (messageId: string, emoji: string) => {
    const currentUserName = meName;
    const updated = chatMessages.map((msg) => {
      if (msg.id !== messageId) return msg;
      const currentReactions: TaskCommentReaction[] = msg.reactions ? [...msg.reactions] : [];
      const existingIdx = currentReactions.findIndex((r) => r.emoji === emoji);

      if (existingIdx >= 0) {
        const item = { ...currentReactions[existingIdx] };
        if (item.users.includes(currentUserName)) {
          item.users = item.users.filter((u) => u !== currentUserName);
          item.count = item.users.length;
        } else {
          item.users = [...item.users, currentUserName];
          item.count = item.users.length;
        }

        if (item.count === 0) {
          currentReactions.splice(existingIdx, 1);
        } else {
          currentReactions[existingIdx] = item;
        }
      } else {
        currentReactions.push({
          emoji,
          count: 1,
          users: [currentUserName]
        });
      }

      return { ...msg, reactions: currentReactions };
    });

    setChatMessages(updated);
    if (onUpdateComments) {
      onUpdateComments(task.id, updated);
    }
    setActiveReactionPickerMsgId(null);
  };

  // Start editing a comment
  const handleStartEditMessage = (msg: ChatMessage) => {
    setEditingMessageId(msg.id);
    setEditingMessageContent(msg.content);
    setOpenMsgMenuId(null);
  };

  // Save edited comment
  const handleSaveEditMessage = (msgId: string) => {
    if (!editingMessageContent.trim()) return;

    const updated = chatMessages.map((msg) => {
      if (msg.id === msgId) {
        return {
          ...msg,
          content: editingMessageContent.trim(),
          isEdited: true,
          editedAt: 'Editado'
        };
      }
      return msg;
    });

    setChatMessages(updated);
    if (onUpdateComments) {
      onUpdateComments(task.id, updated);
    }
    setEditingMessageId(null);
    setEditingMessageContent('');
    showToast('Comentario actualizado');
  };

  // Delete a comment
  const handleDeleteMessage = (msgId: string) => {
    const updated = chatMessages.filter((msg) => msg.id !== msgId);
    setChatMessages(updated);
    if (onUpdateComments) {
      onUpdateComments(task.id, updated);
    }
    setDeleteConfirmMessageId(null);
    setOpenMsgMenuId(null);
    showToast('Comentario eliminado');
  };

  // Enriched token renderer: Mentions (@), Task References (#), Bold, Italic, Code, Links
  const renderMessageContent = (content: string) => {
    if (!content) return null;

    // Split lines to preserve paragraphs & list items
    const lines = content.split('\n');

    return (
      <div className="space-y-1.5 leading-relaxed">
        {lines.map((line, lineIdx) => {
          if (!line.trim()) {
            return <div key={lineIdx} className="h-2" />;
          }

          const isQuote = line.startsWith('> ');
          const isListItem = line.startsWith('- ') || line.startsWith('* ');
          const lineText = isQuote ? line.substring(2) : isListItem ? line.substring(2) : line;

          // Tokenize line by @mentions, #tasks, **bold**, *italic*, `code`, URLs, markdown links
          const tokenRegex = /(@[A-Za-zÁ-ÿ0-9_() ]+)|(#[a-zA-Z0-9_-]+(?:\s*\[[^\]]+\])?)|(\*\*[^*]+\*\*)|(\*[^*]+\*)|(`[^`]+`)|(\[[^\]]+\]\(https?:\/\/[^\)]+\))|(https?:\/\/[^\s]+)/g;

          const tokens: React.ReactNode[] = [];
          let lastIndex = 0;
          let match;

          while ((match = tokenRegex.exec(lineText)) !== null) {
            if (match.index > lastIndex) {
              tokens.push(lineText.substring(lastIndex, match.index));
            }

            const token = match[0];

            if (token.startsWith('@')) {
              const mentionName = token.substring(1).trim();
              const memberProfile = TEAM_MEMBERS_POOL.find(
                (m) => m.name.toLowerCase() === mentionName.toLowerCase() ||
                       mentionName.toLowerCase().startsWith(m.name.toLowerCase())
              );

              tokens.push(
                <span
                  key={`mention-${match.index}`}
                  className="inline-flex items-center gap-1 font-bold text-[#501f92] bg-[#f5f3ff] hover:bg-[#ede9fe] border border-[#ddd6fe] px-1.5 py-0.2 rounded-lg text-[11px] transition-colors align-baseline"
                  title={`Miembro: ${memberProfile ? memberProfile.role : 'Equipo'}`}
                >
                  <AtSign className="w-2.5 h-2.5 text-[#501f92]" />
                  <span>{token.substring(1)}</span>
                </span>
              );
            } else if (token.startsWith('#')) {
              // Extract task ID e.g. #TK-101 or #TASK-1
              const rawId = token.split(/[\s\[]/)[0].substring(1);
              const matchedTask = tasksList?.find(
                (t) => t?.id && t.id.toLowerCase() === rawId.toLowerCase()
              );

              tokens.push(
                <button
                  key={`task-ref-${match.index}`}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (matchedTask && onSelectTask) {
                      onSelectTask(matchedTask);
                      showToast(`Navegando a ${matchedTask.title}`);
                    }
                  }}
                  className={`inline-flex items-center gap-1 font-mono font-bold px-1.5 py-0.2 rounded-lg text-[11px] border transition-all align-baseline ${
                    matchedTask
                      ? 'bg-[#f0f9ff] text-[#0284c7] border-[#bae6fd] hover:bg-[#e0f2fe] hover:border-[#0284c7] cursor-pointer shadow-2xs'
                      : 'bg-[#f8fafc] text-[#475569] border-[#e2e8f0]'
                  }`}
                  title={matchedTask ? `Abrir tarea: ${matchedTask.title}` : `Referencia: ${token}`}
                >
                  <Hash className="w-2.5 h-2.5 text-[#0284c7]" />
                  <span>{token}</span>
                  {matchedTask && <ExternalLink className="w-2.5 h-2.5 ml-0.5 opacity-70" />}
                </button>
              );
            } else if (token.startsWith('**') && token.endsWith('**')) {
              tokens.push(
                <strong key={`bold-${match.index}`} className="font-bold text-[#0f172a]">
                  {token.slice(2, -2)}
                </strong>
              );
            } else if (token.startsWith('*') && token.endsWith('*')) {
              tokens.push(
                <em key={`italic-${match.index}`} className="italic text-[#334155]">
                  {token.slice(1, -1)}
                </em>
              );
            } else if (token.startsWith('`') && token.endsWith('`')) {
              tokens.push(
                <code
                  key={`code-${match.index}`}
                  className="bg-[#f1f5f9] text-[#0f172a] px-1 py-0.5 rounded font-mono text-[11px] border border-[#e2e8f0]"
                >
                  {token.slice(1, -1)}
                </code>
              );
            } else if (token.startsWith('[') && token.includes('](')) {
              const titleMatch = token.match(/\[(.*?)\]/);
              const urlMatch = token.match(/\((.*?)\)/);
              const linkTitle = titleMatch ? titleMatch[1] : 'Enlace';
              const linkUrl = urlMatch ? urlMatch[1] : '#';

              tokens.push(
                <a
                  key={`md-link-${match.index}`}
                  href={linkUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#501f92] hover:text-[#381566] underline underline-offset-2 hover:underline-offset-4 transition-all"
                >
                  <span>{linkTitle}</span>
                  <ExternalLink className="w-3 h-3 inline" />
                </a>
              );
            } else if (token.startsWith('http://') || token.startsWith('https://')) {
              tokens.push(
                <a
                  key={`raw-link-${match.index}`}
                  href={token}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#501f92] hover:text-[#381566] underline underline-offset-2 break-all"
                >
                  <span>{token}</span>
                  <ExternalLink className="w-3 h-3 inline" />
                </a>
              );
            }

            lastIndex = match.index + token.length;
          }

          if (lastIndex < lineText.length) {
            tokens.push(lineText.substring(lastIndex));
          }

          if (isQuote) {
            return (
              <div
                key={lineIdx}
                className="pl-3 border-l-2 border-[#8a4dff] text-[#475569] italic py-0.5 bg-[#fbfaff] rounded-r-md"
              >
                {tokens}
              </div>
            );
          }

          if (isListItem) {
            return (
              <div key={lineIdx} className="flex items-start gap-2 pl-2">
                <span className="text-[#501f92] font-bold text-xs mt-0.5">•</span>
                <div className="flex-1">{tokens}</div>
              </div>
            );
          }

          return <div key={lineIdx}>{tokens}</div>;
        })}
      </div>
    );
  };

  // Submit Deliverable
  const handleSubmitDeliverable = (e: React.FormEvent) => {
    e.preventDefault();
    // §33.3 (decidido el 21 Nov 2026): se pide solo «¿Qué hiciste?» en una línea. Enlace y archivo
    // son opcionales porque no siempre existen. «Es un paso de otra tarea» enlaza la tarea a la que alimenta.
    const what = deliverableNotes.trim();
    if (what.length < 5) { showToast('Cuenta en una línea qué hiciste'); return; }
    const submitterName = currentUser?.name || task.assignee?.name || assignee?.name || 'El responsable';
    const link = deliverableUrl.trim();
    const step = isStepOf ? tasksList.find((t) => t.id === stepOfTaskId) : undefined;
    if (isStepOf && !step) { showToast('Elige la tarea a la que alimenta este paso'); return; }

    // Se revisa desde hoy: si quien revisa no está hoy y alguien la reemplaza, le llega a esa persona
    const deliverTo = withCover('Review');
    const deliverNames = deliverTo.map((r) => r.name.split(' ')[0]).join(', ');
    onAddDeliverable?.(task.id, {
      url: link || uploadedFileName || undefined,
      title: what,
      submittedBy: submitterName,
      notes: what,
      status: 'submitted',
      taggedReviewer: reviewOn ? (deliverTo[0]?.name || 'Líder del proyecto') : undefined,
      taggedReviewers: reviewOn ? deliverTo.map((r) => r.name) : undefined,
      criteriaChecked: criteria.filter((c) => c.completed).map((c) => c.id),
      stepOfTaskId: step?.id,
      stepOfTaskTitle: step?.title
    });

    const nextStatus: TaskStatus = reviewOn ? 'Review' : 'Done';
    logActivity('status_change', reviewOn ? `Entregada a revisión de ${deliverNames}` : 'Terminada (sin revisión)', task.status, nextStatus);
    onUpdateTaskStatus?.(task.id, nextStatus);

    const extra = `${link ? `\n${link}` : uploadedFileName ? `\nArchivo: ${uploadedFileName}` : ''}${step ? `\nPaso de: #${step.title}` : ''}`;
    const deliveryMessage: ChatMessage = {
      id: `deliv-${Date.now()}`,
      authorName: submitterName,
      authorRoleLabel: 'Entregó',
      authorInitials: submitterName.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase(),
      authorAvatarBg: 'bg-[#501f92]',
      timestamp: 'Ahora mismo',
      content: `${reviewOn ? `📦 Entregó a ${deliverTo.map((r) => `@${r.name}`).join(', ') || 'revisión'}.` : '✅ Terminó la tarea.'}\n${what}${extra}`,
      reactions: []
    };
    const updatedMessages = [...chatMessages, deliveryMessage];
    setChatMessages(updatedMessages);
    if (onUpdateComments) onUpdateComments(task.id, updatedMessages);

    setDeliverableUrl('');
    setDeliverableNotes('');
    setUploadedFileName(null);
    setIsStepOf(false);
    setStepOfTaskId('');
    showToast(reviewOn ? `Entregada · se avisó a ${deliverNames || 'el revisor'}` : 'Tarea terminada');
    setActiveTab('mensajes');
    onDelivered?.(task.id);
  };

  // Save budget
  const handleSaveBudget = () => {
    const num = parseFloat(budgetValue);
    const reserve = parseFloat((reserveText || '').replace(',', '.')) || 0;
    if (reserveProblem(num, reserve)) return; // el campo ya dice qué falta
    if (!isNaN(num) && num > 0 && onUpdateBudgetHours) {
      onUpdateBudgetHours(task.id, num, reserve);
    }
    setIsEditingBudget(false);
    showToast('Horas estimadas actualizadas');
  };

  // Fechas (26 Nov 2026, regla general de ECO): se guardan al elegirlas, sin botón «Guardar» que el
  // calendario del navegador pueda tapar. «Listo» solo cierra.
  const saveDates = (start: string, due: string) => {
    if (!onUpdateDates || !start || !due || start > due) { setDatesSaved(false); return; }
    onUpdateDates(task.id, start, due, 'En cronograma');
    setDatesSaved(true);
  };

  // Team update helpers
  const applyTeamUpdate = (
    newAssignee: TaskItem['assignee'],
    newCollabs: NonNullable<TaskItem['collaborators']>,
    newReviewer?: TaskItem['reviewer'],
    newRequester?: string,
    newBudgetedRole?: string,
    newRequiresValidation?: boolean,
    newProjectLead?: TaskItem['projectLead'],
    newFollowers?: NonNullable<TaskItem['followers']>,
    newAssigneeAllocations?: TaskAssigneeAllocation[]
  ) => {
    if (newAssignee.name !== assignee?.name) {
      logActivity(
        'assignee_change',
        `Responsable reasignado: ${assignee?.name || 'Sin asignar'} → ${newAssignee.name}`,
        assignee?.name,
        newAssignee.name
      );
    }
    if (newReviewer?.name !== reviewer?.name) {
      logActivity(
        'reviewer_change',
        `Revisor actualizado: ${newReviewer?.name || 'Ninguno'}`,
        reviewer?.name,
        newReviewer?.name
      );
    }

    setAssignee(newAssignee);
    setCollaborators(newCollabs);
    setReviewer(newReviewer);
    if (newRequester) setRequestedBy(newRequester);
    if (newBudgetedRole !== undefined) setBudgetedRole(newBudgetedRole);
    if (newRequiresValidation !== undefined) setRequiresValidation(newRequiresValidation);
    if (newProjectLead !== undefined) setProjectLead(newProjectLead);
    if (newFollowers !== undefined) setFollowers(newFollowers);
    if (newAssigneeAllocations !== undefined) setAssigneeAllocations(newAssigneeAllocations);

    if (onUpdateTeam && task) {
      onUpdateTeam(
        task.id,
        newAssignee,
        newCollabs,
        newReviewer,
        newRequester || requestedBy,
        newBudgetedRole !== undefined ? newBudgetedRole : budgetedRole,
        newRequiresValidation !== undefined ? newRequiresValidation : requiresValidation,
        newProjectLead !== undefined ? newProjectLead : projectLead,
        newFollowers !== undefined ? newFollowers : followers,
        newAssigneeAllocations !== undefined ? newAssigneeAllocations : assigneeAllocations
      );
    }
  };

  const currentNameLower = (currentUser?.name || 'Paola Monsalve').toLowerCase();
  const currentFirstLower = currentNameLower.split(' ')[0];
  // Por persona, no por primer nombre (QA 22 Nov 2026: Laura Viviana recibía los permisos de Laura Isabel).
  // Prioriza id; sin id, todos los nombres de la referencia deben estar en el del usuario; un solo nombre
  // cuenta solo si nadie más lo comparte (`makePersonMatcher`, la misma regla de §15.1).
  const personMatcher = makePersonMatcher(currentUser || null, users.length ? users : initialUsers);
  const matchesCurrentUser = (p?: { id?: string; name?: string } | null) => {
    if (!p?.name && !p?.id) return false;
    return personMatcher(p as { id?: string; name: string });
  };
  const isCurrentUserCollaborator =
    matchesCurrentUser(assignee) || collaborators.some((c) => matchesCurrentUser(c));
  // Revisor, término único (§33.4): los revisores de la tarea; si no tiene, el líder del proyecto.
  // Basta uno para aprobar. Los seguidores y colaboradores no ven Aprobar ni Pedir ajustes.
  const baseReviewers = (reviewersList.length
    ? reviewersList
    : reviewer?.name
    ? [reviewer]
    : projectLead?.name
    ? [projectLead]
    : []) as NonNullable<TaskItem['reviewer']>[];
  const withCover = (status?: TaskStatus) =>
    (task ? taskReviewers({ ...task, reviewers: baseReviewers, status: status || task.status }) : baseReviewers) as NonNullable<TaskItem['reviewer']>[];
  /** Quién revisa, con el reemplazo temporal de quien no está (§33.4). */
  const effectiveReviewers = withCover();
  const reviewerNames = effectiveReviewers.map((r) => (r?.name || '').split(' ')[0]).filter(Boolean).join(', ');
  const isDireccion = ['executive', 'system_admin'].includes(currentUser?.accessLevel || '');
  /** Renombrar, duplicar o archivar: quien puede crear tareas (líderes, Dirección…) o quien la creó (28 Nov 2026).
   *  Antes un colaborador podía renombrar, archivar o duplicar tareas de otros. */
  const canManageTask = !currentUser ||
    (can(currentUser, 'create', 'tareas') &&
      // Líderes: en los proyectos donde son responsables o en las tareas donde están (22 Dic 2026, §39.4)
      (currentUser.accessLevel !== 'leader' || canManageTaskProject || isInTask(currentUser, task))) ||
    (task as TaskItem & { createdByUserId?: string }).createdByUserId === currentUser.id;
  /** El líder del proyecto o Dirección: cambian quién revisa y pueden poner «Sin revisión». */
  const canManageReview = matchesCurrentUser(projectLead) || isDireccion;
  /** «Estado» a mano: responsables del proyecto y Dirección (§55.1). */
  const canSetStatus = canManageReview || canManageTaskProject;
  /** Rol cotizado y retrabajos: solo líderes y Dirección. */
  const canSeeManagement = canManageReview || ['leader', 'executive', 'system_admin'].includes(currentUser?.accessLevel || '');
  const isCurrentUserLeadOrFollower =
    effectiveReviewers.some((r) => matchesCurrentUser(r)) ||
    (effectiveReviewers.length === 0 && !isCurrentUserCollaborator &&
      Boolean(
        currentUser?.accessLevel &&
          ['leader', 'system_admin', 'client_relationship', 'executive'].includes(
            currentUser.accessLevel
          )
      ));
  const reviewOn = requiresReviewState;
  const canEditDeps = Boolean(task && canManageTask && onUpdatePlacement && !isTaskFinished(task));
  /** Ya la aprobamos y falta el cliente (§70). */
  const withClient = Boolean(task && isWithClient(task));
  /** El revisor ya pidió ajustes y la persona aún no vuelve a entregar. */
  const waitingForChanges = Boolean(task?.adjustment);

  // Quien revisa no estará el día de la revisión: ECO sugiere a otra persona, que la reemplaza hasta que vuelva (§33.4)
  const todayIso = todayLocalIso();
  const reviewerAway = task && reviewOn ? reviewerGap(task, { users: users.length ? users : initialUsers, absences: absenceEvents, today: todayIso }) : null;
  const awayNames = (reviewerAway?.absent || []).map((r) => r.name.split(' ')[0]).join(' y ');
  /** El reemplazo que aplica el día de la revisión. */
  const activeCover = task?.reviewCover && effectiveReviewers.some((r) => r.name === task.reviewCover!.person.name) && !baseReviewers.some((r) => r.name === task.reviewCover!.person.name) ? task.reviewCover : null;
  const coverForNames = (activeCover?.forNames || []).map((n) => n.split(' ')[0]).join(' y ');
  const setCover = (cover: TaskItem['reviewCover']) => {
    if (!task) return;
    logActivity('reviewer_change', cover
      ? `Revisa ${cover.person.name} en reemplazo de ${cover.forNames.join(', ')}, hasta el ${formatDate(cover.until)}`
      : `Se quitó el reemplazo: vuelve a revisar ${(task.reviewCover?.forNames || []).join(', ')}`);
    onUpdateReviewSettings?.(task.id, { reviewCover: cover });
  };

  const setReviewers = (next: NonNullable<TaskItem['reviewer']>[], manual = true, keepCover = false) => {
    setReviewersList(next);
    logActivity('reviewer_change', `Revisa: ${next.length ? next.map((r) => r.name).join(', ') : `${projectLead?.name || 'líder del proyecto'} (por defecto)`}`);
    if (task) {
      onUpdateReviewers?.(task.id, next);
      onUpdateReviewSettings?.(task.id, { reviewersManual: manual && next.length > 0, ...(keepCover ? {} : { reviewCover: undefined }) });
    }
  };
  const setReviewRequired = (on: boolean) => {
    setRequiresReviewState(on);
    logActivity('reviewer_change', on ? 'La tarea vuelve a tener revisión' : 'Sin revisión: quien la hace la termina directamente');
    if (task) onUpdateReviewSettings?.(task.id, { requiresReview: on });
    showToast(on ? 'La tarea vuelve a tener revisión' : 'Sin revisión: quien la hace la termina');
  };

  const ensureInProgressOnCollaboratorAction = () => {
    if (task && task.status === 'To Do' && isCurrentUserCollaborator && onUpdateTaskStatus) {
      logActivity(
        'status_change',
        'Estado cambiado automáticamente a "In Progress" por acción del colaborador',
        'To Do',
        'In Progress'
      );
      onUpdateTaskStatus(task.id, 'In Progress');
    }
  };

  /** `prefix` «sys» le llega a los demás como comentario nuevo; un retrabajo ya tiene su propio aviso. */
  const postMessage = (content: string, roleLabel: string, prefix = 'sys', extra: Partial<ChatMessage> = {}): string | undefined => {
    if (!task) return undefined;
    const by = currentUser?.name || 'Equipo';
    const msg: ChatMessage = {
      id: `${prefix}-${Date.now()}`,
      authorName: by,
      authorRoleLabel: roleLabel,
      authorInitials: by.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase(),
      authorAvatarBg: 'bg-[#501f92]',
      timestamp: 'Ahora mismo',
      content,
      reactions: [],
      ...extra
    };
    const updated = [...chatMessages, msg];
    setChatMessages(updated);
    onUpdateComments?.(task.id, updated);
    return msg.id;
  };

  /** Quien la revisa y los responsables del proyecto. Quien la hizo solo puede reabrirla. */
  const canReturn = isCurrentUserLeadOrFollower || canSetStatus;
  // Un solo botón según el momento (§15.3): Iniciar → Entregar (o Terminar) → Aprobar / Pedir ajustes
  const handleStartTask = () => {
    if (!onUpdateTaskStatus || !task) return;
    // No bloquea: avisa si todavía espera a otra tarea (a veces se adelanta trabajo)
    const waitingFor = pendingPredecessors(task, tasksList || []);
    if (waitingFor.length) showToast(`Ojo: todavía espera a ${waitingFor.map((p) => `«${p.title}»`).join(' y ')}. Puedes empezar igual.`);
    logActivity('status_change', 'Tarea iniciada', 'To Do', 'In Progress');
    onUpdateTaskStatus(task.id, 'In Progress');
    if (!waitingFor.length) showToast('Tarea iniciada (En proceso)');
  };
  const handleOpenDelivery = () => {
    setActiveTab('entregables');
    setTimeout(() => document.getElementById('tab-entregables-content')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    showToast(reviewOn ? 'Cuenta en una línea qué hiciste y entrégala' : 'Cuenta en una línea qué hiciste para terminarla');
  };
  const handleApprove = () => {
    if (!onUpdateTaskStatus || !task) return;
    const by = currentUser?.name || 'Revisor';
    logActivity('status_change', withClient ? `Aprobada por el cliente (lo registró ${by})` : `Aprobada por ${by}`, task.status, 'Done');
    onApprove?.(task.id, by);
    onUpdateTaskStatus(task.id, 'Done');
    const first = approvedFirstTime(task);
    const commentId = postMessage(approvalText(first, withClient), withClient ? 'Registró la respuesta' : 'Revisó', 'sys', { approval: { first, ...(withClient ? { byClient: true } : {}) } });
    const names = Array.from(new Set([assignee?.name, ...collaborators.map((c) => c?.name)].filter((n): n is string => Boolean(n) && n !== by && !/^sin asignar/i.test(n!)))).map((n) => n.split(' ')[0]);
    if (commentId && names.length) setPraising({ taskId: task.id, commentId, first, names, byClient: withClient });
    else showToast('Tarea aprobada');
  };
  /** Un solo comentario y un solo aviso: el mensaje se suma a la aprobación, no llega aparte. */
  const handlePraise = (text: string) => {
    if (!task || !praising) return;
    const updated = chatMessages.map((m) => (m.id === praising.commentId ? { ...m, content: `${approvalText(praising.first, praising.byClient)} ${text}`, approval: { ...m.approval, first: praising.first, praise: text } } : m));
    setChatMessages(updated);
    onUpdateComments?.(task.id, updated);
    onPraise?.(task.id, praising.commentId, text);
    showToast(`${praising.names.length > 1 ? 'Lo verán' : `${praising.names[0]} lo verá`} en Mi Día`);
    setPraising(null);
  };
  /** «Enviar al cliente» (§70): nosotros ya la aprobamos. No se completa, para que la siguiente no empiece antes de tiempo. */
  const handleSendToClient = (expectedDate: string) => {
    if (!task) return;
    const day = formatNearDate(expectedDate, todayIso);
    logActivity('status_change', withClient ? `El cliente responde ${day}` : `Enviada al cliente: responde ${day}`);
    onSendToClient?.(task.id, expectedDate);
    if (!withClient) postMessage(`📤 Aprobó la tarea y la envió al cliente. Responde ${day}.`, 'Revisó');
    setClientFormOpen(false);
    showToast(withClient ? 'Fecha cambiada' : 'Queda esperando al cliente');
  };
  /** «Devolver» (§65): lo firma quien está en sesión. Deja el comentario, el retrabajo y las horas en la agenda. */
  const handleReturn = ({ origin, reason, hours }: ReturnTaskData) => {
    if (!task) return;
    const monthlyBag = isFeeTask && origin === 'client' ? true : undefined;
    const list = [...(task.reworks || []), { origin, monthlyBag }];
    onAddRework?.(task.id, {
      origin,
      monthlyBag,
      roundNumber: isClientRound({ origin, monthlyBag }) ? nextClientRound(task.reworks) : 0,
      reason,
      requestedBy: currentUser?.name || 'ECO',
      registeredByUserId: currentUser?.id,
      estimatedHours: hours
    });
    postMessage(reworkMessage(reworkLabel(list, list.length - 1), hours, reason), 'Devolvió', 'rework');
    setChangesOpen(false);
    const person = assignee?.name && assignee.name !== '-' && !/^sin /i.test(assignee.name) ? assignee.name.split(' ')[0] : '';
    showToast(person && !isCurrentUserCollaborator ? `Devuelta. ${person} ya la tiene en su agenda` : 'Devuelta. Ya está en la agenda');
  };
  const handleReopen = () => {
    if (!onUpdateTaskStatus || !task) return;
    logActivity('status_change', 'Tarea reabierta', 'Done', 'In Progress');
    onUpdateTaskStatus(task.id, 'In Progress');
    setChangesOpen(false);
    showToast('Tarea reabierta (En proceso)');
  };

  /** «Estado» a mano (§55.1): pasa por los mismos pasos que los botones, para no saltarse la revisión ni el motivo. */
  const handleManualStatus = (next: TaskStatus) => {
    if (!task || !onUpdateTaskStatus || next === task.status) return;
    if (next === 'Done' && reviewOn) {
      // Nadie aprueba lo suyo si le toca revisarlo a otra persona
      if (isCurrentUserCollaborator && !isCurrentUserLeadOrFollower) { showToast(`La aprueba ${reviewerNames || 'quien la revisa'}`); return; }
      handleApprove();
      return;
    }
    if ((task.status === 'Review' || task.status === 'Done') && (next === 'In Progress' || next === 'To Do') && canReturn) { setChangesOpen(true); return; }
    if (task.status === 'Done' && next === 'In Progress') { handleReopen(); return; }
    onUpdateTaskStatus(task.id, next);
    showToast(`Estado: ${next === 'Done' ? 'Completada' : next === 'Review' ? 'En revisión' : next === 'In Progress' ? 'En proceso' : 'Por hacer'}`);
  };

  const returnButton = (
    <button
      type="button"
      onClick={() => { setChangesOpen(!changesOpen); setClientFormOpen(false); }}
      aria-expanded={changesOpen}
      className="px-2 py-1 rounded-lg bg-white hover:bg-amber-50 text-amber-900 border border-amber-300 font-semibold text-[11px] flex items-center gap-1 transition-all cursor-pointer"
      title={withClient ? 'Devolverla a quien la hizo con lo que pidió el cliente' : 'Devolverla a quien la hizo con lo que hay que ajustar'}
    >
      <RotateCcw className="w-2.5 h-2.5" />
      <span>{withClient ? 'Pidió cambios' : 'Devolver'}</span>
    </button>
  );

  return (
    <div
      id="task-detail-modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
    >
      {/* Toast Notification */}
      {toastMessage && (
        <div
          id="task-detail-toast"
          className="fixed top-6 right-6 z-50 px-4 py-2.5 rounded-xl bg-[#0f172a] text-white text-xs font-bold shadow-xl border border-[#334155] flex items-center gap-2 animate-in slide-in-from-top-2"
        >
          <Sparkles className="w-4 h-4 text-[#d4ff4a]" />
          <span>{toastMessage}</span>
        </div>
      )}

      <div
        id="task-detail-modal-container"
        className="bg-white sm:rounded-2xl max-w-5xl w-full h-full sm:h-auto sm:max-h-[92vh] border-0 sm:border sm:border-[#e2e8f0] shadow-2xl overflow-hidden flex flex-col"
      >
        {/* ========================================================= */}
        {/* HEADER: Cliente > Proyecto > Frente | Title | Timer | + | 3-dots | X */}
        {/* ========================================================= */}
        <div
          id="task-detail-header"
          className="px-4 sm:px-6 py-3 sm:py-4 border-b border-[#f1f5f9] bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 lg:gap-3 shrink-0"
        >
          {/* Left: Interactive Breadcrumbs & Title */}
          <div className="space-y-1.5 flex-1 min-w-0">
            {/* Ronda 3: en celular y tablet la X va arriba a la derecha, en la línea de la ruta */}
            <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#64748b] min-w-0">
              <button
                type="button"
                onClick={() => {
                  if (onNavigateToClient && task.clientName) {
                    onNavigateToClient(task.clientName);
                  }
                }}
                title={`Ver cliente ${task.clientName || 'Cliente'}`}
                className="inline-flex items-center gap-1 font-bold text-[#501f92] hover:underline cursor-pointer transition-colors"
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>{task.clientName || 'Danone S.A.'}</span>
              </button>

              <span className="text-[#cbd5e1]">›</span>

              {!onNavigateToProject ? (
                <span className="font-semibold text-[#0f172a]" title="Tienes acceso a esta tarea, no a todo el proyecto">
                  {task.projectName || task.board}
                </span>
              ) : (
              <button
                type="button"
                onClick={() => {
                  const pName = task.projectName || task.board;
                  if (onNavigateToProject && pName) {
                    onNavigateToProject(pName);
                  }
                }}
                title={`Ver tareas del proyecto ${task.projectName || task.board}`}
                className="font-semibold text-[#0f172a] hover:text-[#501f92] hover:underline cursor-pointer transition-colors"
              >
                {task.projectName || task.board}
              </button>
              )}

              {/* Entregable: quien edita el proyecto puede pasarla a otro, como en producción (§55.3) */}
              {canManageTaskProject && deliverables.length > 1 && onUpdatePlacement ? (
                <>
                  <span className="text-[#cbd5e1]">›</span>
                  <select
                    aria-label="Entregable de la tarea"
                    value={currentDeliverable?.id || ''}
                    onChange={(e) => {
                      const del = deliverables.find((d) => d.id === e.target.value);
                      if (!del) return;
                      logActivity('placement_change', `Entregable: ${currentDeliverable?.name || 'sin entregable'} → ${del.name}`);
                      onUpdatePlacement(task.id, { deliverableId: del.id, frente: del.name, phase: undefined, fase: undefined });
                      showToast(`Ahora está en «${del.name}»`);
                    }}
                    className="max-w-[16rem] h-8 px-2 rounded-lg border border-[#e2e8f0] bg-white text-xs text-[#475569] truncate cursor-pointer hover:border-[#c4b5fd] focus:outline-none focus:border-[#501f92]"
                  >
                    {!currentDeliverable && <option value="">Sin entregable</option>}
                    {deliverables.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </>
              ) : deliverableName && (
                <>
                  <span className="text-[#cbd5e1]">›</span>
                  <span className="text-[#475569]">{deliverableName}</span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar tarea"
              title="Cerrar"
              className="lg:hidden -mt-1 -mr-1 p-2 rounded-xl text-[#64748b] hover:text-[#0f172a] hover:bg-[#f1f5f9] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
            </div>

            {isEditingTitle ? (
              <div className="flex items-center gap-2 mt-1">
                <input
                  type="text"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      if (onUpdateTitle && titleInput.trim()) {
                        onUpdateTitle(task.id, titleInput.trim());
                        showToast('Nombre de la tarea actualizado');
                      }
                      setIsEditingTitle(false);
                    } else if (e.key === 'Escape') {
                      setTitleInput(task.title);
                      setIsEditingTitle(false);
                    }
                  }}
                  autoFocus
                  className="w-full text-lg sm:text-xl font-extrabold text-[#0f172a] px-2.5 py-1 rounded-xl border border-[#501f92] bg-white focus:outline-none shadow-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (onUpdateTitle && titleInput.trim()) {
                      onUpdateTitle(task.id, titleInput.trim());
                      showToast('Nombre de la tarea actualizado');
                    }
                    setIsEditingTitle(false);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[#501f92] text-white text-xs font-bold hover:bg-[#381566] transition-colors cursor-pointer shrink-0"
                >
                  Guardar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTitleInput(task.title);
                    setIsEditingTitle(false);
                  }}
                  className="px-2.5 py-1.5 rounded-xl text-[#64748b] hover:bg-[#f1f5f9] text-xs font-semibold transition-colors cursor-pointer shrink-0"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 group/title">
                <h1 className="text-xl sm:text-2xl font-extrabold text-[#0f172a] tracking-tight truncate">
                  {task.title}
                </h1>
                {canManageTask && <button
                  type="button"
                  onClick={() => {
                    setTitleInput(task.title);
                    setIsEditingTitle(true);
                  }}
                  className="p-1 rounded-lg text-[#94a3b8] hover:text-[#501f92] hover:bg-[#f5f3ff] transition-colors cursor-pointer shrink-0"
                  title="Editar nombre de la tarea"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>}
              </div>
            )}
          </div>

          {/* Right: Actions Toolbar */}
          <div className="flex items-center gap-2 shrink-0 self-start lg:self-center">
            {/* Timer: solo íconos (▶ / ⏸ ⏹) + 🕒 carga manual, igual en toda ECO */}
            <TimerControls
              isRunning={isRunning}
              isPaused={Boolean(activeTimer?.isPaused)}
              onStart={() => {
                ensureInProgressOnCollaboratorAction();
                onStartTimer(task);
              }}
              onStop={onStopTimer}
              onPauseResume={onPauseResumeTimer}
              onManualLog={
                onOpenManualLog
                  ? () => {
                      ensureInProgressOnCollaboratorAction();
                      onOpenManualLog(task.id);
                    }
                  : undefined
              }
            />

            {/* ··· Menu dropdown */}
            <div className="relative" ref={menuRef}>
              <button
                id="task-options-menu-btn"
                onClick={() => setIsMenuOpen(!isMenuOpen)}
                aria-label="Más opciones"
                aria-expanded={isMenuOpen}
                className="p-2 rounded-xl bg-white hover:bg-[#f8fafc] text-[#64748b] border border-[#e2e8f0] transition-colors cursor-pointer"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {isMenuOpen && (
                <div className="absolute left-0 lg:left-auto lg:right-0 mt-1.5 w-48 rounded-2xl bg-white border border-[#e2e8f0] shadow-xl py-1.5 z-50 text-xs font-medium animate-in fade-in zoom-in-95 duration-100">
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(window.location.href);
                      showToast('Enlace de tarea copiado al portapapeles');
                      setIsMenuOpen(false);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-[#f8fafc] text-[#334155] flex items-center gap-2 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 text-[#64748b]" />
                    <span>Copiar enlace</span>
                  </button>

                  {onDuplicateTask && canManageTask && (
                    <button
                      onClick={() => {
                        onDuplicateTask(task.id);
                        showToast('Tarea duplicada: las horas se repartieron a la mitad. Asigna el colaborador de la copia.');
                        setIsMenuOpen(false);
                      }}
                      title="Para trabajo en paralelo: crea una copia y reparte las horas a la mitad"
                      className="w-full px-3.5 py-2 text-left hover:bg-[#f8fafc] text-[#334155] flex items-center gap-2 cursor-pointer"
                    >
                      <CopyPlus className="w-3.5 h-3.5 text-[#64748b]" />
                      <span>Duplicar tarea</span>
                    </button>
                  )}

                  {canManageTask && <button
                    onClick={() => {
                      if (onArchiveTask) onArchiveTask(task.id);
                      showToast('Tarea archivada');
                      setIsMenuOpen(false);
                      onClose();
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-[#f8fafc] text-[#334155] flex items-center gap-2 cursor-pointer"
                  >
                    <Archive className="w-3.5 h-3.5 text-[#64748b]" />
                    <span>Archivar tarea</span>
                  </button>}

                  {onDeleteTask && deleteBlockedReason && (
                    <div className="w-full px-3.5 py-2 text-left text-[#94a3b8] flex items-start gap-2 border-t border-[#f1f5f9] cursor-not-allowed" aria-disabled="true">
                      <Trash2 className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                      <span>Eliminar tarea<span className="block text-[10.5px] leading-snug">{deleteBlockedReason}</span></span>
                    </div>
                  )}
                  {onDeleteTask && !deleteBlockedReason && (
                    <button
                      onClick={() => {
                        // Pide confirmación: el primer clic pregunta, el segundo elimina
                        if (!confirmDelete) { setConfirmDelete(true); return; }
                        onDeleteTask(task.id);
                        showToast('Tarea eliminada');
                        setIsMenuOpen(false);
                        onClose();
                      }}
                      className={`w-full px-3.5 py-2 text-left flex items-center gap-2 cursor-pointer border-t border-[#f1f5f9] ${confirmDelete ? 'bg-[#dc2626] text-white font-bold' : 'hover:bg-[#fee2e2] text-[#dc2626]'}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{confirmDelete ? '¿Seguro? Clic para eliminar' : 'Eliminar tarea'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Close Button */}
            <button
              id="task-detail-close-btn"
              onClick={onClose}
              aria-label="Cerrar tarea"
              title="Cerrar"
              className="hidden lg:inline-flex p-2 rounded-xl text-[#64748b] hover:text-[#0f172a] hover:bg-[#f1f5f9] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ========================================================= */}
        {/* ATMOSPHERIC STATUS BANNER & WORKFLOW CONTEXT */}
        {/* ========================================================= */}
        <div
          id="task-status-atmospheric-banner"
          className={`px-4 sm:px-6 py-2.5 border-b text-xs flex flex-wrap items-center justify-between gap-2.5 transition-colors ${
            task.status === 'In Progress'
              ? 'bg-amber-500/10 border-amber-200 text-amber-950'
              : task.status === 'Review'
              ? 'bg-[#f5f3ff] border-[#ddd6fe] text-[#381566]'
              : task.status === 'Done'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-slate-50 border-slate-200 text-slate-700'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {task.status === 'In Progress' && (
              <>
                <span className="relative flex h-2.5 w-2.5 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500"></span>
                </span>
                <span className="font-bold px-2 py-0.5 rounded-lg bg-amber-100/90 text-amber-900 border border-amber-300 text-[11px] shrink-0">
                  🟡 EN PROCESO
                </span>
                <span className="text-[11px] text-amber-900/90 font-medium truncate sm:whitespace-normal">
                  La hace <strong className="font-semibold text-amber-950">{assignee.name}</strong>
                  {reviewOn ? <> · revisa <strong className="font-semibold text-amber-950">{reviewerNames || 'el líder del proyecto'}</strong></> : ' · sin revisión'}
                </span>
              </>
            )}

            {withClient && (
              <>
                <span className="font-bold px-2 py-0.5 rounded-lg bg-[#e0f2fe] text-[#075985] border border-[#bae6fd] text-[11px] flex items-center gap-1 shrink-0">
                  <Hourglass className="w-3 h-3" aria-hidden="true" />
                  <span>ESPERA AL CLIENTE</span>
                </span>
                <span className="text-[11px] text-[#0c4a6e] font-medium truncate sm:whitespace-normal">
                  {clientWaitText(task, todayIso, (iso) => formatNearDate(iso, todayIso))}
                  {canReturn && (
                    <button type="button" onClick={() => { setClientFormOpen(!clientFormOpen); setChangesOpen(false); }} className="ml-1.5 font-semibold text-[#501f92] underline underline-offset-2 cursor-pointer">Cambiar fecha</button>
                  )}
                </span>
              </>
            )}

            {task.status === 'Review' && !withClient && (
              <>
                <span className="font-bold px-2 py-0.5 rounded-lg bg-[#ede9fe] text-[#501f92] border border-[#c4b5fd] text-[11px] flex items-center gap-1 shrink-0">
                  <Eye className="w-3 h-3 text-[#501f92]" />
                  <span>🔍 EN REVISIÓN</span>
                </span>
                <span className="text-[11px] text-[#381566] font-medium truncate sm:whitespace-normal">
                  {(task.deliverables || []).length ? `${assignee.name.split(' ')[0]} la entregó` : <>La hace <strong className="font-semibold">{assignee.name}</strong></>} · revisa <strong className="font-semibold">{reviewerNames || 'el líder del proyecto'}</strong>
                </span>
              </>
            )}

            {task.status === 'Done' && (
              <>
                <span className="font-bold px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-900 border border-emerald-300 text-[11px] flex items-center gap-1 shrink-0">
                  <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                  <span>🟢 COMPLETADA</span>
                </span>
                <span className="text-[11px] text-emerald-900/90 font-medium truncate sm:whitespace-normal">
                  {task.clientReview ? 'Aprobada por el cliente.' : task.approvedBy ? <>Aprobada por <strong className="font-semibold">{task.approvedBy.split(' ')[0]}</strong>.</> : 'Completada.'}
                </span>
              </>
            )}

            {task.status === 'To Do' && (
              <>
                <span className="font-bold px-2 py-0.5 rounded-lg bg-slate-200 text-slate-800 border border-slate-300 text-[11px] shrink-0">
                  ⚪ POR HACER
                </span>
                <span className="text-[11px] text-slate-600 font-medium truncate sm:whitespace-normal">
                  La hace <strong className="font-semibold text-slate-800">{assignee.name}</strong>{reviewOn ? <> · revisa <strong className="font-semibold text-slate-800">{reviewerNames || 'el líder del proyecto'}</strong></> : ' · sin revisión'}
                </span>
              </>
            )}
          </div>

          {/* Un solo botón según el momento (§15.3) */}
          <div className="relative flex items-center gap-2 shrink-0">
            {task.status === 'To Do' && isCurrentUserCollaborator && (
              <button
                type="button"
                onClick={handleStartTask}
                title="También se inicia sola al arrancar el cronómetro"
                className="px-2.5 py-1 rounded-lg bg-[#501f92] hover:bg-[#381566] text-white font-bold text-[11px] flex items-center gap-1 transition-all cursor-pointer shadow-2xs"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>Iniciar tarea</span>
              </button>
            )}

            {task.status === 'In Progress' && isCurrentUserCollaborator && (
              <button
                type="button"
                onClick={handleOpenDelivery}
                className={`px-2.5 py-1 rounded-lg ${reviewOn ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700'} text-white font-bold text-[11px] flex items-center gap-1 transition-all cursor-pointer shadow-2xs`}
                title={reviewOn ? `Entregar para que ${reviewerNames || 'el revisor'} la revise` : 'Terminar la tarea (sin revisión)'}
              >
                {reviewOn ? <Send className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                <span>{reviewOn ? 'Entregar →' : 'Terminar'}</span>
              </button>
            )}

            {(task.status === 'To Do' || task.status === 'In Progress') && !isCurrentUserCollaborator && isCurrentUserLeadOrFollower && reviewOn && waitingForChanges && (
              <span className="text-[11px] font-semibold text-amber-900 bg-amber-100/80 px-2.5 py-1 rounded-lg border border-amber-200">
                Esperando ajustes de {assignee.name.split(' ')[0]}
              </span>
            )}

            {/* «Aprobar» solo aparece cuando quien la hace la entregó a revisión (27 Nov 2026). Antes de eso,
                quien revisa no ve ningún botón ni texto: el banner ya dice el estado. */}

            {task.status === 'Review' && (
              withClient ? (canReturn && (
                <div className="flex items-center gap-1.5">
                  {returnButton}
                  <button
                    type="button"
                    onClick={handleApprove}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1 transition-all cursor-pointer shadow-2xs"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    <span>El cliente aprobó</span>
                  </button>
                </div>
              )) : isCurrentUserLeadOrFollower ? (
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  {returnButton}
                  {!isInternalTask && onSendToClient && (
                    <button
                      type="button"
                      onClick={() => { setClientFormOpen(!clientFormOpen); setChangesOpen(false); }}
                      aria-expanded={clientFormOpen}
                      title="Ya la aprobamos nosotros y falta que responda el cliente"
                      className="px-2 py-1 rounded-lg bg-white hover:bg-[#f5f3ff] text-[#501f92] border border-[#c4b5fd] font-semibold text-[11px] flex items-center gap-1 transition-all cursor-pointer"
                    >
                      <Send className="w-2.5 h-2.5" />
                      <span>Enviar al cliente</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleApprove}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1 transition-all cursor-pointer shadow-2xs"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Aprobar y completar</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-[#501f92] bg-[#ede9fe] px-2.5 py-1 rounded-lg border border-[#ddd6fe]">
                    Esperando a {reviewerNames || 'el revisor'}
                  </span>
                  {/* Un responsable del proyecto también puede devolverla (§65); aprobar es de quien revisa */}
                  {canReturn && returnButton}
                </div>
              )
            )}

            {task.status === 'Done' && canReturn && returnButton}
            {task.status === 'Done' && !canReturn && isCurrentUserCollaborator && (
              <button
                type="button"
                onClick={handleReopen}
                className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold text-[11px] flex items-center gap-1 transition-all cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Reabrir</span>
              </button>
            )}
            {changesOpen && canReturn && (task.status === 'Review' || task.status === 'Done') && (
              <ReturnTaskForm
                key={task.id}
                task={task}
                initialOrigin={withClient ? 'client' : undefined}
                isInternal={isInternalTask}
                isFee={isFeeTask}
                includedRounds={includedReworkRounds}
                onCancel={() => setChangesOpen(false)}
                onSubmit={handleReturn}
                onJustReopen={task.status === 'Done' ? handleReopen : undefined}
              />
            )}
            {clientFormOpen && task.status === 'Review' && (
              <ClientWaitForm
                key={`${task.id}-client`}
                editing={withClient}
                minDate={todayIso}
                initialDate={withClient && task.clientReview!.expectedDate >= todayIso ? task.clientReview!.expectedDate : addBusinessDays(todayIso, 3)}
                next={(tasksList || []).find((t) => !isTaskFinished(t) && dependencyIdsOf(t).includes(task.id))?.title}
                onCancel={() => setClientFormOpen(false)}
                onSubmit={handleSendToClient}
              />
            )}
          </div>
        </div>

        {/* Quien revisa no estará el día de la revisión: ECO sugiere quién la reemplaza (§33.4) */}
        {reviewerAway && task.status !== 'Done' && (
          <div className="px-4 sm:px-6 py-2 border-b border-[#fde68a] bg-[#fffbeb] text-[11px] text-[#78350f] flex flex-wrap items-center justify-between gap-2">
            <span>
              🌴 <strong>{awayNames}</strong> no {reviewerAway.absent.length > 1 ? 'estarán' : 'estará'} para revisar esta tarea: no está hasta el {formatDayMonth(reviewerAway.until)}.
              {reviewerAway.substitute ? ` ${reviewerAway.substitute.name.split(' ')[0]} puede revisarla mientras tanto.` : ' Elige a otra persona en «Revisa».'}
            </span>
            {reviewerAway.substitute && canManageReview ? (
              <button
                type="button"
                onClick={() => { const person = reviewerAway.substitute!; setCover(coverFrom(reviewerAway, person)); showToast(`Revisa ${person.name.split(' ')[0]} hasta el ${formatDayMonth(reviewerAway.until)}`); }}
                className="px-2.5 py-1 rounded-lg bg-[#78350f] text-white font-bold cursor-pointer"
              >
                Reemplazar por {reviewerAway.substitute.name.split(' ')[0]}
              </button>
            ) : (
              !canManageReview && <span className="font-semibold">ECO le avisó al líder del proyecto.</span>
            )}
          </div>
        )}

        {praising && praising.taskId === task.id && task.status === 'Done' && (
          <PraiseStrip key={praising.commentId} firstTime={praising.first} names={praising.names} onSend={handlePraise} onClose={() => setPraising(null)} />
        )}
        {notice && <div className="px-4 sm:px-6 pt-3 shrink-0">{notice}</div>}

        {/* ========================================================= */}
        {/* MAIN BODY: 2 Columns on Desktop & Tablet Landscape, Single Responsive View on Mobile & Tablet Portrait */}
        {/* ========================================================= */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-[#f1f5f9] overflow-hidden">
          {/* --------------------------------------------------------- */}
          {/* LEFT: FEED & DELIVERABLES (Desktop/Tablet: 7-8 cols, Mobile/Portrait: when tab !== 'info') */}
          {/* --------------------------------------------------------- */}
          <div className={`${activeTab === 'info' ? 'hidden md:flex' : 'flex'} md:col-span-7 lg:col-span-8 p-4 sm:p-6 flex-col justify-between space-y-6 overflow-y-auto max-h-full`}>
            <div className="space-y-5">
              {/* Tabs Navigation Header (en celular se desplaza de lado) */}
              <div className="flex items-center gap-4 sm:gap-6 border-b border-[#e2e8f0] overflow-x-auto whitespace-nowrap [scrollbar-width:none] -mx-1 px-1">
                <button
                  id="tab-mensajes-btn"
                  onClick={() => setActiveTab('mensajes')}
                  className={`pb-2.5 text-xs sm:text-sm font-bold transition-all cursor-pointer relative ${
                    activeTab === 'mensajes'
                      ? 'text-[#501f92] font-extrabold'
                      : 'text-[#64748b] hover:text-[#0f172a]'
                  }`}
                >
                  <span>Mensajes</span>
                  {activeTab === 'mensajes' && (
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#501f92] rounded-full" />
                  )}
                </button>

                <button
                  id="tab-entregables-btn"
                  onClick={() => setActiveTab('entregables')}
                  className={`pb-2.5 text-xs sm:text-sm font-bold transition-all cursor-pointer relative ${
                    activeTab === 'entregables'
                      ? 'text-[#501f92] font-extrabold'
                      : 'text-[#64748b] hover:text-[#0f172a]'
                  }`}
                >
                  <span>Entregables</span>
                  {activeTab === 'entregables' && (
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#501f92] rounded-full" />
                  )}
                </button>

                <button
                  id="tab-actividad-btn"
                  onClick={() => setActiveTab('actividad')}
                  className={`pb-2.5 text-xs sm:text-sm font-bold transition-all cursor-pointer relative ${
                    activeTab === 'actividad'
                      ? 'text-[#501f92] font-extrabold'
                      : 'text-[#64748b] hover:text-[#0f172a]'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <span>Actividad</span>
                    {allActivities.length > 0 && (
                      <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[#f1f5f9] text-[#475569] font-mono">
                        {allActivities.length}
                      </span>
                    )}
                  </span>
                  {activeTab === 'actividad' && (
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#501f92] rounded-full" />
                  )}
                </button>

                {/* Mobile & Small Screen Tab for Info & Tiempos */}
                <button
                  id="tab-info-btn"
                  onClick={() => setActiveTab('info')}
                  className={`md:hidden pb-2.5 text-xs sm:text-sm font-bold transition-all cursor-pointer relative ${
                    activeTab === 'info'
                      ? 'text-[#501f92] font-extrabold'
                      : 'text-[#64748b] hover:text-[#0f172a]'
                  }`}
                >
                  <span>Info</span>
                  {activeTab === 'info' && (
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#501f92] rounded-full" />
                  )}
                </button>
              </div>

              {/* --------------------------------------------------- */}
              {/* TAB 1: MENSAJES (Conversation & Requirement Feed) */}
              {/* --------------------------------------------------- */}
              {activeTab === 'mensajes' && (
                <div id="tab-mensajes-content" className="space-y-4">
                  {/* Dedicated Initial Requirement Box if present on task */}
                  {task.description && (
                    <div className="p-4 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] space-y-2">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="text-[11px] font-extrabold text-[#501f92] uppercase tracking-wider flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-[#501f92]" /> Requerimiento inicial
                        </span>
                        <div className="flex items-center gap-2 text-[10px] text-[#64748b]">
                          {requestedBy && (
                            <span className="flex items-center gap-1">
                              <span className="text-[#94a3b8]">Solicitada por:</span>
                              <span className="font-semibold text-[#0f172a]">{requestedBy}</span>
                            </span>
                          )}
                          <span className="text-[#cbd5e1]">·</span>
                          <span className="text-[#94a3b8]">
                            {task.date || 'Inicio de tarea'}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs text-[#334155] leading-relaxed whitespace-pre-wrap">
                        {task.description}
                      </p>
                    </div>
                  )}

                  {/* Messages Stream */}
                  {chatMessages.length === 0 ? (
                    <div className="py-8 text-center text-xs text-[#64748b]">
                      <MessageSquare className="w-6 h-6 mx-auto mb-2 text-[#cbd5e1]" />
                      <p>Aún no hay mensajes</p>
                    </div>
                  ) : (
                    <div className="space-y-3 max-h-[52vh] overflow-y-auto pr-1">
                      {chatMessages.map((msg) => {
                        // System Event
                        if (msg.isSystem) {
                          return (
                            <div
                              key={msg.id}
                              className="flex items-center gap-3 p-2.5 rounded-xl bg-[#f8fafc] border border-[#f1f5f9] text-xs text-[#64748b]"
                            >
                              <div className="w-6 h-6 rounded-full bg-[#f3e8ff] text-[#501f92] flex items-center justify-center font-bold shrink-0">
                                <Bot className="w-3.5 h-3.5" />
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-[#0f172a]">Sistema</span>
                                <span className="text-[11px] text-[#94a3b8]">{msg.timestamp}</span>
                              </div>
                              <span className="text-[#334155] font-medium ml-1">· {msg.content}</span>
                            </div>
                          );
                        }

                        const isEditingThisMsg = editingMessageId === msg.id;
                        const isDeletingThisMsg = deleteConfirmMessageId === msg.id;

                        // User / Collaborator / Revisor Message
                        return (
                          <div
                            key={msg.id}
                            className="group relative flex items-start gap-3 p-3.5 rounded-2xl bg-[#f8fafc] hover:bg-[#fbfcfe] border border-[#e2e8f0] text-xs hover:border-[#cbd5e1] transition-all shadow-2xs"
                          >
                            {/* Avatar */}
                            <div
                              className={`w-8 h-8 rounded-full ${
                                msg.authorAvatarBg || 'bg-[#501f92]'
                              } text-white flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 shadow-2xs`}
                            >
                              {msg.authorInitials}
                            </div>

                            {/* Message Body */}
                            <div className="flex-1 min-w-0 space-y-2">
                              {/* Author header */}
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold text-[#0f172a]">{msg.authorName}</span>
                                  {msg.authorRoleLabel && (
                                    <>
                                      <span className="text-[#94a3b8]">·</span>
                                      <span className="text-[#64748b] font-medium">{msg.authorRoleLabel}</span>
                                    </>
                                  )}
                                  {msg.isInitialRequirement && (
                                    <span className="px-2 py-0.5 rounded-full bg-[#f5f3ff] text-[#501f92] font-extrabold text-[10px] border border-[#ddd6fe]">
                                      Requerimiento inicial
                                    </span>
                                  )}
                                  {msg.isEdited && (
                                    <span
                                      className="text-[10px] text-[#94a3b8] italic ml-1"
                                      title={msg.editedAt || 'Mensaje editado'}
                                    >
                                      (editado)
                                    </span>
                                  )}
                                </div>
                                <span className="text-[10px] text-[#94a3b8]">{msg.timestamp}</span>
                              </div>

                              {/* Inline Edit Form */}
                              {isEditingThisMsg ? (
                                <div className="space-y-2 pt-1">
                                  <textarea
                                    value={editingMessageContent}
                                    onChange={(e) => setEditingMessageContent(e.target.value)}
                                    rows={3}
                                    className="w-full p-2.5 rounded-xl border border-[#501f92] bg-white text-xs text-[#0f172a] focus:outline-none focus:ring-1 focus:ring-[#501f92]"
                                  />
                                  <div className="flex items-center justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setEditingMessageId(null)}
                                      className="px-3 py-1 rounded-lg text-xs font-semibold text-[#64748b] hover:bg-[#e2e8f0] cursor-pointer"
                                    >
                                      Cancelar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleSaveEditMessage(msg.id)}
                                      className="px-3 py-1 rounded-lg text-xs font-bold text-white bg-[#501f92] hover:bg-[#381566] cursor-pointer"
                                    >
                                      Guardar cambios
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                /* Regular Content */
                                <div className="text-xs text-[#334155] leading-relaxed">
                                  {renderMessageContent(msg.content)}
                                </div>
                              )}

                              {/* Delete confirmation banner */}
                              {isDeletingThisMsg && (
                                <div className="p-2.5 rounded-xl bg-[#fef2f2] border border-[#fecaca] flex items-center justify-between gap-2">
                                  <span className="text-xs font-medium text-[#b91c1c]">
                                    ¿Eliminar este comentario? Esta acción no se puede deshacer.
                                  </span>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => setDeleteConfirmMessageId(null)}
                                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[#64748b] hover:bg-white cursor-pointer"
                                    >
                                      Cancelar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteMessage(msg.id)}
                                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-white bg-[#ef4444] hover:bg-[#dc2626] cursor-pointer"
                                    >
                                      Eliminar
                                    </button>
                                  </div>
                                </div>
                              )}

                              {/* Rich Attachments Section */}
                              {((msg.attachments && msg.attachments.length > 0) || (msg.links && msg.links.length > 0) || msg.attachedFile) && (
                                <div className="space-y-2 pt-1.5">
                                  {/* Legacy Links & Attached File support */}
                                  {msg.links && msg.links.length > 0 && (
                                    <div className="space-y-1.5">
                                      {msg.links.map((link, lIdx) => (
                                        <a
                                          key={lIdx}
                                          href={`https://${link.url}`}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="flex items-center gap-3 p-2.5 rounded-xl bg-white border border-[#e2e8f0] hover:border-[#501f92] transition-colors group/link cursor-pointer max-w-md shadow-2xs"
                                        >
                                          <div className="w-7 h-7 rounded-lg bg-[#f5f3ff] text-[#501f92] flex items-center justify-center shrink-0 font-bold">
                                            <Sparkles className="w-4 h-4" />
                                          </div>
                                          <div className="min-w-0 flex-1">
                                            <span className="block font-bold text-[#0f172a] text-xs truncate group-hover/link:text-[#501f92]">
                                              {link.title}
                                            </span>
                                            <span className="block text-[10px] text-[#64748b] truncate font-mono">
                                              {link.url}
                                            </span>
                                          </div>
                                          <ExternalLink className="w-3.5 h-3.5 text-[#94a3b8] group-hover/link:text-[#501f92] shrink-0" />
                                        </a>
                                      ))}
                                    </div>
                                  )}

                                  {msg.attachedFile && (
                                    <div className="flex items-center gap-2 p-2 rounded-xl bg-white border border-[#e2e8f0] text-xs max-w-xs">
                                      <FileText className="w-4 h-4 text-[#501f92]" />
                                      <span className="font-semibold text-[#0f172a] truncate">{msg.attachedFile.name}</span>
                                      <span className="text-[10px] text-[#94a3b8]">({msg.attachedFile.size})</span>
                                    </div>
                                  )}

                                  {/* Upgraded Attachments Array */}
                                  {msg.attachments && msg.attachments.length > 0 && (
                                    <div className="space-y-2">
                                      {/* Image attachments gallery */}
                                      {msg.attachments.some((a) => a.type === 'image') && (
                                        <div className="flex flex-wrap gap-2 pt-1">
                                          {msg.attachments
                                            .filter((a) => a.type === 'image')
                                            .map((att) => (
                                              <div
                                                key={att.id}
                                                onClick={() =>
                                                  setLightboxImage({
                                                    url: att.previewUrl || att.url || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=1000&auto=format&fit=crop&q=80',
                                                    title: att.name
                                                  })
                                                }
                                                className="group/img relative w-24 h-24 sm:w-28 sm:h-28 rounded-xl overflow-hidden border border-[#e2e8f0] bg-black/5 cursor-pointer hover:shadow-md transition-all shrink-0"
                                              >
                                                <img
                                                  src={att.previewUrl || att.url || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=500&auto=format&fit=crop&q=80'}
                                                  alt={att.name}
                                                  className="w-full h-full object-cover group-hover/img:scale-105 transition-transform duration-200"
                                                  referrerPolicy="no-referrer"
                                                />
                                                <div className="absolute inset-0 bg-black/30 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center text-white">
                                                  <Eye className="w-5 h-5" />
                                                </div>
                                                <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/70 to-transparent p-1.5 text-[9px] text-white truncate">
                                                  {att.name}
                                                </div>
                                              </div>
                                            ))}
                                        </div>
                                      )}

                                      {/* Link and File attachments */}
                                      <div className="space-y-1.5 max-w-md">
                                        {msg.attachments
                                          .filter((a) => a.type !== 'image')
                                          .map((att) => {
                                            if (att.type === 'link') {
                                              const isFigma = att.url?.includes('figma.com');
                                              const isDrive = att.url?.includes('drive.google.com') || att.url?.includes('docs.google.com');
                                              const isLoom = att.url?.includes('loom.com');
                                              const isGithub = att.url?.includes('github.com');

                                              return (
                                                <a
                                                  key={att.id}
                                                  href={att.url}
                                                  target="_blank"
                                                  rel="noreferrer"
                                                  className="flex items-center gap-3 p-2.5 rounded-xl bg-white border border-[#e2e8f0] hover:border-[#501f92] hover:shadow-xs transition-all group/link cursor-pointer"
                                                >
                                                  <div
                                                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 font-bold ${
                                                      isFigma
                                                        ? 'bg-[#fdf2f8] text-[#db2777]'
                                                        : isDrive
                                                        ? 'bg-[#f0fdf4] text-[#16a34a]'
                                                        : isLoom
                                                        ? 'bg-[#f0f9ff] text-[#0284c7]'
                                                        : isGithub
                                                        ? 'bg-[#f8fafc] text-[#0f172a]'
                                                        : 'bg-[#f5f3ff] text-[#501f92]'
                                                    }`}
                                                  >
                                                    {isFigma ? (
                                                      <Sparkles className="w-4 h-4" />
                                                    ) : isDrive ? (
                                                      <FolderKanban className="w-4 h-4" />
                                                    ) : (
                                                      <Link2 className="w-4 h-4" />
                                                    )}
                                                  </div>
                                                  <div className="min-w-0 flex-1">
                                                    <span className="block font-bold text-[#0f172a] text-xs truncate group-hover/link:text-[#501f92]">
                                                      {att.name}
                                                    </span>
                                                    <span className="block text-[10px] text-[#64748b] truncate font-mono">
                                                      {att.url}
                                                    </span>
                                                  </div>
                                                  <ExternalLink className="w-3.5 h-3.5 text-[#94a3b8] group-hover/link:text-[#501f92] shrink-0" />
                                                </a>
                                              );
                                            }

                                            // Document / File item
                                            return (
                                              <div
                                                key={att.id}
                                                className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white border border-[#e2e8f0] text-xs"
                                              >
                                                <div className="flex items-center gap-2 min-w-0">
                                                  <div className="w-7 h-7 rounded-lg bg-[#f1f5f9] text-[#475569] flex items-center justify-center shrink-0">
                                                    <FileText className="w-4 h-4 text-[#501f92]" />
                                                  </div>
                                                  <div className="min-w-0">
                                                    <span className="font-semibold text-[#0f172a] truncate block">
                                                      {att.name}
                                                    </span>
                                                    {att.size && (
                                                      <span className="text-[10px] text-[#94a3b8] block">
                                                        {att.size}
                                                      </span>
                                                    )}
                                                  </div>
                                                </div>
                                                <button
                                                  type="button"
                                                  onClick={() => showToast(`Descargando ${att.name}`)}
                                                  className="p-1.5 rounded-lg text-[#64748b] hover:text-[#501f92] hover:bg-[#f1f5f9] transition-colors cursor-pointer shrink-0"
                                                  title="Descargar archivo"
                                                >
                                                  <Download className="w-3.5 h-3.5" />
                                                </button>
                                              </div>
                                            );
                                          })}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* Reactions Row */}
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                {msg.reactions &&
                                  msg.reactions.map((react) => {
                                    const hasReacted = react.users.includes(meName);
                                    return (
                                      <button
                                        key={react.emoji}
                                        type="button"
                                        onClick={() => handleToggleReaction(msg.id, react.emoji)}
                                        title={`Reaccionaron: ${react.users.join(', ')}`}
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                                          hasReacted
                                            ? 'bg-[#f5f3ff] border-[#8a4dff] text-[#501f92] shadow-2xs'
                                            : 'bg-white border-[#e2e8f0] text-[#64748b] hover:border-[#cbd5e1]'
                                        }`}
                                      >
                                        <span>{react.emoji}</span>
                                        <span className="text-[11px] font-mono">{react.count}</span>
                                      </button>
                                    );
                                  })}

                                {/* Reaccionar: más usados + ver todos; se cierra al hacer clic afuera (ronda 2) */}
                                <EmojiPopover
                                  trigger={<Smile className="w-3.5 h-3.5" />}
                                  triggerTitle="Añadir reacción"
                                  triggerClassName="p-1 rounded-full text-[#94a3b8] hover:text-[#501f92] hover:bg-white border border-transparent hover:border-[#e2e8f0] transition-colors cursor-pointer text-xs"
                                  onPick={(emoji) => handleToggleReaction(msg.id, emoji)}
                                />
                              </div>
                            </div>

                            {/* Hover Actions Toolbar (Top Right) */}
                            <div className="opacity-0 group-hover:opacity-100 transition-opacity absolute right-2.5 top-2.5 flex items-center gap-0.5 bg-white/90 backdrop-blur-xs p-1 rounded-xl border border-[#e2e8f0] shadow-2xs z-10">
                              {/* Quick reaction shortcut */}
                              <button
                                type="button"
                                onClick={() => handleToggleReaction(msg.id, '👍')}
                                className="p-1 hover:bg-[#f1f5f9] rounded-lg text-xs cursor-pointer"
                                title="Me gusta"
                              >
                                👍
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleReaction(msg.id, '❤️')}
                                className="p-1 hover:bg-[#f1f5f9] rounded-lg text-xs cursor-pointer"
                                title="Amor"
                              >
                                ❤️
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleReaction(msg.id, '🚀')}
                                className="p-1 hover:bg-[#f1f5f9] rounded-lg text-xs cursor-pointer"
                                title="Cohete"
                              >
                                🚀
                              </button>

                              {/* 3-dots Menu for Edit / Delete */}
                              <div className="relative">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOpenMsgMenuId(openMsgMenuId === msg.id ? null : msg.id)
                                  }
                                  className="p-1 text-[#64748b] hover:text-[#0f172a] hover:bg-[#f1f5f9] rounded-lg cursor-pointer transition-colors"
                                >
                                  <MoreVertical className="w-3.5 h-3.5" />
                                </button>

                                {openMsgMenuId === msg.id && (
                                  <div className="absolute right-0 top-full mt-1 w-36 rounded-xl bg-white border border-[#e2e8f0] shadow-xl py-1 z-30 text-xs animate-in fade-in duration-100">
                                    <button
                                      type="button"
                                      onClick={() => handleStartEditMessage(msg)}
                                      className="w-full px-3 py-1.5 text-left text-[#334155] hover:bg-[#f8fafc] flex items-center gap-2 cursor-pointer"
                                    >
                                      <Edit2 className="w-3.5 h-3.5 text-[#64748b]" />
                                      <span>Editar</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setDeleteConfirmMessageId(msg.id);
                                        setOpenMsgMenuId(null);
                                      }}
                                      className="w-full px-3 py-1.5 text-left text-[#ef4444] hover:bg-[#fef2f2] flex items-center gap-2 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>Eliminar</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* --------------------------------------------------- */}
              {/* TAB 2: ENTREGABLES (Formal Delivery & Approval) */}
              {/* --------------------------------------------------- */}
              {activeTab === 'entregables' && (
                <div id="tab-entregables-content" className="space-y-5">
                  {(task.deliverables || []).length > 0 && (
                    <div className="space-y-2 text-xs">
                      <h3 className="font-extrabold text-sm text-[#0f172a]">Entregas</h3>
                      {[...(task.deliverables || [])].reverse().map((d) => (
                        <div key={d.id} className="p-3 rounded-xl border border-[#e2e8f0] bg-white space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#0f172a] truncate">{d.submittedBy} · {d.submittedAt}</span>
                            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${d.status === 'approved' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : d.status === 'changes_requested' ? 'bg-amber-50 text-amber-900 border border-amber-200' : 'bg-[#f5f3ff] text-[#501f92] border border-[#ddd6fe]'}`}>
                              {d.status === 'approved' ? 'Aprobada' : d.status === 'changes_requested' ? 'Con ajustes' : 'Entregada'}
                            </span>
                          </div>
                          {d.notes && <p className="text-[#334155]">{d.notes}</p>}
                          {d.url && (/^https?:/.test(d.url) ? <a href={d.url} target="_blank" rel="noreferrer" className="text-[#501f92] font-semibold hover:underline break-all">{d.url}</a> : <p className="text-[#64748b]">📎 {d.url}</p>)}
                          {d.stepOfTaskTitle && <p className="text-[#64748b]">Paso de: <strong>{d.stepOfTaskTitle}</strong></p>}
                          {d.changesNote && <p className="text-amber-900">🔁 Ajustes: {d.changesNote}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                  {(isCurrentUserCollaborator || !assignee?.name) && (task.status === 'To Do' || task.status === 'In Progress') ? (
                  <div className="p-4 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] space-y-4 text-xs">
                    <div>
                      <h3 className="font-extrabold text-sm text-[#0f172a]">{reviewOn ? 'Entregar' : 'Terminar'}</h3>
                      <p className="text-[11px] text-[#64748b] mt-0.5">
                        {reviewOn
                          ? `Cuenta en una línea qué hiciste. Se avisa a ${reviewerNames || 'quien revisa'}, que aprueba o pide ajustes. El enlace y el archivo son opcionales.`
                          : 'Esta tarea no tiene revisión: al enviar, queda terminada. Cuenta en una línea qué hiciste.'}
                      </p>
                    </div>

                    <form onSubmit={handleSubmitDeliverable} className="space-y-3.5">
                      {/* Comentario de entrega opcional */}
                      <div>
                        <label className="block font-bold text-[#334155] mb-1">
                          ¿Qué hiciste? <span className="text-[#dc2626]">*</span>
                        </label>
                        <div className="relative">
                          <textarea
                            ref={deliveryNotesRef}
                            rows={2}
                            placeholder="Una línea basta. Ej.: Ajusté el home y dejé las vistas en Figma. Usa @ para mencionar a alguien…"
                            value={deliverableNotes}
                            onChange={handleDeliveryNotesChange}
                            onKeyDown={(e) => e.key === 'Escape' && deliveryMention && (e.stopPropagation(), setDeliveryMention(null))}
                            onBlur={() => setTimeout(() => setDeliveryMention(null), 150)}
                            className="w-full p-2.5 rounded-xl border border-[#e2e8f0] bg-white text-xs text-[#0f172a] focus:outline-none focus:border-[#501f92] resize-none"
                          />
                          {deliveryMention && (() => {
                            const q = deliveryMention.query.toLowerCase();
                            const matches = TEAM_MEMBERS_POOL.filter((m) => m.name.toLowerCase().includes(q) || m.role.toLowerCase().includes(q)).slice(0, 8);
                            return (
                              <div className="absolute top-full left-0 mt-1 w-72 max-h-56 overflow-y-auto rounded-2xl bg-white border border-[#e2e8f0] shadow-xl py-1.5 z-40 text-xs">
                                <div className="px-3 py-1 text-[10px] font-extrabold text-[#501f92] uppercase tracking-wider flex items-center gap-1.5 border-b border-[#f1f5f9] pb-1.5 mb-1">
                                  <AtSign className="w-3 h-3" /> Mencionar miembro del equipo
                                </div>
                                {matches.length === 0 ? (
                                  <div className="px-3 py-2 text-[#94a3b8] text-[11px]">No se encontraron miembros</div>
                                ) : (
                                  matches.map((m) => (
                                    <button
                                      key={m.name}
                                      type="button"
                                      onMouseDown={(e) => e.preventDefault()}
                                      onClick={() => insertDeliveryMention(m.name)}
                                      className="w-full px-3 py-1.5 text-left hover:bg-[#f8fafc] flex items-center justify-between gap-2 cursor-pointer"
                                    >
                                      <span className="font-bold text-[#0f172a] truncate">{m.name}</span>
                                      <span className="text-[10px] text-[#64748b] shrink-0">{m.role}</span>
                                    </button>
                                  ))
                                )}
                              </div>
                            );
                          })()}
                        </div>
                        <p className="text-[10px] text-[#64748b] mt-1">Es lo único obligatorio. Las personas mencionadas reciben un aviso{reviewOn ? ' junto con quien revisa' : ''}.</p>
                      </div>

                      {/* URL / Enlace */}
                      <div>
                        <label className="block font-bold text-[#334155] mb-1">Enlace (opcional)</label>
                        <div className="relative">
                          <input
                            type="url"
                            placeholder="https://figma.com/file/..., https://drive.google.com/..., https://github.com/..."
                            value={deliverableUrl}
                            onChange={(e) => setDeliverableUrl(e.target.value)}
                            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#e2e8f0] bg-white text-xs text-[#0f172a] focus:outline-none focus:border-[#501f92] shadow-2xs"
                          />
                          <Link2 className="w-4 h-4 text-[#94a3b8] absolute left-3 top-2.5" />
                        </div>
                      </div>

                      {/* Opción de subir archivo */}
                      <div>
                        <label className="block font-bold text-[#334155] mb-1">Archivo (opcional)</label>
                        <label className="border-2 border-dashed border-[#cbd5e1] hover:border-[#501f92] bg-white rounded-xl p-3.5 flex items-center justify-center gap-2.5 cursor-pointer transition-colors text-center">
                          <UploadCloud className="w-5 h-5 text-[#501f92]" />
                          <div className="text-left">
                            <span className="font-bold text-[#0f172a] text-xs block">
                              {uploadedFileName || 'Haz clic para seleccionar o arrastra un archivo'}
                            </span>
                            <span className="text-[10px] text-[#64748b]">PNG, JPG, PDF, ZIP hasta 25MB</span>
                          </div>
                          <input
                            type="file"
                            className="hidden"
                            onChange={(e) => {
                              if (e.target.files && e.target.files[0]) {
                                setUploadedFileName(e.target.files[0].name);
                              }
                            }}
                          />
                        </label>
                      </div>

                      {/* Es un paso de otra tarea (§33.3) */}
                      <div className="p-3 rounded-xl bg-white border border-[#e2e8f0] space-y-2">
                        <label className="flex items-center gap-2 font-bold text-[#334155] cursor-pointer">
                          <input type="checkbox" checked={isStepOf} onChange={(e) => setIsStepOf(e.target.checked)} className="rounded accent-[#501f92]" />
                          Es un paso de otra tarea
                        </label>
                        {isStepOf && (
                          <select
                            value={stepOfTaskId}
                            onChange={(e) => setStepOfTaskId(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-[#e2e8f0] bg-white text-xs text-[#0f172a] focus:outline-none focus:border-[#501f92]"
                          >
                            <option value="">Elige la tarea a la que alimenta…</option>
                            {tasksList
                              .filter((t) => t.id !== task.id && t.projectName === task.projectName && !t.isArchived)
                              .map((t) => (
                                <option key={t.id} value={t.id}>{t.title}</option>
                              ))}
                          </select>
                        )}
                        {isStepOf && <p className="text-[10px] text-[#64748b]">El resultado final vive en esa tarea; aquí basta con contar qué hiciste.</p>}
                      </div>

                      {/* Criterios de Aceptación */}
                      <div className="p-3.5 rounded-xl bg-white border border-[#e2e8f0] space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#334155] flex items-center gap-1.5">
                            <CheckSquare className="w-3.5 h-3.5 text-[#501f92]" />
                            Criterios de Aceptación ({criteria.filter((c) => c.completed).length}/{criteria.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => setIsAddingCriterion(!isAddingCriterion)}
                            className="text-[11px] font-bold text-[#501f92] hover:underline cursor-pointer"
                          >
                            Agregar
                          </button>
                        </div>

                        <div className="space-y-1.5">
                          {criteria.map((c) => (
                            <label
                              key={c.id}
                              className="flex items-start gap-2.5 p-2 rounded-lg bg-[#f8fafc] border border-[#f1f5f9] hover:bg-[#f1f5f9] cursor-pointer text-xs transition-colors"
                            >
                              <input
                                type="checkbox"
                                checked={c.completed}
                                onChange={() => handleToggleCriterion(c.id)}
                                className="mt-0.5 rounded text-[#501f92] focus:ring-0 cursor-pointer"
                              />
                              <span
                                className={
                                  c.completed ? 'line-through text-[#94a3b8]' : 'text-[#0f172a] font-medium'
                                }
                              >
                                {c.text}
                              </span>
                            </label>
                          ))}
                        </div>

                        {isAddingCriterion && (
                          <div className="flex gap-2 pt-1">
                            <input
                              type="text"
                              placeholder="Nuevo criterio de aceptación..."
                              value={newCriterionInput}
                              onChange={(e) => setNewCriterionInput(e.target.value)}
                              className="flex-1 px-3 py-1.5 rounded-lg border border-[#e2e8f0] text-xs"
                            />
                            <button
                              type="button"
                              onClick={handleAddCriterion}
                              className="px-3 py-1.5 rounded-lg bg-[#501f92] text-white text-xs font-bold cursor-pointer"
                            >
                              Añadir
                            </button>
                          </div>
                        )}
                      </div>

                      {/* CTA Enviar a revisión */}
                      <div className="pt-2 flex justify-end">
                        <button
                          type="submit"
                          className="px-5 py-2.5 rounded-xl bg-[#501f92] hover:bg-[#381566] text-white text-xs font-bold shadow-xs transition-all cursor-pointer flex items-center gap-2"
                        >
                          {reviewOn ? <Send className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                          <span>{reviewOn ? 'Entregar a revisión' : 'Terminar tarea'}</span>
                        </button>
                      </div>
                    </form>
                  </div>
                  ) : (
                    (task.deliverables || []).length === 0 && (
                      <p className="rounded-xl border border-dashed border-[#e2e8f0] px-3 py-3 text-[11px] text-[#64748b]">
                        {task.status === 'Done' ? 'Completada sin entrega registrada.' : task.status === 'Review' ? 'Entregada; esperando revisión.' : `Aún no hay entregas. ${assignee.name.split(' ')[0]} la entrega desde aquí.`}
                      </p>
                    )
                  )}
                </div>
              )}

              {/* --------------------------------------------------- */}
              {/* TAB 3: ACTIVIDAD & HISTORIAL DE AUDITORÍA */}
              {/* --------------------------------------------------- */}
              {activeTab === 'actividad' && (
                <div id="tab-actividad-content" className="space-y-4 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between pb-3 border-b border-[#f1f5f9]">
                    <div>
                      <h4 className="text-xs font-extrabold text-[#0f172a] uppercase tracking-wider flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#501f92]" />
                        <span>Historial y Trazabilidad de la Tarea</span>
                      </h4>
                      <p className="text-[11px] text-[#64748b] mt-0.5">
                        Registro cronológico de cambios de estado, colaboradores, entregables y eventos clave.
                      </p>
                    </div>
                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-lg bg-[#f1f5f9] text-[#475569]">
                      {allActivities.length} {allActivities.length === 1 ? 'evento' : 'eventos'}
                    </span>
                  </div>

                  {allActivities.length === 0 ? (
                    <div className="text-center py-12 text-xs text-[#94a3b8] bg-[#f8fafc] rounded-2xl border border-[#e2e8f0] space-y-2">
                      <Clock className="w-8 h-8 text-[#cbd5e1] mx-auto" />
                      <p className="font-semibold">Sin actividad registrada aún en esta tarea.</p>
                    </div>
                  ) : (
                    <div className="relative pl-6 space-y-4 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-[#e2e8f0]">
                      {allActivities.map((act) => {
                        let icon = <Clock className="w-3.5 h-3.5 text-[#501f92]" />;
                        let badgeBg = 'bg-[#f1f5f9] text-[#475569]';
                        let badgeLabel = 'Evento';

                        if (act.type === 'status_change') {
                          icon = <CheckCircle2 className="w-3.5 h-3.5 text-[#10b981]" />;
                          badgeBg = 'bg-emerald-50 text-emerald-800 border border-emerald-200';
                          badgeLabel = 'Estado';
                        } else if (act.type === 'assignee_change') {
                          icon = <Users className="w-3.5 h-3.5 text-[#8a4dff]" />;
                          badgeBg = 'bg-purple-50 text-purple-800 border border-purple-200';
                          badgeLabel = 'Colaborador';
                        } else if (act.type === 'reviewer_change') {
                          icon = <Eye className="w-3.5 h-3.5 text-[#8a4dff]" />;
                          badgeBg = 'bg-purple-50 text-purple-800 border border-purple-200';
                          badgeLabel = 'Revisor';
                        } else if (act.type === 'deliverable_change') {
                          icon = <Layers className="w-3.5 h-3.5 text-[#0284c7]" />;
                          badgeBg = 'bg-sky-50 text-sky-800 border border-sky-200';
                          badgeLabel = 'Entregable';
                        } else if (act.type === 'time_logged') {
                          icon = <Clock className="w-3.5 h-3.5 text-[#059669]" />;
                          badgeBg = 'bg-teal-50 text-teal-800 border border-teal-200';
                          badgeLabel = 'Tiempo';
                        } else if (act.type === 'rework_added') {
                          icon = <RotateCcw className="w-3.5 h-3.5 text-[#ea580c]" />;
                          badgeBg = 'bg-orange-50 text-orange-800 border border-orange-200';
                          badgeLabel = 'Ajuste';
                        } else if (act.type === 'priority_change') {
                          icon = <AlertCircle className="w-3.5 h-3.5 text-[#d97706]" />;
                          badgeBg = 'bg-amber-50 text-amber-800 border border-amber-200';
                          badgeLabel = 'Prioridad';
                        } else if (act.type === 'comment_added') {
                          icon = <MessageSquare className="w-3.5 h-3.5 text-[#501f92]" />;
                          badgeBg = 'bg-[#f5f3ff] text-[#501f92] border border-[#ddd6fe]';
                          badgeLabel = 'Comentario';
                        } else if (act.type === 'created') {
                          icon = <Sparkles className="w-3.5 h-3.5 text-[#501f92]" />;
                          badgeBg = 'bg-[#f5f3ff] text-[#501f92] border border-[#c4b5fd]';
                          badgeLabel = 'Creación';
                        }

                        return (
                          <div key={act.id} className="relative group">
                            {/* Node icon circle */}
                            <div className="absolute -left-6 top-1 w-5 h-5 rounded-full border border-[#cbd5e1] bg-white flex items-center justify-center shadow-2xs group-hover:border-[#501f92] transition-colors">
                              {icon}
                            </div>

                            {/* Card bubble */}
                            <div className="p-3.5 rounded-2xl bg-white border border-[#e2e8f0] shadow-2xs space-y-1.5 hover:border-[#cbd5e1] transition-all">
                              <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                                <div className="flex items-center gap-2 min-w-0">
                                  <div className="w-5 h-5 rounded-full bg-[#501f92] text-white flex items-center justify-center text-[9px] font-bold shrink-0">
                                    {act.actorInitials || act.actorName.slice(0, 2).toUpperCase()}
                                  </div>
                                  <span className="font-extrabold text-[#0f172a] truncate">{act.actorName}</span>
                                  <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded-lg ${badgeBg}`}>
                                    {badgeLabel}
                                  </span>
                                </div>
                                <span className="text-[10px] font-mono text-[#94a3b8] shrink-0">
                                  {act.timestamp.includes('T')
                                    ? new Date(act.timestamp).toLocaleDateString('es-ES', {
                                        day: '2-digit',
                                        month: 'short',
                                        year: 'numeric',
                                        hour: '2-digit',
                                        minute: '2-digit'
                                      })
                                    : act.timestamp}
                                </span>
                              </div>

                              <p className="text-xs text-[#334155] leading-relaxed">
                                {act.description}
                              </p>

                              {act.previousValue && act.newValue && (
                                <div className="flex items-center gap-2 text-[11px] pt-1">
                                  <span className="px-2 py-0.5 rounded-lg bg-[#f1f5f9] text-[#64748b] font-medium border border-[#e2e8f0]">
                                    {activityValue(act.type, act.previousValue)}
                                  </span>
                                  <span className="text-[#94a3b8] font-bold">➔</span>
                                  <span className="px-2 py-0.5 rounded-lg bg-[#f5f3ff] text-[#501f92] font-bold border border-[#ddd6fe]">
                                    {activityValue(act.type, act.newValue)}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* --------------------------------------------------------- */}
            {/* BOTTOM ENRICHED COMMENT COMPOSER (Always available on Mensajes tab) */}
            {/* --------------------------------------------------------- */}
            {activeTab === 'mensajes' && (
              <div className="pt-2 border-t border-[#f1f5f9] relative">
                {/* FLOATING AUTOCOMPLETE POPOVER (@ or #) */}
                {autocompleteState && (
                  <div className="absolute bottom-full left-0 mb-2 w-72 max-h-56 overflow-y-auto rounded-2xl bg-white border border-[#e2e8f0] shadow-xl py-1.5 z-40 text-xs animate-in fade-in zoom-in-95 duration-100">
                    {autocompleteState.type === 'mention' ? (
                      <div>
                        <div className="px-3 py-1 text-[10px] font-extrabold text-[#501f92] uppercase tracking-wider flex items-center gap-1.5 border-b border-[#f1f5f9] pb-1.5 mb-1">
                          <AtSign className="w-3 h-3" /> Mencionar miembro del equipo
                        </div>
                        {TEAM_MEMBERS_POOL.filter((m) =>
                          m.name.toLowerCase().includes(autocompleteState.query.toLowerCase()) ||
                          m.role.toLowerCase().includes(autocompleteState.query.toLowerCase())
                        ).length === 0 ? (
                          <div className="px-3 py-2 text-[#94a3b8] text-[11px]">No se encontraron miembros</div>
                        ) : (
                          TEAM_MEMBERS_POOL.filter((m) =>
                            m.name.toLowerCase().includes(autocompleteState.query.toLowerCase()) ||
                            m.role.toLowerCase().includes(autocompleteState.query.toLowerCase())
                          ).map((m) => (
                            <button
                              key={m.name}
                              type="button"
                              onClick={() => insertMention(m.name)}
                              className="w-full px-3 py-1.5 text-left hover:bg-[#f8fafc] flex items-center justify-between gap-2 cursor-pointer transition-colors"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <UserAvatar
                                  name={m.name}
                                  initials={m.initials}
                                  avatarBg={m.avatarBg}
                                  avatarUrl={m.avatarUrl}
                                  size="custom"
                                  className="w-5 h-5 rounded-full text-[9px]"
                                />
                                <span className="font-bold text-[#0f172a] truncate">{m.name}</span>
                              </div>
                              <span className="text-[10px] text-[#64748b] shrink-0 font-medium">{m.role}</span>
                            </button>
                          ))
                        )}
                      </div>
                    ) : (
                      <div>
                        <div className="px-3 py-1 text-[10px] font-extrabold text-[#0284c7] uppercase tracking-wider flex items-center gap-1.5 border-b border-[#f1f5f9] pb-1.5 mb-1">
                          <Hash className="w-3 h-3" /> Referenciar tarea del proyecto
                        </div>
                        {tasksList
                          ?.filter((t) => {
                            const q = autocompleteState.query.toLowerCase();
                            return (t?.id?.toLowerCase() || '').includes(q) || (t?.title?.toLowerCase() || '').includes(q);
                          }).slice(0, 5).length === 0 ? (
                          <div className="px-3 py-2 text-[#94a3b8] text-[11px]">No se encontraron tareas</div>
                        ) : (
                          tasksList
                            ?.filter((t) => {
                              const q = autocompleteState.query.toLowerCase();
                              return (t?.id?.toLowerCase() || '').includes(q) || (t?.title?.toLowerCase() || '').includes(q);
                            })
                            .slice(0, 5)
                            .map((t) => (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => insertTaskReference(t)}
                                className="w-full px-3 py-1.5 text-left hover:bg-[#f0f9ff] flex items-center justify-between gap-2 cursor-pointer transition-colors"
                              >
                                <div className="min-w-0">
                                  <span className="font-mono font-bold text-[#0284c7] text-[10px] block">
                                    #{t.id.toUpperCase()}
                                  </span>
                                  <span className="font-medium text-[#0f172a] truncate block text-[11px]">
                                    {t.title}
                                  </span>
                                </div>
                                <span className="text-[9px] px-1.5 py-0.5 rounded-lg bg-[#f1f5f9] text-[#64748b] shrink-0 font-semibold">
                                  {t.status}
                                </span>
                              </button>
                            ))
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Form container */}
                <form
                  onSubmit={handleSendMessage}
                  className="bg-white rounded-2xl border border-[#e2e8f0] shadow-xs focus-within:border-[#501f92] focus-within:shadow-md transition-all overflow-hidden"
                >
                  {/* Pending attachments chips bar */}
                  {pendingAttachments.length > 0 && (
                    <div className="p-2.5 bg-[#f8fafc] border-b border-[#f1f5f9] flex flex-wrap items-center gap-2">
                      {pendingAttachments.map((att) => (
                        <div
                          key={att.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white border border-[#e2e8f0] text-xs shadow-2xs"
                        >
                          {att.type === 'image' && att.previewUrl ? (
                            <img
                              src={att.previewUrl}
                              alt={att.name}
                              className="w-4 h-4 rounded object-cover"
                              referrerPolicy="no-referrer"
                            />
                          ) : att.type === 'link' ? (
                            <Link2 className="w-3.5 h-3.5 text-[#501f92]" />
                          ) : (
                            <FileText className="w-3.5 h-3.5 text-[#501f92]" />
                          )}
                          <span className="font-medium text-[#0f172a] max-w-[120px] truncate text-[11px]">
                            {att.name}
                          </span>
                          {att.size && (
                            <span className="text-[9px] text-[#94a3b8]">({att.size})</span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemovePendingAttachment(att.id)}
                            className="p-0.5 text-[#94a3b8] hover:text-[#ef4444] rounded-lg transition-colors cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Textarea Input */}
                  <div className="p-2.5 flex items-start gap-2.5">
                    {/* User Avatar */}
                    <div className="w-7 h-7 rounded-full bg-[#501f92] text-white flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 shadow-2xs">
                      {meInitials}
                    </div>

                    <textarea
                      ref={inputRef}
                      rows={2}
                      placeholder="Escribe un comentario... Usa @ para mencionar o # para referenciar tareas"
                      value={messageInput}
                      onChange={handleInputChange}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendMessage();
                        }
                      }}
                      className="flex-1 text-xs text-[#0f172a] placeholder:text-[#7C8AA0] focus:outline-none bg-transparent resize-none leading-relaxed min-h-[44px]"
                    />
                  </div>

                  {/* Rich Toolbar & Actions Footer */}
                  <div className="px-2.5 py-1.5 bg-[#f8fafc] border-t border-[#f1f5f9] flex flex-wrap items-center justify-between gap-2">
                    {/* Left formatting tools */}
                    <div className="flex items-center gap-0.5 text-[#64748b]">
                      {/* @ Mention trigger */}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => {
                            setShowMentionMenu(!showMentionMenu);
                            setShowTaskMenu(false);
                            setQuickEmojiMenuOpen(false);
                          }}
                          className={`p-1.5 rounded-lg hover:bg-white hover:text-[#501f92] transition-colors cursor-pointer flex items-center gap-0.5 ${
                            showMentionMenu ? 'bg-white text-[#501f92] font-bold' : ''
                          }`}
                          title="Mencionar miembro (@)"
                        >
                          <AtSign className="w-3.5 h-3.5" />
                        </button>

                        {showMentionMenu && (
                          <div className="absolute bottom-full left-0 mb-2 w-52 max-h-52 overflow-y-auto rounded-2xl bg-white border border-[#e2e8f0] shadow-xl py-1 z-50 text-xs">
                            <span className="px-3 py-1 text-[10px] font-extrabold text-[#501f92] uppercase block tracking-wider">
                              Mencionar a:
                            </span>
                            {TEAM_MEMBERS_POOL.map((m) => (
                              <button
                                key={m.name}
                                type="button"
                                onClick={() => {
                                  setMessageInput((prev) => `${prev} @${m.name} `);
                                  setShowMentionMenu(false);
                                  inputRef.current?.focus();
                                }}
                                className="w-full px-3 py-1.5 text-left hover:bg-[#f8fafc] text-[#0f172a] flex items-center justify-between gap-2 cursor-pointer"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <UserAvatar
                                    name={m.name}
                                    initials={m.initials}
                                    avatarBg={m.avatarBg}
                                    avatarUrl={m.avatarUrl}
                                    size="custom"
                                    className="w-4 h-4 rounded-full text-[8px]"
                                  />
                                  <span className="truncate">{m.name}</span>
                                </div>
                                <span className="text-[9px] text-[#94a3b8]">{m.role}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* # Task reference trigger */}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => {
                            setShowTaskMenu(!showTaskMenu);
                            setShowMentionMenu(false);
                            setQuickEmojiMenuOpen(false);
                          }}
                          className={`p-1.5 rounded-lg hover:bg-white hover:text-[#0284c7] transition-colors cursor-pointer flex items-center gap-0.5 ${
                            showTaskMenu ? 'bg-white text-[#0284c7] font-bold' : ''
                          }`}
                          title="Referenciar tarea (#)"
                        >
                          <Hash className="w-3.5 h-3.5" />
                        </button>

                        {showTaskMenu && (
                          <div className="absolute bottom-full left-0 mb-2 w-64 max-h-52 overflow-y-auto rounded-2xl bg-white border border-[#e2e8f0] shadow-xl py-1 z-50 text-xs">
                            <span className="px-3 py-1 text-[10px] font-extrabold text-[#0284c7] uppercase block tracking-wider">
                              Vincular Tarea:
                            </span>
                            {tasksList && tasksList.length > 0 ? (
                              tasksList.slice(0, 6).map((t) => (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() => {
                                    setMessageInput((prev) => `${prev} #${t.id.toUpperCase()} `);
                                    setShowTaskMenu(false);
                                    inputRef.current?.focus();
                                  }}
                                  className="w-full px-3 py-1.5 text-left hover:bg-[#f0f9ff] text-[#0f172a] block cursor-pointer"
                                >
                                  <span className="font-mono font-bold text-[#0284c7] text-[10px] block">
                                    #{t.id.toUpperCase()}
                                  </span>
                                  <span className="truncate block text-[11px]">{t.title}</span>
                                </button>
                              ))
                            ) : (
                              <span className="px-3 py-2 text-[11px] text-[#94a3b8] block">Sin tareas cargadas</span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* 📎 File upload */}
                      <label
                        className="p-1.5 rounded-lg hover:bg-white hover:text-[#0f172a] cursor-pointer transition-colors"
                        title="Adjuntar archivos o imágenes"
                      >
                        <Paperclip className="w-3.5 h-3.5" />
                        <input
                          type="file"
                          multiple
                          className="hidden"
                          onChange={handleFileSelect}
                        />
                      </label>

                      {/* 🔗 Enlace / Link modal trigger */}
                      <button
                        type="button"
                        onClick={() => setIsLinkModalOpen(true)}
                        className="p-1.5 rounded-lg hover:bg-white hover:text-[#0f172a] transition-colors cursor-pointer"
                        title="Adjuntar enlace (Figma, Drive, Loom, etc.)"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                      </button>

                      {/* 😀 Emojis: más usados + ver todos (ronda 2) */}
                      <EmojiPopover
                        trigger={<Smile className="w-3.5 h-3.5" />}
                        triggerTitle="Insertar emoji"
                        triggerClassName="p-1.5 rounded-lg hover:bg-white hover:text-[#0f172a] transition-colors cursor-pointer"
                        onPick={(em) => {
                          setMessageInput((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${em}`);
                          inputRef.current?.focus();
                        }}
                      />
                    </div>

                    {/* Right side: Send button */}
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={!messageInput.trim() && pendingAttachments.length === 0}
                        className={`px-3.5 py-1.5 rounded-xl text-white font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer shadow-xs ${
                          messageInput.trim() || pendingAttachments.length > 0
                            ? 'bg-[#501f92] hover:bg-[#381566] hover:shadow-md'
                            : 'bg-[#cbd5e1] cursor-not-allowed opacity-70'
                        }`}
                      >
                        <Send className="w-3 h-3" />
                        <span>Comentar</span>
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            )}
          </div>

          {/* --------------------------------------------------------- */}
          {/* RIGHT RAIL: METADATA & RESPONSIBLES - 4-5 COLS on Desktop/Tablet (Or Full view on Mobile when activeTab === 'info') */}
          {/* --------------------------------------------------------- */}
          <div
            id="task-right-rail"
            className={`${
              activeTab === 'info' ? 'block' : 'hidden md:block'
            } md:col-span-5 lg:col-span-4 p-4 sm:p-6 bg-white space-y-5 text-xs overflow-y-auto max-h-full`}
          >
            {/* Mobile-only tab switcher at top of right rail for quick switching */}
            <div className="md:hidden flex items-center gap-4 border-b border-[#e2e8f0] pb-2 mb-4">
              <button
                type="button"
                onClick={() => setActiveTab('mensajes')}
                className="text-xs font-bold text-[#64748b] hover:text-[#501f92] transition-colors cursor-pointer"
              >
                ← Volver a Mensajes
              </button>
              <span className="text-[#cbd5e1]">|</span>
              <button
                type="button"
                onClick={() => setActiveTab('entregables')}
                className="text-xs font-bold text-[#64748b] hover:text-[#501f92] transition-colors cursor-pointer"
              >
                Entregables
              </button>
            </div>

            {/* 1. Estado y prioridad. «Estado» vuelve, como en producción (§55.1): lo cambian a mano los
                responsables del proyecto y Dirección; los demás avanzan con el botón de arriba. */}
            <div className="space-y-3">
              <div className={`grid ${canSetStatus ? 'grid-cols-2' : 'grid-cols-1'} gap-3`}>
                {canSetStatus && (
                <div>
                  <label htmlFor="task-status-select" className="block text-xs font-semibold text-[#64748b] mb-1.5">Estado</label>
                  <div className="relative">
                    <select
                      id="task-status-select"
                      value={task.status}
                      onChange={(e) => handleManualStatus(e.target.value as TaskStatus)}
                      className="w-full px-3 py-2 rounded-xl border border-[#e2e8f0] bg-white font-bold text-[#0f172a] text-xs focus:outline-none focus:border-[#501f92] cursor-pointer shadow-2xs appearance-none pr-8"
                    >
                      <option value="To Do">⚪ Por hacer</option>
                      <option value="In Progress">🟡 En proceso</option>
                      {(reviewOn || task.status === 'Review') && <option value="Review">{withClient ? '⏳ Espera al cliente' : '🔍 En revisión'}</option>}
                      <option value="Done">🟢 Completada</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-[#64748b] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                  </div>
                </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#64748b] mb-1.5" htmlFor="task-priority-select">Prioridad</label>
                  <div className="relative">
                    <select
                      id="task-priority-select"
                      value={task.priority}
                      onChange={(e) => {
                        const newPriority = e.target.value as TaskPriority;
                        logActivity('priority_change', `Prioridad actualizada de "${task.priority}" a "${newPriority}"`, task.priority, newPriority);
                        if (onUpdateTaskPriority) onUpdateTaskPriority(task.id, newPriority);
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-[#e2e8f0] bg-white font-bold text-[#0f172a] text-xs focus:outline-none focus:border-[#501f92] cursor-pointer shadow-2xs appearance-none pr-8"
                    >
                      <option value="Low">🟢 Baja</option>
                      <option value="Medium">🚩 Media</option>
                      <option value="High">🔴 Alta</option>
                      <option value="urgent">⚡ Urgente</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-[#64748b] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Horas Card (4.5h Ejecutadas | 8h Estimadas | 3.5h Disponibles + Dynamic Progress Bar) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#0f172a] text-xs">Horas</span>
                <button
                  onClick={() => setIsEditingBudget(!isEditingBudget)}
                  className="text-[11px] font-semibold text-[#501f92] hover:underline cursor-pointer flex items-center gap-1"
                >
                  <Edit2 className="w-3 h-3" />
                  <span>Ajustar horas</span>
                </button>
              </div>

              <div className="p-4 rounded-2xl bg-white border border-[#e2e8f0] shadow-2xs space-y-3">
                {isEditingBudget ? (
                  <div>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        step="0.5"
                        value={budgetValue}
                        onChange={(e) => setBudgetValue(e.target.value)}
                        className="w-20 px-2 py-1 rounded-lg border border-[#e2e8f0] text-xs font-mono font-bold"
                      />
                      <button
                        onClick={handleSaveBudget}
                        className="px-3 py-1 rounded-lg bg-[#501f92] text-white font-bold text-xs cursor-pointer"
                      >
                        Guardar
                      </button>
                    </div>
                    <AdjustmentReserveField total={parseFloat(budgetValue) || 0} value={reserveText} onChange={setReserveText} />
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      {/* Ejecutadas: Tono sutilmente diferenciado (púrpura suave) sin hacer ruido visual */}
                      <div className="p-2 rounded-xl bg-[#faf5ff] border border-[#f3e8ff]">
                        <span
                          className={`text-sm font-extrabold font-mono block ${
                            consumedHours > budgetedHours ? 'text-[#e11d48]' : 'text-[#501f92]'
                          }`}
                        >
                          {formatWorkedTime(consumedHours)}
                        </span>
                        <span className="text-[10px] font-semibold text-[#7e22ce] block mt-0.5">Ejecutadas</span>
                      </div>

                      {/* Estimadas: Tono neutro sobrio */}
                      <div className="p-2 rounded-xl bg-[#f8fafc] border border-[#f1f5f9]">
                        <span className="text-sm font-extrabold text-[#0f172a] font-mono block">
                          {formatWorkedTime(budgetedHours)}
                        </span>
                        <span className="text-[10px] text-[#64748b] block mt-0.5">Estimadas</span>
                      </div>

                      {/* Disponibles: Verde sobrio si queda tiempo, o indicador de exceso si se pasa */}
                      <div
                        className={`p-2 rounded-xl border ${
                          remainingHours < 0
                            ? 'bg-[#fff1f2] border-[#ffe4e6]'
                            : 'bg-[#f0fdf4] border-[#dcfce7]'
                        }`}
                      >
                        <span
                          className={`text-sm font-extrabold font-mono block ${
                            remainingHours < 0 ? 'text-[#e11d48]' : 'text-[#16a34a]'
                          }`}
                        >
                          {remainingHours < 0
                            ? `+${formatWorkedTime(Math.abs(remainingHours))}`
                            : formatWorkedTime(remainingHours)}
                        </span>
                        <span
                          className={`text-[10px] font-semibold block mt-0.5 ${
                            remainingHours < 0 ? 'text-[#be123c]' : 'text-[#15803d]'
                          }`}
                        >
                          {remainingHours < 0 ? 'Excedidas' : 'Disponibles'}
                        </span>
                      </div>
                    </div>

                    {/* Dynamic Progress bar based on consumption limit */}
                    <div className="space-y-1 pt-1">
                      <div className="w-full h-2 bg-[#f1f5f9] rounded-full overflow-hidden relative">
                        <div
                          style={{ width: `${Math.min(percentHours, 100)}%` }}
                          className={`h-full rounded-full transition-all duration-300 ${
                            percentHours > 100
                              ? 'bg-[#e11d48]'
                              : percentHours >= 85
                              ? 'bg-[#f59e0b]'
                              : 'bg-[#501f92]'
                          }`}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-[#64748b] font-medium px-0.5">
                        <span>Consumo: {percentHours}%</span>
                        {percentHours > 100 ? (
                          <span className="text-[#e11d48] font-bold">
                            Sobreconsumo (+{formatWorkedTime(consumedHours - budgetedHours)})
                          </span>
                        ) : (
                          <span>{formatWorkedTime(consumedHours)} de {formatWorkedTime(budgetedHours)}</span>
                        )}
                      </div>
                    </div>
                    {reserveHours(task) > 0 && (
                      <p data-testid="task-reserve" className="text-xs text-[#475569] leading-snug">
                        {formatWorkedTime(makeHours(task))} para hacerla y {formatWorkedTime(reserveHours(task))} para ajustes
                        {Math.abs(reserveLeft(task) - reserveHours(task)) > 0.05 ? ` (quedan ${formatWorkedTime(reserveLeft(task))})` : ''}.
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* 3. Cronograma Card (Inicio / Entrega) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#0f172a] text-xs flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#64748b]" />
                  <span>Cronograma</span>
                </span>
                <button
                  onClick={() => { setDatesSaved(false); setIsEditingDates(!isEditingDates); }}
                  className="text-[11px] font-semibold text-[#501f92] hover:underline cursor-pointer"
                >
                  {isEditingDates ? 'Listo' : 'Cambiar'}
                </button>
              </div>

              <div className="p-4 rounded-2xl bg-white border border-[#e2e8f0] shadow-2xs">
                {isEditingDates ? (
                  <div className="space-y-2">
                    <div>
                      <label className="text-[10px] text-[#64748b] block mb-0.5" htmlFor="td-inicio">Se puede hacer desde</label>
                      <input
                        id="td-inicio"
                        type="date"
                        value={startDateInput}
                        onChange={(e) => { setStartDateInput(e.target.value); saveDates(e.target.value, dueDateInput); }}
                        className="w-full px-2 py-1 rounded-lg border border-[#e2e8f0] text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-[#64748b] block mb-0.5" htmlFor="td-entrega">Entrega máxima</label>
                      <input
                        id="td-entrega"
                        type="date"
                        value={dueDateInput}
                        onChange={(e) => { setDueDateInput(e.target.value); saveDates(startDateInput, e.target.value); }}
                        className="w-full px-2 py-1 rounded-lg border border-[#e2e8f0] text-xs"
                      />
                    </div>
                    {startDateInput && dueDateInput && startDateInput > dueDateInput ? (
                      <p className="text-[10.5px] font-semibold text-[#dc2626]">La entrega máxima no puede ser antes de la fecha en que se puede hacer.</p>
                    ) : datesSaved ? (
                      <p className="text-[10.5px] font-semibold text-[#059669] flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Guardado</p>
                    ) : (
                      <p className="text-[10.5px] text-[#64748b]">Se guarda al elegir la fecha.</p>
                    )}
                    <button
                      onClick={() => { setIsEditingDates(false); setDatesSaved(false); }}
                      className="w-full py-1.5 rounded-lg bg-[#501f92] text-white font-bold text-xs cursor-pointer"
                    >
                      Listo
                    </button>
                  </div>
                ) : (
                  <dl className="space-y-1.5 text-xs">
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-[#64748b]">Se puede hacer desde</dt>
                      <dd className="font-bold text-[#0f172a] whitespace-nowrap">{formatDate(task.startDate || task.scheduledDate, 'Sin programar')}</dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-[#64748b]">Entrega máxima</dt>
                      <dd className="font-bold text-[#0f172a] whitespace-nowrap">{formatDate(task.dueDate, 'Sin programar')}</dd>
                    </div>
                  </dl>
                )}
                {/* De quién es el atraso (§64.2) */}
                {!isEditingDates && (late
                  ? <p data-testid="task-delay" className="mt-2.5 text-xs text-[#475569] leading-snug">{inheritedDelayText(late, isCurrentUserCollaborator ? undefined : assigneeFirst || 'quien la haga')}</p>
                  : ownDelay && <p data-testid="task-delay" className="mt-2.5 text-xs text-[#b45309] leading-snug">{ownDelay}</p>)}
              </div>
            </div>

            {/* 4. «Se habilita cuando termine…» (27 Nov 2026): en espera de una o varias tareas, o ya habilitada */}
            {depAll.length > 0 && !(depEditing && canEditDeps) && (
              <div>
                {depPending.length > 0 ? (
                  <div className="flex items-start gap-1.5 text-xs text-[#92400e] p-2.5 rounded-xl bg-[#fffbeb] border border-[#fde68a]">
                    <Link2 className="w-3.5 h-3.5 text-[#b45309] shrink-0 mt-0.5" />
                    <span>
                      <strong>En espera de:</strong>{' '}
                      {depPending.map((p, i) => (
                        <React.Fragment key={p.id}>
                          {i > 0 && ' · '}
                          <strong className="text-[#0f172a]">{p.title}</strong>
                          {isWithClient(p) ? ' (el cliente)' : p.assignee?.name && p.assignee.name !== '-' ? ` (${p.assignee.name.split(' ')[0]})` : ''}
                        </React.Fragment>
                      ))}
                      <span className="block text-[11px] text-[#92400e]/80 mt-0.5">Cuando terminen, te llega «Ya puedes empezar».</span>
                    </span>
                    {canEditDeps && <button type="button" onClick={() => setDepEditing(true)} className="ml-auto shrink-0 text-[11px] font-semibold text-[#501f92] hover:underline cursor-pointer">Cambiar</button>}
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-[11px] text-[#16a34a] p-2 rounded-xl bg-[#f0fdf4] border border-[#dcfce7] opacity-85">
                    <Check className="w-3.5 h-3.5 text-[#16a34a] shrink-0" />
                    <span>
                      Habilitada: terminó{depAll.length > 1 ? 'ron' : ''}{' '}
                      <span className="font-semibold text-[#15803d]">{depAll.map((p) => p.title).join(' y ')}</span>
                    </span>
                    {canEditDeps && <button type="button" onClick={() => setDepEditing(true)} className="ml-auto shrink-0 text-[11px] font-semibold text-[#501f92] hover:underline cursor-pointer">Cambiar</button>}
                  </div>
                )}
              </div>
            )}

            {/* Cambiar de qué depende, sin salir de la tarea (§55.3) */}
            {canEditDeps && (depEditing || depAll.length === 0) && (
              <div><DependsOnPicker
                key={task.id}
                idPrefix="task-dep"
                options={dependencyOptions(task, tasksList || [])}
                value={dependencyIdsOf(task)}
                onChange={(ids) => {
                  const added = ids.find((id) => !dependencyIdsOf(task).includes(id));
                  logActivity('placement_change', added ? `Depende de «${(tasksList || []).find((t) => t.id === added)?.title}»` : 'Cambió de qué tareas depende');
                  setDepEditing(ids.length > 0);
                  onUpdatePlacement?.(task.id, { dependsOnTaskIds: ids.length ? ids : undefined, dependencyTaskId: undefined, dependencyTaskTitle: undefined });
                }}
              /></div>
            )}

            {/* Bloqueo de la tarea: motivo y aviso al líder (§15) */}
            {task && <BlockerControl task={task} currentUser={currentUser} users={users} onUpdateBlockerInfo={onUpdateBlockerInfo} />}

            {/* 4. Estructura de Responsabilidades & Roles */}
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#0f172a] text-xs block">Equipo & Responsabilidades</span>
              </div>

              <div className="p-3 rounded-2xl bg-white border border-[#e2e8f0] shadow-2xs space-y-3">
                {/* Revisa (§33.4): por defecto el líder del proyecto; cualquiera puede revisar.
                    Quien hace la tarea puede sumar revisores; quitarlos o poner «Sin revisión» solo
                    lo hacen el líder del proyecto o Dirección. */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-bold text-[#0f172a] flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#16a34a]" />
                      <span>Revisa</span>
                    </span>
                    {canManageReview && (
                      <button
                        type="button"
                        onClick={() => setReviewRequired(!reviewOn)}
                        className="text-[10.5px] font-semibold text-[#501f92] hover:underline cursor-pointer"
                      >
                        {reviewOn ? 'Sin revisión' : 'Pedir revisión'}
                      </button>
                    )}
                  </div>
                  {reviewOn ? (
                    <>
                      <DropdownMenu
                        multiple={true}
                        value={effectiveReviewers.map((r) => r?.name).filter(Boolean) as string[]}
                        onChange={() => {}}
                        onMultiChange={(selectedNames) => {
                          const current = effectiveReviewers.map((r) => r.name);
                          const removed = current.filter((n) => !selectedNames.includes(n));
                          if (removed.length && !canManageReview) {
                            showToast('Solo el líder del proyecto o Dirección pueden quitar a quien revisa');
                            selectedNames = Array.from(new Set([...current, ...selectedNames]));
                          }
                          if (selectedNames.length === 0) {
                            setReviewers([], false);
                            return;
                          }
                          const next = selectedNames
                            .map((name) => {
                              const m = TEAM_MEMBERS_POOL.find((x) => x.name === name);
                              return m ? { name: m.name, initials: m.initials, avatarBg: m.avatarBg, role: m.role } : effectiveReviewers.find((r) => r.name === name);
                            })
                            .filter(Boolean) as NonNullable<TaskItem['reviewer']>[];
                          // Con un reemplazo activo, sumar a alguien no quita a quien vuelve después
                          const covered = activeCover && selectedNames.includes(activeCover.person.name)
                            ? baseReviewers.filter((r) => activeCover.forNames.includes(r.name)) : [];
                          setReviewers(covered.length ? [...covered, ...next.filter((r) => r.name !== activeCover!.person.name)] : next, true, covered.length > 0);
                        }}
                        options={[
                          ...effectiveReviewers
                            .filter((r) => !TEAM_MEMBERS_POOL.some((m) => m.name === r.name))
                            .map((r) => ({
                              id: r.name,
                              label: r.name,
                              sublabel: r.role || 'Líder del proyecto',
                              icon: <UserAvatar name={r.name} initials={r.initials} avatarBg={r.avatarBg} avatarUrl={r.avatarUrl} size="custom" className="w-5 h-5 rounded-full text-[9px]" />
                            })),
                          ...TEAM_MEMBERS_POOL.map((m) => ({
                          id: m.name,
                          label: m.name,
                          sublabel: m.role,
                          icon: (
                            <UserAvatar name={m.name} initials={m.initials} avatarBg={m.avatarBg} avatarUrl={m.avatarUrl} size="custom" className="w-5 h-5 rounded-full text-[9px]" />
                          )
                        }))]}
                        trigger={
                          <div className="w-full flex items-center justify-between p-2 rounded-xl bg-[#f8fafc] hover:bg-[#f1f5f9] border border-[#e2e8f0] transition-colors text-left cursor-pointer group">
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="flex -space-x-1.5 shrink-0">
                                {effectiveReviewers.slice(0, 3).map((r) => (
                                  <UserAvatar key={r.name} name={r.name} initials={r.initials} avatarBg={r.avatarBg} avatarUrl={r.avatarUrl} size="custom" className="w-6 h-6 rounded-full text-[9px] ring-2 ring-white" />
                                ))}
                              </div>
                              <span className="text-xs font-semibold text-[#0f172a] truncate">
                                {effectiveReviewers.length ? effectiveReviewers.map((r) => (r?.name || '').split(' ')[0]).join(', ') : 'Elige quién revisa'}
                                {!reviewersList.length && !activeCover && projectLead?.name && <span className="font-normal text-[#64748b]"> · líder del proyecto</span>}
                              </span>
                            </div>
                            <ChevronDown className="w-3.5 h-3.5 text-[#94a3b8] group-hover:text-[#501f92] transition-colors shrink-0" />
                          </div>
                        }
                        className="w-full"
                        menuClassName="w-full z-40 max-h-56"
                      />
                      {activeCover && (
                        <p className="mt-1 text-[11px] text-[#78350f]">
                          En reemplazo de {coverForNames} hasta el {formatDayMonth(activeCover.until)}. Después revisa {coverForNames} otra vez.
                          {canManageReview && <> <button type="button" onClick={() => { setCover(undefined); showToast(`Vuelve a revisar ${coverForNames}`); }} className="font-semibold text-[#501f92] hover:underline cursor-pointer">Quitar reemplazo</button></>}
                        </p>
                      )}
                      <p className="mt-1 text-[10px] text-[#64748b]">
                        Aprueba o devuelve. Puede ser cualquier persona de Uhura; basta con que uno apruebe.
                        {reviewersList.length > 0 && !activeCover && canManageReview && projectLead?.name && (
                          <> <button type="button" onClick={() => setReviewers([], false)} className="font-semibold text-[#501f92] hover:underline cursor-pointer">Volver al líder del proyecto</button></>
                        )}
                      </p>
                    </>
                  ) : (
                    <p className="p-2 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-[11px] text-[#475569]">
                      Sin revisión: quien la hace la termina directamente.
                    </p>
                  )}
                </div>

                {/* 2. Colaboradores (Responsables de la ejecución - multiselección) */}
                <div>
                  <div className="flex items-center justify-between mb-1.5 relative">
                    <span className="text-[11px] font-bold text-[#0f172a] flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[#10b981]" />
                      <span>Colaborador</span>
                      <button
                        type="button"
                        onClick={() => setShowCollabTooltip((prev) => !prev)}
                        onMouseEnter={() => setShowCollabTooltip(true)}
                        onMouseLeave={() => setShowCollabTooltip(false)}
                        aria-label="Información sobre horas de colaboradores"
                        className="inline-flex items-center text-[#94a3b8] hover:text-[#501f92] cursor-pointer transition-colors"
                      >
                        <Info className="w-3.5 h-3.5" />
                      </button>
                    </span>

                    {showCollabTooltip && (
                      <div className="absolute left-0 top-6 z-50 w-64 p-2.5 rounded-xl bg-[#0f172a] text-white text-[11px] leading-relaxed shadow-lg border border-[#334155]">
                        Una tarea tiene <strong>un solo colaborador</strong>, que absorbe el 100% de las horas cotizadas. Elegir otra persona la reasigna. Si dos personas trabajan en paralelo (p. ej. dos propuestas), usa <strong>«Duplicar tarea»</strong> en el menú ⋯: las horas se reparten a la mitad. Quien solo hace seguimiento va en Seguidores.
                      </div>
                    )}
                  </div>

                  <DropdownMenu
                    value={assignee?.name && assignee.name !== '-' ? assignee.name : ''}
                    onChange={(selectedName) => {
                      // Una tarea = un colaborador: elegir otra persona la reasigna (reemplaza).
                      const member = TEAM_MEMBERS_POOL.find((m) => m.name === selectedName);
                      if (!member) return;
                      const primaryAssignee = {
                        name: member.name,
                        initials: member.initials,
                        avatarBg: member.avatarBg,
                        role: member.role
                      };
                      const taskBudget = task?.budgetedHours || Number(budgetValue) || 1;
                      setIsEditingHoursSplit(false);
                      applyTeamUpdate(
                        primaryAssignee,
                        [],
                        reviewer,
                        requestedBy,
                        budgetedRole,
                        requiresValidation,
                        projectLead,
                        followers,
                        buildEqualAllocations([member], taskBudget)
                      );
                    }}
                    options={TEAM_MEMBERS_POOL.filter((m) => {
                      // Cualquier persona activa puede ser colaboradora (también Comercial y Dirección, p. ej. para QA)
                      const id = resolveUserId(m.name);
                      return canExecuteTask(initialUsers.find((usr) => usr.id === id));
                    }).map((m) => {
                      const id = resolveUserId(m.name);
                      const u = initialUsers.find((usr) => usr.id === id);
                      // De vacaciones hoy: por el perfil (en sus fechas) o por una ausencia de día completo registrada (Google Calendar)
                    const todayIso = todayLocalIso();
                    const onVac = isOnVacationOn(u?.vacationStatus) || initialAbsenceEvents.some((ab) => ab.userId === id && ab.status === 'active' && ab.type === 'vacation' && todayIso >= ab.startDate && todayIso <= ab.endDate);
                      const fit = u && budgetedRole ? roleFit(u, budgetedRole) : 'own';
                      const fitNote = fit === 'cover' ? ' • cubre otro rol' : '';
                      return {
                        id: m.name,
                        label: m.name,
                        sublabel: `${m.role}${fitNote}${onVac ? ' • 🏖️ De vacaciones' : ''}`,
                        icon: (
                          <UserAvatar
                            name={m.name}
                            initials={m.initials}
                            avatarBg={m.avatarBg}
                            avatarUrl={m.avatarUrl}
                            size="custom"
                            className="w-5 h-5 rounded-full text-[9px]"
                          />
                        )
                      };
                    })}
                    trigger={
                      <div className="w-full flex items-center justify-between p-2 rounded-xl bg-[#f8fafc] hover:bg-[#f1f5f9] border border-[#e2e8f0] transition-colors text-left cursor-pointer group">
                        <div className="flex items-center gap-2 min-w-0">
                          {(() => {
                            const map = new Map<string, typeof assignee>();
                            if (assignee && assignee.name && assignee.name !== '-' && !/^sin asignar/i.test(assignee.name)) {
                              map.set(assignee.name, assignee);
                            }
                            collaborators.forEach((c) => {
                              if (c && c.name && c.name !== '-') {
                                map.set(c.name, c);
                              }
                            });
                            const allCollabs = Array.from(map.values());

                            if (allCollabs.length === 0) {
                              return (
                                <span className="text-xs text-[#94a3b8] italic">Seleccionar colaboradores...</span>
                              );
                            }

                            return (
                              <div className="flex items-center gap-1.5 overflow-hidden flex-wrap">
                                {allCollabs.slice(0, 3).map((c, i) => (
                                  <UserAvatar
                                    key={i}
                                    name={c?.name || 'Colaborador'}
                                    initials={c?.initials || 'CT'}
                                    avatarBg={c?.avatarBg || 'bg-[#501f92]'}
                                    avatarUrl={c?.avatarUrl}
                                    size="xs"
                                    className="w-6 h-6 rounded-full text-[10px] shadow-2xs"
                                  />
                                ))}
                                {allCollabs.length > 3 && (
                                  <span className="text-[10px] font-bold text-[#64748b]">
                                    +{allCollabs.length - 3}
                                  </span>
                                )}
                                <span className="text-xs font-semibold text-[#0f172a] truncate ml-0.5">
                                  {allCollabs.map((c) => (c?.name || 'Colaborador').split(' ')[0]).join(', ')}
                                </span>
                              </div>
                            );
                          })()}
                        </div>
                        <ChevronDown className="w-3.5 h-3.5 text-[#94a3b8] group-hover:text-[#501f92] transition-colors shrink-0" />
                      </div>
                    }
                    className="w-full"
                    menuClassName="w-full z-40 max-h-56"
                  />
                  {task && !task.completed && (
                    <CapacityAssignWarning
                      personName={assignee?.name}
                      role={budgetedRole || task.budgetedRole || ''}
                      start={task.scheduledDate || undefined}
                      due={task.dueDate}
                      hours={pendingHours(task)}
                      priority={String(task.priority || '')}
                      spread={task.spreadEvenly}
                      calendar={task.holidayCalendar}
                      tasks={tasksList}
                      users={initialUsers}
                      absences={initialAbsenceEvents}
                      excludeTaskId={task.id}
                      onPick={(u) => {
                        const member = TEAM_MEMBERS_POOL.find((m) => resolveUserId(m.name) === u.id);
                        const picked = member || { name: u.name, initials: u.initials, avatarBg: u.avatarBg, role: u.officialRole || u.role };
                        const primaryAssignee = { name: picked.name, initials: picked.initials, avatarBg: picked.avatarBg, role: picked.role };
                        const taskBudget = task.budgetedHours || Number(budgetValue) || 1;
                        setIsEditingHoursSplit(false);
                        applyTeamUpdate(primaryAssignee, [], reviewer, requestedBy, budgetedRole, requiresValidation, projectLead, followers, buildEqualAllocations([picked as any], taskBudget));
                        showToast(`Tarea asignada a ${picked.name}`);
                      }}
                    />
                  )}

                  {/* Desglose de bolsa por colaborador y acción rápida Mover a Seguidores */}
                  {(() => {
                    const collabMap = new Map<string, typeof assignee>();
                    if (assignee && assignee.name && assignee.name !== '-') {
                      collabMap.set(assignee.name, assignee);
                    }
                    collaborators.forEach((c) => {
                      if (c && c.name && c.name !== '-') {
                        collabMap.set(c.name, c);
                      }
                    });
                    const allCollabs = Array.from(collabMap.values());
                    const taskBudget = task?.budgetedHours || Number(budgetValue) || 0;

                    if (allCollabs.length > 1) {
                      const effectiveAllocations =
                        assigneeAllocations.length === allCollabs.length
                          ? assigneeAllocations
                          : buildEqualAllocations(allCollabs, taskBudget);
                      const totalAllocated = Number(
                        effectiveAllocations.reduce((sum, a) => sum + (Number(a.estimatedHours) || 0), 0).toFixed(1)
                      );
                      const diff = Number((totalAllocated - taskBudget).toFixed(1));

                      if (!isEditingHoursSplit) {
                        return (
                          <div className="mt-1.5 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#f8fafc] border border-[#e2e8f0] text-[11px]">
                            <span className="text-[#475569] truncate">
                              Reparto:{' '}
                              <strong className="text-[#0f172a] font-medium">
                                {allCollabs
                                  .map((c, idx) => {
                                    const alloc =
                                      effectiveAllocations.find(
                                        (a) => a.userName?.toLowerCase() === c.name.toLowerCase()
                                      ) || effectiveAllocations[idx];
                                    return `${c.name.split(' ')[0]} ${(alloc?.estimatedHours ?? 0).toFixed(1)}h`;
                                  })
                                  .join(' · ')}
                              </strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => setIsEditingHoursSplit(true)}
                              className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#501f92] hover:underline shrink-0 cursor-pointer"
                            >
                              <Edit2 className="w-2.5 h-2.5" />
                              <span>Ajustar</span>
                            </button>
                          </div>
                        );
                      }

                      return (
                        <div className="mt-2 p-2.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                              Reparto de horas ({taskBudget.toFixed(1)}h)
                            </span>
                            <button
                              type="button"
                              onClick={() => setIsEditingHoursSplit(false)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#501f92] hover:bg-[#3f1775] text-white text-[10px] font-semibold transition-colors cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              <span>Listo</span>
                            </button>
                          </div>

                          <div className="space-y-1.5">
                            {allCollabs.map((c, idx) => {
                              const currentAlloc =
                                effectiveAllocations.find(
                                  (a) => a.userName?.toLowerCase() === c.name.toLowerCase()
                                ) || effectiveAllocations[idx];
                              const hoursVal = currentAlloc?.estimatedHours ?? 0;

                              return (
                                <div
                                  key={c.name}
                                  className="flex items-center justify-between gap-2 bg-white px-2 py-1.5 rounded-lg border border-[#e2e8f0]"
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <UserAvatar
                                      name={c.name}
                                      initials={c.initials}
                                      avatarBg={c.avatarBg}
                                      avatarUrl={c.avatarUrl}
                                      size="custom"
                                      className="w-5 h-5 rounded-full text-[9px] shrink-0"
                                    />
                                    <span className="text-xs font-medium text-[#0f172a] truncate">
                                      {c.name.split(' ')[0]}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    <input
                                      type="number"
                                      min="0"
                                      step="0.5"
                                      value={hoursVal}
                                      onChange={(e) => {
                                        const nextVal = Math.max(0, Number(e.target.value) || 0);
                                        const updated = effectiveAllocations.map((a, i) =>
                                          a.userName?.toLowerCase() === c.name.toLowerCase() || i === idx
                                            ? { ...a, estimatedHours: nextVal }
                                            : a
                                        );
                                        applyTeamUpdate(
                                          assignee,
                                          collaborators,
                                          reviewer,
                                          requestedBy,
                                          budgetedRole,
                                          requiresValidation,
                                          projectLead,
                                          followers,
                                          updated
                                        );
                                      }}
                                      className="w-16 px-1.5 py-0.5 text-right text-xs font-mono font-semibold text-[#0f172a] bg-[#f8fafc] border border-[#cbd5e1] rounded-lg focus:outline-none focus:border-[#501f92]"
                                    />
                                    <span className="text-[10px] text-[#64748b]">h</span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          <div className="flex items-center justify-between pt-1 border-t border-[#e2e8f0] text-[10px]">
                            <span className="text-[#64748b] font-medium">
                              Total: <strong className="text-[#0f172a] font-mono">{totalAllocated.toFixed(1)}h</strong> / {taskBudget.toFixed(1)}h
                            </span>
                            {diff > 0.05 ? (
                              <span className="font-semibold text-[#b45309]">
                                Supera bolsa (+{diff.toFixed(1)}h)
                              </span>
                            ) : diff < -0.05 ? (
                              <span className="font-medium text-[#64748b]">
                                {Math.abs(diff).toFixed(1)}h sin asignar
                              </span>
                            ) : (
                              <span className="font-semibold text-[#059669]">
                                100% asignado
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    }

                    return null;
                  })()}

                  {/* ECO: Aviso si hay colaboradores en vacaciones asignados */}
                  {assignedVacationAlerts.length > 0 && (
                    <div className="mt-2 p-2.5 rounded-xl bg-[#fffbeb] border border-[#fde68a] text-xs flex items-start gap-2">
                      <div className="space-y-0.5">
                        <div className="text-[10px] font-bold text-[#78350f] uppercase tracking-wider">
                          Aviso operativo
                        </div>
                        {assignedVacationAlerts.map((a) => (
                          <p key={a.name} className="text-[#92400e] text-[11px] leading-snug">
                            <strong>{a.name}</strong> está en vacaciones aprobadas hasta el {a.returnDate || 'próxima semana'}.
                          </p>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. Seguidores (Enterados, acompañamiento y revisión sin responsabilidad de ejecución) */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-bold text-[#0f172a] flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 text-[#6366f1]" />
                      <span>Seguidores</span>
                    </span>
                  </div>

                  <DropdownMenu
                    multiple={true}
                    value={followers.map((f) => f?.name).filter(Boolean) as string[]}
                    onChange={() => {}}
                    onMultiChange={(selectedNames) => {
                      const updatedFollowers = selectedNames
                        .map((name) => TEAM_MEMBERS_POOL.find((m) => m.name === name))
                        .filter(Boolean)
                        .map((m) => ({
                          name: m!.name,
                          initials: m!.initials,
                          avatarBg: m!.avatarBg,
                          role: m!.role
                        }));

                      applyTeamUpdate(assignee, collaborators, reviewer, requestedBy, budgetedRole, requiresValidation, projectLead, updatedFollowers);
                    }}
                    options={TEAM_MEMBERS_POOL.map((m) => ({
                      id: m.name,
                      label: m.name,
                      sublabel: m.role,
                      icon: (
                        <UserAvatar
                          name={m.name}
                          initials={m.initials}
                          avatarBg={m.avatarBg}
                          avatarUrl={m.avatarUrl}
                          size="custom"
                          className="w-5 h-5 rounded-full text-[9px]"
                        />
                      )
                    }))}
                    trigger={
                      <div className="w-full flex items-center justify-between p-2 rounded-xl bg-[#f8fafc] hover:bg-[#f1f5f9] border border-[#e2e8f0] transition-colors text-left cursor-pointer group">
                        <div className="flex items-center gap-2 min-w-0">
                          {followers.length === 0 ? (
                            <span className="text-xs text-[#94a3b8] italic">Sin seguidores</span>
                          ) : (
                            <div className="flex items-center gap-1.5 overflow-hidden flex-wrap">
                              {followers.slice(0, 3).map((f, i) => (
                                <UserAvatar
                                  key={i}
                                  name={f?.name || 'Seguidor'}
                                  initials={f?.initials || 'U'}
                                  avatarBg={f?.avatarBg || 'bg-[#6366f1]'}
                                  avatarUrl={f?.avatarUrl}
                                  size="xs"
                                  className="w-6 h-6 rounded-full text-[10px] shadow-2xs"
                                />
                              ))}
                              {followers.length > 3 && (
                                <span className="text-[10px] font-bold text-[#64748b]">
                                  +{followers.length - 3}
                                </span>
                              )}
                              <span className="text-xs font-semibold text-[#0f172a] truncate ml-0.5">
                                {followers.map((f) => (f?.name || 'Seguidor').split(' ')[0]).join(', ')}
                              </span>
                            </div>
                          )}
                        </div>
                        <ChevronDown className="w-3.5 h-3.5 text-[#94a3b8] group-hover:text-[#501f92] transition-colors shrink-0" />
                      </div>
                    }
                    className="w-full"
                    menuClassName="w-full z-40 max-h-56"
                  />
                </div>

                {/* 4. Rol Cotizado: solo líderes y Dirección */}
                {canSeeManagement && (
                <div className="pt-2 border-t border-[#f1f5f9]">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-bold text-[#0f172a] flex items-center gap-1.5">
                      <Briefcase className="w-3.5 h-3.5 text-[#0284c7]" />
                      <span>Rol</span>
                    </span>
                    <span className="text-[10px] text-[#0284c7] font-semibold bg-[#f0f9ff] px-2 py-0.5 rounded-lg border border-[#bae6fd]">
                      Tarifario
                    </span>
                  </div>

                  <div className="relative">
                    <select
                      aria-label="Rol de la tarea"
                      value={budgetedRole}
                      disabled={!canManageTaskProject}
                      onChange={(e) => {
                        logActivity('placement_change', `Rol: ${budgetedRole} → ${e.target.value}`);
                        applyTeamUpdate(assignee, collaborators, reviewer, undefined, e.target.value);
                        showToast(`Rol: ${e.target.value}`);
                      }}
                      className="w-full h-9 px-3 pr-8 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] text-xs font-semibold text-[#0f172a] appearance-none enabled:cursor-pointer enabled:hover:bg-[#f1f5f9] disabled:opacity-100 focus:outline-none focus:border-[#501f92]"
                    >
                      {Array.from(new Set([budgetedRole, ...STANDARD_UHURA_ROLES])).map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                    {canManageTaskProject && <ChevronDown className="w-3.5 h-3.5 text-[#94a3b8] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />}
                  </div>
                  <p className="mt-1 text-[10px] text-[#64748b]">Las horas de la tarea salen de la bolsa de este rol.</p>
                </div>
                )}
              </div>
            </div>

            {canSeeManagement && (<>
            {/* 5. Ajustes: historial de «Devolver», con el tiempo trabajado en cada uno (§65.3) */}
            {(task.reworks || []).length > 0 && (
            <section aria-labelledby="task-reworks-title" data-testid="task-reworks" className="space-y-2">
              <div className="flex items-center justify-between gap-3 text-xs">
                <h3 id="task-reworks-title" className="font-bold text-[#0f172a] flex items-center gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5 text-[#501f92]" aria-hidden="true" />
                  Ajustes
                </h3>
                {reworkTotals([task]).hours > 0 && <span className="font-semibold text-[#0f172a]">{formatWorkedTime(reworkTotals([task]).hours)} en total</span>}
              </div>
              {/* El más reciente, primero */}
              <ul className="divide-y divide-[#f1f5f9] max-h-72 overflow-y-auto px-3.5 rounded-2xl bg-white border border-[#e2e8f0]">
                {task.reworks!.map((rwk, idx) => ({ rwk, label: reworkLabel(task.reworks!, idx), worked: reworkWorkedHours(task, idx) })).reverse().map(({ rwk, label, worked }) => (
                  <li key={rwk.id} className="py-2.5 text-xs space-y-0.5">
                    <p className="flex items-baseline justify-between gap-3 text-[#0f172a]">
                      <span className="font-semibold">{label}</span>
                      <span className="shrink-0">{worked === null ? '' : worked < 0.01 ? 'Sin tiempo aún' : formatWorkedTime(worked)}</span>
                    </p>
                    <p className="text-[#334155] leading-relaxed whitespace-pre-line">{rwk.reason}</p>
                    <p className="text-[#475569]">
                      {[`Devolvió ${callName(rwk.requestedBy, users)}`, /^\d{4}-/.test(rwk.date || '') ? formatDayMonth(rwk.date) : rwk.date, `${formatWorkedTime(rwk.estimatedHours || rwk.hoursSpent || 0)} para el ajuste`].filter(Boolean).join(' · ')}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
            )}
            </>)}
          </div>
        </div>

        {/* ========================================================= */}
        {/* FOOTER: ID · Creada el ... */}
        {/* ========================================================= */}
        <div
          id="task-detail-footer"
          className="px-6 py-3.5 border-t border-[#f1f5f9] bg-white flex items-center justify-between text-xs text-[#64748b] shrink-0"
        >
          <span>
            ID: <strong className="font-mono text-[#0f172a]">{task.id.toUpperCase()}</strong> · Creada el{' '}
            {formatDate(task.createdAt || task.date, 'Sin fecha')}
          </span>
        </div>
      </div>

      {/* ========================================================= */}
      {/* MODAL: ADJUNTAR ENLACE (Figma, Drive, Loom, GitHub, etc.) */}
      {/* ========================================================= */}
      {isLinkModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-[#e2e8f0] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-[#0f172a] text-sm flex items-center gap-2">
                <Link2 className="w-4 h-4 text-[#501f92]" />
                Adjuntar Enlace de Trabajo
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsLinkModalOpen(false);
                  setLinkInputUrl('');
                  setLinkInputTitle('');
                }}
                className="p-1 text-[#94a3b8] hover:text-[#0f172a] rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-[#334155] mb-1">
                  URL del recurso *
                </label>
                <input
                  type="url"
                  placeholder="https://figma.com/..., https://drive.google.com/..., etc."
                  value={linkInputUrl}
                  onChange={(e) => {
                    setLinkInputUrl(e.target.value);
                    if (!linkInputTitle) {
                      if (e.target.value.includes('figma.com')) setLinkInputTitle('Archivo Figma');
                      else if (e.target.value.includes('drive.google.com')) setLinkInputTitle('Carpeta Google Drive');
                      else if (e.target.value.includes('loom.com')) setLinkInputTitle('Video Loom');
                      else if (e.target.value.includes('github.com')) setLinkInputTitle('Repositorio GitHub');
                    }
                  }}
                  className="w-full p-2.5 rounded-xl border border-[#e2e8f0] bg-white text-xs text-[#0f172a] focus:outline-none focus:border-[#501f92]"
                />
              </div>

              <div>
                <label className="block font-bold text-[#334155] mb-1">
                  Título descriptivo (Opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ej: Maquetas UI v2, Grabación de feedback"
                  value={linkInputTitle}
                  onChange={(e) => setLinkInputTitle(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-[#e2e8f0] bg-white text-xs text-[#0f172a] placeholder:text-[#7C8AA0] placeholder:font-normal focus:outline-none focus:border-[#501f92]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#f1f5f9]">
              <button
                type="button"
                onClick={() => {
                  setIsLinkModalOpen(false);
                  setLinkInputUrl('');
                  setLinkInputTitle('');
                }}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-[#64748b] hover:bg-[#f1f5f9] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveLinkAttachment}
                disabled={!linkInputUrl.trim()}
                className={`px-4 py-2 rounded-xl text-xs font-bold text-white transition-all cursor-pointer ${
                  linkInputUrl.trim()
                    ? 'bg-[#501f92] hover:bg-[#381566] shadow-xs'
                    : 'bg-[#cbd5e1] cursor-not-allowed opacity-70'
                }`}
              >
                Adjuntar enlace
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* LIGHTBOX: VISOR DE IMÁGENES EN ALTA RESOLUCIÓN */}
      {/* ========================================================= */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl max-h-[90vh] bg-[#0f172a] rounded-2xl overflow-hidden shadow-2xl border border-white/10 flex flex-col"
          >
            {/* Lightbox Header */}
            <div className="p-3 bg-black/40 text-white flex items-center justify-between text-xs px-4">
              <span className="font-semibold truncate max-w-md">{lightboxImage.title}</span>
              <div className="flex items-center gap-2">
                <a
                  href={lightboxImage.url}
                  target="_blank"
                  rel="noreferrer"
                  className="p-1 text-white/70 hover:text-white rounded-lg transition-colors"
                  title="Abrir en pestaña nueva"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  className="p-1 text-white/70 hover:text-white rounded-lg transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Lightbox Image Preview */}
            <div className="flex-1 overflow-auto flex items-center justify-center p-4">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.title}
                className="max-w-full max-h-[75vh] object-contain rounded-lg"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
