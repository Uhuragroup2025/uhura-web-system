// Tipos de compatibilidad legacy para cotizaciones (tras retiro de Calculadora 2026)
export interface LegacyQuoteFinancialConfig {
  targetMarginPercent?: number;
  taxPercent?: number;
  discountPercent?: number;
  [key: string]: any;
}

export interface LegacyQuoteFinancialSummary {
  totalQuotedHours?: number;
  subtotalBeforeTaxCOP?: number;
  taxCOP?: number;
  finalPriceWithTaxCOP?: number;
  [key: string]: any;
}

export type QuoteFinancialConfig = LegacyQuoteFinancialConfig;
export type QuoteFinancialSummary = LegacyQuoteFinancialSummary;

export type BuckyMascotState =
  | 'idle'       // respira, parpadea, mueve ligeramente la cola
  | 'wave'       // saluda con una mano
  | 'clap'       // aplaude 3 veces
  | 'celebrate'  // pequeño salto + brazos arriba
  | 'letsGo'     // puño arriba / gesto "¡Vamos!"
  | 'stretch'    // se estira hacia un lado y luego al otro
  | 'yawn'       // bostezo + ojos cerrados
  | 'tired'      // hombros caídos, parpadeo lento
  | 'warning'    // expresión preocupada + mira hacia el indicador
  | 'sad'        // baja cabeza suavemente
  | 'point'      // señala un CTA/tarea
  | 'sleep';     // se duerme lentamente

export type OrbitView =
  | 'mi-dia'
  | 'la-colonia'
  | 'capacitacion'
  | 'dashboard'
  | 'proyectos'
  | 'tareas'
  | 'timesheets'
  | 'capacidad'
  | 'clientes'
  | 'cotizador'
  | 'new-business'
  | 'plantillas-producto'
  | 'finanzas'
  | 'el-muro'
  | 'reportes'
  | 'nova-ia'
  | 'hardware'
  | 'licencias'
  | 'config-roles'
  | 'config-permisos'
  | 'usuarios'
  | 'portal-cliente';

export type TaskFlowView = OrbitView | 'board' | 'tasks' | 'users' | 'settings' | 'projects';

export type TaskPriority = 'High' | 'Medium' | 'Low' | 'urgent' | 'high' | 'medium' | 'low';
export type CanonicalTaskStatus = 'todo' | 'in_progress' | 'in_review' | 'completed';
export type TaskStatus = 'In Progress' | 'Done' | 'To Do' | 'Review' | 'todo' | 'in_progress' | 'in_review' | 'completed';

export interface TaskAssigneeAllocation {
  userId: string;
  userName?: string;
  userAvatarBg?: string;
  userInitials?: string;
  userAvatarUrl?: string | null;
  estimatedHours: number; // Esfuerzo planificado correspondiente a esta persona
}

export type TaskCategoryType = 'client' | 'internal';

export type ProjectType =
  | 'fee_monthly'
  | 'fixed_project'
  | 'internal_non_billable';

export type LegacyProjectType = ProjectType | 'fixed_milestones' | 'internal';

/**
 * Normaliza tipos de proyecto legados a la especificación canónica:
 * - 'internal' | 'internal_non_billable' -> 'internal_non_billable'
 * - 'fixed_milestones' | 'fixed_project' -> 'fixed_project'
 * - 'fee_monthly' -> 'fee_monthly'
 * 
 * Si el tipo es null, vacío o desconocido, devuelve undefined.
 * NUNCA asume 'fixed_project' silenciosamente para evitar activar
 * reglas de baseline/cronograma erróneas.
 */
/** Proyecto interno / no facturable: el tipo antiguo `internal_non_billable` o la característica `nonBillable`. */
export function isInternalProject(p?: { projectType?: string | null; nonBillable?: boolean } | null): boolean {
  if (!p) return false;
  return Boolean(p.nonBillable) || normalizeProjectType(p.projectType) === 'internal_non_billable';
}

export function normalizeProjectType(type?: string | null): ProjectType | undefined {
  if (!type) return undefined;
  const clean = type.trim().toLowerCase();
  if (clean === 'internal' || clean === 'internal_non_billable') {
    return 'internal_non_billable';
  }
  if (clean === 'fixed_milestones' || clean === 'fixed_project') {
    return 'fixed_project';
  }
  if (clean === 'fee_monthly') {
    return 'fee_monthly';
  }
  return undefined;
}

export type FeeRolloverPolicy = 'none' | 'carry_over' | 'contractual_cap';

export interface DeliverableRoleBudget {
  id: string;
  roleId: string;       // ej. 'Diseñador Gráfico', 'Front End', 'Tech Lead'
  roleName: string;
  quotedHours: number;  // Horas presupuestadas para este rol (0h permitido para proyectos internos o frentes organizativos)
}

export interface ProjectDeliverable {
  id: string;
  projectId: string;
  name: string;         // ej. 'Redes Sociales', 'Landing Page', 'Pauta Digital'
  description?: string;
  order: number;
  status: 'pending' | 'in_progress' | 'review' | 'completed' | 'cancelled';
  startDate?: string;
  dueDate?: string;
  /** Proyecto por meses: el mes para el que se creó («2027-01»). Los otros meses no lo muestran, salvo que tengan tareas ahí (§56.6). */
  monthKey?: string;
  roleBudgets: DeliverableRoleBudget[];
  // Rollups calculados y avance explícito:
  totalQuotedHours?: number;   // rollup: suma de roleBudgets[].quotedHours
  totalExecutedHours?: number; // rollup: suma de logs de tareas con deliverableId
  progressPercentage?: number; // avance en % (compatibilidad)
  progressPercent?: number;    // avance real declarado 0-100 (fuente de verdad explícita de avance)
}

export interface ProjectMonthlyCycle {
  monthKey: string;          // ej. "2026-08", "2026-09"
  monthLabel: string;        // ej. "Agosto 2026" (contrato desde el día 1) o "23 Nov – 22 Dic" (desde otro día)
  startDate?: string;        // Primer día del ciclo (YYYY-MM-DD): mismo día del mes que el inicio del contrato
  endDate?: string;          // Último día del ciclo (día anterior al inicio del siguiente)
  quotedHours: number;       // Horas cotizadas contratadas para este ciclo
  rolloverHoursIn?: number;  // Horas traspasadas del ciclo anterior si aplica
  executedHours: number;     // Horas ejecutadas reales en este ciclo (rollup)
  status: 'closed' | 'active' | 'upcoming';
  periodNumber?: number;     // Periodo de contrato (1 = contrato inicial, 2 = primera renovación…)
  tasksGenerated?: boolean;  // Las tareas recurrentes del mes ya se crearon
  notes?: string;
}



export type AssignmentNature = 'governance' | 'core_execution' | 'temporary_support';

export interface AllocationPeriod {
  id: string;
  startDate: string;                  // ISO Date (YYYY-MM-DD)
  endDate?: string | null;            // ISO Date (YYYY-MM-DD), null si es indefinido mientras el proyecto esté activo
  weeklyHours: number;                // Horas semanales planificadas durante esta ventana temporal
  notes?: string;
}

export interface ProjectAssignment {
  id: string;                         // UUID de la asignación
  projectId: string;                  // FK -> Project
  userId: string;                     // FK -> User (fuente de verdad de nombre, avatar, disponibilidad contractual)
  roleId: string;                     // FK -> Role del catálogo (ej. 'role-product-lead', 'role-frontend')
  nature: AssignmentNature;           // 'governance' | 'core_execution' | 'temporary_support'
  deliverableId?: string | null;      // Opcional: vinculado a un entregable específico
  allocations: AllocationPeriod[];    // Ventanas de asignación temporal (permite modular dedicación por semana/fase)
  isActive: boolean;
  notes?: string;
  createdAt?: string;
  createdByUserId?: string;
}

export interface ProjectStakeholder {
  id: string;
  projectId: string;
  userId: string;
  titleOrDepartment?: string;
  notes?: string;
  addedAt?: string;
}

export type AssignmentChangeReason =
  | 'project_kickoff'
  | 'scope_change'
  | 'capacity_rebalance'
  | 'planned_absence'
  | 'temporary_reinforcement'
  | 'permanent_replacement'
  | 'role_change'
  | 'project_exit'
  | 'availability_change';

export interface AssignmentHistory {
  id: string;
  projectId: string;
  assignmentId?: string;
  userId: string;                     // Persona afectada
  roleId?: string;                    // Rol afectado si aplica
  action: 'created' | 'updated' | 'ended' | 'removed';
  previousWeeklyHours?: number | null;
  newWeeklyHours: number;
  previousEndDate?: string | null;
  newEndDate?: string | null;
  reason: AssignmentChangeReason;
  notes?: string;
  affectedPeriod?: string;            // ej. "2026-W38" o "Septiembre 2026"
  changedByUserId: string;
  changedByName?: string;
  changedAt: string;                  // ISO Timestamp
}

export interface ProjectTeamMember {
  id: string;
  name: string;
  initials: string;
  avatarBg: string;
  role: string;
  isLead?: boolean;
  weeklyAllocatedHours?: number; // Carga planificada estimada semanal (sin asumir 8h universales)
  // Desglose multi-rol cuando aplica
  assignments?: ProjectAssignment[];
}

export type ProjectPhase =
  | 'Discovery & Arquitectura'
  | 'UI/UX & Prototipado'
  | 'Implementación / Dev'
  | 'QA & Testing'
  | 'Despliegue & Cierre'
  | string;

export interface ProjectPhaseItem {
  id: string;
  name: string;
  order: number;
  startDate?: string;
  endDate?: string;
  status: 'pending' | 'in_progress' | 'completed';
  description?: string;
  color?: string;
}

export type ProjectDependencyType =
  | 'kickoff_input'
  | 'client_input'
  | 'approval'
  | 'access'
  | 'internal_dependency';

export type DependencyOwnerType = 'client' | 'uhura';

export type DependencyStatus = 'pending' | 'received' | 'overdue' | 'waived';

/** Una nota de seguimiento con el cliente. No se edita: se agrega otra. */
export interface DependencyFollowUp { id: string; at: string; byName?: string; note: string }

