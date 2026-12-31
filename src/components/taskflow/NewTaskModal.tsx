import React, { useState, useEffect, useMemo } from 'react';
import { deliverablesInMonth, runsByMonth } from './schedule/monthPlan';
import { taskCycleKey } from './schedule/feeCycles';
import {
  TaskItem,
  TaskPriority,
  ProjectType,
  STANDARD_UHURA_ROLES,
  FeeActivityCategory,
  ClientProfile,
  isInternalProject
} from './types';
import {
  X,
  CheckSquare,
  Sparkles,
  Plus,
  Trash2,
  Calendar,
  Clock,
  User,
  Users,
  Building2,
  ListChecks,
  AlertCircle,
  FileText,
  Check,
  ChevronDown,
  Layers,
  Link2,
  FolderKanban,
  Briefcase,
  Crown,
  Eye
} from 'lucide-react';
import { DropdownMenu } from '../ui/DropdownMenu';
import {
  FEE_ACTIVITY_TEMPLATES,
  initialUsers,
  initialAbsenceEvents
} from './mockData';
import { ProjectSummaryItem } from './ProjectsView';
import { checkAssigneeAvailability, isOnVacationOn } from './copilot/teamLifeEngine';
import { CapacityAssignWarning } from './CapacityAssignWarning';
import { bestPersonForRole } from './schedule/teamLoadAdvisor';
import { AdjustmentReserveField, reserveProblem } from './tasks/AdjustmentReserveField';
import { canExecuteTask, roleFit, makeUserResolver } from './projects/teamFromTasks';

const resolveUserId = makeUserResolver(initialUsers);
import { UserAvatar } from './UserAvatar';
import { findBestCandidateForRole, matchesQuotedRole, hasAffineRole } from './newbusiness/teamCandidates';
import { InfoTip } from './ui/InfoTip';
import { DependsOnPicker } from './tasks/DependsOnPicker';
import { useSubmitOnce } from './ui/useSubmitOnce';
import { useDiscardGuard } from './ui/useDiscardGuard';
import { todayLocalIso, toBusinessDay } from './schedule/scheduleEngine';
import { userRoleLabel } from './userRoleLabel';
import { isOpenProject } from './time/manualLogSearch';
import { getUserAccessLevel } from './auth/permissions';
import { addBusinessDays } from './health/projectHealthEngine';
import { evaluateRoleBag, quotedHoursByRole } from './tasks/roleBag';
import { RoleBagMeter } from './tasks/RoleBagMeter';
import { MonthSpreadField, lastBusinessDayOfMonth } from './tasks/MonthSpreadField';
import { TaskOrMeetingSwitch } from './meetings/MeetingFormModal';

export interface NewTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Una tarea, o varias (una por participante) en un proyecto interno (§37.2). */
  onAddTask: (task: TaskItem | TaskItem[]) => void;
  existingTasks?: TaskItem[];
  preselectedProjectId?: string;
  /** Se abre desde un mes que aún no empieza: la fecha propuesta es de ese mes. */
  startFrom?: string;
  /** Desde el buscador (§45): llega con el título escrito, a nombre de quien la crea y sin proyecto «por defecto». */
  quickStart?: { title: string };
  /** Sale de una reunión (§56.7): llega con su proyecto y su entregable, que se pueden cambiar. */
  fromMeeting?: { id: string; title: string; personName?: string };
  /** Desde un entregable del proyecto o una reunión: llega elegido y se puede cambiar (§69.3). */
  preselectedDeliverableName?: string;
  projectsList?: ProjectSummaryItem[];
  clientsList?: ClientProfile[];
  currentUserName?: string;
  /** En vez de una tarea, crear una reunión, en cualquier proyecto (§60.4). */
  onSwitchToMeeting?: (projectId: string, title: string, deliverableId?: string) => void;
  /** Lo que ya se había escrito como reunión. */
  initialTitle?: string;
}

// Personas = los usuarios activos de ECO, con su nombre completo y su rol (28 Nov 2026). Antes era una lista
// fija con nombres cortos («Sara Mar L», «Ana Giraldo») distinta a la de «+ Tarea» del proyecto.
const TEAM_MEMBERS = initialUsers
  .filter((u) => u.status !== 'Inactive')
  .map((u) => ({
    name: u.name,
    initials: u.initials,
    avatarBg: u.avatarBg?.startsWith('bg-') ? u.avatarBg : 'bg-[#501f92]',
    defaultRole: userRoleLabel(u)
  }));

/** Rol cotizable de la persona, si tiene uno (Dirección, por ejemplo, no). */
const standardRoleOf = (name: string): string | undefined => {
  const u = initialUsers.find((usr) => usr.id === resolveUserId(name));
  const candidates = [u?.officialRole, ...(u?.officialRoles || []), u?.professionalRole, ...(u?.professionalRoles || []), TEAM_MEMBERS.find((m) => m.name === name)?.defaultRole];
  const same = (a: string, b?: string) => a.toLowerCase() === b?.toLowerCase();
  const hit = candidates.find((c) => STANDARD_UHURA_ROLES.some((x) => same(x, c)));
  return hit && STANDARD_UHURA_ROLES.find((x) => same(x, hit));
};

