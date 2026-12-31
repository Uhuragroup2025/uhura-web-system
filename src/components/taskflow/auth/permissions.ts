import {
  AppAction,
  AccessScope,
  OrbitAccessLevel,
  OrbitModule,
  OrbitView,
  UserItem,
  NewBusinessOpportunity
} from '../types';
import { isInternalProject } from '../types';

/**
 * Regla de autorización por módulo para un nivel de acceso específico.
 */
export interface ModuleAccessRule {
  allowedActions: AppAction[];
  scope: AccessScope;
}

/**
 * MATRIZ CENTRAL DE ACCESO POR MÓDULO (Fuente única de verdad RBAC)
 * Mapeo canónico: OrbitAccessLevel × OrbitModule -> ModuleAccessRule | null
 * 
 * Si un módulo no está definido para un nivel de acceso, el acceso es denegado
 * de forma estricta (no se visualiza en sidebar ni se autoriza en navegación directa).
 */
export const ROLE_PERMISSIONS_MATRIX: Record<
  OrbitAccessLevel,
  Partial<Record<OrbitModule, ModuleAccessRule>>
> = {
  // A. COLABORADORES OPERATIVOS
  collaborator: {
    'mi-dia': { allowedActions: ['view', 'edit'], scope: 'own' },
    'proyectos': { allowedActions: ['view'], scope: 'assigned' },
    'tareas': { allowedActions: ['view', 'edit'], scope: 'assigned' },
    'timesheets': { allowedActions: ['view', 'create', 'edit'], scope: 'own' },
    'capacidad': { allowedActions: ['view'], scope: 'own' },
    'la-colonia': { allowedActions: ['view', 'edit'], scope: 'own' },
    'capacitacion': { allowedActions: ['view'], scope: 'own' }
    // Sin acceso a Clientes, New Business, Catálogo ni Administración
  },

  // B. LÍDERES DE ÁREA (Técnico / Creativo / Growth - e.g. Paola)
  leader: {
    'mi-dia': { allowedActions: ['view', 'edit'], scope: 'team' },
    // Crean proyectos. Ven, editan y eliminan (proyecto, entregables y tareas) solo los proyectos donde
    // son responsables: `canViewProject` y `canManageProject` (22 Dic 2026, §39.4)
    'proyectos': { allowedActions: ['view', 'create', 'edit'], scope: 'all' },
    'tareas': { allowedActions: ['view', 'create', 'edit'], scope: 'all' },
    'timesheets': { allowedActions: ['view', 'create', 'edit'], scope: 'team' },
    'capacidad': { allowedActions: ['view'], scope: 'all' },
    'clientes': { allowedActions: ['view'], scope: 'team' },
    'new-business': { allowedActions: ['view', 'create', 'edit'], scope: 'team' },
    'plantillas-producto': { allowedActions: ['view', 'create', 'edit'], scope: 'all' },
    'la-colonia': { allowedActions: ['view', 'edit'], scope: 'own' },
    'capacitacion': { allowedActions: ['view'], scope: 'own' }
    // Sin acceso a Administración ni Finanzas globales
  },

  // C. CLIENT RELATIONSHIP STRATEGIST (Gestión de cuentas)
  client_relationship: {
    'mi-dia': { allowedActions: ['view', 'edit'], scope: 'accounts' },
    'proyectos': { allowedActions: ['view', 'edit'], scope: 'accounts' },
    'tareas': { allowedActions: ['view', 'create', 'edit'], scope: 'accounts' },
    'timesheets': { allowedActions: ['view', 'create', 'edit'], scope: 'own' },
    'capacidad': { allowedActions: ['view'], scope: 'all' },
    'clientes': { allowedActions: ['view', 'create', 'edit'], scope: 'accounts' },
    'new-business': { allowedActions: ['view', 'create', 'edit'], scope: 'accounts' },
    'plantillas-producto': { allowedActions: ['view', 'create', 'edit'], scope: 'all' },
    'la-colonia': { allowedActions: ['view', 'edit'], scope: 'own' },
    'capacitacion': { allowedActions: ['view'], scope: 'own' },
    'direccion-finanzas': { allowedActions: ['view'], scope: 'all' }
  },

  // D. DIRECTORA COMERCIAL
  commercial: {
    'mi-dia': { allowedActions: ['view', 'edit'], scope: 'own' },
    // Crea, edita, ajusta, cierra y elimina proyectos; en fees genera las tareas del mes y pasa horas no usadas (18 Dic 2026, §39).
    'proyectos': { allowedActions: ['view', 'create', 'edit'], scope: 'all' },
    // #145 (en producción, orbit-00092-jns): crea tareas en proyectos y las actualiza (comentarios,
    // @menciones, adjuntos, horas, cronograma, estado). Desde el 18 Dic 2026 (§39) también reasigna personas.
    'tareas': { allowedActions: ['view', 'create', 'edit'], scope: 'all' },
    'timesheets': { allowedActions: ['view', 'create', 'edit'], scope: 'own' },
    'capacidad': { allowedActions: ['view'], scope: 'all' },
    'clientes': { allowedActions: ['view', 'create', 'edit'], scope: 'all' },
    'new-business': { allowedActions: ['view', 'create', 'edit', 'approve'], scope: 'all' },
    'plantillas-producto': { allowedActions: ['view', 'create', 'edit'], scope: 'all' },
    'la-colonia': { allowedActions: ['view', 'edit'], scope: 'own' },
    'capacitacion': { allowedActions: ['view'], scope: 'own' },
    'direccion-finanzas': { allowedActions: ['view', 'edit'], scope: 'all' }
  },

  // E. ADMINISTRATIVA (Vivian / Fiscal / Facturación)
  administrative: {
    'mi-dia': { allowedActions: ['view', 'edit'], scope: 'own' },
    'proyectos': { allowedActions: ['view'], scope: 'all' },
    'tareas': { allowedActions: ['view'], scope: 'assigned' },
    'timesheets': { allowedActions: ['view', 'create', 'edit'], scope: 'all' },
    'capacidad': { allowedActions: ['view'], scope: 'all' },
    'clientes': { allowedActions: ['view', 'edit'], scope: 'all' },
    'new-business': { allowedActions: ['view', 'edit'], scope: 'all' },
    'la-colonia': { allowedActions: ['view', 'edit'], scope: 'own' },
    'capacitacion': { allowedActions: ['view', 'create', 'edit'], scope: 'all' }, // carga los temas y videos (§42)
    'costos-operacion': { allowedActions: ['view', 'create', 'edit'], scope: 'all' },
    // Equipo & Accesos en lectura (como en producción): abre perfiles para registrar salarios con su permiso aparte
    'administracion': { allowedActions: ['view'], scope: 'all' }
  },

  // F. CEO / DIRECCIÓN (Lectura transversal - No superusuario operativo)
  executive: {
    'mi-dia': { allowedActions: ['view'], scope: 'all' },
    // Dirección crea, edita y elimina proyectos, entregables y tareas (18 Dic 2026, §39)
    'proyectos': { allowedActions: ['view', 'create', 'edit'], scope: 'all' },
    'tareas': { allowedActions: ['view', 'create', 'edit'], scope: 'all' },
    'timesheets': { allowedActions: ['view'], scope: 'all' },
    'capacidad': { allowedActions: ['view'], scope: 'all' },
    'clientes': { allowedActions: ['view'], scope: 'all' },
    'new-business': { allowedActions: ['view', 'create', 'edit'], scope: 'all' },
    'plantillas-producto': { allowedActions: ['view', 'create', 'edit'], scope: 'all' },
    'la-colonia': { allowedActions: ['view', 'edit'], scope: 'own' },
    'capacitacion': { allowedActions: ['view'], scope: 'own' },
    'costos-operacion': { allowedActions: ['view'], scope: 'all' },
    'administracion': { allowedActions: ['view'], scope: 'all' },
    'direccion-finanzas': { allowedActions: ['view', 'edit'], scope: 'all' }
  },

  // G. ADMIN DE SISTEMA
  system_admin: {
    'mi-dia': { allowedActions: ['view', 'edit'], scope: 'own' },
    'proyectos': { allowedActions: ['view', 'create', 'edit', 'administer'], scope: 'all' },
    'tareas': { allowedActions: ['view', 'create', 'edit', 'administer'], scope: 'all' },
    'timesheets': { allowedActions: ['view', 'administer'], scope: 'all' },
    'capacidad': { allowedActions: ['view', 'administer'], scope: 'all' },
    'clientes': { allowedActions: ['view', 'create', 'edit', 'administer'], scope: 'all' },
    'new-business': { allowedActions: ['view', 'create', 'edit', 'administer'], scope: 'all' },
    'plantillas-producto': { allowedActions: ['view', 'create', 'edit', 'administer'], scope: 'all' },
    'la-colonia': { allowedActions: ['view', 'edit'], scope: 'own' },
    'capacitacion': { allowedActions: ['view', 'create', 'edit'], scope: 'all' }, // carga los temas y videos (§42)
    'costos-operacion': { allowedActions: ['view', 'create', 'edit', 'administer'], scope: 'all' },
    'administracion': { allowedActions: ['view', 'create', 'edit', 'administer'], scope: 'all' },
    'direccion-finanzas': { allowedActions: ['view', 'edit', 'administer'], scope: 'all' }
  },

  // ESTADO TRANSITORIO: 'pending'
  // IMPORTANTE: NO es un octavo nivel funcional de la matriz RBAC.
  // Representa un estado de usuario en onboarding / sin perfil asignado.
  // Política: DENY-BY-DEFAULT estricto. Solo se concede acceso mínimo seguro a su propio "Mi Día"
  // para consulta personal básica, sin acciones sensibles ni acceso a datos operativos ni clientes.
  pending: {
    'mi-dia': { allowedActions: ['view'], scope: 'own' }
  }
};