export interface ProjectDependency {
  id: string;
  projectId: string;
  deliverableId?: string | null;
  taskIds?: string[];
  title: string;
  description?: string;
  type: ProjectDependencyType;
  ownerType: DependencyOwnerType;
  followUpOwnerUserId: string;
  followUpOwnerName?: string;
  requestedAt: string;
  expectedDate: string;
  completedAt?: string | null;
  receivedAt?: string | null;
  /** Llegó tarde y se decidió correr el cronograma: la fase no empieza antes del día hábil siguiente a la recepción. */
  shiftsSchedule?: boolean;
  /** Sin llegar aún: día con el que se contó al recalcular (§52). El entregable no empieza antes del día hábil siguiente. */
  assumedArrivalDate?: string;
  status: DependencyStatus;
  blocking: boolean;
  // Campos de seguimiento auditable objetivo
  lastFollowUpAt?: string | null;
  nextFollowUpDate?: string | null;
  followUpNotes?: string | null;
  /** Todas las notas de seguimiento (§57.6). `followUpNotes` y `lastFollowUpAt` guardan la última. */
  followUps?: DependencyFollowUp[];
  delayBusinessDays?: number;
  /** Quién lo agregó (26 Nov 2026): puede eliminarlo mientras no esté recibido. */
  createdByUserId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type ScheduleChangeCause =
  | 'client_input_delay'
  | 'client_approval_delay'
  | 'internal_rework'
  | 'internal_execution_delay'
  | 'scope_change'
  | 'other';

export interface ProjectScheduleChange {
  id: string;
  projectId: string;
  previousForecastEndDate: string;
  newForecastEndDate: string;
  deltaBusinessDays: number;
  cause: ScheduleChangeCause;
  dependencyId?: string | null;
  taskId?: string | null;
  reworkRoundId?: string | null;
  confirmedByUserId: string;
  confirmedByName?: string;
  note?: string;
  createdAt: string;
}

export type ReworkRoundCause =
  | 'client_adjustment'
  | 'internal_adjustment'
  | 'scope_redefinition';

export interface ProjectReworkRound {
  id: string;
  projectId: string;
  deliverableId?: string | null;
  taskIds?: string[];
  roundNumber: number;
  cause: ReworkRoundCause;
  requestedAt: string;
  completedAt?: string | null;
  estimatedHours?: number;
  actualHours?: number;
  note?: string;
  createdByUserId: string;
  createdByName?: string;
  isAdditionalIteration?: boolean; // roundNumber > includedReworkRounds (típicamente Ronda 3+)
}

export interface ProjectScheduleConfig {
  clientKickoffWaitDays: number;  // Entrega de insumos del cliente tras el kickoff (sugerido 3 días hábiles)
  includedReworkRounds: number;   // Rondas de ajuste incluidas en contrato (sugerido 2). Ronda = el cliente revisa, devuelve ajustes y aprueba
  reworkRoundDays?: number;       // Días hábiles por ronda (sugerido 5)
  /** @deprecated Unificado en rondas de ajuste (includedReworkRounds). */
  gateApprovalWaitDays?: number;
  /** @deprecated Unificado en rondas de ajuste (includedReworkRounds). */
  gateCount?: number;
  productionWeeks?: number;       // Semanas de producción definidas en el Alcance (weeksRef del servicio)
}

export type ProjectHealthStatus = 'healthy' | 'attention' | 'risk';

export interface ProjectHealthResult {
  status: ProjectHealthStatus;
  score: number; // 0-100 interno
  badge: 'Saludable' | 'Atención' | 'Riesgo';
  primaryReason: string;
  secondaryReason?: string;
  vectors: {
    burn: { score: number; deltaBurn: number; hoursPct: number; progressPct: number; consumedHours: number; totalBudget: number };
    schedule: { score: number; deltaDays: number; baselineEnd?: string; forecastEnd?: string };
    dependencies: { score: number; dAct: number; dUnf: number; dWarn: number };
    friction: { score: number; rAct: number; tOverdue: number; additionalIterationsCount: number; scopeRedefinitionsCount: number };
  };
  triggeredGuardrail?: string; // ej. 'G-R1', 'G-A3', etc.
  evaluatedAt: string;
}

/** Activo físico (hardware) — costo directo de operación vía depreciación. */
export interface HardwareAsset {
  id: string;
  name: string;
  type?: string;                    // Laptop, Cámara, Monitor… (texto libre con sugerencias)
  brand?: string;
  model?: string;
  serialNumber?: string;            // Serial o placa de inventario
  assignedUserId?: string | null;   // Colaborador asignado
  location?: string;                // Ubicación física u oficina (opcional)
  purchaseValue: number;            // Valor de compra (COP)
  purchaseDate?: string | null;
  usefulLifeMonths?: number | null; // Para depreciación
  warrantyEndDate?: string | null;
  isDirectCost: boolean;            // Su depreciación se imputa a servicios/proyectos
  serviceTemplateIds: string[];     // Servicios (plantillas) que lo usan
  projectIds: string[];             // Proyectos que lo usan
  status: 'active' | 'repair' | 'retired';
  notes?: string;
}

/** Licencia o suscripción de software — costo directo de operación. */
export interface SoftwareLicense {
  id: string;
  application: string;
  plan?: string;
  quantity: number;
  frequency: 'monthly' | 'quarterly' | 'annual';
  currency: 'COP' | 'USD' | 'MXN' | 'EUR';
  unitValue: number;
  area: 'Operativos' | 'Comercial' | 'Admin' | 'Varios';
  ownerUserId?: string | null;      // Responsable de la cuenta (pagos, accesos, renovación)
  assignedUserIds: string[];        // Personas que usan los cupos (≤ cantidad)
  nextRenewalDate?: string | null;  // Próximo cobro / renovación
  projectIds: string[];             // Proyectos activos que la usan (reparto del costo)
  pendingVerification: boolean;
  verificationNote?: string;
  status: 'active' | 'inactive';
}

export type ProjectClosureReason = 'delivered_approved' | 'closed_early' | 'cancelled_by_client';

/** Cierre formal del proyecto: conserva histórico y deja trazabilidad inmutable. */
export interface ProjectClosureRecord {
  closedAt: string;                 // ISO timestamp del cierre
  closedByName: string;
  actualEndDate: string;            // Fecha real de entrega (YYYY-MM-DD)
  reason: ProjectClosureReason;
  note: string;                     // Aprendizajes / observaciones (obligatorio)
  // Foto final para rentabilidad e historial de estimaciones
  quotedHours: number;
  executedHours: number;
  includedReworkRounds?: number;
  usedReworkRounds?: number;
  baselineEndDate?: string | null;
  deviationBusinessDays?: number | null;  // + atraso / − adelanto vs. línea base
}

export interface ProjectSummaryItem {
  id: string;
  code?: string;
  name: string;
  clientId?: string;          // ID estricto a ClientProfile
  clientName: string;
  brand?: string;
  leadName: string;
  /** «Responsables del proyecto»: ven el proyecto completo (22 Dic 2026, §39.4). Quien solo tiene una tarea ve esa tarea. */
  responsibleNames?: string[];
  leadAvatarBg: string;
  /** Quien revisa por defecto las tareas del proyecto (§33.4). Si no hay, el líder del proyecto. */
  defaultReviewer?: { name: string; initials: string; avatarBg: string; role?: string; avatarUrl?: string | null };
  leadRole?: string;
  accountManagerId?: string;
  accountManagerName?: string;
  /** Comercial responsable (owner del negocio que originó el proyecto). */
  commercialOwnerId?: string;
  commercialOwnerName?: string;
  /** Encargado de aprobaciones del lado del cliente y su suplente (si sale a vacaciones). */
  clientApproverName?: string;
  clientApproverBackupName?: string;
  /** Acuerdos para el cliente (kickoff), editables. */
  clientAgreements?: string[];
  /** El cliente aprobó el cronograma y los acuerdos (kickoff). */
  clientScheduleApproval?: { name: string; date: string } | null;
  /** Fee: bolsa mensual nueva desde ese mes; los meses cerrados conservan la suya (§54.3). */
  monthlyHourChanges?: Array<{ from: string; hours: number }>;
  /** Festivos con los que se planea (§54.2). Vacío = el calendario de cada persona. */
  holidayCalendar?: 'CO' | 'MX';
  /** Cambio de fecha a mano (§52): el entregable no empieza antes de este día (clave = id del entregable). */
  phaseNotBefore?: Record<string, string>;
  /** Pasos editables de cada fase (días hábiles): producción, QA interno y rondas de presentación/aprobación/ajustes. */
  phaseSteps?: { id: string; name: string; productionDays: number; qaDays: number; rounds: { reviewDays: number; adjustDays: number; label?: string; kind?: 'checkpoint' | 'approval'; workDays?: number; qaDays?: number }[] }[];
  projectType: ProjectType;
  /**
   * Interno / no facturable (24 Nov 2026): es una característica, no un tipo. Un proyecto único o un fee
   * de UHURA Group (Gerencia, Administrativo, Rituales…) no se cobra: sin rondas de ajuste ni insumos del cliente.
   * Los datos antiguos con `projectType = 'internal_non_billable'` se leen igual (`isInternalProject`).
   */
  nonBillable?: boolean;
  serviceBase: string;
  areas?: string[];
  budgetedHours: number;      // Rollup derivado de deliverables o ciclo activo
  soldHours?: number;
  soldValue?: number;         // Valor contractual acordado en la moneda original (soldCurrency)
  soldValueCOP?: number;      // Valor real en COP únicamente si soldCurrency === 'COP' (undefined si es USD, nunca 0 ficticio)
  soldCurrency?: 'COP' | 'USD';
  // Moneda de facturación heredada del servicio cotizado (§35). Informativa: soldValueCOP es el precio oficial.
  billingCurrency?: BillingCurrency;
  billingValue?: number;
  quoteExchangeRate?: number;
  quoteExchangeRateFixedAt?: string;
  startDate?: string;
  endDate?: string;
  brief?: string;
  
  // Cronograma Oficial: Baseline vs Forecast vs Real
  baselineStartDate?: string;
  baselineEndDate?: string;
  forecastEndDate?: string;
  actualEndDate?: string | null;
  closure?: ProjectClosureRecord | null;
  // Fee mensual: contrato por vigencia con ciclos mensuales
  contractMonths?: number | null;            // Vigencia contratada (ej. 3, 6, 12 meses)
  contractStartDate?: string | null;         // Inicio del contrato (fijado al «Iniciar proyecto»)
  contractEndDate?: string | null;           // Fin del contrato (inicio + vigencia)
  contractRenewals?: Array<{ renewedAt: string; renewedByName: string; addedMonths: number; monthlyHours: number; note?: string }>;
  externalResources?: ExternalResourceItem[];     // Heredados de la cotización     // Registro de cierre (autor, fecha, motivo y foto final)
  isKickedOff?: boolean;
  scheduleConfig?: ProjectScheduleConfig;

  // Colecciones de Gestión de Cronograma, Insumos y Rondas
  dependencies?: ProjectDependency[];
  scheduleHistory?: ProjectScheduleChange[];
  reworkRounds?: ProjectReworkRound[];
  projectHealth?: ProjectHealthResult;

  // Notificaciones a Google Chat (precedencia en resolveGoogleChatTarget)
  googleChatMode?: GoogleChatNotificationMode;   // Default: 'inherit_client'
  googleChat?: GoogleChatIntegration | null;     // Solo si googleChatMode === 'custom'
  
  // Entregables y Equipo Formal
  deliverables?: ProjectDeliverable[];
  coreTeam?: ProjectTeamMember[]; // Compatibilidad transitoria
  assignments?: ProjectAssignment[]; // Fuente de verdad de asignaciones multirol
  stakeholders?: ProjectStakeholder[]; // Seguidores/stakeholders (sin roleId ni consumo de horas)
  assignmentHistory?: AssignmentHistory[]; // Auditoría inmutable de cambios de equipo

  rolloverPolicy?: FeeRolloverPolicy;
  /** Excepción mes a mes (clave = mes que recibe las horas, YYYY-MM): se decide al abrir cada mes. */
  rolloverOverrides?: Record<string, FeeRolloverPolicy>;
  currentMonthCycle?: string;
  monthlyCycles?: ProjectMonthlyCycle[];
  /** Meses que alguien ya preparó (YYYY-MM): no se vuelven a crear (§56.6). */
  preparedMonths?: string[];
  