export const NewTaskModal: React.FC<NewTaskModalProps> = ({
  isOpen,
  onClose,
  onAddTask,
  existingTasks = [],
  preselectedProjectId,
  startFrom,
  quickStart,
  fromMeeting,
  preselectedDeliverableName,
  projectsList = [],
  clientsList = [],
  currentUserName = 'Paola Monsalve',
  onSwitchToMeeting,
  initialTitle = ''
}) => {
  // 1. Build list of all existing projects with client associations
  const allProjects = useMemo(() => {
    const list: {
      id: string;
      name: string;
      clientName: string;
      projectType: ProjectType;
      serviceBase: string;
      leadName: string;
      /** Proyecto interno de Uhura (no se cobra). */
      internal?: boolean;
    }[] = [];

    // Solo los proyectos que la persona puede ver y que siguen abiertos (§39.4, §45). Antes sumaba una lista fija de ejemplo.
    projectsList.filter((p) => isOpenProject(p) || p.id === preselectedProjectId).forEach((p) => {
      if (!list.some((existing) => existing.id === p.id)) {
        list.push({
          id: p.id,
          name: p.name,
          clientName: p.clientName,
          projectType: p.projectType,
          serviceBase: p.serviceBase,
          leadName: p.leadName,
          internal: isInternalProject(p) || Boolean(clientsList.find((c) => c.name === p.clientName)?.isInternal)
        });
      }
    });

    return list;
  }, [projectsList, clientsList, preselectedProjectId]);

  // Extract list of all unique clients
  const availableClients = useMemo(() => {
    const set = new Set<string>();
    // Los clientes archivados no reciben tareas (§41.7)
    const archived = new Set(clientsList.filter((c) => c.status === 'archived').map((c) => c.name));
    clientsList.forEach((c) => set.add(c.name));
    allProjects.forEach((p) => set.add(p.clientName));
    return Array.from(set).filter((n) => Boolean(n) && !archived.has(n));
  }, [clientsList, allProjects]);

  // Cascading Selection State: Cliente -> Proyecto
  const [selectedClientName, setSelectedClientName] = useState<string>('');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');

  // Available projects for the chosen client
  const projectsForSelectedClient = useMemo(() => {
    if (!selectedClientName) return allProjects;
    return allProjects.filter(
      (p) => p.clientName.toLowerCase() === selectedClientName.toLowerCase()
    );
  }, [allProjects, selectedClientName]);

  // Active project metadata
  const activeProject = useMemo(() => {
    const byId = allProjects.find((p) => p.id === selectedProjectId);
    if (byId) return byId;

    // Sin proyecto elegido no se toma otro «de relleno»: la tarea quedaría en el proyecto equivocado (§45)
    return { id: '', name: '', clientName: selectedClientName, projectType: 'fixed_project' as ProjectType, serviceBase: '', leadName: '' };
  }, [selectedProjectId, selectedClientName, allProjects]);

  const [startDate, setStartDate] = useState(() => {
    const t = new Date();
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  });
  // Entregables del proyecto activo (25 Nov 2026): los del proyecto y los que ya usan sus tareas.
  // Sin listas inventadas: si el proyecto no tiene, se escribe uno nuevo.
  const project = projectsList.find((p) => p.id === activeProject.id);
  const ownTasks = useMemo(
    () => (activeProject.id ? existingTasks.filter((t) => (t.projectId ? t.projectId === activeProject.id : (t.projectName || t.board)?.toLowerCase() === activeProject.name.toLowerCase())) : []),
    [existingTasks, activeProject]
  );
  /** Los del mes en que empieza la tarea, si el proyecto va por meses (§56.6). */
  const monthDeliverables = useMemo(
    () => (project ? deliverablesInMonth(project, runsByMonth(project) ? taskCycleKey({ scheduledDate: startDate }, project.contractStartDate) : '', ownTasks) : []),
    [project, ownTasks, startDate]
  );
  const deliverableIdOf = (name: string) => monthDeliverables.find((d) => d.name.trim() === name.trim())?.id;
  const availableFrentes = useMemo(() => {
    // Proyecto por meses: solo los entregables del mes en que empieza la tarea (§56.6)
    const month = project && runsByMonth(project) ? taskCycleKey({ scheduledDate: startDate }, project.contractStartDate) : '';
    const fromProject = monthDeliverables.map((d) => d.name);
    const fromTasks = ownTasks.filter((t) => t.frente && (!month || taskCycleKey(t, project!.contractStartDate) === month)).map((t) => t.frente!);
    return Array.from(new Set([...fromProject, ...fromTasks].map((n) => n.trim()).filter(Boolean)));
  }, [ownTasks, monthDeliverables, project, startDate]);

  // Form Fields
  const [frente, setFrente] = useState<string>('');
  const [isCustomFrente, setIsCustomFrente] = useState(false);
  // Al cambiar la fecha a otro mes, el entregable elegido puede no ser de ese mes: se vuelve a elegir
  useEffect(() => { if (frente && !availableFrentes.includes(frente)) setFrente(''); }, [availableFrentes, frente]);
  const [customFrenteText, setCustomFrenteText] = useState('');

  const [title, setTitle] = useState('');
  const [budgetedRole, setBudgetedRole] = useState<string>('');
  // Revisión antes de completarse (regla 5): por defecto sí; si no, quien la hace la cierra con «Terminar»
  const [requiresReview, setRequiresReview] = useState(true);
  // «Sin revisión» solo lo decide un líder o Dirección (§33.4)
  const creatorUser = initialUsers.find((u) => u.name.toLowerCase() === (currentUserName || '').toLowerCase());
  const canSkipReview = ['leader', 'executive', 'system_admin'].includes(getUserAccessLevel(creatorUser || null));
  // ¿La persona la eligió quien crea la tarea? Si sí, cambiar el rol ya no la reemplaza (28 Nov 2026)
  const [personTouched, setPersonTouched] = useState(false);
  const [projectLeadName, setProjectLeadName] = useState(currentUserName);
  const [collaborators, setCollaborators] = useState<string[]>([]);
  const [formError, setFormError] = useState('');
  const [followers, setFollowers] = useState<string[]>([]);
  const [description, setDescription] = useState('');

  // Planning Fields
  const [budgetedHours, setBudgetedHours] = useState('4.0');
  /** Horas apartadas para ajustes (§64.1); null = no se apartan. */
  const [reserveText, setReserveText] = useState<string | null>(null);
  const reserve = parseFloat((reserveText || '').replace(',', '.')) || 0;
  const makeHours = Math.max(0, (Number(budgetedHours) || 0) - reserve);
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  // Fechas en formato AAAA-MM-DD, como el resto de las tareas (27 Nov 2026). Antes la entrega se guardaba como
  // texto («30 nov 2026») y Capacidad no la podía leer: la tarea no aparecía en ninguna semana.
  const [dueDate, setDueDate] = useState(() => {
    const target = new Date();
    target.setDate(target.getDate() + 5);
    return target.toISOString().split('T')[0];
  });

  // Fee (§37.13): «Todo el mes» se reparte parejo y su entrega sigue al último día hábil del mes, aunque cambie el inicio
  const [wantsSpread, setWantsSpread] = useState(false);
  const isFee = activeProject.projectType === 'fee_monthly';
  const spread = isFee && wantsSpread;
  useEffect(() => {
    const last = spread ? lastBusinessDayOfMonth(startDate) : null;
    if (last) setDueDate(last);
  }, [spread, startDate]);

  // Bolsa del rol (§37.10): se ve mientras se escriben las horas. En un proyecto interno no hay nada vendido.
  const roleBags = useMemo(() => (project ? quotedHoursByRole(project.deliverables, project.roleBudgets) : new Map<string, { hours: number }>()), [project]);
  const approvedHours = (role: string) => roleBags.get(role.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase())?.hours || 0;
  const roleBag = useMemo(
    () => (project && budgetedRole && !(activeProject as { internal?: boolean }).internal
      ? evaluateRoleBag({ project, deliverables: project.deliverables, tasks: ownTasks, role: budgetedRole, newTaskHours: Number(budgetedHours) || 0, taskDate: startDate || dueDate || null })
      : null),
    [project, activeProject, ownTasks, budgetedRole, budgetedHours, startDate, dueDate]
  );

  // Dependencies (Depende de / Bloqueada por)
  const [dependsOn, setDependsOn] = useState<string[]>([]);

  // Acceptance Criteria
  const [criteriaList, setCriteriaList] = useState<string[]>([]);
  const [criterionInput, setCriterionInput] = useState('');

  // Template selector
  const [selectedTemplateKey, setSelectedTemplateKey] = useState('');

  // Available project sibling tasks for dependencies
  const siblingTasks = useMemo(() => {
    const done = (t: TaskItem) => t.completed || ['Done', 'completed'].includes(String(t.status));
    const currentFrente = (isCustomFrente ? customFrenteText : frente).trim().toLowerCase();
    return ownTasks
      .filter((t) => !done(t))
      .sort((a, b) => Number((b.frente || '').toLowerCase() === currentFrente) - Number((a.frente || '').toLowerCase() === currentFrente)
        || (a.frente || '').localeCompare(b.frente || '') || a.title.localeCompare(b.title));
  }, [ownTasks, frente, isCustomFrente, customFrenteText]);

  // Context lock check
  const isContextLocked = Boolean(preselectedProjectId) && !quickStart && !fromMeeting;

  // Cada vez que se abre, el formulario empieza limpio (28 Nov 2026). Antes guardaba lo de la tarea anterior,
  // incluido «la persona la eligió quien crea la tarea»: al abrirlo otra vez, elegir el rol ya no ponía a nadie.
  useEffect(() => {
    if (!isOpen) return;
    const t = new Date();
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    // Fechas propuestas siempre en día hábil (1 Dic 2026): inicio hoy o el siguiente hábil; entrega a 5 días hábiles
    const startIso = toBusinessDay(startFrom && startFrom > iso(t) ? startFrom : iso(t));
    setTitle(initialTitle);
    setBudgetedRole('');
    setRequiresReview(true);
    setPersonTouched(false);
    setCollaborators([]);
    setFormError('');
    setFollowers([]);
    setDescription('');
    setBudgetedHours('4.0');
    setReserveText(null);
    setWantsSpread(false);
    setPriority('Medium');
    setStartDate(startIso);
    setDueDate(addBusinessDays(startIso, 5));
    setDependsOn([]);
    setCriteriaList([]);
    setCriterionInput('');
    setSelectedTemplateKey('');
    setSelectedProjectId('');
    if (fromMeeting?.personName) {
      // En un 1 a 1, la tarea suele ser de la otra persona
      setCollaborators([fromMeeting.personName]);
      setPersonTouched(true);
      setBudgetedRole(standardRoleOf(fromMeeting.personName) || '');
    }
    if (quickStart) {
      setTitle(quickStart.title);
      setSelectedClientName('');
      const me = TEAM_MEMBERS.find((m) => m.name === creatorUser?.name);
      if (me) {
        setProjectLeadName(me.name); // al elegir el proyecto, pasa a su líder
        setCollaborators([me.name]);
        setPersonTouched(true);
        setBudgetedRole(standardRoleOf(me.name) || '');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Initialize selected client & project when modal opens
  useEffect(() => {
    if (isOpen) {
      if (preselectedProjectId) {
        const found = allProjects.find((p) => p.id === preselectedProjectId);
        if (found) {
          setSelectedClientName(found.clientName);
          setSelectedProjectId(found.id);
        }
      } else if (!quickStart && !fromMeeting && availableClients.length > 0) {
        // Por defecto, el primer cliente que tiene proyectos (antes: «UHURA Group», sin proyectos)
        const defaultClient = availableClients.find((c) => allProjects.some((p) => p.clientName.toLowerCase() === c.toLowerCase())) || availableClients[0];
        setSelectedClientName(defaultClient);
        const clientPrjs = allProjects.filter(
          (p) => p.clientName.toLowerCase() === defaultClient.toLowerCase()
        );
        if (clientPrjs.length > 0) {
          setSelectedProjectId(clientPrjs[0].id);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, preselectedProjectId, allProjects, availableClients]);

  // Handle client select change
  const handleClientSelectChange = (newClientName: string) => {
    setSelectedClientName(newClientName);
    const clientPrjs = allProjects.filter(
      (p) => p.clientName.toLowerCase() === newClientName.toLowerCase()
    );
    if (clientPrjs.length > 0) {
      setSelectedProjectId(clientPrjs[0].id);
    } else {
      setSelectedProjectId('');
    }
  };

  // Al cambiar de cliente o proyecto, el entregable se reinicia: si el proyecto tiene uno solo se
  // preselecciona; si no tiene, se escribe uno nuevo.
  useEffect(() => {
    const given = availableFrentes.find((n) => n === preselectedDeliverableName?.trim() && activeProject.id === preselectedProjectId);
    setFrente(given || (availableFrentes.length === 1 ? availableFrentes[0] : ''));
    setIsCustomFrente(availableFrentes.length === 0);
    setCustomFrenteText('');
    setDependsOn([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProject.id]);
  // Al cambiar solo de mes se conserva lo ya escrito y las dependencias. Si no se ha escrito nada, el campo se
  // acomoda a los entregables de ese mes; el elegido que ya no es de ese mes se quita arriba.
  useEffect(() => {
    if (isCustomFrente && customFrenteText.trim()) return;
    setIsCustomFrente(availableFrentes.length === 0);
    if (availableFrentes.length === 1) setFrente(availableFrentes[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableFrentes.join('|')]);

  // Rol cotizado → persona del rol con más capacidad disponible
  const handleRoleChange = (role: string) => {
    setBudgetedRole(role);
    // Rol y persona siempre coinciden (28 Nov 2026): elegir el rol pone a alguien de ese rol. Solo se mantiene la
    // persona elegida a mano si tiene ese rol o uno afín (p. ej. Oscar cubre Digital Designer). Antes, una vez
    // elegida la persona, ningún rol la cambiaba y quedaba Oscar como «Directora Comercial».
    const current = collaborators[0] ? initialUsers.find((u) => u.id === resolveUserId(collaborators[0])) : undefined;
    if (personTouched && current && (isInternalTarget || matchesQuotedRole(current, role) || hasAffineRole(current, role))) return;
    // La del rol con más horas libres en las fechas de la tarea (27 Nov 2026); si no, la de menor ocupación
    const best = bestPersonForRole({ role, start: startDate, due: dueDate, allTasks: existingTasks, users: initialUsers, absences: initialAbsenceEvents })
      || findBestCandidateForRole(role, initialUsers);
    if (best) {
      const m = TEAM_MEMBERS.find((tm) => resolveUserId(tm.name) === best.id);
      setCollaborators([m ? m.name : best.name]);
    }
  };

  // Colaborador → su rol cotizado (si ya cumple el rol elegido, se respeta)
  const handleCollaboratorChange = (name: string) => {
    setCollaborators([name]);
    setPersonTouched(true);
    const u = initialUsers.find((usr) => usr.id === resolveUserId(name));
    if (u && budgetedRole && matchesQuotedRole(u, budgetedRole)) return;
    const std = standardRoleOf(name);
    if (std) setBudgetedRole(std);
  };

  // En un proyecto interno el rol es opcional (§45.2). Lo que hacen varias personas a la vez es una reunión (§60.4).
  const isInternalTarget = Boolean((activeProject as { internal?: boolean }).internal);
  const executableMembers = useMemo(
    () => TEAM_MEMBERS.filter((m) => canExecuteTask(initialUsers.find((usr) => usr.id === resolveUserId(m.name)))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  // Responsable selection does NOT overwrite budgetedRole
  const handleAssigneeChange = (newAssigneeName: string) => {
    // Un solo colaborador por tarea: elegir otro lo reemplaza
    setCollaborators([newAssigneeName]);
  };

  // Sync default project lead
  useEffect(() => {
    // Sin líder del proyecto (proyecto manual, §37.14): viene quien crea la tarea
    const lead = (activeProject.leadName || creatorUser?.name || currentUserName).replace(/\s*\(.*?\)\s*/g, '').trim();
    const same = (m: { name: string }) => m.name.toLowerCase() === lead.toLowerCase();
    // Con su nombre completo: «Paola (Lead PM)» → Paola Monsalve
    if (activeProject.id) setProjectLeadName((TEAM_MEMBERS.find(same) || TEAM_MEMBERS.find((m) => m.name.toLowerCase().startsWith(lead.toLowerCase())))?.name || lead);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProject.id, activeProject.leadName]);

  // ECO: Chequeo proactivo de disponibilidad y vacaciones
  const vacationAlerts = useMemo(() => {
    const alerts: { name: string; message: string; returnDate?: string }[] = [];
    const allAssigned = Array.from(new Set([...collaborators, projectLeadName]));
    allAssigned.forEach((name) => {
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
  }, [collaborators, projectLeadName]);

  const { busy, claim } = useSubmitOnce(); // evita el doble guardado (§34.17)
  const guard = useDiscardGuard({ isOpen, onClose, title: '¿Salir sin crear la tarea?', discardLabel: 'Salir sin crear' }); // §41.1
  if (!isOpen) return null;

  // Available templates based on serviceBase
  const availableTemplates = FEE_ACTIVITY_TEMPLATES[activeProject.serviceBase] || [
    { name: 'Conceptualización & Estructura', defaultHours: 2.0, role: 'Product Lead' },
    { name: 'Redacción de Copys & Contenidos', defaultHours: 1.0, role: 'Content Creator' },
    { name: 'Prototipo & Diseño UI', defaultHours: 6.0, role: 'Digital Designer' },
    { name: 'Implementación Frontend & Testing', defaultHours: 8.0, role: 'Front-End Dev' },
    { name: 'Carga & Optimización de Pauta', defaultHours: 3.0, role: 'Trafficker Media' }
  ];

  const handleApplyTemplate = (templateName: string) => {
    setSelectedTemplateKey(templateName);
    const tpl = availableTemplates.find((t) => t.name === templateName);
    if (tpl) {
      setTitle(tpl.name);
      setBudgetedHours(tpl.defaultHours.toString());
      if (tpl.role.includes('Designer')) {
        setCollaborators(['Catalina Tejada']);
        setBudgetedRole('Digital Designer');
      } else if (tpl.role.includes('Tech') || tpl.role.includes('Front') || tpl.role.includes('Dev')) {
        setCollaborators(['Oscar Cerpa']);
        setBudgetedRole('Front-End Dev');
      } else if (tpl.role.includes('Trafficker Media') || tpl.role.includes('Growth')) {
        setCollaborators(['Juan Sebastian']);
        setBudgetedRole('Trafficker Media');
      } else if (tpl.role.includes('Copy') || tpl.role.includes('Content')) {
        setCollaborators(['Esmeralda Duque Ramírez']);
        setBudgetedRole('Content Creator');
      } else if (tpl.role.includes('Product') || tpl.role.includes('Lead') || tpl.role.includes('PM')) {
        setCollaborators(['Paola Monsalve']);
        setBudgetedRole('Product Lead');
      }

      if (criteriaList.length === 0) {
        setCriteriaList([
          'Validación de requerimiento contra brief',
          'Revisión en staging / entregable final'
        ]);
      }
    }
  };

  const handleAddCriterion = () => {
    if (criterionInput.trim()) {
      setCriteriaList([...criteriaList, criterionInput.trim()]);
      setCriterionInput('');
    }
  };

  const handleRemoveCriterion = (idx: number) => {
    setCriteriaList(criteriaList.filter((_, i) => i !== idx));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !activeProject) return;
    const missing = [
      !activeProject.id && 'el proyecto',
      !(isCustomFrente ? customFrenteText.trim() : frente) && 'el entregable',
      !budgetedRole && !isInternalTarget && 'el rol cotizado',
      collaborators.length === 0 && 'el colaborador'
    ].filter(Boolean);
    if (missing.length) { setFormError(`Falta ${missing.join(', ')}.`); return; }
    if (startDate && dueDate && dueDate < startDate) { setFormError('La entrega máxima no puede ser antes de la fecha en que se puede hacer.'); return; }
    const noMakeHours = reserveProblem(parseFloat(budgetedHours) || 4, reserve);
    if (noMakeHours) { setFormError(noMakeHours); return; }
    setFormError('');
    if (!claim()) return; // doble clic: no crear la tarea dos veces

    // El líder con su nombre real: «Paola (Lead PM)» → Paola Monsalve (28 Nov 2026)
    const leadBase = (projectLeadName || '').replace(/\s*\(.*?\)\s*/g, '').trim().toLowerCase();
    const leadReal = leadBase ? TEAM_MEMBERS.find((m) => m.name.toLowerCase() === leadBase || m.name.toLowerCase().startsWith(leadBase)) : undefined;
    const leadUser = TEAM_MEMBERS.find((m) => m.name === projectLeadName) || leadReal || {
      name: projectLeadName || 'Paola (Lead PM)',
      initials: 'PL',
      avatarBg: 'bg-[#501f92]',
      defaultRole: 'Lead PM'
    };

    const collaboratorObjects = (collaborators.length > 0 ? collaborators : ['Catalina Tejada']).map((name) => {
      const found = TEAM_MEMBERS.find((m) => m.name === name);
      return (
        found || {
          name,
          initials: name.split(' ').map((n) => n[0]).join('').substring(0, 2).toUpperCase(),
          avatarBg: 'bg-[#64748b]',
          defaultRole: 'Colaborador'
        }
      );
    });

    const followerObjects = followers.map((name) => {
      const found = TEAM_MEMBERS.find((m) => m.name === name);
      return (
        found || {
          name,
          initials: name.split(' ').map((n) => n[0]).join('').substring(0, 2).toUpperCase(),
          avatarBg: 'bg-[#6366f1]',
          defaultRole: 'Seguidor'
        }
      );
    });

    const primaryAssignee = collaboratorObjects[0];
    const secondaryCollaborators = collaboratorObjects.slice(1);

    const isInternal = isInternalProject(activeProject);
    const hoursNum = parseFloat(budgetedHours) || 4.0;

    const finalFrente = isCustomFrente ? customFrenteText.trim() || 'General' : frente || availableFrentes[0] || 'General';

    const formattedDueDate = new Date(dueDate + 'T00:00:00').toLocaleDateString('es-CO', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });

    const depTasks = dependsOn.map((id) => siblingTasks.find((t) => t.id === id)).filter((t): t is TaskItem => Boolean(t));
    const depTask = depTasks[0];

    const newTask: TaskItem = {
      id: `t-${Date.now()}`,
      createdAt: new Date().toISOString(),
      createdByUserId: creatorUser?.id,
      createdByName: creatorUser?.name || currentUserName,
      title: title.trim(),
      description: description.trim() || undefined,
      department: activeProject.projectType === 'fee_monthly' ? 'Servicios Recurrentes' : 'Desarrollo & Proyectos',
      board: activeProject.name,
      clientName: activeProject.clientName,
      projectId: activeProject.id,
      projectName: activeProject.name,
      frente: finalFrente,
      deliverableId: deliverableIdOf(finalFrente),
      budgetedRole: budgetedRole || primaryAssignee.defaultRole,
      executedRoleSnapshot: primaryAssignee.defaultRole,
      projectType: activeProject.projectType,
      feeCategory: activeProject.projectType === 'fee_monthly' ? (activeProject.serviceBase as FeeActivityCategory) : undefined,
      categoryType: isInternal ? 'internal' : 'client',
      requestedBy: currentUserName,
      projectLead: {
        name: leadUser.name,
        initials: leadUser.initials,
        avatarBg: leadUser.avatarBg,
        role: leadUser.defaultRole
      },
      assignee: {
        id: resolveUserId(primaryAssignee.name),
        name: primaryAssignee.name,
        initials: primaryAssignee.initials,
        avatarBg: primaryAssignee.avatarBg,
        role: primaryAssignee.defaultRole
      },
      collaborators: secondaryCollaborators.length > 0 ? secondaryCollaborators.map((c) => ({
        name: c.name,
        initials: c.initials,
        avatarBg: c.avatarBg,
        role: c.defaultRole
      })) : undefined,
      followers: followerObjects.length > 0 ? followerObjects.map((f) => ({
        name: f.name,
        initials: f.initials,
        avatarBg: f.avatarBg,
        role: f.defaultRole
      })) : undefined,
      date: 'Hoy, ' + new Date().toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }),
      startDate,
      scheduledDate: startDate, // desde aquí Capacidad reparte las horas, sin pasar de la fecha límite
      requiresReview,
      spreadEvenly: spread || undefined,
      dueDate,
      dueStatus: 'soon',
      dueText: `Entrega: ${formattedDueDate}`,
      status: 'To Do',
      priority,
      completed: false,
      budgetedHours: hoursNum,
      adjustmentReserveHours: reserve || undefined,
      consumedSeconds: 0,
      dependencyTaskId: depTask ? depTask.id : undefined,
      dependsOnTaskIds: depTasks.length ? depTasks.map((t) => t.id) : undefined,
      dependencyTaskTitle: depTask ? depTask.title : undefined,
      deliverables: [],
      acceptanceCriteria: criteriaList.map((crit, idx) => ({
        id: `crit-${Date.now()}-${idx}`,
        text: crit,
        completed: false
      }))
    };

    onAddTask(fromMeeting ? { ...newTask, meetingId: fromMeeting.id, meetingTitle: fromMeeting.title } : newTask);
    onClose();
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) guard.requestClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#090513]/70 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-[#e2e8f0] w-full max-w-2xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        {/* Mismo encabezado morado en degradé que «Nuevo negocio» (27 Nov 2026) */}
        <div className="p-5 bg-gradient-to-r from-[#140b24] via-[#2a134a] to-[#501f92] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <span className="p-2.5 rounded-xl bg-white text-[#501f92] shadow-sm flex items-center justify-center shrink-0">
              <CheckSquare className="w-5 h-5 stroke-[2.2]" />
            </span>
            <div>
              <h3 className="text-base font-extrabold tracking-tight">Nueva tarea</h3>
              <p className="text-[11px] text-white/75 mt-0.5">
                {fromMeeting ? `Sale de la reunión «${fromMeeting.title}»` : 'Asociada a un proyecto: Cliente → Proyecto → Entregable → Tarea'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={guard.requestClose}
            aria-label="Cerrar"
            className="text-white/60 hover:text-white p-1 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} onChangeCapture={guard.markDirty} className="p-5 sm:p-6 space-y-4 text-xs overflow-y-auto custom-scrollbar">
          {/* Lo primero: ¿tarea o reunión? En cualquier proyecto (§60.4) */}
          {onSwitchToMeeting && !fromMeeting && <TaskOrMeetingSwitch value="task" onChange={() => onSwitchToMeeting(activeProject.id, title.trim(), deliverableIdOf(frente))} />}

          {/* PASO 1: JERARQUÍA OBLIGATORIA (Cliente → Proyecto) */}
          <div className="p-4 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#501f92] flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#501f92]" />
                <span>Cliente y proyecto</span>
              </span>
            </div>

            {isContextLocked ? (
              // Locked context view (from inside a project)
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-white rounded-xl border border-[#cbd5e1]">
                <div>
                  <span className="text-[10px] text-[#64748b] block font-bold uppercase">Cliente</span>
                  <span className="text-xs font-extrabold text-[#0f172a]">{activeProject.clientName}</span>
                </div>
                <div className="hidden sm:block text-[#94a3b8] font-bold">→</div>
                <div>
                  <span className="text-[10px] text-[#64748b] block font-bold uppercase">Proyecto</span>
                  <span className="text-xs font-extrabold text-[#501f92]">{activeProject.name}</span>
                </div>
                <div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-lg ${
                      activeProject.projectType === 'fee_monthly'
                        ? 'bg-[#d4ff4a]/20 text-[#2e5e04]'
                        : activeProject.projectType === 'fixed_project'
                        ? 'bg-[#eff6ff] text-[#2563eb]'
                        : 'bg-[#ecfdf5] text-[#047857]'
                    }`}
                  >
                    {activeProject.projectType === 'fee_monthly'
                      ? 'Fee mensual'
                      : activeProject.projectType === 'fixed_project'
                      ? 'Proyecto único'
                      : 'Interno'}
                  </span>
                </div>
              </div>
            ) : (
              // Cascading Selectors (Cliente -> Proyecto)
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* 1. Seleccionar Cliente */}
                <div>
                  <label className="text-[11px] font-bold text-[#334155] block mb-1">
                    Cliente *
                  </label>
                  <select
                    value={selectedClientName}
                    onChange={(e) => handleClientSelectChange(e.target.value)}
                    data-empty={!selectedClientName}
                    className={`w-full bg-white border border-[#cbd5e1] px-3 py-2 rounded-xl text-xs focus:outline-none focus:border-[#501f92] focus:ring-1 focus:ring-[#501f92] cursor-pointer transition-colors ${
                      !selectedClientName ? 'text-[#64748b] font-normal' : 'text-[#0f172a] font-semibold'
                    }`}
                  >
                    <option value="">Seleccionar cliente...</option>
                    {availableClients.map((c) => (
                      <option key={c} value={c} className="text-[#0f172a] font-medium">
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 2. Seleccionar Proyecto de ese Cliente */}
                <div>
                  <label className="text-[11px] font-bold text-[#334155] block mb-1">
                    Proyecto ({projectsForSelectedClient.length}) *
                  </label>
                  <select
                    value={selectedProjectId}
                    onChange={(e) => setSelectedProjectId(e.target.value)}
                    data-empty={!selectedProjectId}
                    className={`w-full bg-white border border-[#cbd5e1] px-3 py-2 rounded-xl text-xs focus:outline-none focus:border-[#501f92] focus:ring-1 focus:ring-[#501f92] cursor-pointer transition-colors ${
                      !selectedProjectId ? 'text-[#64748b] font-normal' : 'text-[#501f92] font-semibold'
                    }`}
                  >
                    <option value="">Seleccionar proyecto...</option>
                    {projectsForSelectedClient.map((p) => (
                      <option key={p.id} value={p.id} className="text-[#0f172a] font-medium">
                        {p.name} ({p.projectType === 'fee_monthly' ? 'Fee' : p.projectType === 'fixed_project' ? 'Único' : 'Interno'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* PASO 2: ENTREGABLE — los del proyecto elegido; si no tiene, se escribe uno */}
          {activeProject.id && (
          <div className="p-3.5 rounded-2xl bg-[#f5f3ff]/60 border border-[#e9d5ff] space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <FolderKanban className="w-3.5 h-3.5 text-[#501f92]" />
                <label htmlFor="nt-entregable" className="font-bold text-[#0f172a] text-xs">
                  {availableFrentes.length > 0 && !isCustomFrente ? 'Elige el entregable *' : 'Servicio / Entregable del Proyecto *'}
                </label>
              </div>
              {availableFrentes.length > 0 && isCustomFrente && (
                <button
                  type="button"
                  onClick={() => { setIsCustomFrente(false); setCustomFrenteText(''); }}
                  className="text-[10px] font-bold text-[#501f92] hover:underline cursor-pointer"
                >
                  Elegir uno del proyecto
                </button>
              )}
            </div>

            {availableFrentes.length > 0 && !isCustomFrente ? (
              <div className="relative">
                <select
                  id="nt-entregable"
                  value={frente}
                  onChange={(e) => {
                    if (e.target.value === '__new__') { setIsCustomFrente(true); setFrente(''); return; }
                    setFrente(e.target.value);
                  }}
                  className={`w-full appearance-none bg-white border px-3 py-2 pr-8 rounded-xl text-xs font-bold focus:outline-none focus:ring-1 focus:ring-[#8a4dff] cursor-pointer ${frente ? 'border-[#8a4dff] text-[#501f92]' : 'border-[#cbd5e1] text-[#64748b]'}`}
                >
                  <option value="">Elige a qué entregable pertenece…</option>
                  {availableFrentes.map((f) => <option key={f} value={f}>{f}</option>)}
                  <option value="__new__">+ Nuevo entregable…</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-[#501f92] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            ) : (
              <input
                id="nt-entregable"
                type="text"
                placeholder="Ej: Redes Sociales, Landing Page, Pauta, E-commerce..."
                value={customFrenteText}
                onChange={(e) => setCustomFrenteText(e.target.value)}
                className="w-full bg-white border border-[#8a4dff] px-3 py-2 rounded-xl text-xs text-[#0f172a] font-bold placeholder:text-[#7C8AA0] placeholder:font-normal focus:outline-none focus:ring-1 focus:ring-[#8a4dff]"
              />
            )}
          </div>
          )}

          {/* PASO 3: TÍTULO Y DESCRIPCIÓN */}
          <div className="space-y-3">
            <div>
              <label className="block font-bold text-[#0f172a] mb-1">
                Título de la tarea *
              </label>
              <input
                type="text"
                required
                placeholder="Ej: Prototipo landing, Estrategia de contenidos, Publicación de pauta..."
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full bg-white border border-[#cbd5e1] px-3.5 py-2.5 rounded-xl text-xs text-[#0f172a] placeholder:text-[#7C8AA0] placeholder:font-normal font-semibold focus:outline-none focus:ring-2 focus:ring-[#8a4dff]/20 focus:border-[#8a4dff]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#64748b] mb-1">
                Descripción / Requerimiento detallado (opcional)
              </label>
              <textarea
                rows={2}
                placeholder="Detalla el alcance, insumos requeridos, enlaces a Figma o brief..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full bg-white border border-[#cbd5e1] px-3.5 py-2 rounded-xl text-xs text-[#0f172a] placeholder:text-[#7C8AA0] placeholder:font-normal focus:outline-none focus:border-[#8a4dff]"
              />
            </div>
          </div>

          {/* PASO 4: EQUIPO Y RESPONSABILIDADES */}
          <div className="p-3.5 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#0f172a] text-xs">Equipo & Responsabilidades</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Project Lead */}
              <div>
                <label className="block font-bold text-[#0f172a] text-[11px] mb-1 flex items-center gap-1.5">
                  <Crown className="w-3.5 h-3.5 text-[#501f92]" />
                  <span>Project Lead *</span>
                </label>
                <DropdownMenu
                  value={projectLeadName}
                  onChange={(val) => setProjectLeadName(val)}
                  options={TEAM_MEMBERS.map((m) => ({
                    id: m.name,
                    label: m.name,
                    sublabel: m.defaultRole,
                    icon: (
                      <UserAvatar
                        name={m.name}
                        initials={m.initials}
                        avatarBg={m.avatarBg}
                        size="custom"
                        className="w-5 h-5 rounded-full text-[9px]"
                      />
                    )
                  }))}
                  trigger={
                    <div className="w-full bg-white border border-[#cbd5e1] px-3 py-2 rounded-xl text-xs font-semibold text-[#0f172a] flex items-center justify-between cursor-pointer">
                      <div className="flex items-center gap-2 truncate">
                        <UserAvatar
                          name={projectLeadName}
                          initials={TEAM_MEMBERS.find((m) => m.name === projectLeadName)?.initials || 'PL'}
                          avatarBg={TEAM_MEMBERS.find((m) => m.name === projectLeadName)?.avatarBg || 'bg-[#501f92]'}
                          size="custom"
                          className="w-5 h-5 rounded-full text-[9px]"
                        />
                        <span className="truncate">{projectLeadName}</span>
                      </div>
                      <ChevronDown className="w-3.5 h-3.5 text-[#64748b] shrink-0" />
                    </div>
                  }
                  className="w-full"
                  menuClassName="w-full z-40 max-h-56"
                />
              </div>

              {/* Seguidores (Multiselección) */}
              <div>
                <label className="block font-bold text-[#0f172a] text-[11px] mb-1 flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-[#6366f1]" />
                  <span>Seguidores <span className="font-normal text-[#64748b]">(opcional)</span></span>
                </label>
                <DropdownMenu
                  multiple={true}
                  value={followers}
                  onChange={() => {}}
                  onMultiChange={(vals) => setFollowers(vals)}
                  options={TEAM_MEMBERS.map((m) => ({
                    id: m.name,
                    label: m.name,
                    sublabel: m.defaultRole,
                    icon: (
                      <UserAvatar
                        name={m.name}
                        initials={m.initials}
                        avatarBg={m.avatarBg}
                        size="custom"
                        className="w-5 h-5 rounded-full text-[9px]"
                      />
                    )
                  }))}
                  trigger={
                    <div className="w-full bg-white border border-[#cbd5e1] px-3 py-2 rounded-xl text-xs font-semibold text-[#0f172a] flex items-center justify-between cursor-pointer">
                      <div className="flex items-center gap-1.5 truncate">
                        {followers.length === 0 ? (
                          <span className="text-[#94a3b8] italic">Sin seguidores</span>
                        ) : (
                          <span className="font-bold text-[#6366f1]">
                            {followers.map((f) => f.split(' ')[0]).join(', ')}
                          </span>
                        )}
                      </div>
                      <ChevronDown className="w-3.5 h-3.5 text-[#64748b] shrink-0" />
                    </div>
                  }
                  className="w-full"
                  menuClassName="w-full z-40 max-h-56"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1 border-t border-[#e2e8f0]/80">
              {/* Colaborador: uno solo por tarea (acuerdo con Dirección, 17 Nov 2026). Trabajo en paralelo =
                  duplicar la tarea desde su detalle. */}
              <div>
                <div className="flex items-center justify-between mb-1 gap-2">
                  <label className="block font-bold text-[#0f172a] text-[11px] flex items-center gap-1.5" title="Una tarea tiene un solo colaborador. Para varias personas a la vez, elige «Reunión» arriba.">
                    <Users className="w-3.5 h-3.5 text-[#10b981]" />
                    <span>Colaborador *</span>
                  </label>
                </div>
                <DropdownMenu
                  value={collaborators[0] || ''}
                  onChange={(val) => { if (val) handleCollaboratorChange(val); }}
                  // Cualquier persona activa puede ser colaboradora (también Comercial y Dirección, p. ej. para QA)
                  options={executableMembers.map((m) => {
                    const id = resolveUserId(m.name);
                    const u = initialUsers.find((usr) => usr.id === id);
                    // De vacaciones hoy: por el perfil (en sus fechas) o por una ausencia de día completo registrada (Google Calendar)
                    const todayIso = todayLocalIso();
                    const onVac = isOnVacationOn(u?.vacationStatus) || initialAbsenceEvents.some((ab) => ab.userId === id && ab.status === 'active' && ab.type === 'vacation' && todayIso >= ab.startDate && todayIso <= ab.endDate);
                    return {
                      id: m.name,
                      label: m.name,
                      // Solo el nombre (27 Nov 2026); el rol se ve en «Rol cotizado»
                      sublabel: onVac ? '🏖️ De vacaciones' : undefined,
                      icon: (
                        <UserAvatar
                          name={m.name}
                          initials={m.initials}
                          avatarBg={m.avatarBg}
                          size="custom"
                          className="w-5 h-5 rounded-full text-[9px]"
                        />
                      )
                    };
                  })}
                  trigger={
                    <div className="w-full bg-white border border-[#cbd5e1] px-3 py-2 rounded-xl text-xs font-semibold text-[#0f172a] flex items-center justify-between cursor-pointer">
                      <div className="flex items-center gap-1.5 truncate">
                        {collaborators.length === 0 ? (
                          <span className="text-[#94a3b8]">Seleccionar colaborador...</span>
                        ) : (
                          <div className="flex items-center gap-1 flex-wrap">
                            <span className="font-bold text-[#501f92]">
                              {collaborators.map((c) => c.split(' ')[0]).join(', ')}
                            </span>
                          </div>
                        )}
                      </div>
                      <ChevronDown className="w-3.5 h-3.5 text-[#64748b] shrink-0" />
                    </div>
                  }
                  className="w-full"
                  menuClassName="w-full z-40 max-h-56"
                />
                <CapacityAssignWarning
                  personName={collaborators[0]}
                  role={budgetedRole}
                  start={startDate}
                  due={dueDate}
                  hours={makeHours}
                  priority={priority}
                  spread={spread}
                  calendar={project?.holidayCalendar}
                  tasks={existingTasks}
                  users={initialUsers}
                  absences={initialAbsenceEvents}
                  onPick={(u) => {
                    // Usa el nombre de la lista del selector si existe (mismo perfil)
                    const m = TEAM_MEMBERS.find((tm) => resolveUserId(tm.name) === u.id);
                    setCollaborators([m ? m.name : u.name]);
                    setPersonTouched(true);
                  }}
                />
              </div>

              {/* Rol Cotizado */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-bold text-[#0f172a] text-[11px] flex items-center gap-1.5">
                    <Briefcase className="w-3.5 h-3.5 text-[#0284c7]" />
                    <span>{isInternalTarget ? 'Rol (opcional)' : 'Rol cotizado *'}</span>
                  </label>
                  <span className="text-[10px] text-[#0284c7] font-medium bg-[#f0f9ff] px-1.5 py-0.5 rounded border border-[#bae6fd]">
                    Tarifario
                  </span>
                </div>
                <DropdownMenu
                  value={budgetedRole}
                  onChange={(val) => handleRoleChange(val)}
                  // Primero los que tienen horas aprobadas en el proyecto
                  options={[...STANDARD_UHURA_ROLES].sort((a, b) => Number(approvedHours(b) > 0) - Number(approvedHours(a) > 0)).map((role) => ({
                    id: role,
                    label: role,
                    sublabel: approvedHours(role) > 0 ? `${approvedHours(role)} h aprobadas${isFee ? ' al mes' : ''}` : undefined
                  }))}
                  trigger={
                    <div className="w-full bg-white border border-[#cbd5e1] px-3 py-2 rounded-xl text-xs font-semibold text-[#0369a1] flex items-center justify-between cursor-pointer">
                      <span className={`truncate ${budgetedRole ? '' : 'text-[#94a3b8] font-normal'}`}>{budgetedRole || (isInternalTarget ? 'Elige el rol…' : 'Elige el rol cotizado…')}</span>
                      <ChevronDown className="w-3.5 h-3.5 text-[#0284c7] shrink-0" />
                    </div>
                  }
                  className="w-full"
                  menuClassName="w-full z-40 max-h-56"
                />
              </div>
            </div>

            {/* AVISO DE COPILOTO OPERATIVO BUCKY: VACACIONES / AUSENCIAS */}
            {vacationAlerts.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-[#fffbeb] border border-[#fde68a] text-xs flex items-start gap-3 animate-in fade-in">
                <div className="space-y-1 flex-1">
                  <div className="font-bold text-[#78350f] flex items-center gap-2">
                    <span>ECO: Aviso Operativo de Disponibilidad</span>
                    <span className="text-[10px] bg-[#fef08a] text-[#713f12] px-2 py-0.5 rounded-full font-black">
                      Vacaciones Aprobadas
                    </span>
                  </div>
                  {vacationAlerts.map((a) => (
                    <p key={a.name} className="text-[#92400e] leading-relaxed text-[11px]">
                      <strong>{a.name}</strong> está en período de descanso aprobado hasta el <strong>{a.returnDate || 'próxima semana'}</strong>. Durante su ausencia, ECO te recuerda coordinar un respaldo o ajustar la fecha de entrega para no sobrecargar su retorno.
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>

          {roleBag && <RoleBagMeter bag={roleBag} />}

          {isFee && (
            <MonthSpreadField
              spread={spread}
              onChange={(on) => { if (!on && spread) setDueDate(addBusinessDays(startDate || todayLocalIso(), 5)); setWantsSpread(on); }}
              start={startDate}
              due={dueDate}
              hours={makeHours}
            />
          )}

          {/* PASO 5: HORAS, PRIORIDAD Y FECHAS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Horas */}
            <div>
              <label className="block font-bold text-[#0f172a] mb-1">
                {isInternalTarget ? 'Horas estimadas *' : 'Horas cotizadas *'}
              </label>
              <div className="relative">
                <Clock className="w-3.5 h-3.5 text-[#64748b] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="number"
                  step="0.25"
                  min="0.25"
                  required
                  value={budgetedHours}
                  onChange={(e) => setBudgetedHours(e.target.value)}
                  className="w-full bg-[#f8fafc] border border-[#cbd5e1] pl-8 pr-3 py-2 rounded-xl text-xs font-mono font-bold text-[#0f172a] focus:outline-none focus:border-[#8a4dff]"
                />
              </div>
              <AdjustmentReserveField total={Number(budgetedHours) || 0} value={reserveText} onChange={setReserveText} />
            </div>

            {/* Prioridad */}
            <div>
              <label className="block font-bold text-[#0f172a] mb-1">
                Prioridad *
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full bg-[#f8fafc] border border-[#cbd5e1] px-3 py-2 rounded-xl text-xs font-semibold text-[#0f172a] focus:outline-none focus:border-[#8a4dff] cursor-pointer"
              >
                <option value="Low">Baja</option>
                <option value="Medium">Media</option>
                <option value="High">Alta</option>
                <option value="urgent">Urgente</option>
              </select>
            </div>

            {/* Inicio (27 Nov 2026): para asignar trabajo de la semana siguiente sin que ocupe la agenda de hoy */}
            <div>
              <label className="block font-bold text-[#0f172a] mb-1" htmlFor="nt-inicio">
                Se puede hacer desde *
              </label>
              <div className="relative">
                <Calendar className="w-3.5 h-3.5 text-[#64748b] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="nt-inicio"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full bg-[#f8fafc] border border-[#cbd5e1] pl-8 pr-3 py-2 rounded-xl text-xs font-bold text-[#0f172a] focus:outline-none focus:border-[#8a4dff]"
                />
              </div>
            </div>

            {/* Fecha Límite */}
            <div>
              <label className="block font-bold text-[#0f172a] mb-1" htmlFor="nt-fecha-limite">
                Entrega máxima *{spread && <span className="font-normal text-[#64748b]"> · fin de mes</span>}
              </label>
              <div className="relative">
                <Calendar className="w-3.5 h-3.5 text-[#64748b] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="nt-fecha-limite"
                  type="date"
                  required
                  min={startDate || undefined}
                  value={dueDate}
                  readOnly={spread}
                  title={spread ? '«Todo el mes» termina el último día hábil del mes. Para elegir otra fecha, usa «Con fecha».' : undefined}
                  onChange={(e) => setDueDate(e.target.value)}
                  className={`w-full border border-[#cbd5e1] pl-8 pr-3 py-2 rounded-xl text-xs font-bold focus:outline-none focus:border-[#8a4dff] ${spread ? 'bg-[#f1f5f9] text-[#64748b] cursor-not-allowed' : 'bg-[#f8fafc] text-[#0f172a]'}`}
                />
              </div>
            </div>
          </div>

          {/* PASO 6: «Se habilita cuando termine…» (varias tareas del mismo proyecto; 27 Nov 2026) */}
          <DependsOnPicker
            options={siblingTasks}
            value={dependsOn}
            onChange={setDependsOn}
            idPrefix="nt-dependencia"
          />

          {/* PASO 7: CRITERIOS DE ACEPTACIÓN (CHECKLIST) */}
          <div className="space-y-2 pt-2 border-t border-[#f1f5f9]">
            <div className="flex items-center justify-between">
              <label className="font-bold text-[#0f172a] text-xs">
                Criterios de Aceptación & Entregables
              </label>
              <span className="text-[10px] text-[#64748b]">Checklist para revisión</span>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Ej: Aprobación de copy por parte del cliente, link de staging activo..."
                value={criterionInput}
                onChange={(e) => setCriterionInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCriterion();
                  }
                }}
                className="flex-1 bg-[#f8fafc] border border-[#cbd5e1] px-3 py-1.5 rounded-xl text-xs text-[#0f172a] placeholder:text-[#7C8AA0] placeholder:font-normal focus:outline-none focus:border-[#8a4dff]"
              />
              <button
                type="button"
                onClick={handleAddCriterion}
                className="px-3 py-1.5 bg-[#f1f5f9] hover:bg-[#e2e8f0] text-[#0f172a] font-bold rounded-xl text-xs cursor-pointer transition-colors"
              >
                Agregar
              </button>
            </div>

            {criteriaList.length > 0 && (
              <div className="space-y-1 pt-1">
                {criteriaList.map((crit, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-2 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-xs"
                  >
                    <span className="text-[#334155]">✓ {crit}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveCriterion(idx)}
                      className="text-[#94a3b8] hover:text-[#ef4444] p-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Revisión (27 Nov 2026): mismo control en todos los modales de tarea */}
          <div className="flex items-center gap-2 p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-xs">
            <input
              type="checkbox"
              id="nt-revision"
              checked={requiresReview}
              disabled={!canSkipReview}
              onChange={(e) => setRequiresReview(e.target.checked)}
              className="w-4 h-4 rounded accent-[#501f92] cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
              title={canSkipReview ? undefined : 'Solo un líder o Dirección decide qué tareas van sin revisión'}
            />
            <label htmlFor="nt-revision" className="font-bold text-[#0f172a] cursor-pointer">Requiere validación</label>
            <InfoTip label="Requiere validación" hover>
              Marcada: quien hace la tarea la entrega con «Entregar» y el líder la aprueba o pide ajustes. Sin marcar: quien la hace la cierra con «Terminar», sin revisión. Solo el líder decide qué tareas van sin revisión.
            </InfoTip>
          </div>

          {formError && (
            <p role="alert" className="text-[11px] font-semibold text-[#dc2626]">{formError}</p>
          )}

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#e2e8f0]">
            <button
              type="button"
              onClick={guard.requestClose}
              className="px-4 py-2 rounded-xl text-xs font-bold text-[#64748b] hover:bg-[#f1f5f9] transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              aria-busy={busy}
              className="px-5 py-2 rounded-xl bg-[#501f92] hover:bg-[#381566] disabled:opacity-60 disabled:cursor-wait text-white text-xs font-bold shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{busy ? 'Guardando…' : 'Crear tarea'}</span>
            </button>
          </div>
        </form>
      </div>
      {guard.dialog}
    </div>
  );
};