/**
 * Mapeo de vistas de la UI (OrbitView) a módulos canónicos de ECO (OrbitModule).
 */
export function viewToModule(view: OrbitView | string): OrbitModule {
  switch (view) {
    case 'mi-dia':
    case 'dashboard':
      return 'mi-dia';
    case 'proyectos':
      return 'proyectos';
    case 'tareas':
      return 'tareas';
    case 'timesheets':
      return 'timesheets';
    case 'capacidad':
      return 'capacidad';
    case 'clientes':
      return 'clientes';
    case 'finanzas':
      return 'direccion-finanzas';
    case 'new-business':
    case 'cotizador':
      return 'new-business';
    case 'plantillas-producto':
      return 'plantillas-producto';
    case 'hardware':
    case 'licencias':
      return 'costos-operacion';
    case 'la-colonia':
    case 'el-muro':
      return 'la-colonia';
    case 'capacitacion':
      return 'capacitacion';
    case 'usuarios':
    case 'config-roles':
    case 'config-permisos':
    case 'reportes':
    case 'nova-ia':
    case 'portal-cliente':
    default:
      return 'administracion';
  }
}

/**
 * Resuelve el nivel de acceso efectivo del usuario.
 * Si el usuario no tiene accessLevel explícito, retorna 'pending' para evitar permisos no autorizados.
 */