  // Vectores para análisis y alertas (Indunova)
  riskVectors?: {
    timeElapsedRatio: number;      // % tiempo transcurrido
    hoursConsumedRatio: number;    // % horas ejecutadas vs cotizadas
    operationalProgress: number;   // % tareas completadas
    burnProgressVariance: number;  // desvío entre consumo y avance
    blockedTasksCount: number;
    overdueTasksCount: number;
  };
  
  // Metadatos de interoperabilidad externa (Portabilidad Base)
  alegraContactId?: string | null;
  taxEntityId?: string | null; // FK canónica de operación hacia ClientTaxEntity para facturación
  hubspotDealId?: string | null; // Referencia externa canónica hacia HubSpot
  hubspotDealUrl?: string | null; // Conveniencia de navegación UX únicamente (no representa relación adicional de dominio)
  commercialQuoteId?: string | null;
  originOpportunityId?: string | null;
  originQuoteIds?: string[];
  approvedQuoteSnapshots?: QuoteProposalSnapshot[];
  driveFolderId?: string | null;
  driveFolderUrl?: string | null;
  briefUrl?: string | null;
  /**
   * Horas por rol aprobadas al crear el proyecto a mano (§37.12). Si tiene filas, ES la bolsa por rol
   * del proyecto (en fee, por mes) y manda sobre las de los entregables; vacío = la suma de los entregables.
   */
  roleBudgets?: DeliverableRoleBudget[];
  /** Horas no facturables por rol (#243), p. ej. gestión comercial. No suman a las vendidas ni a su avance. */
  nonBillableRoleBudgets?: DeliverableRoleBudget[];
  /**
   * Las horas vendidas las escribió Comercial al crear el proyecto a mano (§37.12, §37.14). Mandan sobre
   * la suma de los entregables, también cuando el líder importa el alcance después.
   */
  soldHoursFixed?: boolean;

  teamMembers?: { name: string; role?: string; avatarBg: string; initials?: string }[];
  status: 'Activo' | 'En Pausa' | 'Cerrado' | 'Planificación' | 'Archivado' | 'draft' | 'active' | 'on_hold' | 'completed' | 'cancelled';
  healthStatus: 'verde' | 'amarillo' | 'rojo';
  healthNote?: string;
  hasPhasesAndBacklog?: boolean;
  phasesList?: ProjectPhaseItem[];
  
  // Runtime Task associations
  tasks?: TaskItem[];
  consumedHours?: number;
  completedTasksCount?: number;
  totalTasksCount?: number;
  tasksAssignedHours?: number;
  inReviewCount?: number;
}

export type ProjectProfile = ProjectSummaryItem;

export type FeeActivityCategory =
  | 'Mantenimiento Web'
  | 'Parrilla & Redes'
  | 'Growth & Pauta'
  | 'Soporte Continuo';

export type BlockerReason =
  | 'client_inputs'      // Esperando insumos o feedback del Cliente
  | 'dependency'         // Bloqueado por tarea / entrega anterior
  | 'scope_creep'        // Ajustes fuera de brief / alcance
  | 'team_capacity'      // Sobrecarga de capacidad del equipo
  | 'external_blocker'   // Problema técnico / pasarela externa
  | 'other';             // Otro motivo

export interface TaskBlockerInfo {
  isBlocked: boolean;
  reason?: BlockerReason;
  reasonText?: string;
  responsibleParty?: 'Cliente' | 'Uhura / Interno' | 'Tercero' | 'Tercero / Proveedor';
  blockedDays?: number;
  blockedAt?: string;
  unblockedAt?: string;
  resolvedAt?: string;
  notes?: string;
}

export type ReworkOrigin = 'client' | 'internal';
/** Motivo de los registros viejos: ya no se pregunta ni se usa (§65.1). */
export type ReworkRootCause = 'client_feedback' | 'scope_change' | 'internal_error' | 'internal_change';

export interface TaskRework {
  id: string;
  taskId: string;
  reworkRoundId?: string; // FK hacia ProjectReworkRound (fuente de verdad canónica)
  origin: ReworkOrigin; // 'client' (ajustes solicitados por el cliente) | 'internal' (calidad / QA interno de Uhura)
  /** Causa raíz: depende del origen (cliente: feedback o cambio de alcance; interno: error de QA). */
  rootCause?: ReworkRootCause;
  roundNumber: number; // Ronda 1, Ronda 2, etc.
  /** Fee mensual: el ajuste sale de la bolsa del mes, no es una ronda (§34.6, §65.1). */
  monthlyBag?: boolean;
  reason: string;
  /** Nombre de quien lo registró: lo pone ECO con la sesión (§55.2). En registros viejos es texto libre. */
  requestedBy: string;
  registeredByUserId?: string;
  date: string;
  hoursSpent?: number;
  /** Horas que se reservan para el ajuste. */
  estimatedHours?: number;
  /** Horas del equipo ya registradas al devolverla: desde ahí se cuenta lo trabajado en el retrabajo (§65.2). */
  loggedBefore?: number;
  resolved?: boolean;
}

export interface TaskDeliverable {
  id: string;
  taskId: string;
  url?: string;
  urls?: string[];
  title?: string;
  submittedAt: string;
  /** Fecha y hora real de la entrega (ISO). `submittedAt` es el texto que se muestra. */
  submittedIso?: string;
  submittedBy: string;
  status?: 'submitted' | 'approved' | 'changes_requested';
  notes?: string;
  taggedReviewer?: string;
  taggedReviewers?: string[];
  criteriaChecked?: string[];
  /** «Es un paso de otra tarea»: el resultado final vive en esa tarea (§33.3). */
  stepOfTaskId?: string;
  stepOfTaskTitle?: string;
  /** Qué pidió ajustar el revisor («Pedir ajustes»). */
  changesNote?: string;
}

export type TimeLogSource = 'timer' | 'manual';

export interface TimeLogItem {
  id: string;                         // UUID inmutable
  taskId: string;                     // FK -> Task (siempre sobre tarea; si es una reunión, el id de la reunión)
  /** Tiempo de una reunión del equipo (§56.7). */
  meetingId?: string;
  /** Registro de un 1 a 1: solo estas personas ven su nombre; las demás ven «Reunión». */
  privateTo?: string[];
  userId?: string;                    // FK -> User que ejecutó el trabajo
  budgetedRoleId?: string;            // Derivado inmutable de task.budgetedRoleId (o task.budgetedRole)
  durationSeconds: number;            // Entero exacto en segundos
  date: string;                       // YYYY-MM-DD (fecha de ejecución)
  description?: string;               // Detalle del trabajo realizado
  source?: TimeLogSource;             // 'timer' | 'manual'
  startedAt?: string | null;          // ISO Timestamp
  stoppedAt?: string | null;          // ISO Timestamp

  // Apoyo puntual (Decisión 4: no autoasignado a la tarea)
  isAdHocSupport?: boolean;           // Si el usuario no estaba en assigneeAllocations pero apoyó

  // Fin de semana / Fuera de calendario habitual (Ajuste 2)
  isOutsideRegularSchedule?: boolean; // Sábado o Domingo (no genera premio ni expectativa)

  // Auditoría y trazabilidad
  isEdited?: boolean;
  originalDurationSeconds?: number;
  editReason?: string | null;
  editedByUserId?: string | null;
  editedAt?: string | null;
  isDeleted?: boolean;                // Soft delete
  deletedAt?: string | null;

  // Timestamps de sistema
  createdAt?: string;
  updatedAt?: string;