export function getUserAccessLevel(user: UserItem | null | undefined): OrbitAccessLevel {
  if (!user) return 'pending';
  return user.accessLevel || 'pending';
}

/**
 * Determina si un usuario tiene acceso de lectura (view) a un módulo de ECO.
 * Usado por el Sidebar para visibilidad y por los Guards de navegación.
 */
export function canAccessModule(
  user: UserItem | null | undefined,
  moduleOrView: OrbitModule | OrbitView | string
): boolean {
  if (!user) return false;
  const accessLevel = getUserAccessLevel(user);
  const targetModule = typeof moduleOrView === 'string' && !isOrbitModule(moduleOrView)
    ? viewToModule(moduleOrView)
    : (moduleOrView as OrbitModule);

  const rule = ROLE_PERMISSIONS_MATRIX[accessLevel]?.[targetModule];
  if (!rule) return false;
  return rule.allowedActions.includes('view');
}

function isOrbitModule(val: string): val is OrbitModule {
  const modules: OrbitModule[] = [
    'mi-dia',
    'proyectos',
    'tareas',
    'timesheets',
    'capacidad',
    'clientes',
    'new-business',
    'plantillas-producto',
    'la-colonia',
    'capacitacion',
    'costos-operacion',
    'direccion-finanzas',
    'administracion'
  ];
  return modules.includes(val as OrbitModule);
}

/**
 * Validador atómico de permisos.
 * Verifica si un usuario puede ejecutar una acción específica en un módulo dado.
 */
export function can(
  user: UserItem | null | undefined,
  action: AppAction,
  module: OrbitModule,
  context?: {
    resourceOwnerId?: string;
    assignedUserIds?: string[];
    isTechLead?: boolean;
  }
): boolean {
  if (!user) return false;
  const accessLevel = getUserAccessLevel(user);
  const rule = ROLE_PERMISSIONS_MATRIX[accessLevel]?.[module];

  if (!rule) return false;
  if (!rule.allowedActions.includes(action)) return false;

  // Validación de scopes
  switch (rule.scope) {
    case 'all':
      return true;

    case 'own':
      if (!context?.resourceOwnerId) return true; // Si no hay contexto de recurso, aplica permiso general
      return context.resourceOwnerId === user.id;

    case 'assigned':
      if (context?.assignedUserIds && context.assignedUserIds.length > 0) {
        return context.assignedUserIds.includes(user.id);
      }
      if (context?.resourceOwnerId) {
        return context.resourceOwnerId === user.id;
      }
      return true;

    case 'team':
      // Líderes gestionan los recursos de su equipo o donde son responsables técnicos
      if (context?.isTechLead !== undefined) {
        return context.isTechLead;
      }
      return true;

    case 'accounts':
      return true;

    default:
      return false;
  }
}