  // Campos de compatibilidad de visualización (desnormalizados para UI rápida)
  taskTitle?: string;
  projectName?: string;
  clientName?: string;
  userName?: string;
  userInitials?: string;
  userAvatarBg?: string;
}

export type TimeTrackingEventType =
  | 'TIMER_STARTED'
  | 'TIMER_STOPPED'
  | 'TIME_LOG_CREATED'
  | 'TIME_LOG_UPDATED'
  | 'TIME_LOG_DELETED'
  | 'TASK_ESTIMATE_EXCEEDED';

export interface TimeTrackingEvent {
  id: string;
  type: TimeTrackingEventType;
  timestamp: string;
  payload: Record<string, any>;
}

export interface TimeLog extends TimeLogItem {
  startTime?: string;
  endTime?: string;
  isLiveTimer?: boolean;
  note?: string;
  deliverableUrl?: string;
  categoryType?: TaskCategoryType;
}

export interface TaskCommentAttachment {
  id: string;
  name: string;
  url?: string;
  previewUrl?: string;
  size?: string;
  type?: 'image' | 'file' | 'link';
  mimeType?: string;
}

export interface TaskCommentReaction {
  emoji: string;
  count: number;
  users: string[];
}

export interface TaskComment {
  id: string;
  authorName: string;
  authorAvatar?: string;
  authorInitials: string;
  authorAvatarBg?: string;
  timestamp: string;
  content: string;
  mentionedUsers?: string[];
  linkUrl?: string;
  linkPreviewTitle?: string;
  linkPreviewDesc?: string;
  attachments?: TaskCommentAttachment[];
  reactions?: TaskCommentReaction[];
  isEdited?: boolean;
  editedAt?: string;
  /** Es una aprobación (§66.2): si fue a la primera y lo que quiso decir quien la aprobó. */
  approval?: TaskApproval;
}

export interface TaskApproval { first: boolean; praise?: string; /** Aprobó el cliente (§70). */ byClient?: boolean }

/**
 * Tipos canónicos de actividad e historial de auditoría de tareas
 */
export type TaskActivityType =
  | 'created'
  | 'status_change'
  | 'assignee_change'
  | 'reviewer_change'
  | 'deliverable_change'
  | 'priority_change'
  | 'due_date_change'
  | 'plan_day_change'
  | 'comment_added'
  | 'time_logged'
  | 'rework_added'
  | 'placement_change'
  | 'blocker_change';

export interface TaskActivityLogEntry {
  id: string;
  type: TaskActivityType;
  actorName: string;
  actorInitials?: string;
  actorAvatarBg?: string;
  timestamp: string; // ISO string
  description: string;
  previousValue?: string;
  newValue?: string;
}

export const STANDARD_UHURA_ROLES = [
  'Client Relationship Strategist',
  'Front-End Dev',
  'Community Manager',
  'Digital Designer',
  'Digital Content Specialist',
  'Product Lead',
  'Trafficker Media',
  'DigiOps Specialist',
  'Creative Strategy Lead',
  'Creative Designer',
  'Content Creator',
  'Directora Comercial',
  'Growth Manager',
  'Asistente Administrativa' // 23 Dic 2026 (§41.2): Laura Salazar crea servicios y tareas con su rol
] as const;

export type StandardUhuraRole = typeof STANDARD_UHURA_ROLES[number];

/**
 * Perfiles internos de sistema en Uhura (NO son roles comerciales cotizables).
 * Separación estricta entre rol profesional/cotizable y perfil de sistema.
 */
export const INTERNAL_SYSTEM_ROLES = [
  'CEO',
  'Representante Legal',
  'Administrativa',
  'Admin de Sistema'
] as const;

export type InternalSystemRole = typeof INTERNAL_SYSTEM_ROLES[number];

/**
 * Acciones canónicas del sistema (normalizadas a 5 verbos atómicos).
 */
export type AppAction = 'view' | 'create' | 'edit' | 'approve' | 'administer';

/**
 * Alcances de acceso canónicos del sistema.
 */
export type AccessScope = 'own' | 'assigned' | 'team' | 'accounts' | 'all';

/**
 * Niveles de acceso funcionales canónicos de ECO (7 niveles).
 */
export type CanonicalOrbitAccessLevel =
  | 'collaborator'
  | 'leader'
  | 'client_relationship'
  | 'commercial'
  | 'administrative'
  | 'executive'
  | 'system_admin';

/**
 * Niveles de acceso al sistema (ECO Access Levels).
 * Incluye los 7 niveles canónicos más el estado transitorio 'pending'.
 * 'pending' NO es un nivel funcional: representa un usuario invitado/sin asignar
 * bajo política deny-by-default y con acceso mínimo seguro (Mi Día propio).
 */
export type OrbitAccessLevel = CanonicalOrbitAccessLevel | 'pending';

/**
 * Módulos canónicos según ORBIT_PRODUCT_STATUS.md (navegación oficial).
 */
export type OrbitModule =
  | 'mi-dia'
  | 'proyectos'
  | 'tareas'
  | 'timesheets'
  | 'capacidad'
  | 'clientes'
  | 'new-business'
  | 'plantillas-producto'
  | 'la-colonia'
  | 'capacitacion'       // Videos de capacitación por tema (28 Dic 2026, §42)
  | 'costos-operacion'   // Hardware y Licencias (costos directos de operación)
  | 'direccion-finanzas' // Dirección y Finanzas (en producción: «Tablero» y «Finanzas»)
  | 'administracion';

/**
 * Constante oficial para roles técnicos en plantillas o cotizaciones que aún no están asignados a un rol estándar.
 */
export const ROLE_PENDING_DEFINITION = 'Pendiente de definición';

/**
 * Definición oficial de rol en el catálogo de Uhura
 */
export interface RoleDefinition {
  id: string;
  name: string;
  isPendingDefinition?: boolean;
}

/**
 * Catálogo canónico de definiciones de roles para plantillas, cotizaciones y proyectos
 */
export const OFFICIAL_ROLE_DEFINITIONS: RoleDefinition[] = [
  ...STANDARD_UHURA_ROLES.map((role) => ({
    id: role,
    name: role,
    isPendingDefinition: false
  })),
  {
    id: 'pendiente-definicion',
    name: ROLE_PENDING_DEFINITION,
    isPendingDefinition: true
  }
];

export const ALL_AVAILABLE_TEMPLATE_ROLES = [
  ...STANDARD_UHURA_ROLES,
  ROLE_PENDING_DEFINITION
] as const;

export type TemplateItemRole = StandardUhuraRole | typeof ROLE_PENDING_DEFINITION;

export interface TaskItem {
  /**
   * Fee mensual (§37.13): «Todo el mes» = la actividad se trabaja a diario y la agenda la reparte parejo
   * en los días hábiles del ciclo. false/vacío = «Con fecha»: se agenda en los primeros días con espacio
   * antes de su fecha límite. Las actividades del alcance del fee nacen en «Todo el mes»; cada ciclo lo copia.
   */
  spreadEvenly?: boolean;
  /** «Preparar febrero» (§56.6): la próxima vez viene marcada. Las creadas a mano en el mes nacen sin esto. */
  repeatsMonthly?: boolean;
  /**
   * Festivos de su proyecto (§72.2). Lo calcula ECO a partir del proyecto; no se guarda en la tarea.
   */
  holidayCalendar?: 'CO' | 'MX';
  /**
   * Día elegido a mano en el calendario (§48, AAAA-MM-DD): la agenda la pone ahí primero y lo que no quepa sigue
   * los días siguientes. No cambia la entrega. Cuando ese día pasa, la tarea vuelve a la regla normal.
   */
  plannedDay?: string;
  /** Repartida (§48.1): horas que van en ese día; el resto sigue desde el siguiente. Vacío = todas las que quepan. */
  plannedDayHours?: number;
  /** Lo último que otra persona cambió del plan de quien la hace: se la asignó, la movió de día o pidió ajustes (§48). */
  planChange?: { kind: 'assigned' | 'moved' | 'adjusted'; byId?: string; byName: string; at: string };
  /** Ajuste en curso (§48.4): horas del ajuste y las que la tarea ya llevaba al pedirlo. Se quita al volver a entregar. */
  adjustment?: { hours: number; loggedBefore: number };
  /**
   * Horas apartadas para ajustes (§64.1): parte de `budgetedHours`. La agenda no las pone en ningún día; entran solo
   * cuando alguien pide un ajuste. Vacío = todas las horas son para hacerla.
   */
  adjustmentReserveHours?: number;
  id: string;
  title: string;
  description?: string;
  department: string;
  board: string;
  clientId?: string;
  clientName?: string;
  projectId?: string;
  projectName?: string;
  deliverableId?: string; // Vínculo formal a ProjectDeliverable
  frente?: string; // e.g. 'Redes Sociales', 'Landing Page', 'Pauta' (compatibilidad)
  budgetedRole?: string; // e.g. 'Web Designer', 'Front End', etc. (compatibilidad)
  budgetedRoleId?: string; // FK estricta a rol cotizado que descuenta horas de la cotización
  executedRoleSnapshot?: string; // snapshot of the role under which hours were executed
  categoryType?: TaskCategoryType;
  requestedBy?: string;
  /** Quién creó la tarea (26 Nov 2026): puede eliminarla mientras no tenga horas ni esté entregada. */
  createdByUserId?: string;
  createdByName?: string;
  projectLead?: {
    name: string;
    initials: string;
    avatarBg: string;
    role?: string;
    avatarUrl?: string | null;
  };
  /**
   * Revisión (§33.4): por defecto la tarea la revisa alguien (`undefined` = sí). `false` = «Sin revisión»:
   * quien la hace la termina directamente. Solo el líder del proyecto o Dirección pueden quitarla.
   */
  requiresReview?: boolean;
  /** Quién la aprobó y cuándo (queda en la Actividad de la tarea). */
  approvedBy?: string;
  approvedAt?: string;
  /** «Enviar al cliente» (§70): aprobada por nosotros, falta su respuesta. Se conserva al completarla y se borra al devolverla. */
  clientReview?: { sentAt: string; sentBy: string; /** AAAA-MM-DD en que debe responder. */ expectedDate: string };
  /** Reemplazo temporal de quien revisa (§33.4): `person` revisa por `forNames` hasta `until` (inclusive). Después vuelve solo. */
  reviewCover?: { person: NonNullable<TaskItem['reviewer']>; forNames: string[]; until: string };
  /** true si alguien eligió los revisores a mano en la tarea: el cambio del proyecto no la toca. */
  reviewersManual?: boolean;
  requiresValidation?: boolean; // Deprecated - replaced by requiresReview
  reviewer?: {
    name: string;
    initials: string;
    avatarBg: string;
    role?: string;
    avatarUrl?: string | null;
  };
  assignee: {
    id?: string;
    name: string;
    initials: string;
    avatarBg: string;
    role?: string;
    avatarUrl?: string | null;
  };
  assigneeIds?: string[]; // IDs de colaboradores asignados
  /**
   * Tarea de varios participantes en un proyecto interno (§37.2): capacitación, reunión de equipo, innovación.
   * Se crea una tarea por persona, cada una con todas las horas; todas comparten este id para verse juntas.
   */
  participantGroupId?: string;
  /** Tarea que salió de una reunión (§56.7): es normal, solo guarda de dónde viene. */
  meetingId?: string;
  meetingTitle?: string;
  assigneeAllocations?: TaskAssigneeAllocation[]; // Decisión 3: Distribución de esfuerzo por colaborador
  managerAssignee?: {
    name: string;
    initials: string;
    avatarBg: string;
    avatarUrl?: string | null;
  };
  collaborators?: {
    id?: string;
    name: string;
    initials: string;
    avatarBg: string;
    role?: string;
    avatarUrl?: string | null;
  }[];
  followers?: {
    name: string;
    initials: string;
    avatarBg: string;
    role?: string;
    avatarUrl?: string | null;
  }[];
  date: string;
  /** Cuándo se creó la tarea (ISO). `date` es la fecha de trabajo y puede cambiar al programarla. */
  createdAt?: string;
  startDate?: string;
  dueDate: string;
  targetDate?: string | null; // Fecha objetivo (opcional según contexto de proyecto)
  scheduledDate?: string | null; // Fecha planificada para ejecución (usada en Mi Día)
  cycleKey?: string | null;      // Fee mensual: ciclo al que pertenece la tarea ('YYYY-MM')
  isDeadlineStrict?: boolean; // Flag de deadline estricto vs fecha orientativa
  dueStatus: 'normal' | 'soon' | 'overdue' | 'tomorrow' | 'urgent';
  dueText: string;
  status: TaskStatus;
  priority: TaskPriority;
  completed: boolean;
  completedAt?: string;
  progressPercent?: number; // Avance real declarado 0-100 (si no está completada)
  isArchived?: boolean;
  // Bloqueo como flag y no como estado (Decisión 5)
  isBlocked?: boolean;
  blockedReason?: string | null;
  blockedAt?: string | null;
  // Retrabajos y ajustes trazables
  isRework?: boolean;
  reworkRound?: number;
  reworkRoundId?: string; // FK hacia ProjectReworkRound canónico
  originalTaskId?: string | null;
  reworkReason?: 'client_feedback' | 'internal_qa' | 'brief_change' | string | null;
  // Rentabilidad y tiempos
  budgetedHours: number;
  estimatedHours?: number; // Esfuerzo total combinado (suma de assigneeAllocations)
  plannedHours?: number;
  consumedSeconds: number;
  executionSeconds?: number;
  managementSeconds?: number;
  hourlyRateExecution?: number;
  hourlyRateManagement?: number;
  deliverables?: TaskDeliverable[];
  reworks?: TaskRework[];
  timeLogs?: TimeLog[];
  messages?: TaskComment[];
  acceptanceCriteria?: { id: string; text: string; completed: boolean }[];
  tags?: string[];
  taskType?: string;
  recurrence?: string;
  externalCorId?: string;
  // Naturaleza de proyecto & Fases / Fees
  projectType?: ProjectType;
  phase?: ProjectPhase;
  fase?: string; // alias/nombre de fase configurada
  feeCategory?: FeeActivityCategory;
  // Control de Bloqueos, Deuda y Trazabilidad de Causa Raíz / Baseline
  blockerInfo?: TaskBlockerInfo;
  /**
   * Revisores de la tarea (término único «Revisor»): aprueban o piden ajustes al entregable.
   * Si está vacío, revisa el Project Lead.
   * `reviewer` (uno solo) se conserva por compatibilidad.
   */
  reviewers?: NonNullable<TaskItem['reviewer']>[];
  isRecalibrated?: boolean;
  recalibrationDays?: number;
  recalibrationReason?: string;
  originalDueDate?: string;
  baselineStartDate?: string;
  baselineDueDate?: string;
  dependencyTaskId?: string;
  dependencyTaskTitle?: string;
  /** «Se habilita cuando termine…» (27 Nov 2026): tareas del mismo proyecto que deben quedar terminadas antes. */
  dependsOnTaskIds?: string[];
  // Historial de auditoría y eventos de actividad
  activityLog?: TaskActivityLogEntry[];
}

export interface ActiveTimerState {
  taskId: string;
  taskTitle: string;
  clientName: string;
  projectName: string;
  categoryType?: TaskCategoryType;
  startTime: number; // Date.now() timestamp
  startedAtISO?: string; // ISO string
  elapsedSeconds: number;
  /** Arrancó después de entregar: sigue contando. Sin esto, el de una tarea entregada queda en pausa (§44.3). */
  afterDelivery?: boolean;
  isPaused: boolean; // conservado para compatibilidad suave
  role?: string;
  deliverableId?: string;
  budgetedRoleId?: string;
  isOutsideRegularSchedule?: boolean;
}

export interface ActivityItem {
  id: string;
  user: {
    name: string;
    initials: string;
    avatarBg: string;
  };
  action: string;
  target: string;
  timeAgo: string;
}

export type UserRole = 'Admin' | 'Member' | 'Viewer';
export type UserStatus = 'Active' | 'Invited' | 'Inactive';

export interface UserItem {
  id: string;
  name: string;
  email: string;
  initials: string;
  avatarBg: string;
  role: UserRole;
  status: UserStatus;
  tasksCount: number;
  joinedDate: string;
  capacityHours?: number;
  /** Reuniones por día, de su calendario conectado (§63.3). Lo calcula ECO; no se guarda en el perfil. */
  meetingDays?: Record<string, { hours: number; logged: number }>;
  workCalendar?: 'CO' | 'MX';          // Calendario laboral (festivos que descuentan capacidad)
  workCalendarSince?: string | null;   // Vigente desde (las semanas anteriores no se recalculan)
  profileHistory?: UserProfileAuditEntry[]; // Previsualización; el historial autoritativo es del backend
  /** Permiso aparte para ver y registrar salarios (Dirección y Administración, 30 Nov 2026). No lo da ser administrador del sistema. */
  canViewCompensation?: boolean;
  /** Historial de compensación (salario y tipo de contrato por vigencia). Solo con `canViewCompensation`. */
  compensationHistory?: UserCompensationHistoryEntry[];
  loginUsername?: string;              // Usuario de ingreso (único, sin espacios)
  lastLoginAt?: string | null;         // Último ingreso (ISO)
  hasPassword?: boolean;               // Tiene contraseña asignada (el valor nunca viaja al frontend)
  mustChangePassword?: boolean;        // Debe cambiar la contraseña temporal al entrar
  /**
   * Inducción completa (§35, §36.9). Se marca sola cuando la persona termina la guía de Mi Día y la guía de cada
   * módulo al que tiene acceso (14 Dic 2026). No bloquea el acceso: el comité ve quién la tiene pendiente.
   */
  inductionCompletedAt?: string | null;
  /** Guías terminadas con «Terminar» (§36.9): clave = 'mi-dia' o la vista del módulo; valor = fecha (ISO). Saltar no cuenta. */
  guidesCompleted?: Record<string, string>;
  /** «Bienvenida a ECO» terminada (§36.6). Si está vacía, sale la primera vez que entra. */
  welcomeCompletedAt?: string | null;
  utilizedPercent?: number;
  jobTitle?: string;
  officialRole?: StandardUhuraRole; // Rol cotizable principal (compatibilidad)
  officialRoles?: StandardUhuraRole[]; // Uno o más roles cotizables vigentes
  professionalRole?: StandardUhuraRole | InternalSystemRole;
  professionalRoles?: StandardUhuraRole[]; // Roles profesionales/cotizables vigentes
  accessLevel?: OrbitAccessLevel;
  birthDate?: string;          // Formato ISO 'YYYY-MM-DD'
  birthDateFormatted?: string; // ej. '18 de Sep'
  anniversaryDate?: string;    // Formato ISO 'YYYY-MM-DD'
  anniversaryYears?: number;   // ej. 2
  hobbies?: string;            // Intereses y pasiones declarados del colaborador
  personalDream?: string;      // «Mi propósito» (antes «sueño»; se conserva el nombre del campo)
  petNames?: string;           // Nombre de mascotas (cuando existan)
  vacationStatus?: {
    onVacation: boolean;
    startDate?: string;
    returnDate?: string;
    note?: string;
  };
  department?: string;         // Área o departamento (ej. 'Dirección de Producto', 'Creatividad')
  leaderId?: string;           // ID del líder directo
  reportsTo?: string;          // Alias canónico de leaderId para backend (Indunova)
  leaderName?: string;         // Nombre del líder directo (ej. 'Ana María Giraldo')
  city?: string;               // Ciudad de residencia (ej. 'Cali', 'Medellín', 'Bogotá')
  avatarUrl?: string | null;   // Fotografía / Avatar personalizado (URL provista por backend o null)
}

/**
 * Contrato canónico de auditoría para cambios sensibles en el perfil del colaborador.
 * 
 * REGLA CRÍTICA DE GOBERNANZA:
 * UserProfileAuditEntry en frontend es ÚNICAMENTE representación / previsualización en UI.
 * La auditoría autoritativa DEBE generarse y persistirse en backend (Indunova) al guardar el cambio transaccional.
 * El frontend NO debe ser fuente de verdad del historial de auditoría.
 * 
 * Contrato mínimo de auditoría:
 * - userId: ID del usuario afectado
 * - field: Campo modificado ('accessLevel' | 'officialRole' | 'leaderId' | 'status' | 'fecha_ingreso' | string)
 * - previousValue: Valor anterior (string o null)
 * - newValue: Nuevo valor (string o null)
 * - changedAt: Timestamp ISO UTC del momento del cambio
 * - changedByUserId: ID del usuario que realizó la modificación
 * - reason: Motivo opcional del cambio
 */
export interface UserProfileAuditEntry {
  id?: string;
  userId: string;                   // ID del colaborador afectado
  field: string;                    // Campo modificado
  previousValue: string | null;     // Valor previo (o null si no existía)
  newValue: string | null;          // Nuevo valor asignado
  changedAt: string;                // ISO timestamp UTC
  changedByUserId: string;          // ID del usuario autor que ejecutó la modificación
  reason?: string;                  // Motivo opcional (ej. "Ascenso a líder de área", "Corrección administrativa")
  fieldChanged?: string;            // Alias técnico de compatibilidad
  changedByUserName?: string;       // Nombre para previsualización en UI
}

/**
 * Estructura de historial de compensación para implementación futura en backend (Indunova).
 * Regla Canónica: La compensación NO es un campo plano editable en UserItem, sino un historial
 * de vigencias temporales (effectiveFrom, effectiveTo, valor, motivo).
 */
export interface UserCompensationHistoryEntry {
  id: string;
  userId: string;
  effectiveFrom: string;           // Fecha inicio vigencia (YYYY-MM-DD)
  effectiveTo?: string | null;     // Fecha fin (null = vigente actual)
  baseSalaryCop: number;           // Salario base mensual en COP
  benefitFactor: number;           // Factor prestacional del tipo de contrato (lo define Administración)
  contractType?: 'nomina_colombia' | 'prestacion_servicios' | 'mexico'; // Un factor por tipo de contrato (30 Nov 2026)
  changeReason?: string;           // ej. 'Ajuste anual', 'Ascenso', 'Ingreso inicial'
  approvedByUserId?: string;
}

/**
 * Tipos de ausencia para el bloqueo de capacidad y sincronización con Google Calendar
 */
export type TeamAbsenceType = 'vacation' | 'sick_leave' | 'personal_leave' | 'other';
export type TeamAbsenceStatus = 'active' | 'cancelled';
export type TeamAbsenceSource = 'google_calendar' | 'manual';

/**
 * Entidad canónica de ausencia/bloqueo de disponibilidad del equipo en ECO.
 * Google Calendar es la fuente externa para vacaciones y licencias.
 * ECO y Capacidad consumen esta entidad internamente desde ECO.
 */
export interface TeamAbsenceEvent {
  id: string;                          // UUID único de ECO
  userId: string;                      // FK al colaborador (UserItem.id)
  userName?: string;                   // Nombre para display rápido
  type: TeamAbsenceType;
  title: string;                       // e.g. "Vacaciones de Ley", "Incapacidad Médica"
  startDate: string;                   // Fecha inicio ISO (YYYY-MM-DD)
  endDate: string;                     // Fecha fin ISO (YYYY-MM-DD, inclusive)
  allDay: boolean;                     // true = jornada completa
  impactHoursPerDay: number;           // Horas hábiles a descontar por día (ej. 8.0 o 4.0)
  status: TeamAbsenceStatus;           // 'active' | 'cancelled'
  source: TeamAbsenceSource;           // 'google_calendar' | 'manual'
  externalCalendarEventId?: string;    // ID único del evento en Google Calendar
  externalCalendarId?: string;         // ID del calendario origen (ej. ausencias@uhuragroup.com)
  lastSyncedAt?: string;               // Timestamp ISO del último sync
  businessDaysImpact?: number;         // Días hábiles totales de impacto en el periodo
  notes?: string;
}

/**
 * Evento humano/operativo de equipo consumido por ECO y los módulos de ECO
 */
export interface TeamLifeEvent {
  id: string;
  userId: string;
  userName: string;
  userRole?: string;
  userAvatarBg?: string;
  userInitials?: string;
  type: 'birthday' | 'anniversary' | 'vacation' | 'absence';
  date: string;
  headline: string;
  message: string;
  daysRemaining?: number; // 0 = hoy, 1..3 = pronto
  yearsCount?: number;
  returnDate?: string;
  isActiveNow: boolean;
  userHobbies?: string;
  userPersonalDream?: string;
  userPetNames?: string;
  userJoinedDate?: string;
}

export interface MonthlyBillingData {
  month: string;
  billed: number;
  target: number | null;
}

export interface ServiceProfitability {
  id: string;
  service: string;
  revenue: number;
  marginPercent: number;
  color: string;
}

export type OperationalAlertType = 'RETRASO' | 'RENTABILIDAD' | 'CARTERA' | 'ASIGNACIÓN' | 'REVISIÓN' | 'COTIZAR' | 'COMENTARIO';

export interface OperationalAlert {
  id: string;
  type: OperationalAlertType;
  title: string;
  client: string;
  description: string;
  weeksElapsed?: number;
  weeksPlanned?: number;
  overdueDays?: number;
  amount?: string;
  impactLevel: 'alto' | 'medio' | 'critico';
  severity?: 'critical' | 'high' | 'info';
  read?: boolean;
  timeAgo?: string;
  date: string;
  /** A quién le llega. Vacío = a todos (avisos generales). Asignación de tareas: solo a la persona asignada. */
  recipientUserIds?: string[];
  /** Al hacer clic se abre esta tarea. */
  taskId?: string;
  /** Le aprobaron una tarea (§66.2). */
  approval?: boolean;
  /** Al hacer clic se abre la cotización de este negocio (aviso de margen, 4 Dic 2026). */
  opportunityId?: string;
  /** Pestaña del negocio que se abre al hacer clic (por defecto, la cotización). */
  opportunityTab?: 'resumen' | 'scoping' | 'cotizacion';
  /** Al hacer clic se abre este módulo (avisos de capacitación, §42). */
  view?: OrbitView;
}

export interface TopClient {
  id: string;
  name: string;
  billingCOP: string;
  billingAmount: number;
  marginPercent: number;
  projectCount: number;
}

export interface ProjectTrafficLight {
  id: string;
  name: string;
  client: string;
  riskStatus: 'rojo' | 'amarillo' | 'verde';
  reason: string;
  delayWeeks?: string;
  marginIssue?: boolean;
  leadAssignee?: string;
  progressPercent: number;
}

export interface TeamMemberCapacity {
  id: string;
  name: string;
  initials: string;
  avatarBg: string;
  avatarUrl?: string | null;
  role: string;
  utilizationPercent: number;
  hoursLogged: number;
  hoursAvailable: number;
}

export interface UpcomingMilestone {
  id: string;
  dateDay: string;
  dateMonth: string;
  title: string;
  project: string;
  assignee: string;
  relativeTime: string;
  isUrgent?: boolean;
}

export interface ClientProjectHistoryItem {
  id: string;
  name: string;
  tag?: string; // e.g. 'FIN', 'FEE', 'DEV'
  brand: string;
  status: 'Activo' | 'Cerrado' | 'En Pausa' | 'Planificación';
  quotedValueCOP: string;
  realMarginPercent: number | null;
  trafficLight: 'verde' | 'amarillo' | 'rojo';
  progressPercent?: number;
  driveFolderUrl?: string | null;       // Carpeta de Drive del proyecto («Ver carpeta», §37.11)
}

export interface ClientBehaviorScores {
  rentabilidad: number; // 0-100
  cartera: number;      // 0-100 (salud de cartera y cobranza)
  cumplimiento: number; // 0-100 (% entregas a tiempo y horas)
  relacion: number;     // 0-100 (recurrencia y relación comercial)
  // Campos opcionales para compatibilidad
  volumen?: number;
  recurrencia?: number;
  salud?: number;
  facturacion?: number;
}

export interface ClientCommercialInfo {
  contactName: string;
  contactRole: string;
  contactEmail?: string;
  contactPhone?: string;
  clientSince: string;
  brands: string[];
  tier?: string;
}

export type ClientType = 'Fee mensual' | 'Proyecto único' | 'Interno / No facturable' | 'Mixto' | 'Fee Recurrente' | 'Proyecto';

export type ClientContactRole = 'operativo' | 'comercial' | 'facturacion' | 'directivo';

export interface ClientContact {
  id: string;
  name: string;
  roleTitle?: string;
  email: string;
  phone?: string;
  contactType: ClientContactRole;
  isPrimary: boolean;
}

export interface ClientTaxEntity {
  id: string;
  nit: string;                          // Número de Identificación Tributaria (con DV)
  businessName: string;                 // Razón Social registrada
  rutUrl?: string;                      // Archivo o link al RUT actualizado
  legalRepresentativeId?: string;       // Cédula / identificación del representante legal
  legalRepresentativeName?: string;     // Nombre del representante legal
  billingEmail?: string;                // Correo para recepción de facturas electrónicas
  city?: string;
  isPrimary: boolean;                   // Entidad fiscal por defecto para facturación
  isActive?: boolean;                   // Estado activo / inactivo
  validationStatus?: 'pending' | 'verified' | 'rejected'; // Estado de validación administrativa
  alegraCreated?: boolean;              // Creado en Alegra: sí/no
  alegraContactId?: string;             // ID único del tercero/contacto en Alegra para este NIT
  alegraContactUrl?: string;            // Link directo a la ficha del tercero en Alegra
  notes?: string;
}

/**
 * ClientProfile Status:
 * - 'active': Operación vigente.
 * - 'paused': Relación temporalmente detenida, conserva histórico.
 * - 'archived': Cliente histórico, no disponible para nueva operación.
 */
export type ClientStatus = 'active' | 'paused' | 'archived';

/**
 * Integración con Google Chat mediante webhook entrante.
 * Seguridad: la URL del webhook NUNCA se persiste en frontend ni se expone por API;
 * solo se conserva una referencia enmascarada (`webhookMask`). En backend la URL se
 * guarda cifrada y únicamente `system_admin` puede registrarla o reemplazarla.
 */
export type GoogleChatIntegrationStatus = 'pending_test' | 'active' | 'inactive' | 'error';

/** Modo de notificación de un proyecto/fee hacia Google Chat. */
export type GoogleChatNotificationMode = 'inherit_client' | 'disabled' | 'custom';

export interface GoogleChatIntegration {
  spaceName: string;                    // Nombre del espacio de Google Chat
  hasWebhook: boolean;
  webhookMask?: string | null;          // Ej. '••••••••••••aB92' (nunca la URL)
  status: GoogleChatIntegrationStatus;
  lastTestAt?: string | null;           // ISO timestamp de la última prueba
  lastTestResult?: 'success' | 'error' | null;
  lastTestMessage?: string | null;
  updatedAt?: string | null;
  updatedByName?: string | null;        // Usuario que hizo la última modificación
}

export interface ClientProfile {
  id: string;
  name: string;                         // Nombre Comercial / Marca Sombrilla
  isInternal?: boolean;                 // true para UHURA Group interno protegido
  status: ClientStatus;                 // 'active' | 'paused' | 'archived'
  