/* =========================================================================
   REGLAS ESPECÍFICAS DE SUB-ÁREAS SENSIBLES (Granularidad de Dominio)
   ========================================================================= */

/**
 * Regla de Catálogo Maestro:
 * - Únicamente Product Lead (gobernanza de producto) puede crear, editar o versionar el catálogo maestro.
 * - Los demás líderes y comerciales pueden consultar y clonar plantillas a New Business, pero no editar el master.
 * - System Admin gestiona configuración técnica del sistema, sin gobernanza de contenido de servicios.
 */
export function canEditMasterCatalog(user: UserItem | null | undefined): boolean {
  if (!user) return false;
  // Plantillas de servicio: las crean y editan líderes, Comercial, Dirección y admin (18 Dic 2026, §39)
  return ['leader', 'commercial', 'executive', 'system_admin'].includes(getUserAccessLevel(user));
}

/** Nombre sin el rol entre paréntesis y en minúsculas, para comparar personas. */
const personKey = (name?: string | null) => (name || '').replace(/\s*\(.*?\)\s*/g, '').trim().toLowerCase();

type PersonRef = { id?: string; name?: string | null } | null | undefined;
type TaskPeople = {
  assignee?: PersonRef;
  assigneeIds?: string[];
  reviewer?: PersonRef;
  projectLead?: PersonRef;
  collaborators?: PersonRef[];
  followers?: PersonRef[];
  reviewers?: PersonRef[];
  reviewCover?: { person: PersonRef };
  createdByUserId?: string;
};

type ProjectPeople = {
  leadName?: string | null;
  /** «Responsables del proyecto»: quienes tienen acceso al proyecto completo (22 Dic 2026, §39.4). */
  responsibleNames?: string[] | null;
  /** Responsable de cliente (Relación con clientes o Comercial). */
  accountManagerName?: string | null;
  projectType?: string | null;
  nonBillable?: boolean;
};

/**
 * ¿La persona es responsable del proyecto? (22 Dic 2026, §39.4): está en «Responsables del proyecto» o es
 * su Responsable de cliente. Tener una tarea NO la hace responsable (`isInTask`).
 */
export function belongsToProject(
  user: UserItem | null | undefined,
  project: ProjectPeople | null | undefined
): boolean {
  if (!user || !project) return false;
  const me = personKey(user.name);
  if (!me) return false;
  // Proyectos sin el campo (anteriores al 22 Dic): cuenta su líder
  const responsibles = project.responsibleNames ?? [project.leadName];
  return [...responsibles, project.accountManagerName].some((n) => personKey(n) === me);
}

/** ¿Está en la tarea? La hace, la lidera, la revisa, la sigue o la creó. Da acceso solo a esa tarea. */
export function isInTask(user: UserItem | null | undefined, task: TaskPeople | null | undefined): boolean {
  if (!user || !task) return false;
  const me = personKey(user.name);
  if ((task.assigneeIds || []).includes(user.id) || (task.createdByUserId && task.createdByUserId === user.id)) return true;
  return [task.assignee, task.reviewer, task.projectLead, ...(task.collaborators || []), ...(task.followers || []), ...(task.reviewers || []), task.reviewCover?.person]
    .some((p) => Boolean(me) && personKey(p?.name) === me);
}

/** Alcance por nivel: Comercial, todos los de clientes; los internos, solo si es responsable. */
function reachesProject(user: UserItem, project: ProjectPeople | null | undefined): boolean {
  const level = getUserAccessLevel(user);
  if (['leader', 'client_relationship', 'collaborator'].includes(level)) return belongsToProject(user, project);
  if (level === 'commercial') return !isInternalProject(project) || belongsToProject(user, project);
  return true;
}

/**
 * ¿Quién ve el proyecto completo? (22 Dic 2026, §39.4)
 * - Dirección, admin de sistema y Administrativa: todos.
 * - Comercial: todos los de clientes; los internos, solo si es responsable.
 * - Líderes, Relación con clientes y colaboradores: solo donde son responsables (`belongsToProject`).
 * Sin usuario en sesión, el prototipo muestra todos.
 */
export function canViewProject(
  user: UserItem | null | undefined,
  project: ProjectPeople | null | undefined
): boolean {
  if (!user) return true;
  return can(user, 'view', 'proyectos') && reachesProject(user, project);
}

/**
 * Editar y eliminar dentro de un proyecto (proyecto, entregables y tareas): el mismo alcance que verlo,
 * para los niveles que pueden editar proyectos (§39.4). Un colaborador responsable lo ve, no lo edita.
 * Sin usuario en sesión, el prototipo asume que sí.
 */
export function canManageProject(
  user: UserItem | null | undefined,
  project: ProjectPeople | null | undefined
): boolean {
  if (!user) return true;
  return can(user, 'edit', 'proyectos') && reachesProject(user, project);
}

/** Archivar y reactivar clientes (§41.7): Dirección, Comercial y admin de sistema. El cliente interno no se archiva. */
export function canArchiveClient(user: UserItem | null | undefined, client?: { isInternal?: boolean } | null): boolean {
  if (client?.isInternal) return false;
  if (!user) return true;
  return ['executive', 'commercial', 'system_admin'].includes(getUserAccessLevel(user));
}

/** ¿Ve la tarea? Si ve el proyecto completo o si está en ella (§39.4). */
export function canViewTask(
  user: UserItem | null | undefined,
  task: TaskPeople,
  project: ProjectPeople | null | undefined
): boolean {
  if (!user) return true;
  return isInTask(user, task) || canViewProject(user, project);
}

/**
 * Permiso para usar/clonar plantillas del catálogo hacia New Business.
 */
export function canUseCatalogTemplates(user: UserItem | null | undefined): boolean {
  if (!user) return false;
  const accessLevel = getUserAccessLevel(user);
  return ['leader', 'commercial', 'executive', 'system_admin'].includes(accessLevel);
}

/**
 * Reglas de New Business:
 * 1. Scoping Técnico (Alcance & Backlog, horas y roles):
 *    - Líderes (cuando son líderes técnicos del negocio o no hay líder asignado).
 *    - Directora Comercial.
 *    - Otros perfiles no pueden modificar el backlog técnico.
 */
export function canEditOpportunityScoping(
  user: UserItem | null | undefined,
  opportunity?: NewBusinessOpportunity
): boolean {
  if (!user) return false;
  const accessLevel = getUserAccessLevel(user);
  if (accessLevel === 'commercial') return true;
  if (accessLevel === 'leader') {
    if (!opportunity) return true;
    // Puede haber varios responsables del alcance con igual responsabilidad (leadUserIds);
    // leadUserName los trae unidos por coma («Ana María Giraldo, Paola Monsalve»). Cualquiera de ellos edita.
    if (opportunity.leadUserIds && opportunity.leadUserIds.length > 0) {
      return opportunity.leadUserIds.includes(user.id);
    }
    if (!opportunity.leadUserName) return true;
    return opportunity.leadUserName.split(',').map((n) => n.trim()).includes(user.name);
  }
  return false;
}

/**
 * 2. Condiciones Comerciales & Cotización Económica:
 *    - Exclusivo de Directora Comercial ('commercial').
 *    - CEO / Executive tiene visibilidad transversal de lectura, sin edición financiera.
 *    - Líderes técnicos y colaboradores NO pueden editar márgenes ni pricing.
 */
export function canEditOpportunityFinancials(
  user: UserItem | null | undefined
): boolean {
  if (!user) return false;
  return getUserAccessLevel(user) === 'commercial';
}

/**
 * 3. Aprobación Comercial y SOW Formal:
 *    - Exclusivo de Directora Comercial ('commercial').
 */
export function canApproveOpportunityQuote(
  user: UserItem | null | undefined
): boolean {
  if (!user) return false;
  return getUserAccessLevel(user) === 'commercial';
}

/**
 * 4. Formalización y Checklist Administrativo / Fiscal (RUT, NIT, Alegra):
 *    - Administrativa ('administrative') y Comercial ('commercial').
 *    - Lectura para Executive.
 */
export function canEditOpportunityFormalization(
  user: UserItem | null | undefined
): boolean {
  if (!user) return false;
  const level = getUserAccessLevel(user);
  return level === 'administrative' || level === 'commercial';
}

/**
 * Regla de Time Tracking:
 * - Cada colaborador solo puede registrar o editar sus propios logs.
 * - Ningún rol (ni líderes) puede registrar horas en tiempo real a nombre de otro.
 */
export function canLogTimeForUser(
  currentUser: UserItem | null | undefined,
  targetUserId: string
): boolean {
  if (!currentUser) return false;
  if (currentUser.id === targetUserId) return true;
  return getUserAccessLevel(currentUser) === 'system_admin';
}