  // Múltiples Razones Sociales / NITs (0 a N, no bloquea creación)
  taxEntities: ClientTaxEntity[];
  
  // Directorio de Contactos (0 a N)
  contacts: ClientContact[];
  
  // Responsable de cuenta en Uhura (opcional, asignación explícita)
  accountManagerId?: string;
  accountManagerName?: string;
  
  // Notas y referencias de integración externa (no parte de la lógica principal)
  notes?: string;
  hubspotCompanyId?: string;
  createdAt?: string;
  updatedAt?: string;
  /** Carpeta de Drive del cliente (§37.11): la del primer negocio ganado o proyecto creado, si no tenía. */
  driveFolderUrl?: string | null;

  // Campos de compatibilidad y métricas operativas
  nit?: string;                         // Compatibilidad de lectura: devuelve taxEntity principal o el primero
  type?: ClientType;                    // Compatibilidad histórica mientras se desacopla en Proyecto
  healthStatus?: 'Saludable' | 'En Riesgo' | 'Crítico';
  portalActive?: boolean;
  projectsCount?: number;
  activeProjectsCount?: number;
  closedProjectsCount?: number;
  averageMarginPercent?: number | null;
  billedCOP?: string;
  billedInvoicesCount?: number;
  receivableCOP?: string;
  receivableStatus?: string;
  commercialInfo?: ClientCommercialInfo;
  behavior?: ClientBehaviorScores;
  projectsHistory?: ClientProjectHistoryItem[];

  // Integraciones (administradas solo por system_admin)
  googleChat?: (GoogleChatIntegration & { isDefaultForProjects: boolean }) | null;
}

export interface ClientProjectNode {
  id: string;
  name: string;
  isInternal?: boolean;
  projects: {
    id: string;
    name: string;
    budgetedHours: number;
    projectType?: ProjectType;
    feeCategory?: FeeActivityCategory;
    startDate?: string;
    endDate?: string;
    phases?: ProjectPhase[];
  }[];
}

// ============================================================================
// MODELO FUNCIONAL: NEW BUSINESS → COTIZACIÓN → PROYECTO EN ECO
// ============================================================================

/**
 * DECISIÓN 1 — Categorías estándar de plantillas maestras gestionadas por Producto
 */
export type ProductBacklogTemplateCategory =
  | 'wordpress'          // Sitio WordPress hasta 8 páginas internas
  | 'mantenimiento_web'  // Mantenimiento web
  | 'landing_page'       // Landing Page
  | 'tienda_online'      // Tienda Online hasta 20 SKUs simples o 10 variables
  | 'shopify'            // Shopify
  | 'portal_platform'    // Portal / Plataforma
  | 'custom'             // Proyecto a la medida
  | string;

export type TemplateStatus = 'draft' | 'active' | 'archived';

/**
 * Actividad técnica estimada en la plantilla maestra de Producto
 */
export interface TemplateBacklogItem {
  id: string;
  templateDeliverableId: string;
  title: string;
  description?: string;
  roleId: string;                 // FK -> Role del catálogo estándar (RoleDefinition)
  roleName: string;               // ej. 'Product Lead', 'Front End', 'Diseñador Gráfico'
  estimatedHours: number;         // Horas estimadas para la actividad
  order: number;
  dependencyIds?: string[];       // IDs de otras actividades predecesoras
  dependencies?: string[];        // Alias retrocompatible
  optional?: boolean;             // Si la actividad es opcional o modular
  /** Unidad de cotización (ej. 'PDP', 'post', 'SKU'): estimatedHours es por unidad y se multiplica por la cantidad. */
  unit?: string;
}

/**
 * Entregable dentro de una plantilla maestra de Producto
 */
export interface TemplateDeliverable {
  id: string;
  templateId: string;
  name: string;                   // ej. 'Arquitectura / UX', 'Diseño UI', 'Desarrollo'
  description?: string;
  order: number;
  roleBudgets: DeliverableRoleBudget[];
  activities: TemplateBacklogItem[];
  totalHoursRollup?: number;
}

/**
 * Plantilla Maestra de Backlog gobernada por Producto
 * Reutilizable, versionable y duplicable para New Business
 */
export interface ProductBacklogTemplate {
  id: string;
  name: string;                   // ej. 'Sitio WordPress hasta 8 páginas internas'
  description: string;
  category: ProductBacklogTemplateCategory;
  version: string;                // ej. '1.0', '1.1'
  status: TemplateStatus;         // 'draft' | 'active' | 'archived'
  isReusable: boolean;
  governedBy?: string;            // 'Producto'
  deliverables: TemplateDeliverable[];
  totalHours: number;             // Rollup total de horas (Nivel 3)
  roleBudgetsRollup?: DeliverableRoleBudget[]; // Rollup de horas por rol (Nivel 2)
  estimatedDurationWeeks?: number;
  /** Área dueña del servicio (Producto Digital, Creativo, Growth). */
  area?: string;
  /** Modalidad sugerida al agregarlo a una cotización; el comercial puede cambiarla. */
  serviceType?: 'fixed_project' | 'fee_monthly' | null;
  /** Unidad por la que se cotiza (ej. 'PDP', 'post'): habilita el campo «Cantidad» en Alcance. */
  unitLabel?: string | null;
  createdByUserId?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Contrato de interoperabilidad con Google Sheets de Finanzas.
 * Finanzas / Sheets gobierna fórmulas salariales, overhead y márgenes;
 * ECO consolida el rollup de horas por rol presupuestadas y registra el valor cotizado.
 */
export interface CommercialCalculatorContract {
  quoteId: string;
  roleBudgets: QuoteRoleBudget[];
  totalHours: number;
  currency?: 'COP' | 'USD';
  estimatedTotalValue?: number | null;
  status: 'pending_sheets_formula' | 'calculated';
  notes?: string;
}

/**
 * DECISIÓN 2 — Estados del ciclo de vida del negocio comercial/operativa
 */
export type OpportunityStatus =
  | 'discovery'        // Discovery / Briefing inicial
  | 'quoting'          // En Cotización / Estimación técnica con plantillas
  | 'internal_review'  // Revisión interna entre Líder y Dirección
  | 'quoted'           // Cotizado: negocios creados en HubSpot (1 por servicio). La etapa comercial la lleva HubSpot (§35)
  | 'proposal_sent'    // Propuesta presentada al cliente
  | 'negotiation'      // Ajustes de alcance o versiones alternativas
  | 'won'              // Ganada: todas o selección de cotizaciones aprobadas
  | 'partial_won'      // Ganada parcialmente (unas aprobadas, otras rechazadas)
  | 'lost'             // Perdida con motivo documentado
  | 'archived';        // Archivada / descartada

export type OpportunityType =
  | 'new_client'       // Cliente nuevo (prospecto)
  | 'upsell'           // Ampliación de alcance a cliente activo
  | 'cross_sell'       // Nuevo servicio a cliente activo
  | 'renewal';         // Renovación de fee o contrato recurrente

/**
 * Estados individuales por cada Cotización (Quote)
 */
export type QuoteProposalStatus =
  | 'draft'            // Borrador en construcción
  | 'internal_review'  // En revisión interna de viabilidad
  | 'sent'             // Presentada al cliente
  | 'approved'         // Aprobada por el cliente (candidata a Proyecto)
  | 'rejected'         // Rechazada por el cliente (conservada en histórico)
  | 'archived';        // Archivada

/**
 * Bolsa presupuestada de horas por rol dentro de un entregable cotizado
 */
export interface QuoteRoleBudget {
  id: string;
  quoteDeliverableId: string;
  roleId: string;                 // FK -> Role del catálogo estándar
  roleName: string;
  quotedHours: number;            // Horas cotizadas para este rol
}

/**
 * Tarea técnica estimada en preventa (el embrión de la futura TaskItem)
 */
export interface QuoteBacklogItem {
  id: string;
  quoteDeliverableId: string;
  title: string;
  description?: string;
  roleId: string;                 // FK -> Role presupuestado
  roleName: string;
  estimatedHours: number;
  order: number;
  dependencies?: string[];
  /** Actividad por unidad: horas = unitHours × quantity. El título lleva la cantidad («× 5 posts»). */
  unit?: string;
  unitHours?: number;
  quantity?: number;
  baseTitle?: string;
  // DECISIÓN 5: Por defecto null/vacío al convertir. Solo si hubo acuerdo explícito:
  suggestedUserId?: string | null;
  suggestedUserName?: string | null;
}

/**
 * Entregable cotizado dentro de una cotización
 */
export interface QuoteDeliverable {
  id: string;
  quoteId: string;
  name: string;                   // ej. 'Landing Page', 'Pauta Digital'
  /** Nombre original del catálogo (servicios por unidad: el nombre cambia con la cantidad). */
  baseName?: string;
  description?: string;
  order: number;
  roleBudgets: QuoteRoleBudget[];
  backlogItems: QuoteBacklogItem[];
  totalHoursRollup?: number;      // Suma calculada de roleBudgets / backlogItems
}

/**
 * Snapshot inmutable congelado al momento exacto de la aprobación comercial
 */
export interface QuoteProposalSnapshot {
  quoteId: string;
  opportunityId: string;
  projectId?: string;
  frozenData: {
    versionLabel: string;
    deliverables: QuoteDeliverable[];
    totalHours: number;
    totalValueCOP?: number;
    currency?: 'COP' | 'USD';
    rolesSummary: {
      roleId: string;
      roleName: string;
      totalHours: number;
    }[];
  };
  approvedAt: string;
  approvedByUserId: string;
}

/**
 * Modalidad comercial por servicio en Cotización
 */
export type ServiceCommercialModality = 'fixed_project' | 'fee_monthly';

/**
 * Etapas comerciales de un negocio en HubSpot (Fuente de verdad comercial)
 */
/** Moneda en que se factura un servicio (informativa: el precio oficial es en COP · §35). */
export type BillingCurrency = 'COP' | 'MXN' | 'USD';

export type HubSpotDealStage =
  | 'Cita programada'
  | 'Reunión presentación UHURA y captura de necesidad'
  | 'Elaboración de propuesta y cotización'      // ECO crea aquí los negocios (1 por servicio)
  | 'Presentación de propuesta y envío a cliente' // Comercial la mueve al enviar la propuesta
  | 'Ajustes cotización o propuesta'
  | 'Contrato o acuerdo enviado para firma'
  | 'Cierre ganado'
  | 'Cierre perdido'
  | 'Información enviada para facturación';

/**
 * Tipo general de la propuesta calculado automáticamente por ECO
 */
export type ProposalCommercialType = 'fixed_project' | 'fee_monthly' | 'mixed';

/**
 * Estructura comercial por servicio definida en Cotización
 * Relación 1:1: 1 servicio en ECO = 1 negocio en HubSpot = 1 proyecto en ECO si se gana
 */
export interface ServiceCommercialItem {
  serviceId: string;
  serviceName: string;
  modality: ServiceCommercialModality;
  weeksRef: number;               // Semanas definidas en el alcance como referencia
  totalValue?: number;            // Proyecto único: valor total del servicio
  monthlyValue?: number;          // Fee mensual: valor mensual
  monthsDuration?: number;        // Fee mensual: vigencia en meses
  approved?: boolean;             // Confirmación de aprobación (Cierre ganado o Información enviada para facturación)
  deliverableIds?: string[];      // IDs de entregables que componen este servicio

  // Moneda de facturación (§35). totalValue / monthlyValue son SIEMPRE el precio oficial en COP.
  billingCurrency?: BillingCurrency;      // Moneda en que se factura (default COP)
  billingValue?: number;                  // Valor en esa moneda, misma unidad que el valor COP (total o mensual)
  quoteExchangeRate?: number;             // COP por 1 unidad de la moneda, con la que se cotizó
  quoteExchangeRateFixedAt?: string;      // Cuándo quedó fija la tasa (al guardar la versión)

  // HubSpot Integration (1 servicio = 1 deal en HubSpot)
  hubspotDealId?: string | null;      // ID único simulado del negocio en HubSpot
  hubspotDealName?: string;           // Nombre del negocio: [Servicio] — [Cliente]
  hubspotDealStage?: HubSpotDealStage; // Etapa actual en HubSpot
  hubspotLastSyncedAt?: string;       // Timestamp de última sincronización
  hubspotSyncedValue?: number;        // Valor económico sincronizado
  hubspotSyncedCurrency?: string;     // Moneda sincronizada
  hubspotSyncStatus?: 'idle' | 'syncing' | 'synced' | 'error'; // Estado en tiempo real del two-way sync
  hubspotSyncError?: string;          // Mensaje de error para retry
}

/**
 * Registro de trazabilidad y auditoría para sincronización bidireccional ECO <-> HubSpot
 */
export interface HubSpotSyncAuditEntry {
  id: string;
  serviceId: string;
  serviceName: string;
  dealId?: string | null;
  previousStage: HubSpotDealStage | string;
  newStage: HubSpotDealStage;
  userId: string;
  userName: string;
  timestamp: string;
  origin: 'ECO' | 'HubSpot';
  syncStatus: 'success' | 'pending' | 'error';
  errorMessage?: string;
  syncedFields: {
    dealName?: string;
    companyName?: string;
    contactName?: string;
    commercialOwner?: string;
    value?: number;
    currency?: 'COP' | 'USD';
    stage: HubSpotDealStage;
  };
}

/**
 * Cotización (Quote Proposal)
 * Cada negocio puede tener 1..N cotizaciones simultáneas (Decisión 2)
 */
/**
 * Recurso externo / subcontratado (ej. backend, arquitectura de servidores).
 * NO es un rol de Uhura: no entra al catálogo de roles, a la capacidad del equipo,
 * a Mi Día ni a la matriz de horas por rol. Suma al costo del proyecto.
 */
export interface ExternalResourceItem {
  id: string;
  description: string;                 // Ej. 'Arquitectura de servidores'
  providerName?: string;               // Proveedor o freelance
  costModel: 'fixed' | 'hourly';       // Valor fijo u horas × tarifa del proveedor
  hours?: number;                      // Solo 'hourly'
  hourlyRate?: number;                 // Solo 'hourly'
  totalCost: number;                   // Costo total en la moneda de la cotización
  serviceId?: string | null;           // Servicio al que pertenece (conversión 1:1)
  /** Ronda 2: recurso externo (proveedor/freelance) o licencia (ej. Claude, plugin, hosting). */
  kind?: 'external' | 'license';
  /** Pago único o mensual; si es mensual, totalCost = costo mensual × meses. */
  recurrence?: 'one_time' | 'monthly';
  monthlyCost?: number;
  months?: number;
}

export interface QuoteCommercialVersion {
  version: number;
  savedAt: string;
  savedBy?: string;
  total: number;
  currency: 'COP' | 'USD';
  /** true si se enviaron los valores a los negocios de HubSpot ya creados. */
  syncedToHubspot?: boolean;
}

export interface QuoteProposal {
  id: string;
  opportunityId: string;
  versionLabel: string;           // ej. 'V1 - Alcance Base', 'V2 - Full Scope', 'Opción A'
  order: number;
  templateId?: string | null;     // Referencia a ProductBacklogTemplate si derivó de una plantilla
  status: QuoteProposalStatus;    // 'draft' | 'internal_review' | 'sent' | 'approved' | 'rejected' | 'archived'
  deliverables: QuoteDeliverable[];
  totalHoursRollup: number;       // Sumatoria total de horas cotizadas
  totalQuotedValue?: number;      // Valor total cotizado (en la moneda especificada en currency)
  totalQuotedValueCOP?: number;   // Compatibilidad legacy si la moneda es COP
  currency?: 'COP' | 'USD';
  externalFinanceSheetUrl?: string; // Enlace al Sheet de Finanzas donde se calculó externamente
  commercialProposalUrl?: string;   // Enlace o PDF de la propuesta comercial enviada
  estimatedWeeks?: number;          // Duración estimada en semanas por el Líder (solo proyectos únicos)
  commercialNotes?: string;         // Supuestos y condiciones comerciales breves
  commercialStructure?: ServiceCommercialItem[]; // Estructura comercial por servicio (modalidad, valores, vigencia)
  commercialProposalType?: ProposalCommercialType; // 'fixed_project' | 'fee_monthly' | 'mixed'
  commercialTotalOneOff?: number;   // Total acumulado proyectos únicos
  commercialTotalMonthlyFee?: number; // Total acumulado fee mensual
  commercialEstimatedContractValue?: number; // Valor estimado del contrato
  financialConfig?: QuoteFinancialConfig; // Deprecado: conservado para compatibilidad
  financialSummary?: QuoteFinancialSummary; // Deprecado: conservado para compatibilidad
  approvalNotes?: string;
  approvedAt?: string;
  approvedByUserId?: string;
  rejectionReason?: string;
  rejectedAt?: string;
  snapshotAtWon?: QuoteProposalSnapshot | null;
  convertedToProjectId?: string | null; // Idempotencia: evita reconversiones duplicadas
  createdAt: string;
  updatedAt: string;
  externalResources?: ExternalResourceItem[];   // Costos subcontratados (fuera de capacidad y roles)
  /** Versiones guardadas de la cotización comercial (ronda 2): v1 al guardar, v2… al guardar cambios tras el feedback del cliente. */
  commercialVersions?: QuoteCommercialVersion[];
  /** Margen operativo de la calculadora oficial (%, 30 Nov 2026; nombre del 4 Dic). El margen esperado se evalúa después en Dirección y Finanzas. */
  marginPercent?: number;
  /** Margen por debajo del 25 %: necesita aprobación de Dirección antes de marcar el negocio como ganado. */
  /**
   * Aprobación de Dirección: por margen operativo < 25 % y/o porque Comercial la pidió con el check
   * «Requiere aprobación de Dirección» (5 Dic 2026). `reasons` dice por qué; `note` es el motivo de Comercial.
   */
  marginApproval?: { status: 'pending' | 'approved'; requestedAt: string; requestedBy?: string; approvedAt?: string; approvedBy?: string; reasons?: ('margen' | 'comercial')[]; note?: string } | null;
}

/**
 * Referencias a la estructura estándar de 4 carpetas en Google Drive
 */
export interface DriveFolderReferences {
  driveFolderId?: string;          // ID de carpeta en Google Drive para backend/API
  rootFolderUrl?: string;          // Carpeta raíz: PROSPECTOS/[CLIENTE] o CLIENTES/[CLIENTE]
  briefFolderUrl?: string;         // 00. BRIEF
  proposalsFolderUrl?: string;     // 01. PROPUESTAS COMERCIALES
  adminDocsFolderUrl?: string;     // 02. DOCUMENTOS ADMINISTRATIVOS
  inputsFolderUrl?: string;        // 03. INSUMOS
  standardSubfolderIds?: {         // IDs de Google Drive por convención
    briefFolderId?: string;
    proposalsFolderId?: string;
    adminDocsFolderId?: string;
    inputsFolderId?: string;
  };
}

/**
 * Checklist administrativo ligero para Vivian (facturación en Alegra)
 */
export interface AdministrativeChecklist {
  rutStatus: 'pending' | 'received';
  idCardStatus: 'pending' | 'received';
  billingEmail?: string;
  alegraCreated: boolean;
  alegraContactId?: string;
  alegraContactUrl?: string;
  responsibleName?: string;        // ej. 'Vivian'
  notes?: string;
}

/**
 * Condiciones para iniciar el proyecto (gates configurables por cotización/proyecto)
 * No hardcodea anticipo como obligatorio universal
 */
export interface StartConditionsConfig {
  contractSignedRequired: boolean;      // Obligatorio por defecto (SOW o Contrato)
  contractSignedCompleted: boolean;
  downPaymentRequired: 'not_applicable' | 'required'; // 'not_applicable' en fees; 'required' en web/producto
  downPaymentPercentage?: number;       // ej. 50
  downPaymentReceived: boolean;
  fiscalDocsRequiredBeforeBilling: boolean; // Obligatorio antes de facturar, no frena inicio
  fiscalDocsCompleted: boolean;
  onboardingCompleted: boolean;
}

/**
 * Datos del SOW (Statement of Work) generado desde el alcance aprobado
 * No expone horas internas por rol al cliente exterior
 */
export interface SowDocumentData {
  title: string;
  clientName: string;
  serviceName: string;
  objective: string;
  deliverablesScope: string;
  scheduleNotes: string;
  exclusions: string;
  commercialValueFormatted: string;
  paymentTerms: string;
  // Metadatos Formales Uhura SOW (Battsaver / Choucair)
  clientNit?: string;
  orderNumber?: string;               // OC (ej. OC196)
  archetype?: 'ecommerce_shopify' | 'web_wordpress' | 'custom_app';
  supervisorClient?: string;         // 'Juan Camilo Palacio López'
  supervisorClientRole?: string;     // 'Marketing y Comunicaciones'
  supervisorProvider?: string;       // 'Catalina Tejada (Directora Comercial)'
  clientRepresentative?: string;     // 'María Clara Choucair Cárdenas'
  clientRepresentativeId?: string;   // 'C.C. No. 43.089.700'
  clientRepresentativeRole?: string; // 'Representante Legal / Gerente General'
  sowSignerId?: string;              // 'C.C. No. 80.419.145'
  providerCompany?: string;          // 'UHURA S.A.S.'
  providerNit?: string;              // '901.093.070-2'
  status: 'draft' | 'ready_for_review' | 'sent_for_signature' | 'signed';
  googleDocUrl?: string;
  signedDocUrl?: string;
  lastUpdatedAt?: string;
  // Representación Legal y Firma Contractual (Álvaro Gómez / Adobe Acrobat Sign)
  sowSigner?: string;               // 'Álvaro Antonio Gómez Machuca' o 'Ana María Giraldo'
  sowSignerRole?: string;           // 'Representante Legal / Gerente General · UHURA S.A.S.'
  signatureProvider?: string;       // 'Adobe Acrobat Sign'
  signatureReferenceUrl?: string;   // Link o referencia del documento en Adobe Acrobat Sign
  signedAt?: string;
}

export type FormalizationGateStatus =
  | 'aprobado'
  | 'pendiente_formalizacion'
  | 'listo_onboarding'
  | 'activo';

/**
 * Negocio de New Business (Comercial & Operativa)
 */
/**
 * Negocio creado o movido directo en HubSpot que ECO no conocía (§35.13). ECO no lo ignora: lo muestra en
 * New Business con su etapa de HubSpot hasta que Comercial lo complete (alcance y cotización) o lo una a
 * un negocio de ECO. Cada cambio de etapa en HubSpot se refleja aquí.
 */
export interface HubSpotOrphanDeal {
  dealId: string;
  dealName: string;
  companyName: string;
  ownerName?: string;
  amount?: number;
  stage: HubSpotDealStage;
  receivedAt: string;
  history: { stage: HubSpotDealStage; at: string }[];
  /** Servicio de la cotización al que quedó unido (al crear los negocios no se crea otro en HubSpot). */
  linkedServiceId?: string;
  /**
   * De dónde salió (16 Dic 2026, §37.15). 'webhook': llegó solo desde HubSpot (§35.13). 'nuevo_negocio':
   * Comercial lo eligió en «Nuevo negocio» porque ya existía en HubSpot. Sin valor = 'webhook'.
   */
  source?: 'webhook' | 'nuevo_negocio';
}

export interface NewBusinessOpportunity {
  id: string;
  /**
   * Ajuste de alcance pedido por Comercial tras presentar (17 Nov 2026): vuelve el alcance a
   * «en elaboración» y les llega a los líderes del alcance en Mi Día. Se limpia al marcarlo listo.
   */
  scopeChangeRequest?: { requestedAt: string; requestedByName: string; note: string } | null;
  /** Huella del alcance cuando se marcó listo (servicios + horas). Si cambia después, hay que volver a marcarlo listo. */
  scopeReadySignature?: string;
  /** Servicios que había al marcar listo (para decirle a Comercial qué cambió). */
  scopeReadyServices?: { id: string; name: string }[];
  scopeReadyHours?: number;
  /** Aviso a Comercial: el alcance cambió después de cotizar. Se limpia al guardar la cotización de nuevo. */
  scopeUpdateNotice?: { at: string; byName: string; added: string[]; removed: string[]; hoursBefore?: number; hoursAfter?: number } | null;
  title: string;                  // Título comercial del negocio
  type: OpportunityType;          // 'new_client' | 'upsell' | 'cross_sell' | 'renewal'
  projectType?: ProjectType;      // 'fixed_project' (proyecto único) | 'fee_monthly' (fee mensual) | 'internal_non_billable'
  
  // Resolución de cliente: si es prospecto nuevo clientId es null hasta ganar
  clientId?: string | null;       // FK -> ClientProfile si es cliente existente
  prospectAccountName?: string;   // Nombre comercial si clientId es null
  contactName?: string;
  contactEmail?: string;
  contactRole?: string;           // Cargo del contacto (manual sin HubSpot o desde HubSpot)
  contactPhone?: string;

  leadUserId: string;             // Responsable principal de preventa / comercial en Uhura (compatibilidad)
  leadUserName?: string;
  leadUserIds?: string[];         // Líderes responsables del scoping (uno o varios con igual responsabilidad)
  commercialOwner?: string;       // Owner comercial que asigna y lidera la negociación
  handoffHours?: number;          // SLA de handoff comercial -> líder (default 36h, editable)
  handoffDeadline?: string;       // Deadline ISO calculado a partir de handoffHours

  // Hooks de integración externa (desacoplados - Portabilidad Base)
  hubspotDealId?: string | null;      // Hook externo con CRM HubSpot (Source of Truth Comercial)
  hubspotDealUrl?: string | null;     // URL directa al deal en HubSpot
  hubspotCompanyId?: string | null;   // Referencia a Empresa en HubSpot
  hubspotContactId?: string | null;   // Referencia a Contacto en HubSpot
  hubspotBriefNoteId?: string | null; // Referencia a la Nota de Brief / Reunión en HubSpot
  hubspotBriefNoteSnippet?: string;   // Fragmento de la nota de brief seleccionada
  hubspotDealStage?: string | null;   // Etapa del Deal en HubSpot (ej. 'closedwon', 'proposal_sent')
  isHubspotConnected?: boolean;       // True si el negocio está sincronizada activamente con la API real de HubSpot

  // Discovery, Brief y Drive
  discoveryNotes?: string;
  briefSummary?: string;
  briefUrl?: string;                  // Link al brief en Google Drive
  briefFileId?: string;               // ID de archivo en Google Drive (convención 00. BRIEF)
  targetKickoffDate?: string;

  // Repositorio en Google Drive (estándar 4 carpetas: 00-03)
  driveFolderId?: string;             // ID de carpeta en Google Drive para backend
  driveFolderUrl?: string;            // URL de la carpeta raíz
  driveStandardFolders?: DriveFolderReferences;

  // Selección fiscal explícita de facturación (1..N razones sociales)
  selectedTaxEntityId?: string | null; // Entidad fiscal seleccionada durante New Business / formalización (FK -> ClientTaxEntity)

  // Checklist de Vivian / Alegra
  administrativeChecklist?: AdministrativeChecklist;

  // Condiciones configurables para iniciar
  startConditions?: StartConditionsConfig;

  // SOW generado para formalización contractual
  sowData?: SowDocumentData;

  // Compuerta de maduración formal
  formalizationStatus?: FormalizationGateStatus;

  status: OpportunityStatus;      // 'discovery' | 'quoting' | ... | 'won' | 'lost'
  lossReason?: string;            // Documentación de causa si pasa a 'lost'
  /** Ganado porque HubSpot lo movió a «Cierre ganado» (webhook): la celebración queda pendiente para Comercial (5 Dic 2026). */
  wonViaHubspotAt?: string;
  /** Usuarios que ya vieron la celebración de este negocio ganado. */
  wonCelebrationSeenBy?: string[];
  /** Negocio que llegó desde HubSpot sin pasar por ECO (5 Dic 2026, §35.13). */
  hubspotOrphanDeal?: HubSpotOrphanDeal;
  lossNotes?: string;

  // DECISIÓN 2: Múltiples cotizaciones simultáneas
  quotes: QuoteProposal[];

  // DECISIÓN 4: Registro de preventa interno bajo Client: UHURA Group, Project: New Business
  preventaTimeLogTaskId?: string; // Tarea interna para imputación de horas de preventa

  // Idempotencia de conversión a Proyecto
  convertedProjectId?: string | null;
  convertedAt?: string | null;

  createdAt: string;
  updatedAt: string;
}

/**
 * Parámetros para la conversión transaccional de Negocio a Proyecto
 */
export interface OpportunityProjectConversionPayload {
  opportunityId: string;
  approvedQuoteIds: string[];     // IDs de las cotizaciones aprobadas a consolidar
  targetProjectName: string;
  projectType: ProjectType;       // 'fixed_project' | 'fee_monthly'
  serviceBase: string;
  startDate: string;
  endDate?: string;
  initialFormalizationStatus?: FormalizationGateStatus;
  startConditionsConfig?: StartConditionsConfig;
  // Resolución de cliente:
  clientId?: string;              // Existente o generado
  newClientName?: string;         // Si era prospecto
  // DECISIÓN 3: NIT NO es bloqueante para la creación operativa
  taxEntityNit?: string | null;   // Opcional, completable posteriormente por Administración
}

