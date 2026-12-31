import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  OrbitView,
  TaskItem,
  UserItem,
  TimeLog,
  ActiveTimerState,
  TaskDeliverable,
  TaskStatus,
  TaskPriority,
  ClientProfile,
  ClientProjectHistoryItem,
  ProjectType,
  TaskRework,
  ProjectReworkRound,
  ProductBacklogTemplate,
  QuoteProposal,
  TaskActivityLogEntry,
  NewBusinessOpportunity,
  HubSpotDealStage,
  TeamAbsenceEvent,
  isInternalProject
} from '../components/taskflow/types';
import { serviceDraftFromTemplate, type ScopeServiceDraft } from '../components/taskflow/newbusiness/BacklogScoper';
import { SOWModal } from '../components/taskflow/newbusiness/SOWModal';
import { isEligibleScopingLeader, suggestActivityOwners } from '../components/taskflow/newbusiness/teamCandidates';
import { planDayBlocks } from '../components/taskflow/schedule/dayBlocks';
import { myDayTasks, nextUpNotice } from '../components/taskflow/schedule/nextUp';
import { buildLoadContext, makeKeyOf, withUpcomingUtilization } from '../components/taskflow/schedule/teamLoadAdvisor';
import { statusFromStages } from '../components/taskflow/newbusiness/hubspotStatus';
import { commercialStructureSignature, getCommercialOwnerName, getOperationalQuote, withOperationalQuote } from '../components/taskflow/newbusiness/quoteRules';
import { INITIAL_PRODUCT_BACKLOG_TEMPLATES } from '../components/taskflow/templates/templateData';
import { TemplateLibraryView } from '../components/taskflow/templates/TemplateLibraryView';
import {
  initialTasks,
  initialActivities,
  initialUsers,
  initialTimeLogs,
  initialAbsenceEvents,
  orbitOperationalAlerts,
  orbitTopClients,
  orbitTrafficLightProjects,
  orbitTeamCapacity,
  clientProjectHierarchy,
  orbitClientsData
} from '../components/taskflow/mockData';
import { TaskflowSidebar } from '../components/taskflow/TaskflowSidebar';
import { TaskflowHeader } from '../components/taskflow/TaskflowHeader';
import { DashboardView } from '../components/taskflow/DashboardView';
import { MyTasksView } from '../components/taskflow/MyTasksView';
import { UsersView } from '../components/taskflow/UsersView';
import { BoardView } from '../components/taskflow/BoardView';
import { ClientsView } from '../components/taskflow/ClientsView';
import { ProjectsView, ProjectSummaryItem } from '../components/taskflow/ProjectsView';
import type { ProjectDeliverable } from '../components/taskflow/types';
import { NewProjectModal, NewProjectPayload } from '../components/taskflow/NewProjectModal';
import { InviteUserModal } from '../components/taskflow/InviteUserModal';
import { NewTaskModal } from '../components/taskflow/NewTaskModal';
import { ManualTimeLogModal } from '../components/taskflow/ManualTimeLogModal';
import { BandejaDelDiaWidget } from '../components/taskflow/BandejaDelDiaWidget';
import { TaskDetailModal, type TaskPlacementPatch } from '../components/taskflow/TaskDetailModal';
import { isClientRound, isQuotedRound, nextClientRound } from '../components/taskflow/tasks/rework';
import { approvedFirstTime, wasDoneOn } from '../components/taskflow/tasks/taskWin';
import { playDoneSound } from '../components/taskflow/notificationSound';
import { claimDayCelebration } from '../components/taskflow/time/dayStreak';
import { ErrorBoundary } from '../components/ui/ErrorBoundary';
import { CapacityView } from '../components/taskflow/CapacityView';
import { MiDiaView } from '../components/taskflow/MiDiaView';
import { LaColoniaView } from '../components/taskflow/colonia/LaColoniaView';
import { TeamHumanProfileModal } from '../components/taskflow/copilot/TeamHumanProfileModal';
import { FloatingBeaverWidget } from '../components/taskflow/FloatingBeaverWidget';
import { isOpenProject } from '../components/taskflow/time/manualLogSearch';
import { INITIAL_MEETINGS, NOT_CONNECTED } from '../components/taskflow/meetings/mockMeetings';
import { ConnectCalendarDialog, MeetingProjectDialog } from '../components/taskflow/meetings/CalendarDialogs';
import { asksProject, choosesProject, correctProject, knownMeetings, meetingLabel, meetingLoggedHours, meetingMoment, meetingsByDay, meetingsOfDay, suggestProject, withMeetingTime, withProject, type MeetingMark } from '../components/taskflow/meetings/calendarMeetings';
import { useMeetingBell } from '../components/taskflow/meetings/useMeetingBell';
import { MeetingFormModal } from '../components/taskflow/meetings/MeetingFormModal';
import { autoPrepareMonth, monthDeliverableName, runsByMonth } from '../components/taskflow/schedule/monthPlan';
import { monthStartDate, taskCycleKey } from '../components/taskflow/schedule/feeCycles';
import { MeetingModal } from '../components/taskflow/meetings/MeetingModal';
import { buildMeetingLog, canSeeMeeting, hasMeetingLog, isOneOnOne, meetingDeliverableName, meetingTasks, durationLabel, myMeetingsOn, nextMeetingDate, lastMeetingDate, moveMeetingLogs, stopFrom, timeLabel, type TeamMeeting } from '../components/taskflow/meetings/teamMeetings';
import { DayCloseModal } from '../components/taskflow/time/DayCloseModal';
import { hoursByDay, computeStreak, isDayClosed, markDayClosed, reopenDay, isOwnLog, logIsoDate, toIsoLocal, DAY_CLOSED_EVENT, streakLabel } from '../components/taskflow/time/dayStreak';
import { makePersonMatcher, isTaskOwner, getTaskRelation, isScheduledForDay, makeTaskProjectResolver, withProjectCalendar, taskReviewers, isCoveredNow } from '../components/taskflow/auth/taskVisibility';
import { TimerSummaryModal, TimerSummaryData } from '../components/taskflow/TimerSummaryModal';
import { StopTimerRegisterModal } from '../components/taskflow/time/StopTimerRegisterModal';
import { AssistedTimerRecoveryModal } from '../components/taskflow/time/AssistedTimerRecoveryModal';
import { ConflictTimerModal } from '../components/taskflow/time/ConflictTimerModal';
import {
  ABNORMAL_TIMER_THRESHOLD_SECONDS,
  createTimeTrackingEvent,
  isWeekendWorkDate
} from '../components/taskflow/time/timeTrackingEngine';
import { MobileBottomNav } from '../components/taskflow/MobileBottomNav';
import { MobileTimerMiniPlayer } from '../components/taskflow/MobileTimerMiniPlayer';
import { NewBusinessView, type MarginApprovalEvent } from '../components/taskflow/newbusiness/NewBusinessView';
import { DireccionFinanzasView } from '../components/taskflow/DireccionFinanzasView';
import { INITIAL_NEW_BUSINESS_OPPORTUNITIES } from '../components/taskflow/newbusiness/mockOpportunities';
import { canAccessModule, viewToModule, can, canManageProject, canViewProject, canViewTask } from '../components/taskflow/auth/permissions';
import { HardwareView } from '../components/taskflow/assets/HardwareView';
import { LicensesView } from '../components/taskflow/assets/LicensesView';
import type { HardwareAsset, OperationalAlert, SoftwareLicense, TaskComment } from '../components/taskflow/types';
import { EcoNotice } from '../components/taskflow/EcoNotice';
import { loadAlerts, loadShown, markRead, nextPopup, saveAlerts, saveShown } from '../components/taskflow/alertPopup';
import type { TaskMove } from '../components/taskflow/CapacityView';
import { dayOrderKey, type DayOrder, type DayOrders } from '../components/taskflow/schedule/dayOrder';
import { isUnassigned, reassign, withoutOwners } from '../components/taskflow/schedule/moveTask';
import { pendingHours } from '../components/taskflow/schedule/dayBlocks';
import { commentAlert, commentRecipients, commentSnippet, newlyWritten, unreadThreads, type UnreadComment } from '../components/taskflow/tasks/taskComments';
import { ASK_AFTER_SECONDS, canAskFocus, shouldConfirmTimer } from '../components/taskflow/time/focusPrompt';
import { AccessDeniedCard } from '../components/taskflow/auth/AccessDeniedCard';
import { DevQaRoleSimulator } from '../components/taskflow/auth/DevQaRoleSimulator';
import { TaskMoveModal } from '../components/taskflow/projects/TaskMoveModal';
import { normalizeProjectType } from '../components/taskflow/types';
import { applyShift, applyShiftToTasks, planTaskMove, type ScheduleShift } from '../components/taskflow/schedule/scheduleShift';
import { toBusinessDay, businessDaysInRange, PLANNABLE_DAILY_HOURS } from '../components/taskflow/schedule/scheduleEngine';
import { isEcoAppMode } from '../pwa/appMode';
import {
  Sparkles,
  Clock,
  ShieldCheck,
  Plus,
  Type,
  Building2,
  Briefcase,
  BrainCircuit,
  BookOpen,
  Layers,
  Copy,
  ArrowRight,
  FileSpreadsheet
} from 'lucide-react';
import { isTaskFinished, predecessorsOf, tasksUnlockedBy } from '../components/taskflow/tasks/taskDependencies';
import { taskDeleteBlock } from '../components/taskflow/deletePermissions';
import { userRoleLabel } from '../components/taskflow/userRoleLabel';
import { closeAdjustment, getTaskStatusLabel, normalizeTaskStatus, startAdjustment, teamLoggedHours, withTaskHours } from '../components/taskflow/tasks/taskEngine';
import { isColombianHoliday } from '../components/taskflow/health/projectHealthEngine';
import { callName, formatDayMonth, formatMillions, formatNearDate, formatWorkedTime } from '../utils/formatters';
import { GuidedTour } from '../components/taskflow/onboarding/GuidedTour';
import { WelcomeFlow } from '../components/taskflow/onboarding/WelcomeFlow';
import { missingSteps, trainingCounts } from '../components/taskflow/onboarding/firstSteps';
import { TrainingView } from '../components/taskflow/training/TrainingView';
import type { TeamTraining } from '../components/taskflow/training/TrainingTeam';
import { INITIAL_TRAINING_ENROLLMENTS, INITIAL_TRAINING_PROGRESS, INITIAL_TRAINING_TOPICS } from '../components/taskflow/training/trainingData';
import { addedVideos, formatLength, hasFinishedRequired, nextVideo, requiredTopics, rolesOf, suggestedVideo, topicsChangeEffects, topicsFor, trainingStatus, unseenRequired, type TrainingTopic, type VideoProgress } from '../components/taskflow/training/trainingRules';
import {
  needsWelcome,
  saveWelcomeProfile,
  withWelcomeProfile,
  type WelcomeAnswers
} from '../components/taskflow/onboarding/welcome';
import {
  buildModuleGuide,
  buildTourSteps,
  hasSeenModuleGuide,
  inductionProgress,
  isModuleGuideView,
  markModuleGuideSeen,
  tourSkippedKey,
  WELCOME_GUIDE_KEY,
  type ModuleGuideView
} from '../components/taskflow/onboarding/tourSteps';
const PRIORITY_LABEL_ES: Record<string, string> = { low: 'Baja', medium: 'Media', high: 'Alta', urgent: 'Urgente', critical: 'Urgente' };

// Datos de prueba limpios (19 Nov 2026): un proyecto único en curso y un fee mensual que vence el
// 30 Nov (para ejercitar la renovación y el arranque de diciembre). Tareas en mockData.initialTasks.
const INITIAL_PROJECTS_LIST: ProjectSummaryItem[] = [
  {
    id: 'prj-battsaver-1',
    code: 'BATT-SHO-01',
    name: 'Tienda Online BattSaver',
    clientId: 'cli-rockandride',
    clientName: 'Rock and Ride S.A.S.',
    taxEntityId: null,
    brand: 'BattSaver',
    leadName: 'Paola (Lead PM)',
    leadAvatarBg: 'bg-[#501f92]',
    leadRole: 'Lead Project Manager',
    responsibleNames: ['Paola Monsalve'],
    accountManagerId: 'u-3',
    accountManagerName: 'Ejecutiva de Relación con clientes',
    commercialOwnerName: 'Catalina Tejada',
    clientApproverName: 'Andrés Mejía',
    clientApproverBackupName: 'Valentina Ríos',
    projectType: 'fixed_project',
    serviceBase: 'Ecommerce / Shopify',
    budgetedHours: 100,
    soldHours: 100,
    nonBillableRoleBudgets: [{ id: 'nb-batt', roleId: 'Directora Comercial', roleName: 'Directora Comercial', quotedHours: 6 }],
    isKickedOff: true,
    startDate: '2026-11-03',
    endDate: '2026-12-18',
    baselineStartDate: '2026-11-03',
    baselineEndDate: '2026-12-18',
    forecastEndDate: '2026-12-18',
    scheduleConfig: {
      clientKickoffWaitDays: 3,
      includedReworkRounds: 1,
      reworkRoundDays: 5
    },
    reworkRounds: [{ id: 'rwk-bs-4-2', projectId: 'prj-battsaver-1', roundNumber: 1, cause: 'client_adjustment', requestedAt: '2026-11-20', estimatedHours: 2, note: 'Pide el menú con las categorías a la vista.', createdByUserId: 'u-pao', createdByName: 'Paola Monsalve' }],
    // Presentaciones al cliente (cronograma acordado en el kickoff): checkpoint de wireframes,
    // aprobación del prototipo y de la tienda en staging. Entrega final: 18 Dic.
    phaseSteps: [
      { id: 'del-batt-1', name: 'Arquitectura de la tienda aprobada', productionDays: 4, qaDays: 0, rounds: [] },
      { id: 'del-batt-2', name: 'Diseño de la tienda aprobado', productionDays: 4, qaDays: 0, rounds: [
        { label: 'Wireframes', kind: 'checkpoint', reviewDays: 1, adjustDays: 0, workDays: 0, qaDays: 0 },
        { label: 'Prototipo', kind: 'approval', reviewDays: 3, adjustDays: 2, workDays: 5, qaDays: 1 }
      ] },
      { id: 'del-batt-3', name: 'Tienda funcionando en Shopify', productionDays: 6, qaDays: 1, rounds: [
        { label: 'Tienda en staging', kind: 'approval', reviewDays: 2, adjustDays: 1, workDays: 0, qaDays: 0 }
      ] },
      { id: 'del-batt-4', name: 'Tienda publicada', productionDays: 2, qaDays: 0, rounds: [] }
    ],
    dependencies: [
      {
        id: 'dep-batt-1',
        projectId: 'prj-battsaver-1',
        deliverableId: 'del-batt-2',
        title: 'Manual de marca y fotos de producto',
        type: 'client_input',
        ownerType: 'client',
        followUpOwnerUserId: 'u-3',
        followUpOwnerName: 'Ejecutiva de Relación con clientes',
        requestedAt: '2026-11-03',
        expectedDate: '2026-11-06',
        completedAt: '2026-11-05',
        receivedAt: '2026-11-05',
        status: 'received',
        blocking: true
      },
      {
        id: 'dep-batt-2',
        projectId: 'prj-battsaver-1',
        deliverableId: 'del-batt-3',
        title: 'Credenciales de Shopify y Wompi',
        type: 'access',
        ownerType: 'client',
        followUpOwnerUserId: 'u-3',
        followUpOwnerName: 'Ejecutiva de Relación con clientes',
        requestedAt: '2026-11-03',
        expectedDate: '2026-11-27',
        status: 'pending',
        blocking: true
      }
    ],
    status: 'Activo',
    healthStatus: 'verde',
    healthNote: 'Arquitectura aprobada; diseño y montaje en curso',
    deliverables: [
      {
        id: 'del-batt-1',
        projectId: 'prj-battsaver-1',
        name: 'Arquitectura de la tienda aprobada',
        description: 'Kickoff, mapa del sitio y flujo de compra, aprobados por el cliente',
        order: 1,
        status: 'completed',
        startDate: '2026-11-03',
        dueDate: '2026-11-06',
        roleBudgets: [
          { id: 'rb-b1a', roleId: 'Client Relationship Strategist', roleName: 'Client Relationship Strategist', quotedHours: 2 },
          { id: 'rb-b1b', roleId: 'Product Lead', roleName: 'Product Lead', quotedHours: 8 }
        ],
        totalQuotedHours: 10,
        progressPercentage: 100
      },
      {
        id: 'del-batt-2',
        projectId: 'prj-battsaver-1',
        name: 'Diseño de la tienda aprobado',
        description: 'Wireframes, UI kit, piezas y prototipo navegable, aprobados por el cliente',
        order: 2,
        status: 'in_progress',
        startDate: '2026-11-09',
        dueDate: '2026-12-04',
        roleBudgets: [
          { id: 'rb-b2a', roleId: 'Digital Designer', roleName: 'Digital Designer', quotedHours: 42 },
          { id: 'rb-b2b', roleId: 'Creative Designer', roleName: 'Creative Designer', quotedHours: 10 }
        ],
        totalQuotedHours: 52,
        progressPercentage: 70
      },
      {
        id: 'del-batt-3',
        projectId: 'prj-battsaver-1',
        name: 'Tienda funcionando en Shopify',
        description: 'Tema, checkout, pasarela de pagos y catálogo cargado, en staging',
        order: 3,
        status: 'in_progress',
        startDate: '2026-11-27',
        dueDate: '2026-12-16',
        roleBudgets: [
          { id: 'rb-b3a', roleId: 'Front-End Dev', roleName: 'Front-End Dev', quotedHours: 28 },
          { id: 'rb-b3b', roleId: 'Digital Content Specialist', roleName: 'Digital Content Specialist', quotedHours: 8 }
        ],
        totalQuotedHours: 36,
        progressPercentage: 0
      },
      {
        id: 'del-batt-4',
        projectId: 'prj-battsaver-1',
        name: 'Tienda publicada',
        description: 'QA de compra, salida a producción y capacitación al cliente',
        order: 4,
        status: 'pending',
        startDate: '2026-12-17',
        dueDate: '2026-12-18',
        roleBudgets: [
          { id: 'rb-b4', roleId: 'Product Lead', roleName: 'Product Lead', quotedHours: 10 },
          { id: 'rb-b4d', roleId: 'Digital Designer', roleName: 'Digital Designer', quotedHours: 3 },
          { id: 'rb-b4f', roleId: 'Front-End Dev', roleName: 'Front-End Dev', quotedHours: 2 }
        ],
        totalQuotedHours: 15,
        progressPercentage: 0
      }
    ]
  },
  {
    id: 'prj-yam-fee',
    code: 'YAM-FEE-01',
    name: 'Fee mensual Contenido y Social · Yamaha',
    clientId: 'cli-yamaha',
    clientName: 'INCOLMOTOS YAMAHA S.A.',
    taxEntityId: null,
    brand: 'Yamaha',
    leadName: 'Paola (Lead PM)',
    leadAvatarBg: 'bg-[#501f92]',
    leadRole: 'Lead Project Manager',
    responsibleNames: ['Paola Monsalve', 'Diego Cadavid'],
    accountManagerId: 'u-8',
    accountManagerName: 'Catalina Tejada',
    commercialOwnerName: 'Catalina Tejada',
    clientApproverName: 'Mauricio Saldarriaga',
    clientApproverBackupName: 'Paula Restrepo',
    projectType: 'fee_monthly',
    serviceBase: 'Fee Mensual · Contenido & Social',
    budgetedHours: 42,
    soldHours: 42,
    isKickedOff: true,
    startDate: '2026-09-01',
    endDate: '2027-02-28',
    // Contrato de 6 meses (sep 2026 – feb 2027): diciembre en curso, enero por preparar y aviso de renovación
    contractMonths: 6,
    contractStartDate: '2026-09-01',
    contractEndDate: '2027-02-28',
    preparedMonths: ['2026-12'],
    rolloverPolicy: 'carry_over',
    status: 'Activo',
    healthStatus: 'verde',
    healthNote: 'Diciembre en curso; el contrato vence el 28 Feb',
    // Entregables con nombre de resultado: uno recurrente cada mes, la campaña del mes y lo suelto
    deliverables: [
      { id: 'del-yam-parrilla', projectId: 'prj-yam-fee', name: 'Parrilla del mes publicada', description: 'Planeación, copys, piezas, publicación y reporte del mes', order: 1, status: 'in_progress', roleBudgets: [], totalQuotedHours: 26, progressPercentage: 70 },
      { id: 'del-yam-navidad', projectId: 'prj-yam-fee', name: 'Campaña de Navidad al aire', description: 'Copys, banners, landing y pauta de Navidad, al aire el 1 de diciembre', order: 2, status: 'in_progress', roleBudgets: [], totalQuotedHours: 16, progressPercentage: 30 },
      { id: 'del-yam-ajustes', projectId: 'prj-yam-fee', name: 'Ajustes y solicitudes del mes', description: 'Lo suelto que pide el cliente: cuenta en la bolsa sin mezclarse con los resultados', order: 3, status: 'in_progress', roleBudgets: [], totalQuotedHours: 2, progressPercentage: 100 }
    ],
    monthlyCycles: [
      { monthKey: '2026-09', monthLabel: 'Septiembre 2026', quotedHours: 42, executedHours: 40.5, status: 'closed', tasksGenerated: true },
      { monthKey: '2026-10', monthLabel: 'Octubre 2026', quotedHours: 42, executedHours: 43.5, status: 'closed', tasksGenerated: true },
      { monthKey: '2026-11', monthLabel: 'Noviembre 2026', quotedHours: 42, executedHours: 26.5, status: 'closed', tasksGenerated: true },
      { monthKey: '2026-12', monthLabel: 'Diciembre 2026', quotedHours: 42, executedHours: 26, status: 'active', tasksGenerated: true }
    ]
  },
  // Proyecto interno de ejemplo (28 Dic 2026, §45): donde Dirección y Administración crean lo suyo. No se cobra.
  {
    id: 'prj-uhu-1',
    code: 'UHU-ADM-01',
    name: 'Administración & Comités de Dirección',
    clientId: 'cli-uhura-internal',
    clientName: 'UHURA Group',
    taxEntityId: null,
    brand: 'UHURA Group',
    leadName: 'Ana María Giraldo',
    leadAvatarBg: 'bg-[#501f92]',
    leadRole: 'CEO',
    responsibleNames: ['Ana María Giraldo', 'Laura Viviana Salazar Perez'],
    accountManagerName: 'Laura Viviana Salazar Perez',
    projectType: 'fixed_project',
    nonBillable: true,
    serviceBase: 'Gestión interna',
    budgetedHours: 0,
    soldHours: 0,
    isKickedOff: true,
    startDate: '2026-01-04',
    endDate: '2027-12-31',
    status: 'Activo',
    healthStatus: 'verde',
    deliverables: [
      { id: 'del-uhu-gestion', projectId: 'prj-uhu-1', name: 'Gestión administrativa', order: 1, status: 'in_progress', roleBudgets: [], totalQuotedHours: 0, progressPercentage: 0 },
      { id: 'del-uhu-comites', projectId: 'prj-uhu-1', name: 'Comités de Dirección', order: 2, status: 'in_progress', roleBudgets: [], totalQuotedHours: 0, progressPercentage: 0 }
    ]
  },
  // Un solo proyecto interno para reuniones, innovación y capacitaciones (§38 y §56.7)
  {
    id: 'prj-uhu-5',
    code: 'UHU-RIT-01',
    name: 'Rituales del equipo',
    clientId: 'cli-uhura-internal',
    clientName: 'UHURA Group',
    taxEntityId: null,
    brand: 'UHURA Group',
    leadName: 'Paola Monsalve',
    leadAvatarBg: 'bg-[#501f92]',
    leadRole: 'Product Lead',
    responsibleNames: ['Paola Monsalve', 'Diego Cadavid', 'Camilo Vélez', 'Ana María Giraldo', 'Catalina Tejada'],
    accountManagerName: 'Laura Viviana Salazar Perez',
    // Va por meses, como en producción: cada mes se prepara (§56.6)
    projectType: 'fee_monthly',
    nonBillable: true,
    serviceBase: 'Gestión interna',
    budgetedHours: 0,
    soldHours: 0,
    isKickedOff: true,
    startDate: '2026-12-01',
    endDate: '2027-12-31',
    contractMonths: 13,
    contractStartDate: '2026-12-01',
    contractEndDate: '2027-12-31',
    rolloverPolicy: 'none',
    status: 'Activo',
    healthStatus: 'verde',
    deliverables: [
      { id: 'del-uhu-2026-12', projectId: 'prj-uhu-5', name: 'Diciembre 2026', order: 1, status: 'in_progress', roleBudgets: [], totalQuotedHours: 0, progressPercentage: 0 }
    ]
  }
];

// ── Persistencia del prototipo: cambios del flujo de las tareas ──────────
const TASK_PATCH_KEY = 'eco_task_patches_v2'; // v2 (27 Nov 2026): datos de ejemplo nuevos
const TASK_PATCH_FIELDS = ['status', 'completed', 'completedAt', 'deliverables', 'approvedBy', 'approvedAt', 'clientReview', 'reviewers', 'reviewersManual', 'reviewCover', 'requiresReview', 'priority', 'isBlocked', 'blockedReason', 'blockedAt', 'blockerInfo', 'messages', 'acceptanceCriteria'] as const;
const pickPatch = (t: TaskItem) => Object.fromEntries(TASK_PATCH_FIELDS.map((f) => [f, (t as unknown as Record<string, unknown>)[f]]));
function applyTaskPatches(seed: TaskItem[]): TaskItem[] {
  try {
    const raw = localStorage.getItem(TASK_PATCH_KEY);
    if (!raw) return seed;
    const patches = JSON.parse(raw) as Record<string, Partial<TaskItem>>;
    return seed.map((t) => (patches[t.id] ? { ...t, ...patches[t.id] } : t));
  } catch {
    return seed;
  }
}
function saveTaskPatches(seed: TaskItem[], tasks: TaskItem[]) {
  try {
    const seedById = new Map(seed.map((t) => [t.id, JSON.stringify(pickPatch(t))]));
    const out: Record<string, unknown> = {};
    tasks.forEach((t) => {
      if (t.adjustment) return; // el ajuste también cambia horas y entrega, que no se guardan: al recargar vuelve entero al ejemplo
      const cur = JSON.stringify(pickPatch(t));
      if (seedById.has(t.id) && seedById.get(t.id) !== cur) out[t.id] = pickPatch(t);
    });
    localStorage.setItem(TASK_PATCH_KEY, JSON.stringify(out));
  } catch { /* solo prototipo */ }
}

const UNREAD_KEY = 'eco_unread_comments_v1';
const loadUnread = (): UnreadComment[] => { try { return JSON.parse(localStorage.getItem(UNREAD_KEY) || '[]'); } catch { return []; } };
const saveUnread = (list: UnreadComment[]) => { try { localStorage.setItem(UNREAD_KEY, JSON.stringify(list)); } catch { /* solo prototipo */ } };

/** Un cronómetro por persona. El guardado antes de §66.4 no decía de quién era: queda para Paola, con quien abre el prototipo. */
const TIMERS_KEY = 'eco_active_timers_v2';
const OLD_TIMER_KEY = 'orbit_active_timer_v1';
type SavedTimer = ActiveTimerState & { savedAt?: number };
function loadTimers(): Record<string, ActiveTimerState> {
  try {
    const old = JSON.parse(localStorage.getItem(OLD_TIMER_KEY) || 'null') as SavedTimer | null;
    const saved: Record<string, SavedTimer> = JSON.parse(localStorage.getItem(TIMERS_KEY) || 'null') || (old ? { 'u-2': old } : {});
    return Object.fromEntries(Object.entries(saved).filter(([, t]) => t?.taskId).map(([id, { savedAt, ...t }]) => [
      id, { ...t, elapsedSeconds: (t.elapsedSeconds || 0) + (!t.isPaused && savedAt ? Math.max(0, Math.floor((Date.now() - savedAt) / 1000)) : 0) }
    ]));
  } catch { return {}; }
}
function saveTimers(timers: Record<string, ActiveTimerState>) {
  try {
    const savedAt = Date.now();
    localStorage.setItem(TIMERS_KEY, JSON.stringify(Object.fromEntries(Object.entries(timers).map(([id, t]) => [id, { ...t, savedAt }]))));
    localStorage.removeItem(OLD_TIMER_KEY);
  } catch { /* solo prototipo */ }
}

export const TaskFlowPrototype: React.FC = () => {
  const [ecoAppMode] = useState(isEcoAppMode);
  const [currentView, setCurrentView] = useState<OrbitView>('mi-dia');
  const [saasFont, setSaasFont] = useState<'jakarta' | 'inter' | 'montserrat'>('jakarta');
  // Solo del prototipo: lo que cambia del flujo de cada tarea (estado, entregas, revisores…) se guarda
  // en el navegador para que sobreviva a una recarga. En producción manda el backend.
  const [storedTasks, setTasks] = useState<TaskItem[]>(() => applyTaskPatches(initialTasks));
  useEffect(() => { saveTaskPatches(initialTasks, storedTasks); }, [storedTasks]);
  // Prototipo: lo que cada persona respondió en la «Bienvenida a ECO» se guarda en el navegador (§36.6).
  const [profiles, setUsers] = useState<UserItem[]>(() => initialUsers.map(withWelcomeProfile));
  const [timeLogs, setTimeLogs] = useState<TimeLog[]>(initialTimeLogs);
  // Reuniones del equipo (§56.7) y las del calendario de cada persona (§63): aparte de las tareas
  const [allMeetings, setMeetings] = useState<TeamMeeting[]>(INITIAL_MEETINGS);
  /** Quién conectó su calendario, y quién dijo «Ahora no». Prototipo: se recuerda en el navegador. */
  const [calendars, setCalendars] = useState<Record<string, 'on' | 'off' | 'later'>>(() => {
    try { return JSON.parse(localStorage.getItem('eco_calendars_v1') || '{}'); } catch { return {}; }
  });
  const setCalendar = (userId: string, value: 'on' | 'off' | 'later') => setCalendars((prev) => {
    const next = { ...prev, [userId]: value };
    try { localStorage.setItem('eco_calendars_v1', JSON.stringify(next)); } catch { /* sin espacio: solo dura esta sesión */ }
    return next;
  });
  const isCalendarOn = (userId: string) => (calendars[userId] ? calendars[userId] === 'on' : !NOT_CONNECTED.includes(userId));
  const meetings = useMemo(() => knownMeetings(allMeetings, isCalendarOn), [allMeetings, calendars]);
  const calendarToday = toIsoLocal(new Date());
  // ECO abierto de un día para otro: al cambiar la fecha se vuelve a pintar todo con el día nuevo (§58)
  const [, setDayOnScreen] = useState(calendarToday);
  useEffect(() => {
    const check = () => setDayOnScreen(toIsoLocal(new Date()));
    const t = setInterval(check, 60000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', check); };
  }, []);
  /** «Unirse» y «No asistí», por persona, reunión y día (§63.8). */
  const [meetingMarks, setMeetingMarks] = useState<Record<string, MeetingMark>>({});
  /** «Unirse» pausó el cronómetro de esta tarea. */
  const [pausedByMeeting, setPausedByMeeting] = useState<{ taskId: string; title: string; userId: string } | null>(null);
  const [missedNotice, setMissedNotice] = useState<{ key: string; title: string } | null>(null);
  /** Se cargó el tiempo de una reunión: el aviso dice dónde quedó (§63.2). */
  const [loadedNotice, setLoadedNotice] = useState<{ logId: string; time: string; projectName: string } | null>(null);
  /** Pulsó «Cargar» en una reunión sin proyecto: al elegirlo, se carga. */
  const [logAfterProject, setLogAfterProject] = useState(false);
  const markKey = (userId: string | undefined, meetingId: string, iso: string) => `${userId}|${meetingId}|${iso}`;
  const isMissed = (userId: string | undefined, meetingId: string, iso: string) => Boolean(meetingMarks[markKey(userId, meetingId, iso)]?.missed);
  const dayMeetings = useMemo(() => {
    const shift = (n: number) => new Date(Date.parse(`${calendarToday}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
    return meetingsByDay(meetings, isCalendarOn, calendarToday, shift(200), isMissed);
  }, [meetings, calendars, calendarToday, meetingMarks]);
  // Cada persona lleva el tiempo de sus reuniones: así todas las pantallas calculan igual su espacio (§63.3)
  const users = useMemo(() => withMeetingTime(profiles, dayMeetings, timeLogs, calendarToday, logIsoDate), [profiles, dayMeetings, timeLogs, calendarToday]);
  // Default session user: Paola Monsalve (Product Lead / Leader)
  const [currentUser, setCurrentUser] = useState<UserItem>(
    () => withWelcomeProfile(initialUsers.find((u) => u.id === 'u-2') || initialUsers[0])
  );
  const [clients, setClients] = useState<ClientProfile[]>(orbitClientsData);
  const [projectsList, setProjectsList] = useState<ProjectSummaryItem[]>(INITIAL_PROJECTS_LIST);
  // Cada tarea se planea con los festivos de su proyecto (§72.2)
  const tasks = useMemo(() => withProjectCalendar(storedTasks, projectsList), [storedTasks, projectsList]);
  // Tareas nacidas de New Business o de los ciclos del fee: toman el líder del proyecto como «Project Lead»
  // (y por tanto quien revisa por defecto, §33.4). QA 22 Nov 2026: llegaban sin líder y el modal inventaba uno.
  useEffect(() => {
    const byKey = new Map<string, ProjectSummaryItem>();
    projectsList.forEach((p) => { byKey.set(p.id, p); byKey.set(p.name, p); });
    if (!tasks.some((t) => !t.projectLead && (byKey.get(t.projectId || '') || byKey.get(t.projectName || ''))?.leadName)) return;
    setTasks((prev) => prev.map((t) => {
      if (t.projectLead) return t;
      const p = byKey.get(t.projectId || '') || byKey.get(t.projectName || '');
      if (!p?.leadName) return t;
      const initials = p.leadName.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
      return { ...t, projectLead: { name: p.leadName, initials, avatarBg: p.leadAvatarBg?.startsWith('bg-') ? p.leadAvatarBg : 'bg-[#501f92]', role: p.leadRole }, reviewers: t.reviewers && t.reviewers.length ? t.reviewers : p.defaultReviewer ? [p.defaultReviewer] : t.reviewers };
    }));
  }, [tasks, projectsList]);
  const [activities, setActivities] = useState(initialActivities);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [projectForMeetingId, setProjectForMeetingId] = useState<string | null>(null);
  /** Se está corrigiendo un proyecto mal elegido, no eligiéndolo por primera vez. */
  const [correctingMeeting, setCorrectingMeeting] = useState(false);
  /** El mes que se estaba viendo en el proyecto: de ahí salen los entregables que se ofrecen. */
  const [placeMonth, setPlaceMonth] = useState<string | undefined>();
  const [openMeetingId, setOpenMeetingId] = useState<string | null>(null);
  useEffect(() => { setMeetingTaskId(null); }, [openMeetingId]);
  const [meetingForm, setMeetingForm] = useState<{ projectId?: string; deliverableId?: string; title?: string; meetingId?: string; monthKey?: string } | null>(null);
  const [manualLogMeetingId, setManualLogMeetingId] = useState<string | undefined>();
  const [productTemplates, setProductTemplates] = useState<ProductBacklogTemplate[]>(INITIAL_PRODUCT_BACKLOG_TEMPLATES);
  // Costos de operación (datos de ejemplo; en producción vienen del backend)
  const [hardwareAssets, setHardwareAssets] = useState<HardwareAsset[]>([
    { id: 'hw-1', name: 'MacBook Pro diseño 01', type: 'Laptop', brand: 'Apple', model: 'MacBook Pro 14" M3', serialNumber: 'C02-UH-001', assignedUserId: 'u-7', location: 'Oficina Medellín', purchaseValue: 9800000, purchaseDate: '2025-02-10', usefulLifeMonths: 36, warrantyEndDate: '2026-02-10', isDirectCost: true, serviceTemplateIds: [], projectIds: [], status: 'active' },
    { id: 'hw-2', name: 'Cámara de producción', type: 'Cámara', brand: 'Sony', model: 'A7 IV', assignedUserId: null, location: 'Estudio', purchaseValue: 11500000, purchaseDate: '2025-06-01', usefulLifeMonths: 48, warrantyEndDate: '2027-06-01', isDirectCost: true, serviceTemplateIds: [], projectIds: [], status: 'active' }
  ]);
  const [softwareLicenses, setSoftwareLicenses] = useState<SoftwareLicense[]>([
    { id: 'lic-1', application: 'ADOBE', plan: 'Creative Cloud All Apps', quantity: 5, frequency: 'monthly', currency: 'COP', unitValue: 359000, area: 'Operativos', assignedUserIds: [], nextRenewalDate: '2026-11-15', projectIds: [], pendingVerification: false, status: 'active' },
    { id: 'lic-2', application: 'FIGMA', plan: 'Premium', quantity: 1, frequency: 'monthly', currency: 'USD', unitValue: 20, area: 'Operativos', assignedUserIds: [], projectIds: [], pendingVerification: false, status: 'active' },
    { id: 'lic-3', application: 'GOOGLE', plan: 'Workspace Business Standard', quantity: 23, frequency: 'monthly', currency: 'USD', unitValue: 16.8, area: 'Varios', assignedUserIds: [], projectIds: [], pendingVerification: false, status: 'active' },
    { id: 'lic-4', application: 'HUBSPOT', quantity: 5, frequency: 'quarterly', currency: 'USD', unitValue: 0.01, area: 'Comercial', assignedUserIds: [], projectIds: [], pendingVerification: true, verificationNote: 'Confirmar valor y plan vigente', status: 'active' },
    { id: 'lic-5', application: 'FREEPIK', plan: 'Freepik Premium Yearly', quantity: 1, frequency: 'annual', currency: 'COP', unitValue: 460000, area: 'Operativos', assignedUserIds: [], projectIds: [], pendingVerification: false, status: 'active' }
  ]);
  const [opportunities, setOpportunities] = useState<NewBusinessOpportunity[]>(INITIAL_NEW_BUSINESS_OPPORTUNITIES);
  // Estado de demostración del frontend; no agrega campos al contrato de datos.
  const [scopeUi, setScopeUi] = useState<Record<string, { saved: boolean; services: ScopeServiceDraft[] }>>(() =>
    // El negocio de ejemplo llega con el alcance y la cotización ya guardados
    Object.fromEntries(INITIAL_NEW_BUSINESS_OPPORTUNITIES.flatMap((o) => o.quotes).map((q) => [q.id, {
      saved: true,
      services: (q.commercialStructure || []).map((s) => ({ id: s.serviceId, name: s.serviceName, deliverableIds: s.deliverableIds || [], weeks: String(s.weeksRef), saved: true, modality: s.modality }))
    }])));
  const [savedQuotes, setSavedQuotes] = useState<Record<string, string>>(() =>
    Object.fromEntries(INITIAL_NEW_BUSINESS_OPPORTUNITIES.flatMap((o) => o.quotes).map((q) => [q.id, commercialStructureSignature(q.commercialStructure || [], q.externalFinanceSheetUrl || '')])));
  const [sowOpportunityId, setSowOpportunityId] = useState<string | null>(null);
  const [sowVersions, setSowVersions] = useState<Record<string, string>>({});
  const [absenceEvents, setAbsenceEvents] = useState<TeamAbsenceEvent[]>(initialAbsenceEvents);
  // New Business: ocupación real próxima (4 semanas) para sugerir al colaborador del rol con más espacio
  const usersWithLoad = useMemo(() => withUpcomingUtilization(users, tasks, absenceEvents, timeLogs), [users, tasks, absenceEvents, timeLogs]);

  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [isNewTaskModalOpen, setIsNewTaskModalOpen] = useState(false);
  const [newTaskPreselectedContext, setNewTaskPreselectedContext] = useState<{ projectId?: string; title?: string; startFrom?: string; monthKey?: string; deliverableName?: string; quickStart?: { title: string }; fromMeeting?: { id: string; title: string; personName?: string } } | null>(null);
  /** Aviso corto al crear una tarea: dónde quedó y, si es propia, «Iniciar» (§45). */
  const [createdTaskNotice, setCreatedTaskNotice] = useState<TaskItem | null>(null);
  /** La que se acaba de crear desde la reunión abierta. */
  const [meetingTaskId, setMeetingTaskId] = useState<string | null>(null);
  /** Lo último que entregó, hasta que arranque otra tarea: Mi Día presenta la siguiente (§47.1). */
  const [lastDelivered, setLastDelivered] = useState<{ taskId: string; userId?: string } | null>(null);
  /** Lo mismo, para el aviso «Sigue» fuera de Mi Día: se quita al cerrarlo (§50.6). */
  const [followUp, setFollowUp] = useState<{ taskId: string; userId?: string } | null>(null);
  /** Comentarios sin leer, por persona (§47.2). */
  const [unreadComments, setUnreadComments] = useState<UnreadComment[]>(loadUnread);
  useEffect(() => { saveUnread(unreadComments); }, [unreadComments]);
  /** Tarea abierta por la que ECO pregunta «¿Estás trabajando en esta tarea?» (§47.3). */
  const [focusAskTaskId, setFocusAskTaskId] = useState<string | null>(null);
  const focusAsked = useRef<Set<string>>(new Set());
  /** Segundos del cronómetro cuando confirmó por última vez que seguía ahí. */
  const [timerConfirmed, setTimerConfirmed] = useState<{ startTime: number; seconds: number } | null>(null);
  const [isNewProjectModalOpen, setIsNewProjectModalOpen] = useState(false);
  const [newProjectPreselectedClientId, setNewProjectPreselectedClientId] = useState<string | null>(null);
  const [selectedProjectIdForView, setSelectedProjectIdForView] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  /** Mi Día ya muestra el reloj en «Trabajando en esto»: no se repite arriba ni abajo (§50.5). */
  const [dayClockVisible, setDayClockVisible] = useState(false);
  // Lo que está sin leer sigue en la campana después de recargar (§67)
  const [activeAlerts, setActiveAlerts] = useState<OperationalAlert[]>(() => [
    ...unreadComments.flatMap((c) => { const t = tasks.find((x) => x.id === c.taskId); return t ? [commentAlert(c, t)] : []; }).reverse(),
    ...loadAlerts(),
    ...orbitOperationalAlerts
  ]);
  useEffect(() => { saveAlerts(activeAlerts); }, [activeAlerts]);

  // El cronómetro es de cada persona (§66.4): al cambiar de usuario en el Simulador, nadie ve ni guarda el tiempo de otro
  const [timers, setTimers] = useState<Record<string, ActiveTimerState>>(loadTimers);
  const activeTimer: ActiveTimerState | null = timers[currentUser.id] || null;
  const setActiveTimer = (next: ActiveTimerState | null | ((prev: ActiveTimerState | null) => ActiveTimerState | null)) =>
    setTimers((prev) => {
      const { [currentUser.id]: mine = null, ...others } = prev;
      const value = typeof next === 'function' ? next(mine) : next;
      return value === mine ? prev : value ? { ...others, [currentUser.id]: value } : others;
    });
  useEffect(() => { saveTimers(timers); }, [timers]);

  const [isManualLogModalOpen, setIsManualLogModalOpen] = useState(false);
  const [manualLogDefaultTaskId, setManualLogDefaultTaskId] = useState<string | undefined>(undefined);

  const [isTaskDetailModalOpen, setIsTaskDetailModalOpen] = useState(false);
  const [isMyProfileModalOpen, setIsMyProfileModalOpen] = useState(false);
  const [selectedTaskForDetail, setSelectedTaskForDetail] = useState<TaskItem | null>(null);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);

  const [newBusinessResetSignal, setNewBusinessResetSignal] = useState(0);
  // Abrir un negocio concreta desde Mi Día (p. ej. Comercial ve «Alcance actualizado» → va directo a Cotización)
  const [newBusinessFocus, setNewBusinessFocus] = useState<{ id: string; tab: 'resumen' | 'scoping' | 'cotizacion'; nonce: number } | null>(null);

  // Global view selection with automatic reset to section root (allows optional targetId)
  /** Video que se abre al entrar a Capacitación desde Mi Día (§62). */
  const [startVideoId, setStartVideoId] = useState<string | null>(null);
  /** «Ver mi semana» desde Mi Día abre «Mi Capacidad», también a Dirección, que por defecto entra a Organización (§46). */
  const [openMyWeek, setOpenMyWeek] = useState(false);
  /** «Ver su semana» desde la atención de Mi Día abre «Organización» (§50.3). */
  const [openTeam, setOpenTeam] = useState(false);
  const handleSelectView = (view: OrbitView, targetId?: string | null) => {
    setOpenMyWeek(view === 'capacidad' && currentView === 'mi-dia' && targetId === 'mi-semana');
    setOpenTeam(view === 'capacidad' && targetId === 'equipo');
    setStartVideoId(view === 'capacitacion' ? targetId || null : null);
    setCurrentView(view);
    // Reset specific sub-navigation states to return to the root screen unless a targetId is provided
    if (view === 'proyectos') {
      if (targetId !== undefined) {
        setSelectedProjectIdForView(targetId);
      } else {
        setSelectedProjectIdForView(null);
      }
    }
    if (view === 'clientes') {
      if (targetId !== undefined) {
        setSelectedClientId(targetId);
      } else {
        setSelectedClientId(null);
      }
    }
    if (view === 'new-business') {
      setNewBusinessResetSignal((prev) => prev + 1);
    }
  };

  // Modal para detener y registrar el timer (Revisión antes de registrar)
  const [isStopTimerModalOpen, setIsStopTimerModalOpen] = useState(false);
  const [stopTimerInitialSeconds, setStopTimerInitialSeconds] = useState(0);

  // Timer Summary Modal State (Confirmación posterior al registro)
  const [isTimerSummaryOpen, setIsTimerSummaryOpen] = useState(false);
  const [timerSummaryData, setTimerSummaryData] = useState<TimerSummaryData | null>(null);

  // Assisted Recovery Modal State (para timers anormalmente largos > 10h)
  const [isAssistedRecoveryOpen, setIsAssistedRecoveryOpen] = useState(false);

  // Conflict Timer Modal State (Solo un timer global; interacción explícita sin transferencias silenciosas)
  const [isConflictModalOpen, setIsConflictModalOpen] = useState(false);
  const [pendingTaskForTimer, setPendingTaskForTimer] = useState<TaskItem | null>(null);
  const [queuedTaskAfterStop, setQueuedTaskAfterStop] = useState<TaskItem | null>(null);
  const isCommittingTimerRef = useRef<boolean>(false);

  // Las ventanas del tiempo son de quien las abrió: al cambiar de persona se cierran
  useEffect(() => {
    setIsStopTimerModalOpen(false);
    setIsAssistedRecoveryOpen(false);
    setIsConflictModalOpen(false);
    setIsTimerSummaryOpen(false);
    setPendingTaskForTimer(null);
    setQueuedTaskAfterStop(null);
    setIsDayCloseOpen(false);
    setReturnToDayClose(false);
    setIsManualLogModalOpen(false);
    setManualLogMeetingId(undefined);
    setOpenMeetingId(null);
    setMeetingForm(null);
    setProjectForMeetingId(null);
    setCorrectingMeeting(false);
    setCalendarOpen(false);
  }, [currentUser.id]);

  // Live Timer Interval Effect (exact seconds, no rounding)
  const anyTimerRunning = Object.values(timers).some((t) => !t.isPaused);
  useEffect(() => {
    if (!anyTimerRunning) return;

    // Se suma el tiempo real transcurrido, no «1 por tic»: con la pestaña en segundo plano o el computador
    // suspendido el navegador frena los tics y el reloj se atrasaba (§41.9).
    let last = Date.now();
    const tick = () => {
      const delta = Math.floor((Date.now() - last) / 1000);
      if (delta < 1) return;
      last += delta * 1000;
      setTimers((prev) => Object.fromEntries(Object.entries(prev).map(([id, t]) => [id, t.isPaused ? t : { ...t, elapsedSeconds: t.elapsedSeconds + delta }])));
    };
    const interval = setInterval(tick, 1000);
    // Al volver a la pestaña se pone al día de una vez
    document.addEventListener('visibilitychange', tick);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [anyTimerRunning]);

  // Helper para inicializar un nuevo timer
  const isDelivered = (t?: TaskItem) => Boolean(t && (t.completed || t.status === 'Review' || t.status === 'Done'));
  const startTimerForTask = (task: TaskItem) => {
    const nowIso = new Date().toISOString();
    const todayDateString = toIsoLocal(new Date()); // hora local: en UTC, desde las 7 p. m. ya es el día siguiente
    const isWeekend = isWeekendWorkDate(todayDateString);
    setLastDelivered(null);
    setFollowUp(null);

    setActiveTimer({
      taskId: task.id,
      taskTitle: task.title,
      clientName: task.clientName || 'Cliente',
      projectName: task.projectName || task.board,
      categoryType: task.categoryType,
      startTime: Date.now(),
      startedAtISO: nowIso,
      elapsedSeconds: 0,
      isPaused: false,
      afterDelivery: isDelivered(tasks.find((t) => t.id === task.id)) || undefined,
      deliverableId: task.deliverableId,
      budgetedRoleId: task.budgetedRoleId || task.budgetedRole || 'Creative Designer',
      isOutsideRegularSchedule: isWeekend
    });
    // Ronda 3: empezar a medir tiempo es empezar la tarea. «Por hacer» pasa a «En proceso»
    // (las tareas en revisión, listas o bloqueadas no cambian de estado).
    const current = tasks.find((t) => t.id === task.id) || task;
    if (current.status === 'To Do') handleUpdateTaskStatus(task.id, 'In Progress');
  };

  // Start / Switch Live Timer (Global: One active timer at a time)
  // Regla estricta: NO transferir silenciosamente. Si hay un timer activo en otra tarea,
  // solicitar interacción explícita para detener y registrar el actual antes de iniciar el nuevo.
  const handleStartTimer = (task: TaskItem) => {
    // Ya es la del reloj: sigue donde iba, no vuelve a cero
    if (activeTimer?.taskId === task.id) {
      if (activeTimer.isPaused) handlePauseResumeTimer();
      return;
    }
    if (activeTimer && activeTimer.taskId !== task.id) {
      setPendingTaskForTimer(task);
      setIsConflictModalOpen(true);
      return;
    }

    startTimerForTask(task);
  };

  // Confirmación explícita para detener timer actual (abriendo Registrar tiempo) y arrancar en nueva tarea al confirmar
  const handleConfirmSwitchTimer = () => {
    if (!pendingTaskForTimer) {
      setIsConflictModalOpen(false);
      return;
    }

    const nextTask = pendingTaskForTimer;
    setIsConflictModalOpen(false);
    setPendingTaskForTimer(null);

    if (activeTimer) {
      setQueuedTaskAfterStop(nextTask);
      handleStopTimer();
      return;
    }

    startTimerForTask(nextTask);
  };

  const handleCancelSwitchTimer = () => {
    setIsConflictModalOpen(false);
    setPendingTaskForTimer(null);
    setQueuedTaskAfterStop(null);
  };

  // Pause / Resume (Mantenido para compatibilidad interna)
  const handlePauseResumeTimer = () => {
    // Ya la entregó: solo falta guardar el tiempo
    if (timerTaskDelivered && activeTimer?.isPaused) { handleStopTimer(); return; }
    setActiveTimer((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        isPaused: !prev.isPaused
      };
    });
  };

  // Commit Time Log helper (usado tanto por parada normal como por recuperación asistida)
  const commitTimerLog = (sessionSeconds: number, isAdjusted: boolean = false, originalDuration?: number) => {
    if (!activeTimer || isCommittingTimerRef.current) return;
    isCommittingTimerRef.current = true;
    setTimeout(() => {
      isCommittingTimerRef.current = false;
    }, 0);

    const targetTask = tasks.find((t) => t.id === activeTimer.taskId);
    if (!targetTask) {
      const nextQueued = queuedTaskAfterStop;
      setQueuedTaskAfterStop(null);
      if (nextQueued) {
        startTimerForTask(nextQueued);
      } else {
        setActiveTimer(null);
      }
      return;
    }

    const totalConsumedSeconds = (targetTask.consumedSeconds || 0) + sessionSeconds;
    const budgetedHours = targetTask.budgetedHours || 1;

    // 1. Actualizar consumo acumulado en tarea
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === activeTimer.taskId) {
          return {
            ...t,
            consumedSeconds: (t.consumedSeconds || 0) + sessionSeconds
          };
        }
        return t;
      })
    );

    // 2. Crear TimeLog con modelo canónico inmutable
    const stoppedAtIso = new Date().toISOString();
    const todayIsoDate = toIsoLocal(new Date());
    const isWeekend = isWeekendWorkDate(todayIsoDate);

    // Apoyo puntual: quien registra no está en la tarea (igual que en «Cargar horas», §43.2)
    const isAssignee = !currentUser || isTaskOwner(targetTask, currentUser, makePersonMatcher(currentUser, users));

    const newLog: TimeLog = {
      id: `log-${Date.now()}`,
      taskId: activeTimer.taskId,
      userId: currentUser?.id || targetTask.assignee?.id || 'u-pao',
      budgetedRoleId: activeTimer.budgetedRoleId || targetTask.budgetedRoleId || targetTask.budgetedRole || 'Creative Designer',
      durationSeconds: sessionSeconds,
      date: todayIsoDate,
      source: 'timer',
      startedAt: activeTimer.startedAtISO || new Date(activeTimer.startTime).toISOString(),
      stoppedAt: stoppedAtIso,
      description: isAdjusted ? 'Tiempo ajustado tras recuperación asistida de timer prolongado.' : undefined,
      isLiveTimer: true,
      isOutsideRegularSchedule: isWeekend,
      isEdited: isAdjusted,
      originalDurationSeconds: originalDuration,
      isAdHocSupport: !isAssignee,
      createdAt: stoppedAtIso,
      taskTitle: activeTimer.taskTitle,
      clientName: activeTimer.clientName,
      projectName: activeTimer.projectName,
      userName: currentUser?.name || targetTask.assignee?.name || 'Paola Monsalve',
      userInitials: currentUser?.initials || targetTask.assignee?.initials || 'PM',
      userAvatarBg: currentUser?.avatarBg || targetTask.assignee?.avatarBg || 'bg-[#501f92]',
      categoryType: activeTimer.categoryType
    };

    setTimeLogs((prev) => [newLog, ...prev]);
    reopenDayIfToday(newLog);
    // El registro queda también en la tarea: así se ve quién ejecutó (puede no ser el asignado)
    setTasks((prev) => prev.map((t) => (t.id === newLog.taskId ? { ...t, timeLogs: [...(t.timeLogs || []), newLog] } : t)));

    // Finalizar sesión y cerrar sin doble confirmación; si había cambio en cola, iniciar nueva tarea
    setIsStopTimerModalOpen(false);
    const nextQueued = queuedTaskAfterStop;
    setQueuedTaskAfterStop(null);
    if (nextQueued) {
      startTimerForTask(nextQueued);
    } else {
      setActiveTimer(null);
    }
  };

  // Stop Timer: Pausar timer y abrir modal de revisión previa al registro
  const handleStopTimer = () => {
    if (!activeTimer) return;

    // Regla de Timer Olvidado: Recuperación asistida si lleva más de 10 horas activo
    if (activeTimer.elapsedSeconds >= ABNORMAL_TIMER_THRESHOLD_SECONDS) {
      setIsAssistedRecoveryOpen(true);
      return;
    }

    // Pausar timer y abrir modal de revisión
    setActiveTimer((prev) => (prev ? { ...prev, isPaused: true } : null));
    setStopTimerInitialSeconds(activeTimer.elapsedSeconds);
    setIsStopTimerModalOpen(true);
  };

  // Seguir trabajando / Cancelar registro: cierra modal, cancela cambio en cola y reanuda el timer anterior
  const timerTaskDelivered = !activeTimer?.afterDelivery && tasks.some((t) => t.id === activeTimer?.taskId && (t.completed || t.status === 'Review' || t.status === 'Done') && isTaskOwner(t, currentUser, makePersonMatcher(currentUser, users)));
  // Entregada con el reloj andando (por ejemplo, desde otra pestaña o al volver a abrir ECO): se detiene solo
  useEffect(() => {
    if (timerTaskDelivered && activeTimer && !activeTimer.isPaused) setActiveTimer((prev) => (prev ? { ...prev, isPaused: true } : null));
  }, [timerTaskDelivered, activeTimer?.isPaused]);
  // Si se la devolvieron, la próxima entrega vuelve a detener el reloj (§61.3)
  const timerTaskOpenAgain = Boolean(activeTimer?.afterDelivery) && !isDelivered(tasks.find((t) => t.id === activeTimer?.taskId));
  useEffect(() => {
    if (timerTaskOpenAgain) setActiveTimer((prev) => (prev ? { ...prev, afterDelivery: undefined } : null));
  }, [timerTaskOpenAgain]);
  const handleResumeTimerFromModal = () => {
    setIsStopTimerModalOpen(false);
    setQueuedTaskAfterStop(null);
    // Ya la entregó: el reloj espera en pausa a que guarde el tiempo; no sigue contando (§44.3)
    setActiveTimer((prev) => (prev ? { ...prev, isPaused: timerTaskDelivered } : null));
  };

  // Descartar sesión: acción destructiva confirmada que limpia el timer sin registrar horas
  const handleDiscardTimerSession = () => {
    setIsStopTimerModalOpen(false);
    const nextQueued = queuedTaskAfterStop;
    setQueuedTaskAfterStop(null);
    if (nextQueued) {
      startTimerForTask(nextQueued);
    } else {
      setActiveTimer(null);
    }
  };

  // Aceptar: detiene definitivamente la sesión y guarda un único registro
  const handleConfirmTimerRegistration = (finalSeconds: number, isAdjusted: boolean) => {
    setIsStopTimerModalOpen(false);
    commitTimerLog(finalSeconds, isAdjusted, isAdjusted ? stopTimerInitialSeconds : undefined);
  };

  // Manejo de la decisión de recuperación asistida
  const handleConfirmAssistedRecovery = (action: 'keep' | 'adjust' | 'discard', adjustedSeconds?: number) => {
    setIsAssistedRecoveryOpen(false);
    if (!activeTimer) return;

    if (action === 'discard') {
      setActiveTimer(null);
      return;
    }

    if (action === 'keep') {
      commitTimerLog(activeTimer.elapsedSeconds);
      return;
    }

    if (action === 'adjust') {
      const finalSeconds = adjustedSeconds || Math.min(activeTimer.elapsedSeconds, 3 * 3600);
      commitTimerLog(finalSeconds, true, activeTimer.elapsedSeconds);
    }
  };

  // Update Budget Hours for a task (by Lead/Director)
  const handleUpdateTaskBudgetHours = (taskId: string, newHours: number, reserve?: number) => {
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, ...withTaskHours(t, newHours, reserve) } : t)));
    setSelectedTaskForDetail((prev) => (prev && prev.id === taskId ? { ...prev, ...withTaskHours(prev, newHours, reserve) } : prev));
  };

  // Add Deliverable directly to task
  const handleAddDeliverable = (
    taskId: string,
    del: Omit<TaskDeliverable, 'id' | 'taskId' | 'submittedAt'>
  ) => {
    const newDeliverable: TaskDeliverable = {
      ...del,
      id: `del-${Date.now()}`,
      taskId,
      submittedAt: 'Hoy, ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      submittedIso: new Date().toISOString()
    };

    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          return {
            ...t,
            status: 'Review',
            clientReview: undefined, // versión nueva: se aprueba y se envía otra vez (§70)
            ...(t.adjustment ? closeAdjustment() : {}),
            deliverables: [newDeliverable, ...(t.deliverables || [])]
          };
        }
        return t;
      })
    );

    // Ronda 2: aviso al líder y al revisor (producción: a líder, revisor y seguidores de la tarea).
    const deliveredTask = tasks.find((t) => t.id === taskId);
    const mentioned = users
      .filter((u) => u.name && (del.notes || '').includes(`@${u.name}`))
      .map((u) => u.name);
    // Solo si la tarea va a revisión, y solo a quien revisa, al líder y a los mencionados (27 Nov 2026).
    // Antes le llegaba a todo el mundo, también al terminar una tarea sin revisión.
    const reviewIds = deliveredTask
      ? Array.from(new Set(
          // Todos los que revisan: el revisor, los agregados en «Revisa» (y los del proyecto por defecto), los
          // etiquetados al entregar, el líder y los mencionados (28 Nov 2026; antes solo el primero y el líder)
          [
            ...taskReviewers({ ...deliveredTask, status: 'Review' }).map((r) => r?.name),
            ...(((del as { taggedReviewers?: string[] }).taggedReviewers) || []),
            del.taggedReviewer,
            // A quien no está y tiene reemplazo no le llega: le llega a quien la reemplaza (§33.4)
            isCoveredNow(deliveredTask, deliveredTask.projectLead?.name) ? undefined : deliveredTask.projectLead?.name,
            ...mentioned
          ]
            .map((n) => {
              // Acepta alias («Paola (Lead PM)») y nombres cortos
              const base = (n || '').replace(/\s*\(.*?\)\s*/g, '').trim().toLowerCase();
              if (!base) return undefined;
              return (users.find((u) => u.name.toLowerCase() === base) || users.find((u) => u.name.toLowerCase().startsWith(base)))?.id;
            })
            .filter((id): id is string => Boolean(id))
        ))
      : [];
    // Nadie recibe avisos de lo que hace él mismo (§41.6): si quien entrega es también quien revisa, no hay aviso
    const notifyIds = reviewIds.filter((id) => id !== currentUser?.id);
    if (deliveredTask && deliveredTask.requiresReview !== false && (notifyIds.length > 0 || reviewIds.length === 0)) {
      announced.current.add(`${taskId}|Review`);
      setActiveAlerts((prevAlerts) => [
        {
          recipientUserIds: notifyIds.length ? notifyIds : undefined,
          taskId: deliveredTask.id,
          id: `alt-rev-${Date.now()}`,
          type: 'REVISIÓN',
          title: `${callName(del.submittedBy || 'Un colaborador', users)} entregó «${deliveredTask.title}»`,
          client: deliveredTask.clientName || 'ECO',
          description: `Está lista para revisar.${mentioned.length ? ` Menciona a ${mentioned.join(', ')}.` : ''}`,
          impactLevel: 'medio',
          severity: 'info',
          read: false,
          timeAgo: 'Ahora',
          date: 'Hoy'
        },
        ...prevAlerts
      ]);
    }
  };

  /** Si ya había cerrado el día y carga más tiempo de hoy, «Cerrar mi día» vuelve a estar disponible (§43.4). */
  function reopenDayIfToday(log: TimeLog) {
    const today = toIsoLocal(new Date());
    if (logIsoDate(log) === today) reopenDay(currentUser?.id, today);
  }

  // Save Manual Log Fallback
  const handleSaveManualLog = (data: Omit<TimeLog, 'id'>) => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === data.taskId) {
          return {
            ...t,
            consumedSeconds: t.consumedSeconds + data.durationSeconds
          };
        }
        return t;
      })
    );

    const newLog: TimeLog = {
      ...data,
      id: `log-${Date.now()}`,
      userId: currentUser?.id || data.userId || 'u-pao',
      userName: currentUser?.name || data.userName || 'Paola Monsalve',
      date: data.date || toIsoLocal(new Date())
    };

    setTimeLogs((prev) => [newLog, ...prev]);
    reopenDayIfToday(newLog);
    // El registro queda también en la tarea: así se ve quién ejecutó (puede no ser el asignado)
    setTasks((prev) => prev.map((t) => (t.id === newLog.taskId ? { ...t, timeLogs: [...(t.timeLogs || []), newLog] } : t)));

    // If task detail modal is open for this task, synchronize its consumedSeconds in real time
    if (selectedTaskForDetail && selectedTaskForDetail.id === data.taskId) {
      setSelectedTaskForDetail((prev) =>
        prev ? { ...prev, consumedSeconds: prev.consumedSeconds + data.durationSeconds } : null
      );
    }
    return newLog.id;
  };

  // Open Manual Time Log Modal with predefined task
  const handleOpenManualLogWithTask = (taskId?: string) => {
    setManualLogMeetingId(undefined);
    setManualLogDefaultTaskId(taskId);
    setIsManualLogModalOpen(true);
  };

  // Update Task Status from Modal
  const handleUpdateTaskStatus = (taskId: string, newStatus: TaskStatus) => {
    const timestamp = new Date().toISOString();
    // Al entregar, terminar o aprobar con el cronómetro corriendo, se guarda ese tiempo (§44.3): si no,
    // seguiría contando sobre una tarea que ya salió de sus manos.
    if ((newStatus === 'Review' || newStatus === 'Done') && activeTimer?.taskId === taskId) handleStopTimer();
    const moved = tasks.find((t) => t.id === taskId);
    if ((newStatus === 'Review' || newStatus === 'Done') && moved && moved.status !== newStatus && isMyTask(moved)) {
      setLastDelivered({ taskId, userId: currentUser?.id });
      setFollowUp({ taskId, userId: currentUser?.id });
    }
    if (moved) announceStatus(moved, newStatus);
    if (newStatus === 'Done') {
      const before = tasks.find((t) => t.id === taskId);
      if (before && !isTaskFinished(before)) {
        const next = tasks.map((t) => (t.id === taskId ? { ...t, status: newStatus, completed: true } : t));
        notifyUnlocked([taskId], next);
      }
    }
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          const newEntry: TaskActivityLogEntry = {
            id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            type: 'status_change',
            actorName: currentUser?.name || 'ECO',
            actorInitials: currentUser?.initials || 'EC',
            actorAvatarBg: currentUser?.avatarBg?.startsWith('#') ? currentUser.avatarBg : '#501f92',
            timestamp,
            description: `Estado: ${getTaskStatusLabel(newStatus)}`,
            previousValue: t.status,
            newValue: newStatus
          };
          return {
            ...t,
            status: newStatus,
            completed: newStatus === 'Done',
            // Al volver a entregar, el ajuste quedó hecho (§48.4)
            ...((newStatus === 'Done' || newStatus === 'Review') && t.adjustment ? closeAdjustment() : {}),
            // Fecha de cierre real de la tarea
            completedAt: newStatus === 'Done' ? (t.status === 'Done' && t.completedAt ? t.completedAt : timestamp) : undefined,
            approvedBy: newStatus === 'Done' ? t.approvedBy : undefined,
            approvedAt: newStatus === 'Done' ? t.approvedAt : undefined,
            clientReview: newStatus === 'Done' ? t.clientReview : undefined,
            activityLog: [newEntry, ...(t.activityLog || [])]
          };
        }
        return t;
      })
    );
    if (selectedTaskForDetail && selectedTaskForDetail.id === taskId) {
      setSelectedTaskForDetail((prev) => {
        if (!prev) return null;
        const newEntry: TaskActivityLogEntry = {
          id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          type: 'status_change',
          actorName: currentUser?.name || 'ECO',
          actorInitials: currentUser?.initials || 'EC',
          actorAvatarBg: currentUser?.avatarBg?.startsWith('#') ? currentUser.avatarBg : '#501f92',
          timestamp,
          description: `Estado: ${getTaskStatusLabel(newStatus)}`,
          previousValue: prev.status,
          newValue: newStatus
        };
        return {
          ...prev,
          status: newStatus,
          completed: newStatus === 'Done',
          ...((newStatus === 'Done' || newStatus === 'Review') && prev.adjustment ? closeAdjustment() : {}),
          completedAt: newStatus === 'Done' ? (prev.status === 'Done' && prev.completedAt ? prev.completedAt : timestamp) : undefined,
          approvedBy: newStatus === 'Done' ? prev.approvedBy : undefined,
          approvedAt: newStatus === 'Done' ? prev.approvedAt : undefined,
          clientReview: newStatus === 'Done' ? prev.clientReview : undefined,
          activityLog: [newEntry, ...(prev.activityLog || [])]
        };
      });
    }
  };

  // Update Task Priority from Modal
  const handleUpdateTaskPriority = (taskId: string, newPriority: TaskPriority) => {
    const timestamp = new Date().toISOString();
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          const newEntry: TaskActivityLogEntry = {
            id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            type: 'priority_change',
            actorName: currentUser?.name || 'ECO',
            actorInitials: currentUser?.initials || 'EC',
            actorAvatarBg: currentUser?.avatarBg?.startsWith('#') ? currentUser.avatarBg : '#501f92',
            timestamp,
            description: `Prioridad: ${PRIORITY_LABEL_ES[String(newPriority).toLowerCase()] || newPriority}`,
            previousValue: t.priority,
            newValue: newPriority
          };
          return {
            ...t,
            priority: newPriority,
            activityLog: [newEntry, ...(t.activityLog || [])]
          };
        }
        return t;
      })
    );
    if (selectedTaskForDetail && selectedTaskForDetail.id === taskId) {
      setSelectedTaskForDetail((prev) => {
        if (!prev) return null;
        const newEntry: TaskActivityLogEntry = {
          id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          type: 'priority_change',
          actorName: currentUser?.name || 'ECO',
          actorInitials: currentUser?.initials || 'EC',
          actorAvatarBg: currentUser?.avatarBg?.startsWith('#') ? currentUser.avatarBg : '#501f92',
          timestamp,
          description: `Prioridad: ${PRIORITY_LABEL_ES[String(newPriority).toLowerCase()] || newPriority}`,
          previousValue: prev.priority,
          newValue: newPriority
        };
        return {
          ...prev,
          priority: newPriority,
          activityLog: [newEntry, ...(prev.activityLog || [])]
        };
      });
    }
  };

  // Add Comment to Task
  const handleAddComment = (taskId: string, commentText: string) => {
    const newComment = {
      id: `msg-${Date.now()}`,
      authorName: 'Paola (Lead PM)',
      authorInitials: 'PL',
      authorAvatarBg: 'bg-[#501f92]',
      timestamp: 'Hoy, ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' hs',
      content: commentText
    };

    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          return {
            ...t,
            messages: [...(t.messages || []), newComment]
          };
        }
        return t;
      })
    );

    if (selectedTaskForDetail && selectedTaskForDetail.id === taskId) {
      setSelectedTaskForDetail((prev) =>
        prev ? { ...prev, messages: [...(prev.messages || []), newComment] } : null
      );
    }
  };

  // Update All Comments for a Task (for edits, deletions, reactions)
  const handleUpdateTaskComments = (taskId: string, comments: any[]) => {
    const target = tasks.find((t) => t.id === taskId);
    const written = target && newlyWritten(target.messages, comments);
    if (target && written) notifyComment(target, written);
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          return {
            ...t,
            messages: comments
          };
        }
        return t;
      })
    );

    if (selectedTaskForDetail && selectedTaskForDetail.id === taskId) {
      setSelectedTaskForDetail((prev) =>
        prev ? { ...prev, messages: comments } : null
      );
    }
  };

  // Update Task Dates (Inicio y Vencimiento)
  // ── Una tarea se movió para más tarde (§52.6) ──
  /** Lo que arrastra esa tarea, para preguntarlo antes de mover nada más. */
  const [taskMovePrompt, setTaskMovePrompt] = useState<{ task: TaskItem; due: string; project: ProjectSummaryItem; shift: ScheduleShift } | null>(null);

  /** Se llama con la tarea como estaba ANTES; su fecha nueva ya quedó guardada. */
  const askWhatFollows = (before: TaskItem, startDate: string, dueDate: string) => {
    const project = projectsList.find((p) => p.id === before.projectId || p.name === before.projectName);
    if (!project) return;
    const today = toIsoLocal(new Date());
    const due = dueDate.slice(0, 10);
    const shift = planTaskMove({ project, tasks: tasks.filter((t) => t.projectId === project.id || t.projectName === project.name), todayIso: today, taskId: before.id, scheduledDate: startDate, dueDate: due });
    if (!shift) return;
    if (canManageProject(currentUser, project)) { setTaskMovePrompt({ task: before, due, project, shift }); return; }
    // Quien no edita el proyecto mueve lo suyo; lo que sigue lo decide quien lo lidera
    const n = shift.tasks.length;
    const effect = [n > 0 ? `${n === 1 ? 'otra tarea' : `otras ${n} tareas`}` : '', shift.deliveryTo > shift.deliveryFrom ? 'la entrega del proyecto' : ''].filter(Boolean).join(' y ');
    const leads = project.responsibleNames?.length ? project.responsibleNames : [project.leadName];
    leads.forEach((name) => name && notifyPlan(before, { name }, `«${before.title}» pasó para el ${formatDayMonth(due)}`, `${myFirstName} cambió la fecha. Revisa ${effect || 'los entregables'}: ya no ${n > 1 || (n > 0 && shift.deliveryTo > shift.deliveryFrom) ? 'alcanzan' : 'alcanza'} con las fechas de hoy.`));
  };

  const handleUpdateTaskDates = (taskId: string, startDate: string, dueDate: string, dueText?: string) => {
    const patch = (t: TaskItem): TaskItem => ({
      ...t,
      startDate,
      scheduledDate: startDate || t.scheduledDate,
      dueDate,
      dueText: dueText || t.dueText,
      plannedDay: undefined // con fechas nuevas, el día elegido en el calendario ya no aplica (§48)
    });
    setTasks((prev) => prev.map((t) => (t.id === taskId ? patch(t) : t)));
    setSelectedTaskForDetail((prev) => (prev && prev.id === taskId ? patch(prev) : prev));
    const before = tasks.find((t) => t.id === taskId);
    if (!before) return;
    // A quien la hace, no a quien la cambia. Cada fecha se guarda al elegirla: queda un solo aviso, con la última
    const due = (dueDate || '').slice(0, 10);
    if (due && (due !== (before.dueDate || '').slice(0, 10) || startDate !== before.startDate)) {
      const title = `${myFirstName} cambió las fechas de «${before.title}»`;
      const mates = peopleOf(before);
      setActiveAlerts((prev) => prev.filter((a) => a.read || a.taskId !== taskId || a.title !== title || !a.recipientUserIds?.some((id) => mates.includes(id))));
      mates.forEach((id) => notifyPlan(before, { id }, title, `Se entrega el ${formatDayMonth(due)}.`));
    }
    askWhatFollows(before, startDate, dueDate || '');
  };

  /** «Correr lo que sigue»: las que dependen, los entregables que siguen y la entrega. A cada persona le llega su aviso. */
  const handleMoveWhatFollows = () => {
    if (!taskMovePrompt) return;
    const { task, project, shift } = taskMovePrompt;
    const now = new Date();
    if (lastMove.current?.task.id === task.id) lastMove.current = { ...lastMove.current, others: [...tasks.filter((t) => shift.taskDates[t.id]), ...(lastMove.current.others || [])], project };
    setTasks((prev) => {
      const next = applyShiftToTasks(prev, shift);
      return next.map((t, i) => (t === prev[i] ? t : {
        ...t,
        planChange: planChangeNow('moved'),
        activityLog: [{
          id: `act-${now.getTime()}-${i}`,
          type: 'plan_day_change' as const,
          actorName: currentUser?.name || 'ECO',
          actorInitials: currentUser?.initials || 'EC',
          actorAvatarBg: currentUser?.avatarBg?.startsWith('#') ? currentUser.avatarBg : '#501f92',
          timestamp: now.toISOString(),
          description: `La entrega pasó al ${formatDayMonth(shift.taskDates[t.id].dueDate)} porque se movió «${task.title}»`
        }, ...(t.activityLog || [])]
      }));
    });
    tasks.filter((t) => shift.taskDates[t.id]).forEach((t) => {
      const to = shift.taskDates[t.id].dueDate;
      notifyPlan(t, t.assignee, `«${t.title}» ahora se entrega el ${formatDayMonth(to)}`, `Se corrió porque «${task.title}» se movió.`);
    });
    if (Object.keys(shift.patch).length) {
      setProjectsList((prev) => prev.map((p) => (p.id === project.id
        ? applyShift(p, shift, { cause: 'internal_execution_delay', note: `Se movió la tarea «${task.title}»`, taskId: task.id, byId: currentUser?.id, byName: currentUser?.name, nowIso: now.toISOString() })
        : p)));
    }
    setTaskMovePrompt(null);
  };

  // ── Mover en el calendario (§48) ──────────────────────────────────────────────────────────────────
  const planChangeNow = (kind: NonNullable<TaskItem['planChange']>['kind']): TaskItem['planChange'] => ({ kind, byId: currentUser?.id, byName: currentUser?.name || 'ECO', at: new Date().toISOString() });
  /** Aviso corto en la campana de una persona sobre una tarea suya. No se avisa a quien hace el cambio. */
  const notifyPlan = (task: TaskItem, person: { id?: string; name?: string } | null | undefined, title: string, description: string) => {
    const id = person?.id || users.find((u) => u.name.toLowerCase() === (person?.name || '').toLowerCase())?.id;
    if (!id || id === currentUser?.id) return;
    setActiveAlerts((prev) => [{
      id: `alt-plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, type: 'ASIGNACIÓN', title, client: task.clientName || 'ECO', description,
      impactLevel: 'medio', severity: 'info', read: false, timeAgo: 'Ahora', date: 'Hoy', recipientUserIds: [id], taskId: task.id
    }, ...prev]);
  };
  /** Todas las personas que hacen la tarea, por id. */
  const peopleOf = (t: TaskItem): string[] => {
    const keyOf = makeKeyOf(users);
    return Array.from(new Set([t.assignee, ...(t.collaborators || []), ...(t.assigneeIds || []).map((id) => ({ id }))].map(keyOf).filter((k) => users.some((u) => u.id === k))));
  };
  const myFirstName = currentUser ? callName(currentUser.name, users) : 'Alguien';
  /** Le quitaron la tarea sin pasársela a alguien en su lugar. */
  const notifyLeft = (task: TaskItem, name: string) =>
    notifyPlan(task, { name }, `Ya no estás en «${task.title}»`, `${myFirstName} cambió quién la hace. Ya no está en tu agenda.`);
  const notifyHandedOver = (task: TaskItem, from: string, to: string) =>
    notifyPlan(task, { name: from }, `«${task.title}» pasó a ${callName(to, users)}`, `${myFirstName} la reasignó. Ya no está en tu agenda.`);

  /** Pasar a otra persona o mover la entrega: quien edita el proyecto (§39.4) o es líder de quien la hace. */
  const canReassignTask = (t: TaskItem) => {
    if (canManageProject(currentUser, projectOfTask(t))) return true;
    const who = users.find((u) => u.id === t.assignee?.id || u.name === t.assignee?.name);
    return can(currentUser, 'edit', 'tareas') && Boolean(who && currentUser && (who.leaderId === currentUser.id || who.reportsTo === currentUser.id));
  };
  /** Cambiar de día: cada quien lo suyo, y quien puede reasignarla. */
  const canPlanTask = (t: TaskItem) => isMyTask(t) || canReassignTask(t);

  /** Lo que había antes del último movimiento, para «Deshacer». */
  const lastMove = useRef<{ task: TaskItem; alertsBefore: Set<string>; others?: TaskItem[]; project?: ProjectSummaryItem } | null>(null);
  /** El orden de cada día, elegido a mano (§48.9), y el que había antes del último movimiento. */
  const [dayOrders, setDayOrders] = useState<DayOrders>({});
  const ordersBefore = useRef<DayOrders | null>(null);
  const handleOrderDay = ({ userId, iso, order }: { userId: string; iso: string; order: DayOrder }) => {
    lastMove.current = null;
    ordersBefore.current = dayOrders;
    setDayOrders({ ...dayOrders, [dayOrderKey(userId, iso)]: order });
  };
  const handlePlanMove = ({ taskId, day, fromId, toId, due, dayHours, also, order }: TaskMove) => {
    const task = tasks.find((t) => t.id === taskId);
    const to = users.find((u) => u.id === toId);
    if (!task || !to) return;
    const from = users.find((u) => u.id === fromId) || null;
    const handed = fromId !== toId;
    const split = also && tasks.find((t) => t.id === also.taskId);
    lastMove.current = { task, alertsBefore: new Set(activeAlerts.map((a) => a.id)), others: split ? [split] : undefined };
    ordersBefore.current = dayOrders;
    if (order && day) setDayOrders({ ...dayOrders, [dayOrderKey(toId, day)]: order });
    const today = toIsoLocal(new Date());
    // Sin día: es de «Todo el mes» y se reparte sola (§48.7)
    const when = !day ? 'todo el mes' : day === today ? 'hoy' : formatNearDate(day, today);
    const next: TaskItem = {
      ...task,
      ...(handed ? reassign(from ? task : withoutOwners(task), from, to) : {}),
      ...(due ? { dueDate: due, dueText: `Deadline: ${due}` } : {}),
      plannedDay: day || undefined,
      plannedDayHours: dayHours,
      planChange: planChangeNow(handed ? 'assigned' : 'moved'),
      activityLog: [
        {
          id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: handed ? 'assignee_change' : 'plan_day_change',
          actorName: currentUser?.name || 'ECO',
          actorInitials: currentUser?.initials || 'EC',
          actorAvatarBg: currentUser?.avatarBg?.startsWith('#') ? currentUser.avatarBg : '#501f92',
          timestamp: new Date().toISOString(),
          description: `${handed ? `Reasignada: ${from?.name || (isUnassigned(task) ? 'Sin asignar' : task.assignee?.name)} → ${to.name}, para ${when}` : `Movida para ${when}`}${due ? '. También la entrega' : ''}`
        },
        ...(task.activityLog || [])
      ]
    };
    // La que se repartió para hacerle espacio también cambia: queda en su historial y se avisa
    const room = split && also ? {
      ...split,
      plannedDay: also.day,
      plannedDayHours: also.dayHours,
      planChange: planChangeNow('moved'),
      activityLog: [{ ...next.activityLog![0], id: `act-${Date.now()}-also`, type: 'plan_day_change' as const, description: `Repartida para hacerle espacio a «${task.title}»: ${formatWorkedTime(also.dayHours)} ${also.day === today ? 'hoy' : formatNearDate(also.day, today)} y el resto después` }, ...(split.activityLog || [])]
    } : undefined;
    setTasks((prev) => prev.map((t) => (t.id === taskId ? next : room && t.id === room.id ? room : t)));
    peopleOf(next).filter((id) => id !== to.id).forEach((id) => notifyPlan(task, { id }, handed ? `«${task.title}» ahora la haces con ${callName(to.name, users)}` : `${myFirstName} movió «${task.title}» para ${when}`, `${handed ? `${myFirstName} la reasignó y quedó para ${when}. ` : ''}${due ? 'La entrega también cambió a ese día.' : 'La entrega sigue igual.'}`));
    if (room) peopleOf(room).forEach((id) => notifyPlan(room, { id }, `${myFirstName} repartió «${room.title}»`, `Para hacerle espacio a «${task.title}». La entrega sigue igual.`));
    if (handed) {
      notifyAssignment(next, [to], when);
      if (from) notifyHandedOver(task, from.name, to.name);
    } else {
      notifyPlan(task, to, `${myFirstName} movió «${task.title}» para ${when}`, due ? 'La entrega también cambió a ese día.' : 'La entrega sigue igual.');
    }
    if (due) askWhatFollows(task, day, due);
  };
  const handleUndoMove = () => {
    if (ordersBefore.current) { setDayOrders(ordersBefore.current); ordersBefore.current = null; }
    const last = lastMove.current;
    if (!last) return;
    lastMove.current = null;
    // Solo lo que cambió al mover: si entre tanto registró tiempo o comentó, eso se queda
    const { assignee, collaborators, assigneeIds, assigneeAllocations, plannedDay, plannedDayHours, planChange, dueDate, dueText, activityLog } = last.task;
    setTasks((prev) => prev.map((t) => (t.id === last.task.id ? { ...t, assignee, collaborators, assigneeIds, assigneeAllocations, plannedDay, plannedDayHours, planChange, dueDate, dueText, activityLog } : t)));
    // Si también se corrió lo que seguía, vuelve a como estaba
    const others = new Map((last.others || []).map((t) => [t.id, t]));
    if (others.size) setTasks((prev) => prev.map((t) => {
      const was = others.get(t.id);
      return was ? { ...t, date: was.date, startDate: was.startDate, scheduledDate: was.scheduledDate, dueDate: was.dueDate, dueText: was.dueText, plannedDay: was.plannedDay, plannedDayHours: was.plannedDayHours, planChange: was.planChange, activityLog: was.activityLog } : t;
    }));
    if (last.project) {
      const was = last.project;
      setProjectsList((prev) => prev.map((p) => (p.id === was.id ? { ...p, phaseSteps: was.phaseSteps, phaseNotBefore: was.phaseNotBefore, deliverables: was.deliverables, baselineEndDate: was.baselineEndDate, endDate: was.endDate, forecastEndDate: was.forecastEndDate, scheduleHistory: was.scheduleHistory } : p)));
    }
    setActiveAlerts((prev) => prev.filter((a) => (a.taskId !== last.task.id && !others.has(a.taskId || '')) || last.alertsBefore.has(a.id)));
  };

  // Update Task Team (Project Lead, Assignee, Collaborators, Followers, BudgetedRole, etc.)
  const handleUpdateTaskTeam = (
    taskId: string,
    assignee: TaskItem['assignee'],
    collaborators: TaskItem['collaborators'],
    reviewer?: TaskItem['reviewer'],
    requestedBy?: string,
    budgetedRole?: string,
    requiresValidation?: boolean,
    projectLead?: TaskItem['projectLead'],
    followers?: TaskItem['followers'],
    assigneeAllocations?: TaskItem['assigneeAllocations']
  ) => {
    const timestamp = new Date().toISOString();
    const existingTask = tasks.find((item) => item.id === taskId);
    if (existingTask) {
      const prevNames = new Set(
        [existingTask.assignee?.name, ...(existingTask.collaborators || []).map((c) => c?.name)]
          .filter((n): n is string => Boolean(n && n !== '-'))
          .map((n) => n.toLowerCase())
      );
      const nextNames = [assignee?.name, ...(collaborators || []).map((c) => c?.name)].filter(
        (n): n is string => Boolean(n && n !== '-')
      );
      const addedNames = nextNames.filter((n) => !prevNames.has(n.toLowerCase()));
      if (addedNames.length > 0) {
        const added = [assignee, ...(collaborators || [])].filter(
          (p): p is NonNullable<typeof p> => Boolean(p && p.name && addedNames.some((n) => n.toLowerCase() === p.name.toLowerCase()))
        );
        notifyAssignment(existingTask, added);
      }
      const before = existingTask.assignee?.name;
      const left = [existingTask.assignee?.name, ...(existingTask.collaborators || []).map((c) => c?.name)]
        .filter((n): n is string => Boolean(n && n !== '-') && !nextNames.some((x) => x.toLowerCase() === n!.toLowerCase()));
      left.forEach((n) => (n === before && assignee?.name && assignee.name !== '-' ? notifyHandedOver(existingTask, n, assignee.name) : notifyLeft(existingTask, n)));
    }
    const idOf = (p?: { id?: string; name?: string } | null) => p?.id || users.find((u) => u.name.toLowerCase() === (p?.name || '').toLowerCase())?.id;
    /** Al cambiar de persona: sus ids, sin el día que había elegido la anterior y con quién se la pasó (§48.3). */
    const teamPatch = (t: TaskItem): Partial<TaskItem> => ({
      assigneeIds: t.assigneeIds?.length ? [assignee, ...(collaborators || [])].map(idOf).filter((id): id is string => Boolean(id)) : t.assigneeIds,
      ...(assignee && assignee.name !== t.assignee?.name ? { plannedDay: undefined, planChange: planChangeNow('assigned') } : {})
    });

    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          const newLogs: TaskActivityLogEntry[] = [...(t.activityLog || [])];
          if (assignee && assignee.name !== t.assignee?.name) {
            newLogs.unshift({
              id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
              type: 'assignee_change',
              actorName: currentUser?.name || 'ECO',
              actorInitials: currentUser?.initials || 'EC',
              actorAvatarBg: currentUser?.avatarBg?.startsWith('#') ? currentUser.avatarBg : '#501f92',
              timestamp,
              description: `Responsable reasignado: ${t.assignee?.name || 'Sin asignar'} → ${assignee.name}`,
              previousValue: t.assignee?.name,
              newValue: assignee.name
            });
          }
          if (reviewer && reviewer.name !== t.reviewer?.name) {
            newLogs.unshift({
              id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
              type: 'reviewer_change',
              actorName: currentUser?.name || 'ECO',
              actorInitials: currentUser?.initials || 'EC',
              actorAvatarBg: currentUser?.avatarBg?.startsWith('#') ? currentUser.avatarBg : '#501f92',
              timestamp,
              description: `Revisor asignado: ${reviewer.name}`,
              previousValue: t.reviewer?.name,
              newValue: reviewer.name
            });
          }
          return {
            ...t,
            assignee,
            collaborators,
            reviewer,
            requestedBy: requestedBy || t.requestedBy,
            budgetedRole: budgetedRole !== undefined ? budgetedRole : t.budgetedRole,
            requiresValidation: requiresValidation !== undefined ? requiresValidation : t.requiresValidation,
            projectLead: projectLead !== undefined ? projectLead : t.projectLead,
            followers: followers !== undefined ? followers : t.followers,
            assigneeAllocations: assigneeAllocations !== undefined ? assigneeAllocations : t.assigneeAllocations,
            ...teamPatch(t),
            activityLog: newLogs
          };
        }
        return t;
      })
    );
    if (selectedTaskForDetail && selectedTaskForDetail.id === taskId) {
      setSelectedTaskForDetail((prev) => {
        if (!prev) return null;
        const newLogs: TaskActivityLogEntry[] = [...(prev.activityLog || [])];
        if (assignee && assignee.name !== prev.assignee?.name) {
          newLogs.unshift({
            id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            type: 'assignee_change',
            actorName: currentUser?.name || 'ECO',
            actorInitials: currentUser?.initials || 'EC',
            actorAvatarBg: currentUser?.avatarBg?.startsWith('#') ? currentUser.avatarBg : '#501f92',
            timestamp,
            description: `Responsable reasignado: ${prev.assignee?.name || 'Sin asignar'} → ${assignee.name}`,
            previousValue: prev.assignee?.name,
            newValue: assignee.name
          });
        }
        return {
          ...prev,
          assignee,
          collaborators,
          reviewer,
          requestedBy: requestedBy || prev.requestedBy,
          budgetedRole: budgetedRole !== undefined ? budgetedRole : prev.budgetedRole,
          requiresValidation: requiresValidation !== undefined ? requiresValidation : prev.requiresValidation,
          projectLead: projectLead !== undefined ? projectLead : prev.projectLead,
          followers: followers !== undefined ? followers : prev.followers,
          assigneeAllocations: assigneeAllocations !== undefined ? assigneeAllocations : prev.assigneeAllocations,
          ...teamPatch(prev),
          activityLog: newLogs
        };
      });
    }
  };

  // Update Task Acceptance Criteria
  const handleUpdateTaskCriteria = (
    taskId: string,
    criteria: { id: string; text: string; completed: boolean }[]
  ) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              acceptanceCriteria: criteria
            }
          : t
      )
    );
    if (selectedTaskForDetail && selectedTaskForDetail.id === taskId) {
      setSelectedTaskForDetail((prev) =>
        prev
          ? {
              ...prev,
              acceptanceCriteria: criteria
            }
          : null
      );
    }
  };

  // Recalibrate Task Dates (Sincronización de cronograma sin penalizar al colaborador)
  const handleRecalibrateTaskDates = (
    taskId: string,
    daysToAdd: number,
    reason: string,
    responsibleParty: string
  ) => {
    const recalibrationAuditMessage = {
      id: `msg-${Date.now()}`,
      authorName: 'Paola (Lead PM)',
      authorInitials: 'PL',
      authorAvatarBg: 'bg-[#501f92]',
      timestamp: 'Hoy, ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' hs',
      content: `🗓️ Cronograma Recalibrado por Product Lead (+${daysToAdd} días). Causa: ${reason} (${responsibleParty}). La fecha límite se actualizó y este desfase NO penaliza el score ni la eficiencia del equipo.`
    };

    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          const currentDue = t.dueText || t.dueDate || '24 ago. 2026, 18:00';
          const newDueDate = `28 ago. 2026, 18:00 (+${daysToAdd}d recalibrados)`;

          return {
            ...t,
            dueText: newDueDate,
            dueDate: newDueDate,
            isRecalibrated: true,
            recalibrationDays: daysToAdd,
            recalibrationReason: reason,
            blockerInfo: t.blockerInfo
              ? {
                  ...t.blockerInfo,
                  isBlocked: false,
                  resolvedAt: 'Hoy, 22 Ago 2026'
                }
              : undefined,
            messages: [...(t.messages || []), recalibrationAuditMessage]
          };
        }
        return t;
      })
    );

    if (selectedTaskForDetail && selectedTaskForDetail.id === taskId) {
      setSelectedTaskForDetail((prev) => {
        if (!prev) return null;
        const newDueDate = `28 ago. 2026, 18:00 (+${daysToAdd}d recalibrados)`;
        return {
          ...prev,
          dueText: newDueDate,
          dueDate: newDueDate,
          isRecalibrated: true,
          recalibrationDays: daysToAdd,
          recalibrationReason: reason,
          blockerInfo: prev.blockerInfo
            ? {
                ...prev.blockerInfo,
                isBlocked: false,
                resolvedAt: 'Hoy, 22 Ago 2026'
              }
            : undefined,
          messages: [...(prev.messages || []), recalibrationAuditMessage]
        };
      });
    }
  };

  // Update Blocker Info
  const handleUpdateBlockerInfo = (taskId: string, blockerInfo: TaskItem['blockerInfo']) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, blockerInfo } : t))
    );
    if (selectedTaskForDetail && selectedTaskForDetail.id === taskId) {
      setSelectedTaskForDetail((prev) => (prev ? { ...prev, blockerInfo } : null));
    }
  };

  // Update Task Phase (Backlog Synchronization)
  const handleUpdateTaskPhase = (taskId: string, phase: any) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, phase } : t))
    );
    if (selectedTaskForDetail && selectedTaskForDetail.id === taskId) {
      setSelectedTaskForDetail((prev) => (prev ? { ...prev, phase } : null));
    }
  };

  // Update Task Title
  const handleUpdateTaskTitle = (taskId: string, newTitle: string) => {
    if (!newTitle.trim()) return;
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, title: newTitle.trim() } : t))
    );
    if (selectedTaskForDetail && selectedTaskForDetail.id === taskId) {
      setSelectedTaskForDetail((prev) => (prev ? { ...prev, title: newTitle.trim() } : null));
    }
  };

  /**
   * Un ajuste vuelve a la agenda de quien la hace, con sus propias horas (§48.4): se reabre si ya estaba entregada
   * y, si la entrega ya pasó, toma la primera fecha en que caben esas horas (el ajuste no nace vencido).
   */
  const adjustmentPatch = (t: TaskItem, hours: number): Partial<TaskItem> => {
    const today = toIsoLocal(new Date());
    const closed = t.completed || t.status === 'Done' || t.status === 'Review';
    const late = Boolean(closed && t.dueDate && t.dueDate.slice(0, 10) < today);
    const window = businessDaysInRange(today, toIsoLocal(new Date(Date.now() + 90 * 86400000)));
    const due = window[Math.min(window.length, Math.ceil(hours / PLANNABLE_DAILY_HOURS)) - 1] || today;
    return {
      ...startAdjustment(t, hours),
      planChange: planChangeNow('adjusted'),
      plannedDay: undefined,
      ...(closed ? { status: 'In Progress' as TaskStatus, completed: false, completedAt: undefined, approvedBy: undefined, approvedAt: undefined, clientReview: undefined } : {}),
      ...(late ? { dueDate: due, dueText: `Deadline: ${due}` } : {})
    };
  };

  // «Devolver» (§65): deja el retrabajo y la tarea vuelve a la agenda de quien la hace
  const handleAddRework = (
    taskId: string,
    reworkData: Omit<TaskRework, 'id' | 'taskId' | 'date'>
  ) => {
    // Unificar con ProjectReworkRound canónico del proyecto
    const targetTask = tasks.find((t) => t.id === taskId);
    // Por id primero: si al proyecto le cambian el nombre, sus tareas siguen siendo suyas
    const parentProject = targetTask ? projectOfTask(targetTask) : undefined;

    const isRound = isClientRound(reworkData);
    let roundId = `rw-${Date.now()}`;
    // Lo interno se cuenta en la tarea y no cambia la salud del proyecto (§65.4)
    // En un fee, un ajuste del plan del mes sale de la bolsa: no es ronda ni se cotiza (§65.1)
    if (parentProject && reworkData.origin === 'client' && isRound) {
      const existingRound = (parentProject.reworkRounds || []).find(
        (r) => r.cause === 'client_adjustment' && r.roundNumber === reworkData.roundNumber
      );
      if (existingRound) {
        roundId = existingRound.id;
      } else {
        const newProjectRound: ProjectReworkRound = {
          id: roundId,
          projectId: parentProject.id,
          roundNumber: reworkData.roundNumber,
          cause: 'client_adjustment',
          requestedAt: new Date().toISOString(),
          estimatedHours: reworkData.estimatedHours || 2,
          actualHours: 0,
          note: reworkData.reason,
          createdByUserId: currentUser.id,
          createdByName: currentUser.name,
          isAdditionalIteration: reworkData.roundNumber > (parentProject.scheduleConfig?.includedReworkRounds ?? 2)
        };
        setProjectsList((prevProjects) =>
          prevProjects.map((p) =>
            p.id === parentProject.id
              ? { ...p, reworkRounds: [...(p.reworkRounds || []), newProjectRound] }
              : p
          )
        );
      }
    }

    // La ronda 3 del cliente (o cualquiera por encima de las incluidas) siempre se cotiza: aviso automático a
    // Comercial del proyecto (Dirección, 30 Nov 2026)
    // Se cuentan solo las rondas pedidas por el cliente en esta tarea (los retrabajos internos no suman)
    const clientRound = nextClientRound(targetTask?.reworks);
    const included = parentProject?.scheduleConfig?.includedReworkRounds ?? 2;
    if (parentProject && isRound && isQuotedRound(clientRound, included)) {
      const pr = parentProject as typeof parentProject & { commercialOwnerName?: string; accountManagerName?: string };
      const named = [pr.commercialOwnerName, pr.accountManagerName]
        .map((n) => users.find((u) => n && u.name.toLowerCase() === n.toLowerCase()))
        // Solo personas de Comercial: si el responsable del proyecto es de otra área, el aviso va a todo Comercial
        .filter((u): u is UserItem => Boolean(u) && u!.accessLevel === 'commercial')
        .map((u) => u.id);
      const recipients = named.length ? named : users.filter((u) => u.accessLevel === 'commercial').map((u) => u.id);
      setActiveAlerts((prev) => [
        {
          recipientUserIds: recipients,
          taskId,
          id: `alt-round-${Date.now()}`,
          type: 'COTIZAR',
          title: `Ronda ${clientRound} de ajustes: se cotiza`,
          client: parentProject.clientName || 'ECO',
          description: `${parentProject.name}: el cliente pidió la ronda ${clientRound} («${reworkData.reason}»). ${clientRound >= 3 ? 'Las rondas desde la 3 siempre se cotizan' : `El contrato incluye ${included} ${included === 1 ? 'ronda' : 'rondas'}`}; prepara la cotización antes de ejecutarla.`,
          impactLevel: 'alto',
          severity: 'high',
          read: false,
          timeAgo: 'Ahora',
          date: 'Hoy'
        },
        ...prev
      ]);
    }

    const newRework: TaskRework = {
      ...reworkData,
      id: `rwk-${Date.now()}`,
      taskId,
      reworkRoundId: roundId,
      date: toIsoLocal(new Date()),
      loggedBefore: targetTask ? teamLoggedHours(targetTask) : undefined
    };

    // La entrega que se revisó queda con lo que hay que ajustar
    const dels = [...(targetTask?.deliverables || [])];
    const reviewed = Math.max(0, dels.findIndex((d) => d.status === 'submitted'));
    if (dels[reviewed]) dels[reviewed] = { ...dels[reviewed], status: 'changes_requested', changesNote: reworkData.reason };
    const adjust = targetTask ? { ...adjustmentPatch(targetTask, reworkData.estimatedHours || reworkData.hoursSpent || 1), deliverables: dels } : {};
    if (targetTask) notifyPlan(targetTask, targetTask.assignee, `Ajuste en «${targetTask.title}»`, `${reworkData.reason}. Ya está en tu agenda.`);
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          const currentReworks = t.reworks || [];
          return {
            ...t,
            ...adjust,
            isRework: true,
            reworkRound: isRound ? reworkData.roundNumber : undefined,
            reworkRoundId: roundId,
            reworkReason: reworkData.reason,
            reworks: [...currentReworks, newRework]
          };
        }
        return t;
      })
    );

    if (selectedTaskForDetail && selectedTaskForDetail.id === taskId) {
      setSelectedTaskForDetail((prev) => {
        if (!prev) return null;
        const currentReworks = prev.reworks || [];
        return {
          ...prev,
          ...adjust,
          isRework: true,
          reworkRound: isRound ? reworkData.roundNumber : undefined,
          reworkRoundId: roundId,
          reworkReason: reworkData.reason,
          reworks: [...currentReworks, newRework]
        };
      });
    }
  };

  /** Pasar la tarea a otro entregable o cambiar de qué depende, desde su detalle (§55.3). */
  const handleUpdateTaskPlacement = (taskId: string, patch: TaskPlacementPatch) => {
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, ...patch } : t)));
    setSelectedTaskForDetail((prev) => (prev && prev.id === taskId ? { ...prev, ...patch } : prev));
  };

  // Delete Task
  const handleDeleteTask = (taskId: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    if (selectedTaskForDetail?.id === taskId) {
      setIsTaskDetailModalOpen(false);
      setSelectedTaskForDetail(null);
    }
  };

  // Duplicar tarea: una tarea = un colaborador. Si dos personas trabajan en paralelo (p. ej. dos
  // propuestas de logo), se duplica y las horas cotizadas se reparten en partes iguales.
  const handleDuplicateTask = (taskId: string) => {
    const original = tasks.find((t) => t.id === taskId);
    if (!original) return;
    const half = Math.round(((original.budgetedHours || 0) / 2) * 100) / 100;
    const copy: TaskItem = {
      ...original,
      id: `${original.id}-dup-${Date.now()}`,
      title: `${original.title} (2)`,
      status: 'To Do',
      completed: false,
      completedAt: undefined,
      ...withTaskHours(original, half),
      adjustment: undefined,
      clientReview: undefined,
      consumedSeconds: 0,
      executionSeconds: 0,
      managementSeconds: 0,
      timeLogs: [],
      reworks: [],
      collaborators: []
    };
    setTasks((prev) => {
      const idx = prev.findIndex((t) => t.id === taskId);
      const next = prev.map((t) => (t.id === taskId ? { ...t, ...withTaskHours(t, half) } : t));
      next.splice(idx + 1, 0, copy);
      return next;
    });
    if (selectedTaskForDetail?.id === taskId) {
      setSelectedTaskForDetail((prev) => (prev ? { ...prev, ...withTaskHours(prev, half) } : prev));
    }
  };

  // Archive / Unarchive Task
  const handleArchiveTask = (taskId: string) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, isArchived: !t.isArchived } : t))
    );
    if (selectedTaskForDetail && selectedTaskForDetail.id === taskId) {
      setSelectedTaskForDetail((prev) =>
        prev ? { ...prev, isArchived: !prev.isArchived } : null
      );
    }
  };

  // Move Task to another Project / Board / Client
  const handleMoveTask = (
    taskId: string,
    targetProject: string,
    targetClient?: string,
    targetStatus?: TaskStatus
  ) => {
    const auditComment = {
      id: `msg-${Date.now()}`,
      authorName: 'Paola (Lead PM)',
      authorInitials: 'PL',
      authorAvatarBg: 'bg-[#501f92]',
      timestamp: 'Hoy, ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' hs',
      content: `📦 Tarea movida a: ${targetProject}${targetClient ? ` (${targetClient})` : ''}.`
    };

    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          return {
            ...t,
            projectName: targetProject,
            board: targetProject,
            clientName: targetClient || t.clientName,
            status: targetStatus || t.status,
            messages: [...(t.messages || []), auditComment]
          };
        }
        return t;
      })
    );

    if (selectedTaskForDetail && selectedTaskForDetail.id === taskId) {
      setSelectedTaskForDetail((prev) =>
        prev
          ? {
              ...prev,
              projectName: targetProject,
              board: targetProject,
              clientName: targetClient || prev.clientName,
              status: targetStatus || prev.status,
              messages: [...(prev.messages || []), auditComment]
            }
          : null
      );
    }
  };

  // Delete Log
  const handleDeleteTimeLog = (id: string) => {
    const targetLog = timeLogs.find((l) => l.id === id);
    if (!targetLog) return;

    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === targetLog.taskId) {
          return {
            ...t,
            consumedSeconds: Math.max(0, t.consumedSeconds - targetLog.durationSeconds),
            timeLogs: (t.timeLogs || []).filter((l) => l.id !== targetLog.id)
          };
        }
        return t;
      })
    );

    setTimeLogs((prev) => prev.filter((l) => l.id !== id));
  };

  // Open Task Detail
  const [taskDetailFocus, setTaskDetailFocus] = useState<'entregables' | 'devolver' | null>(null);
  const handleOpenTaskDetail = (taskOrId: TaskItem | string, focus: 'entregables' | 'devolver' | null = null) => {
    const target = typeof taskOrId === 'string' ? tasks.find((t) => t.id === taskOrId) : taskOrId;
    if (target) {
      setSelectedTaskForDetail(target);
      setTaskDetailFocus(focus);
      setIsTaskDetailModalOpen(true);
    }
  };

  // Abrir una tarea desde cualquier parte (Mi Día): evento «eco:open-task» { taskId, focus }
  useEffect(() => {
    const onOpen = (e: Event) => {
      const { taskId, focus } = (e as CustomEvent<{ taskId: string; focus?: 'entregables' | 'devolver' }>).detail || ({} as { taskId: string });
      if (taskId) handleOpenTaskDetail(taskId, focus || null);
    };
    window.addEventListener('eco:open-task', onOpen);
    return () => window.removeEventListener('eco:open-task', onOpen);
  });

  const handleUpdateTaskReviewers = (taskId: string, reviewers: NonNullable<TaskItem['reviewer']>[]) => {
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, reviewers } : t)));
    setSelectedTaskForDetail((prev) => (prev && prev.id === taskId ? { ...prev, reviewers } : prev));
  };

  /** §33.4: «Sin revisión» y revisores elegidos a mano (el cambio del proyecto no los toca). */
  const handleUpdateReviewSettings = (taskId: string, patch: { requiresReview?: boolean; reviewersManual?: boolean; reviewCover?: TaskItem['reviewCover'] }) => {
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, ...patch } : t)));
    setSelectedTaskForDetail((prev) => (prev && prev.id === taskId ? { ...prev, ...patch } : prev));
  };

  /** Aprobar (queda quién aprobó y cuándo) o pedir ajustes. */
  const handleApproveTask = (taskId: string, by: string) => {
    announced.current.add(`${taskId}|Done`); // le llega con el comentario de la aprobación (§66.2)
    const apply = (t: TaskItem): TaskItem => {
      const dels = [...(t.deliverables || [])];
      const lastOpen = dels.findIndex((d) => d.status === 'submitted');
      if (lastOpen >= 0) dels[lastOpen] = { ...dels[lastOpen], status: 'approved', changesNote: undefined };
      return { ...t, deliverables: dels, approvedBy: by, approvedAt: new Date().toISOString() };
    };
    setTasks((prev) => prev.map((t) => (t.id === taskId ? apply(t) : t)));
    setSelectedTaskForDetail((prev) => (prev && prev.id === taskId ? apply(prev) : prev));
  };

  /** «Enviar al cliente» (§70): sigue en revisión, así la que depende de ella no empieza. Otra vez = cambiar la fecha. */
  const handleSendToClient = (taskId: string, expectedDate: string) => {
    const apply = (t: TaskItem): TaskItem => ({ ...t, clientReview: { sentAt: t.clientReview?.sentAt || new Date().toISOString(), sentBy: t.clientReview?.sentBy || currentUser?.name || 'ECO', expectedDate } });
    setTasks((prev) => prev.map((t) => (t.id === taskId ? apply(t) : t)));
    setSelectedTaskForDetail((prev) => (prev && prev.id === taskId ? apply(prev) : prev));
  };

  /**
   * Cambio por proyecto (§33.4): quien revisa por defecto en el proyecto. Se aplica a las tareas
   * abiertas que siguen con el revisor por defecto; las que alguien cambió a mano no se tocan.
   */
  const handleChangeProjectReviewer = (projectName: string, person: NonNullable<TaskItem['reviewer']>) => {
    setTasks((prev) =>
      prev.map((t) =>
        projectOfTask(t)?.name === projectName && !t.completed && t.status !== 'Done' && !t.reviewersManual
          ? { ...t, reviewers: [person], reviewCover: undefined }
          : t
      )
    );
    setProjectsList((prev) => prev.map((p) => (p.name === projectName ? { ...p, defaultReviewer: person } : p)));
  };

  // Toggle task completed state
  const handleToggleTask = (taskId: string) => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          const nextCompleted = !t.completed;
          return {
            ...t,
            completed: nextCompleted,
            status: nextCompleted ? 'Done' : 'In Progress',
            clientReview: nextCompleted ? t.clientReview : undefined,
          };
        }
        return t;
      })
    );
  };

  // Add project handler
  const handleAddProject = (projectData: NewProjectPayload) => {
    const newProjectId = `prj-${Date.now()}`;
    const codePrefix = projectData.name.slice(0, 3).toUpperCase();
    const newPrj: ProjectSummaryItem = {
      id: newProjectId,
      code: `${codePrefix}-${Math.floor(10 + Math.random() * 90)}`,
      name: projectData.name,
      clientId: projectData.clientId,
      clientName: projectData.clientName,
      taxEntityId: projectData.taxEntityId || null,
      brand: projectData.brand,
      leadName: projectData.leadName,
      responsibleNames: projectData.responsibleNames,
      leadAvatarBg: projectData.leadAvatarBg,
      leadRole: projectData.leadRole,
      accountManagerId: projectData.accountManagerId,
      accountManagerName: projectData.accountManagerName,
      projectType: projectData.projectType,
      nonBillable: projectData.nonBillable || undefined,
      serviceBase: projectData.serviceBase,
      budgetedHours: projectData.budgetedHours,
      soldHours: projectData.soldHours,
      soldValueCOP: projectData.soldValueCOP,
      soldCurrency: projectData.soldCurrency,
      startDate: projectData.startDate,
      endDate: projectData.endDate,
      brief: projectData.brief,
      driveFolderUrl: projectData.driveFolderUrl || null,
      roleBudgets: projectData.roleBudgets,
      soldHoursFixed: projectData.soldHoursFixed,
      deliverables: (projectData.deliverables || []).map((d) => ({
        ...d,
        id: d.id.startsWith('del-new-') ? `del-${newProjectId}-${d.id.slice('del-new-'.length)}` : d.id,
        projectId: newProjectId
      })),
      coreTeam: projectData.coreTeam || [],
      rolloverPolicy: projectData.rolloverPolicy,
      contractMonths: projectData.contractMonths,
      // Mismo punto de partida que un proyecto convertido: «Por iniciar» hasta «Iniciar proyecto»,
      // que programa las tareas con estas semanas y rondas.
      scheduleConfig: projectData.scheduleConfig,
      isKickedOff: projectData.scheduleConfig ? false : undefined,
      currentMonthCycle: projectData.projectType === 'fee_monthly' ? new Date().toISOString().slice(0, 7) : undefined,
      monthlyCycles: projectData.projectType === 'fee_monthly'
        ? [
            {
              monthKey: new Date().toISOString().slice(0, 7),
              monthLabel: new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(new Date()),
              quotedHours: projectData.budgetedHours,
              executedHours: 0,
              status: 'active'
            }
          ]
        : undefined,
      teamMembers: projectData.teamMembers,
      status: projectData.status || 'Activo',
      healthStatus: 'verde',
      healthNote: 'Recién creado · En planificación y arranque'
    };

    setProjectsList((prev) => [newPrj, ...prev]);

    // If template tasks were included, add them to global tasks list
    if (projectData.tasksToCreate && projectData.tasksToCreate.length > 0) {
      const generatedTasks: TaskItem[] = projectData.tasksToCreate.map((t, idx) => ({
        ...t,
        id: `task-${Date.now()}-${idx}`,
        createdAt: new Date().toISOString(),
        projectId: newProjectId,
        deliverableId: t.deliverableId && t.deliverableId.startsWith('del-new-')
          ? `del-${newProjectId}-${t.deliverableId.slice('del-new-'.length)}`
          : t.deliverableId
      } as TaskItem));
      setTasks((prev) => [...generatedTasks, ...prev]);
    }

    // Update client projects history & count
    setClients((prev) =>
      prev.map((cli) => {
        if (cli.id === projectData.clientId || cli.name.toLowerCase() === projectData.clientName.toLowerCase()) {
          const formattedValue =
            projectData.soldCurrency === 'USD' && projectData.soldValue && projectData.soldValue > 0
              ? `$${projectData.soldValue.toLocaleString('en-US')} USD`
              : projectData.soldValueCOP && projectData.soldValueCOP > 0
              ? formatMillions(projectData.soldValueCOP, { cop: true })
              : projectData.soldValue && projectData.soldValue > 0
              ? `$${projectData.soldValue.toLocaleString('es-CO')} ${projectData.soldCurrency || 'COP'}`
              : undefined;

          const newHistoryItem = {
            id: newProjectId,
            name: projectData.name,
            brand: projectData.brand,
            status: 'Activo' as const,
            quotedValueCOP: formattedValue || '$0',
            realMarginPercent: 42.0,
            trafficLight: 'verde' as const,
            tag: projectData.projectType === 'fee_monthly' ? 'Fee mensual' : projectData.projectType === 'fixed_project' ? 'Proyecto único' : 'Interno',
            driveFolderUrl: projectData.driveFolderUrl || null
          };
          return {
            ...cli,
            driveFolderUrl: cli.driveFolderUrl || projectData.driveFolderUrl || null,
            projectsCount: (cli.projectsCount || 0) + 1,
            activeProjectsCount: (cli.activeProjectsCount || 0) + 1,
            projectsHistory: [newHistoryItem, ...(cli.projectsHistory || [])]
          };
        }
        return cli;
      })
    );
  };

  // Update project handler
  const handleUpdateProject = (updatedProject: ProjectSummaryItem) => {
    setProjectsList((prev) =>
      prev.map((p) => (p.id === updatedProject.id ? updatedProject : p))
    );
  };

  // Archive / Unarchive project
  const handleArchiveProject = (projectId: string) => {
    setProjectsList((prev) =>
      prev.map((p) =>
        p.id === projectId
          ? { ...p, status: p.status === 'Archivado' ? 'Activo' : 'Archivado' }
          : p
      )
    );
  };

  // Delete project
  const handleDeleteProject = (projectId: string) => {
    setProjectsList((prev) => prev.filter((p) => p.id !== projectId));
    // Sus reuniones se van con él: nadie más podría quitarlas. El tiempo ya registrado se queda
    setMeetings((prev) => prev.filter((m) => m.projectId !== projectId));
    if (selectedProjectIdForView === projectId) {
      setSelectedProjectIdForView(null);
    }
  };

  // Update client handler
  const handleUpdateClient = (updatedClient: ClientProfile) => {
    setClients((prev) =>
      prev.map((c) => (c.id === updatedClient.id ? updatedClient : c))
    );
  };

  // Create client handler
  const handleCreateClient = (newClient: ClientProfile) => {
    setClients((prev) => [newClient, ...prev]);
  };

  const handleConvertOpportunityToProject = (payload: {
    opportunity: NewBusinessOpportunity;
    selectedQuote: QuoteProposal;
    projectName: string;
    projectType: ProjectType;
    leadUserId: string;
    leadUserIds?: string[];
    specialistUserIds?: string[];
    leadName: string;
    startDate?: string; // Obsoleto: las fechas se fijan al «Iniciar proyecto»
    endDate?: string;   // Obsoleto: las fechas se fijan al «Iniciar proyecto»
    initialFormalizationStatus?: 'pendiente_formalizacion' | 'activo';
    startConditionsConfig?: any;
    approvedServiceIds?: string[];
    isMixed?: boolean;
    fixedProjectName?: string;
    feeProjectName?: string;
    projects?: Array<{
      serviceId: string;
      serviceName: string;
      projectName: string;
      projectType: ProjectType;
      hubspotDealId?: string | null;
      hubspotDealStage?: string;
      soldValue?: number;
      soldMonthlyValue?: number;
      monthsDuration?: number;
      billingCurrency?: import('../components/taskflow/types').BillingCurrency;
      billingValue?: number;
      quoteExchangeRate?: number;
      quoteExchangeRateFixedAt?: string;
      deliverableIds: string[];
      leadUserId?: string;
      leadUserName?: string;
    }>;
  }) => {
    const opp = payload.opportunity;
    const quote = payload.selectedQuote;

    // Solo colaboradores activos del equipo canónico pueden incorporarse a la conversión.
    const activeTeam = users.filter((user) => user.status === 'Active');
    const leadIds = payload.leadUserIds && payload.leadUserIds.length > 0
      ? payload.leadUserIds
      : [payload.leadUserId];

    const leadUsers = activeTeam.filter((u) => leadIds.includes(u.id));
    const assignedLeadUser = leadUsers[0] || activeTeam.find((user) => user.id === payload.leadUserId);
    if (!assignedLeadUser) return;
    const leadId = assignedLeadUser.id;
    const leadName = leadUsers.length > 1
      ? leadUsers.map((u) => u.name).join(', ')
      : assignedLeadUser.name;
    const leadRole = assignedLeadUser?.officialRole || assignedLeadUser?.professionalRole || assignedLeadUser?.role || 'Líder de Proyecto';
    const leadAvatarBg = assignedLeadUser?.avatarBg || 'bg-[#501f92]';
    const leadInitials = assignedLeadUser?.initials || leadName.slice(0, 2).toUpperCase();

    const resolvedCoreTeam: any[] = leadUsers.map((lUser) => ({
      id: lUser.id,
      name: lUser.name,
      role: lUser.officialRole || lUser.professionalRole || lUser.role || 'Líder de Proyecto',
      avatarBg: lUser.avatarBg || 'bg-[#501f92]',
      initials: lUser.initials || lUser.name.slice(0, 2).toUpperCase(),
      isLead: true,
      weeklyAllocatedHours: 4
    }));

    if (payload.specialistUserIds && Array.isArray(payload.specialistUserIds)) {
      payload.specialistUserIds.forEach((specId: string) => {
        const specUser = activeTeam.find((u) => u.id === specId);
        if (specUser && specUser.id !== leadId) {
          resolvedCoreTeam.push({
            id: specUser.id,
            name: specUser.name,
            role: specUser.officialRole || specUser.professionalRole || specUser.role || 'Especialista',
            avatarBg: specUser.avatarBg || 'bg-[#7839ee]',
            initials: specUser.initials || specUser.name.slice(0, 2).toUpperCase(),
            isLead: false,
            weeklyAllocatedHours: 8
          });
        }
      });
    }

    // Resolver servicios y entregables aprobados
    const commercialItems = quote.commercialStructure || [];
    const isDeliverableApproved = (qd: any) => {
      if (!payload.approvedServiceIds || payload.approvedServiceIds.length === 0) return true;
      if (commercialItems.length === 0) return true;
      const parent = commercialItems.find((ci) =>
        (ci.deliverableIds && ci.deliverableIds.includes(qd.id)) ||
        ci.serviceId === qd.id ||
        ci.serviceName.toLowerCase() === qd.name.toLowerCase()
      );
      if (!parent) return true;
      return payload.approvedServiceIds.includes(parent.serviceId);
    };

    const getDeliverableModality = (qd: any): 'fixed_project' | 'fee_monthly' => {
      const parent = commercialItems.find((ci) =>
        (ci.deliverableIds && ci.deliverableIds.includes(qd.id)) ||
        ci.serviceId === qd.id ||
        ci.serviceName.toLowerCase() === qd.name.toLowerCase()
      );
      if (parent) return parent.modality;
      return payload.projectType === 'fee_monthly' ? 'fee_monthly' : 'fixed_project';
    };

    const quoteCurrency = quote.currency || 'COP';
    const effectiveTaxEntityId = opp.selectedTaxEntityId || null;

    // Regla estricta: NO reconciliar ni reutilizar Clientes mediante coincidencias por nombre:
    // - si existe clientId, reutilizar exactamente ese Cliente;
    // - si no existe clientId, crear un nuevo Cliente.
    if (opp.clientId && !clients.some((client) => client.id === opp.clientId)) return;
    let resolvedClientId = opp.clientId || undefined;
    let resolvedClientName = opp.prospectAccountName || 'Cliente';

    const isMixed = Boolean(payload.isMixed);

    // Preparar los proyectos a crear
    const projectsToCreate: ProjectSummaryItem[] = [];
    const historyItemsToCreate: ClientProjectHistoryItem[] = [];
    const newTasksToCreate: TaskItem[] = [];

    if (payload.projects && payload.projects.length > 0) {
      // Regla 1:1:1: 1 servicio en ECO = 1 negocio en HubSpot = 1 proyecto en ECO si se gana.
      payload.projects.forEach((projItem, pIdx) => {
        const prjId = `prj-${Date.now()}-${pIdx + 1}`;
        const serviceDeliverables = quote.deliverables.filter((qd) =>
          (projItem.deliverableIds && projItem.deliverableIds.includes(qd.id)) ||
          qd.id === projItem.serviceId ||
          qd.name.toLowerCase() === projItem.serviceName.toLowerCase()
        );

        const deliverablesForProject = serviceDeliverables.length > 0
          ? serviceDeliverables
          : quote.deliverables;

        const newProjectDeliverables = deliverablesForProject.map((qd, dIdx) => ({
          id: `del-${prjId}-${dIdx + 1}`,
          projectId: prjId,
          name: qd.name,
          description: qd.description,
          order: qd.order || dIdx + 1,
          status: 'pending' as const,
          roleBudgets: qd.roleBudgets.map((rb) => ({
            id: `rb-${prjId}-${rb.id}`,
            roleId: rb.roleId,
            roleName: rb.roleName,
            quotedHours: rb.quotedHours
          })),
          totalQuotedHours: qd.totalHoursRollup || 0,
          totalExecutedHours: 0,
          progressPercentage: 0
        }));

        const totalHours = deliverablesForProject.reduce((sum, d) => sum + (d.totalHoursRollup || 0), 0);
        const soldValue = projItem.projectType === 'fixed_project'
          ? (projItem.soldValue || 0)
          : ((projItem.soldMonthlyValue || 0) * (projItem.monthsDuration || 1));
        const soldValueCOP = quoteCurrency === 'COP' && soldValue > 0 ? soldValue : undefined;
        const codePrefix = projItem.projectType === 'fee_monthly' ? 'FEE' : 'PRJ';

        const specificLeadUser = (projItem.leadUserId ? activeTeam.find((u) => u.id === projItem.leadUserId) : null) || assignedLeadUser;
        const prjLeadName = specificLeadUser?.name || projItem.leadUserName || leadName;
        const prjLeadAvatarBg = specificLeadUser?.avatarBg || 'bg-[#501f92]';
        const prjLeadRole = specificLeadUser?.officialRole || specificLeadUser?.professionalRole || specificLeadUser?.role || 'Líder de Proyecto';

        const projectCoreTeam: any[] = [
          {
            id: specificLeadUser?.id || `lead-${prjId}`,
            name: prjLeadName,
            role: prjLeadRole,
            avatarBg: prjLeadAvatarBg,
            initials: specificLeadUser?.initials || prjLeadName.slice(0, 2).toUpperCase(),
            isLead: true,
            weeklyAllocatedHours: 4
          }
        ];

        if (payload.specialistUserIds && Array.isArray(payload.specialistUserIds)) {
          payload.specialistUserIds.forEach((specId: string) => {
            const specUser = activeTeam.find((u) => u.id === specId);
            if (specUser && specUser.id !== specificLeadUser?.id) {
              projectCoreTeam.push({
                id: specUser.id,
                name: specUser.name,
                role: specUser.officialRole || specUser.professionalRole || specUser.role || 'Especialista',
                avatarBg: specUser.avatarBg || 'bg-[#7839ee]',
                initials: specUser.initials || specUser.name.slice(0, 2).toUpperCase(),
                isLead: false,
                weeklyAllocatedHours: 8
              });
            }
          });
        }

        const newPrj: ProjectSummaryItem = {
          id: prjId,
          code: `${codePrefix}-${Math.floor(10 + Math.random() * 90)}`,
          name: projItem.projectName,
          clientId: resolvedClientId || '',
          clientName: resolvedClientName,
          taxEntityId: effectiveTaxEntityId || (clients.find(c => c.id === resolvedClientId)?.taxEntities?.[0]?.id) || null,
          brand: resolvedClientName,
          leadName: prjLeadName,
          // Los responsables del alcance ven el proyecto completo desde que se gana (§39.4)
          responsibleNames: Array.from(new Set([specificLeadUser?.name, ...leadUsers.map((u) => u.name), ...activeTeam.filter((u) => (opp.leadUserIds || []).includes(u.id)).map((u) => u.name)].filter(Boolean) as string[])),
          leadAvatarBg: prjLeadAvatarBg,
          leadRole: prjLeadRole,
          projectType: projItem.projectType,
          serviceBase: projItem.serviceName,
          budgetedHours: totalHours,
          soldHours: totalHours,
          soldValue: soldValue > 0 ? soldValue : undefined,
          soldValueCOP,
          soldCurrency: quoteCurrency,
          // Moneda de facturación del servicio (§35): informativa, el precio oficial es soldValueCOP
          billingCurrency: projItem.billingCurrency || 'COP',
          billingValue: projItem.billingValue,
          quoteExchangeRate: projItem.quoteExchangeRate,
          quoteExchangeRateFixedAt: projItem.quoteExchangeRateFixedAt,
          startDate: undefined, // Se define al «Iniciar proyecto»
          endDate: undefined,
          brief: opp.briefSummary || opp.discoveryNotes,
          briefUrl: opp.briefUrl || null,
          deliverables: newProjectDeliverables,
          coreTeam: projectCoreTeam,
          originOpportunityId: opp.id,
          originQuoteIds: [quote.id],
          hubspotDealId: projItem.hubspotDealId || opp.hubspotDealId || null,
          hubspotDealUrl: opp.hubspotDealUrl || null,
          alegraContactId: opp.administrativeChecklist?.alegraContactId || null,
          driveFolderId: opp.driveFolderId || null,
          driveFolderUrl: opp.driveFolderUrl || null,
          status: 'Activo',
          healthStatus: 'verde',
          scheduleConfig: {
            clientKickoffWaitDays: (projItem as any).scheduleConfig?.clientKickoffWaitDays ?? 3,
            includedReworkRounds: (projItem as any).scheduleConfig?.includedReworkRounds ?? (projItem as any).includedReworkRounds ?? 2,
            reworkRoundDays: (projItem as any).scheduleConfig?.reworkRoundDays ?? 5,
            productionWeeks: (projItem as any).scheduleConfig?.productionWeeks
          },
          healthNote: `Proyecto independiente creado a partir del servicio ganado "${projItem.serviceName}"`,
          // Fee mensual: vigencia y política de horas no usadas (los ciclos se crean al iniciar)
          contractMonths: projItem.projectType === 'fee_monthly' ? ((projItem as any).monthsDuration ?? 6) : null,
          rolloverPolicy: projItem.projectType === 'fee_monthly' ? ((projItem as any).rolloverPolicy ?? 'none') : undefined,
          // Recursos externos del servicio; los que no tienen servicio van al primer proyecto
          externalResources: (quote.externalResources || []).filter((r) =>
            r.serviceId ? r.serviceId === projItem.serviceId : pIdx === 0
          )
        };

        projectsToCreate.push(newPrj);

        historyItemsToCreate.push({
        driveFolderUrl: opp.driveFolderUrl || null,
          id: prjId,
          name: projItem.projectName,
          brand: resolvedClientName,
          tag: projItem.projectType === 'fee_monthly' ? 'FEE' : 'PRJ',
          status: 'Activo',
          quotedValueCOP: projItem.projectType === 'fee_monthly'
            ? `$${(projItem.soldMonthlyValue || 0).toLocaleString('es-CO')} ${quoteCurrency} / mes`
            : `$${soldValue.toLocaleString('es-CO')} ${quoteCurrency}`,
          realMarginPercent: null,
          trafficLight: 'verde'
        });

        // Crear tareas para cada actividad del entregable de este proyecto
        deliverablesForProject.forEach((qd, dIdx) => {
          const parentDelId = `del-${prjId}-${dIdx + 1}`;
          qd.backlogItems.forEach((bItem, bIdx) => {
            const activityUser = activeTeam.find((user) => user.id === bItem.suggestedUserId);
            newTasksToCreate.push({
              id: `task-${prjId}-${dIdx + 1}-${bIdx + 1}`,
              createdAt: new Date().toISOString(),
              title: bItem.title,
              status: 'todo',
              priority: 'Medium',
              projectId: prjId,
              projectName: projItem.projectName,
              clientName: resolvedClientName,
              deliverableId: parentDelId,
              frente: qd.name,
              board: projItem.projectName,
              department: 'Operaciones',
              date: new Date().toISOString().slice(0, 10),
              dueDate: '', // Se programa al «Iniciar proyecto»
              dueStatus: 'normal',
              dueText: 'Se programa al iniciar el proyecto',
              budgetedHours: bItem.estimatedHours || 0,
              consumedSeconds: 0,
              completed: false,
              budgetedRole: bItem.roleName,
              budgetedRoleId: bItem.roleId,
              spreadEvenly: projItem.projectType === 'fee_monthly' || undefined, // Fee: las actividades del alcance nacen «Todo el mes» (§37.13)
              assigneeIds: activityUser ? [activityUser.id] : [],
              assignee: activityUser ? {
                id: activityUser.id,
                name: activityUser.name,
                role: bItem.roleName,
                avatarBg: activityUser.avatarBg || 'bg-[#501f92]',
                initials: activityUser.initials || activityUser.name.slice(0, 2).toUpperCase()
              } : {
                id: undefined,
                name: `Sin asignar (${bItem.roleName})`,
                role: bItem.roleName,
                avatarBg: 'bg-[#94a3b8]',
                initials: '--'
              }
            });
          });
        });
      });
    } else if (isMixed) {
      // Caso C: Propuesta mixta (2 proyectos: 1 Proyecto único + 1 Proyecto fee)
      const fixedProjectId = `prj-${Date.now()}-1`;
      const feeProjectId = `prj-${Date.now()}-2`;

      // Entregables para el Proyecto Único (aprobados y de modalidad fixed_project)
      const fixedDeliverables = quote.deliverables
        .filter(isDeliverableApproved)
        .filter((qd) => getDeliverableModality(qd) === 'fixed_project');

      // Entregables para el Proyecto Fee (aprobados y de modalidad fee_monthly)
      const feeDeliverables = quote.deliverables
        .filter(isDeliverableApproved)
        .filter((qd) => getDeliverableModality(qd) === 'fee_monthly');

      const fixedApprovedCommercial = commercialItems
        .filter((ci) => (payload.approvedServiceIds || []).includes(ci.serviceId))
        .filter((ci) => ci.modality === 'fixed_project');

      const feeApprovedCommercial = commercialItems
        .filter((ci) => (payload.approvedServiceIds || []).includes(ci.serviceId))
        .filter((ci) => ci.modality === 'fee_monthly');

      const fixedSoldValue = fixedApprovedCommercial.reduce((sum, ci) => sum + (ci.totalValue || 0), 0);
      const feeSoldMonthly = feeApprovedCommercial.reduce((sum, ci) => sum + (ci.monthlyValue || 0), 0);
      const feeSoldTotal = feeApprovedCommercial.reduce((sum, ci) => sum + ((ci.monthlyValue || 0) * (ci.monthsDuration || 0)), 0);

      const fixedName = payload.fixedProjectName || `${payload.projectName} · Proyectos Únicos`;
      const feeName = payload.feeProjectName || `${payload.projectName} · Fee Mensual`;

      // 1. Proyecto Único
      const newProjectDeliverablesFixed = fixedDeliverables.map((qd, idx) => ({
        id: `del-${fixedProjectId}-${idx + 1}`,
        projectId: fixedProjectId,
        name: qd.name,
        description: qd.description,
        order: qd.order || idx + 1,
        status: 'pending' as const,
        roleBudgets: qd.roleBudgets.map((rb) => ({
          id: `rb-${fixedProjectId}-${rb.id}`,
          roleId: rb.roleId,
          roleName: rb.roleName,
          quotedHours: rb.quotedHours
        })),
        totalQuotedHours: qd.totalHoursRollup || 0,
        totalExecutedHours: 0,
        progressPercentage: 0
      }));

      const newPrjFixed: ProjectSummaryItem = {
        id: fixedProjectId,
        code: `PRJ-${Math.floor(10 + Math.random() * 90)}`,
        name: fixedName,
        clientId: resolvedClientId || '',
        clientName: resolvedClientName,
        taxEntityId: effectiveTaxEntityId || (clients.find(c => c.id === resolvedClientId)?.taxEntities?.[0]?.id) || null,
        brand: resolvedClientName,
        leadName,
        leadAvatarBg,
        leadRole,
        projectType: 'fixed_project',
        serviceBase: 'Desarrollo & Proyectos Puntuales',
        budgetedHours: fixedDeliverables.reduce((sum, d) => sum + (d.totalHoursRollup || 0), 0),
        soldHours: fixedDeliverables.reduce((sum, d) => sum + (d.totalHoursRollup || 0), 0),
        soldValue: fixedSoldValue > 0 ? fixedSoldValue : undefined,
        soldValueCOP: quoteCurrency === 'COP' && fixedSoldValue > 0 ? fixedSoldValue : undefined,
        soldCurrency: quoteCurrency,
        startDate: undefined, // Se define al «Iniciar proyecto»
        endDate: undefined,
        brief: opp.briefSummary || opp.discoveryNotes,
        briefUrl: opp.briefUrl || null,
        deliverables: newProjectDeliverablesFixed,
        coreTeam: resolvedCoreTeam,
        originOpportunityId: opp.id,
        originQuoteIds: [quote.id],
        hubspotDealId: opp.hubspotDealId || null,
        hubspotDealUrl: opp.hubspotDealUrl || null,
        alegraContactId: opp.administrativeChecklist?.alegraContactId || null,
        driveFolderId: opp.driveFolderId || null,
        driveFolderUrl: opp.driveFolderUrl || null,
        status: 'Activo',
        healthStatus: 'verde',
        scheduleConfig: {
          clientKickoffWaitDays: (payload as any).scheduleConfig?.clientKickoffWaitDays ?? 3,
          includedReworkRounds: (payload as any).scheduleConfig?.includedReworkRounds ?? (payload as any).includedReworkRounds ?? 2,
          reworkRoundDays: (payload as any).scheduleConfig?.reworkRoundDays ?? 5,
          productionWeeks: (payload as any).scheduleConfig?.productionWeeks
        },
        healthNote: 'Proyecto puntual de propuesta mixta ganado en New Business'
      };

      // 2. Proyecto Fee
      const newProjectDeliverablesFee = feeDeliverables.map((qd, idx) => ({
        id: `del-${feeProjectId}-${idx + 1}`,
        projectId: feeProjectId,
        name: qd.name,
        description: qd.description,
        order: qd.order || idx + 1,
        status: 'pending' as const,
        roleBudgets: qd.roleBudgets.map((rb) => ({
          id: `rb-${feeProjectId}-${rb.id}`,
          roleId: rb.roleId,
          roleName: rb.roleName,
          quotedHours: rb.quotedHours
        })),
        totalQuotedHours: qd.totalHoursRollup || 0,
        totalExecutedHours: 0,
        progressPercentage: 0
      }));

      const newPrjFee: ProjectSummaryItem = {
        id: feeProjectId,
        code: `FEE-${Math.floor(10 + Math.random() * 90)}`,
        name: feeName,
        clientId: resolvedClientId || '',
        clientName: resolvedClientName,
        taxEntityId: effectiveTaxEntityId || (clients.find(c => c.id === resolvedClientId)?.taxEntities?.[0]?.id) || null,
        brand: resolvedClientName,
        leadName,
        leadAvatarBg,
        leadRole,
        projectType: 'fee_monthly',
        serviceBase: 'Servicios Recurrentes & Fee Mensual',
        budgetedHours: feeDeliverables.reduce((sum, d) => sum + (d.totalHoursRollup || 0), 0),
        soldHours: feeDeliverables.reduce((sum, d) => sum + (d.totalHoursRollup || 0), 0),
        soldValue: feeSoldTotal > 0 ? feeSoldTotal : undefined,
        soldValueCOP: quoteCurrency === 'COP' && feeSoldTotal > 0 ? feeSoldTotal : undefined,
        soldCurrency: quoteCurrency,
        startDate: undefined, // Se define al «Iniciar proyecto»
        endDate: undefined,
        brief: opp.briefSummary || opp.discoveryNotes,
        briefUrl: opp.briefUrl || null,
        deliverables: newProjectDeliverablesFee,
        coreTeam: resolvedCoreTeam,
        originOpportunityId: opp.id,
        originQuoteIds: [quote.id],
        hubspotDealId: opp.hubspotDealId || null,
        hubspotDealUrl: opp.hubspotDealUrl || null,
        alegraContactId: opp.administrativeChecklist?.alegraContactId || null,
        driveFolderId: opp.driveFolderId || null,
        driveFolderUrl: opp.driveFolderUrl || null,
        status: 'Activo',
        healthStatus: 'verde',
        scheduleConfig: {
          clientKickoffWaitDays: (payload as any).scheduleConfig?.clientKickoffWaitDays ?? 3,
          includedReworkRounds: (payload as any).scheduleConfig?.includedReworkRounds ?? 0, // Fee mensual: sin rondas de ajuste
          reworkRoundDays: (payload as any).scheduleConfig?.reworkRoundDays ?? 5,
          productionWeeks: (payload as any).scheduleConfig?.productionWeeks
        },
        healthNote: 'Proyecto fee mensual de propuesta mixta ganado en New Business'
      };

      projectsToCreate.push(newPrjFixed, newPrjFee);

      historyItemsToCreate.push({
        driveFolderUrl: opp.driveFolderUrl || null,
        id: fixedProjectId,
        name: fixedName,
        brand: resolvedClientName,
        tag: 'PRJ',
        status: 'Activo',
        quotedValueCOP: fixedSoldValue > 0 ? `$${fixedSoldValue.toLocaleString('es-CO')} ${quoteCurrency}` : 'Por definir',
        realMarginPercent: null,
        trafficLight: 'verde'
      });

      historyItemsToCreate.push({
        driveFolderUrl: opp.driveFolderUrl || null,
        id: feeProjectId,
        name: feeName,
        brand: resolvedClientName,
        tag: 'FEE',
        status: 'Activo',
        quotedValueCOP: feeSoldMonthly > 0 ? `$${feeSoldMonthly.toLocaleString('es-CO')} ${quoteCurrency} / mes` : 'Por definir',
        realMarginPercent: null,
        trafficLight: 'verde'
      });

      // Crear tareas para ambos proyectos
      fixedDeliverables.forEach((qd, dIdx) => {
        const parentDelId = `del-${fixedProjectId}-${dIdx + 1}`;
        qd.backlogItems.forEach((bItem, bIdx) => {
          const activityUser = activeTeam.find((user) => user.id === bItem.suggestedUserId);
          newTasksToCreate.push({
            id: `task-${fixedProjectId}-${dIdx + 1}-${bIdx + 1}`,
            createdAt: new Date().toISOString(),
            title: bItem.title,
            status: 'todo',
            priority: 'Medium',
            projectId: fixedProjectId,
            projectName: fixedName,
            clientName: resolvedClientName,
            deliverableId: parentDelId,
            frente: qd.name,
            board: fixedName,
            department: 'Operaciones',
            date: new Date().toISOString().slice(0, 10),
            dueDate: '', // Se programa al «Iniciar proyecto»
            dueStatus: 'normal',
            dueText: 'Se programa al iniciar el proyecto',
            budgetedHours: bItem.estimatedHours || 0,
            consumedSeconds: 0,
            completed: false,
            budgetedRole: bItem.roleName,
            budgetedRoleId: bItem.roleId,
            assigneeIds: activityUser ? [activityUser.id] : [],
            assignee: activityUser ? {
              id: activityUser.id,
              name: activityUser.name,
              role: bItem.roleName,
              avatarBg: activityUser.avatarBg || 'bg-[#501f92]',
              initials: activityUser.initials || activityUser.name.slice(0, 2).toUpperCase()
            } : {
              id: undefined,
              name: `Sin asignar (${bItem.roleName})`,
              role: bItem.roleName,
              avatarBg: 'bg-[#94a3b8]',
              initials: '--'
            }
          });
        });
      });

      feeDeliverables.forEach((qd, dIdx) => {
        const parentDelId = `del-${feeProjectId}-${dIdx + 1}`;
        qd.backlogItems.forEach((bItem, bIdx) => {
          const activityUser = activeTeam.find((user) => user.id === bItem.suggestedUserId);
          newTasksToCreate.push({
            id: `task-${feeProjectId}-${dIdx + 1}-${bIdx + 1}`,
            createdAt: new Date().toISOString(),
            title: bItem.title,
            status: 'todo',
            priority: 'Medium',
            projectId: feeProjectId,
            projectName: feeName,
            clientName: resolvedClientName,
            deliverableId: parentDelId,
            frente: qd.name,
            board: feeName,
            department: 'Operaciones',
            date: new Date().toISOString().slice(0, 10),
            dueDate: '', // Se programa al «Iniciar proyecto»
            dueStatus: 'normal',
            dueText: 'Se programa al iniciar el proyecto',
            budgetedHours: bItem.estimatedHours || 0,
            consumedSeconds: 0,
            completed: false,
            budgetedRole: bItem.roleName,
            budgetedRoleId: bItem.roleId,
            spreadEvenly: true || undefined, // Fee: las actividades del alcance nacen «Todo el mes» (§37.13)
            assigneeIds: activityUser ? [activityUser.id] : [],
            assignee: activityUser ? {
              id: activityUser.id,
              name: activityUser.name,
              role: bItem.roleName,
              avatarBg: activityUser.avatarBg || 'bg-[#501f92]',
              initials: activityUser.initials || activityUser.name.slice(0, 2).toUpperCase()
            } : {
              id: undefined,
              name: `Sin asignar (${bItem.roleName})`,
              role: bItem.roleName,
              avatarBg: 'bg-[#94a3b8]',
              initials: '--'
            }
          });
        });
      });
    } else {
      // Caso A o B: Todos los servicios aprobados son de la misma modalidad
      const newProjectId = `prj-${Date.now()}`;
      const approvedDeliverables = quote.deliverables.filter(isDeliverableApproved);
      const codePrefix = payload.projectName.slice(0, 3).toUpperCase().replace(/[^A-Z]/g, 'PRJ') || 'PRJ';

      const approvedCommercial = commercialItems.filter((ci) => (payload.approvedServiceIds || []).includes(ci.serviceId));
      const rawSoldValue = approvedCommercial.length > 0
        ? approvedCommercial.reduce((sum, ci) => sum + (ci.modality === 'fixed_project' ? (ci.totalValue || 0) : ((ci.monthlyValue || 0) * (ci.monthsDuration || 0))), 0)
        : (quote.totalQuotedValue || quote.totalQuotedValueCOP || 0);

      const soldValue = rawSoldValue > 0 ? rawSoldValue : undefined;
      const soldValueCOP = quoteCurrency === 'COP' && rawSoldValue > 0 ? rawSoldValue : undefined;

      const newProjectDeliverables = approvedDeliverables.map((qd, idx) => ({
        id: `del-${newProjectId}-${idx + 1}`,
        projectId: newProjectId,
        name: qd.name,
        description: qd.description,
        order: qd.order || idx + 1,
        status: 'pending' as const,
        roleBudgets: qd.roleBudgets.map((rb) => ({
          id: `rb-${newProjectId}-${rb.id}`,
          roleId: rb.roleId,
          roleName: rb.roleName,
          quotedHours: rb.quotedHours
        })),
        totalQuotedHours: qd.totalHoursRollup || 0,
        totalExecutedHours: 0,
        progressPercentage: 0
      }));

      const newPrj: ProjectSummaryItem = {
        id: newProjectId,
        code: `${codePrefix}-${Math.floor(10 + Math.random() * 90)}`,
        name: payload.projectName,
        clientId: resolvedClientId || '',
        clientName: resolvedClientName,
        taxEntityId: effectiveTaxEntityId || (clients.find(c => c.id === resolvedClientId)?.taxEntities?.[0]?.id) || null,
        brand: resolvedClientName,
        leadName,
        leadAvatarBg,
        leadRole,
        projectType: payload.projectType,
        serviceBase: payload.projectType === 'fee_monthly' ? 'Servicios Recurrentes' : 'Desarrollo & Estrategia',
        budgetedHours: approvedDeliverables.reduce((sum, d) => sum + (d.totalHoursRollup || 0), 0),
        soldHours: approvedDeliverables.reduce((sum, d) => sum + (d.totalHoursRollup || 0), 0),
        soldValue,
        soldValueCOP,
        soldCurrency: quoteCurrency,
        startDate: undefined, // Se define al «Iniciar proyecto»
        endDate: undefined,
        brief: opp.briefSummary || opp.discoveryNotes,
        briefUrl: opp.briefUrl || null,
        deliverables: newProjectDeliverables,
        coreTeam: resolvedCoreTeam,
        originOpportunityId: opp.id,
        originQuoteIds: [quote.id],
        hubspotDealId: opp.hubspotDealId || null,
        hubspotDealUrl: opp.hubspotDealUrl || null,
        alegraContactId: opp.administrativeChecklist?.alegraContactId || null,
        driveFolderId: opp.driveFolderId || null,
        driveFolderUrl: opp.driveFolderUrl || null,
        status: 'Activo',
        healthStatus: 'verde',
        scheduleConfig: {
          clientKickoffWaitDays: (payload as any).scheduleConfig?.clientKickoffWaitDays ?? 3,
          includedReworkRounds: (payload as any).scheduleConfig?.includedReworkRounds ?? (payload as any).includedReworkRounds ?? 2,
          reworkRoundDays: (payload as any).scheduleConfig?.reworkRoundDays ?? 5,
          productionWeeks: (payload as any).scheduleConfig?.productionWeeks
        },
        healthNote: 'Proyecto recién ganado y aprobado en New Business'
      };

      projectsToCreate.push(newPrj);

      historyItemsToCreate.push({
        driveFolderUrl: opp.driveFolderUrl || null,
        id: newProjectId,
        name: payload.projectName,
        brand: resolvedClientName,
        tag: payload.projectType === 'fee_monthly' ? 'FEE' : 'PRJ',
        status: 'Activo',
        quotedValueCOP: rawSoldValue > 0 ? `$${rawSoldValue.toLocaleString('es-CO')} ${quoteCurrency}` : 'Por definir',
        realMarginPercent: null,
        trafficLight: 'verde'
      });

      // Crear tareas para los entregables aprobados
      approvedDeliverables.forEach((qd, dIdx) => {
        const parentDelId = `del-${newProjectId}-${dIdx + 1}`;
        qd.backlogItems.forEach((bItem, bIdx) => {
          const activityUser = activeTeam.find((user) => user.id === bItem.suggestedUserId);
          newTasksToCreate.push({
            id: `task-${newProjectId}-${dIdx + 1}-${bIdx + 1}`,
            createdAt: new Date().toISOString(),
            title: bItem.title,
            status: 'todo',
            priority: 'Medium',
            projectId: newProjectId,
            projectName: payload.projectName,
            clientName: resolvedClientName,
            deliverableId: parentDelId,
            frente: qd.name,
            board: payload.projectName,
            department: 'Operaciones',
            date: new Date().toISOString().slice(0, 10),
            dueDate: '', // Se programa al «Iniciar proyecto»
            dueStatus: 'normal',
            dueText: 'Se programa al iniciar el proyecto',
            budgetedHours: bItem.estimatedHours || 0,
            consumedSeconds: 0,
            completed: false,
            budgetedRole: bItem.roleName,
            budgetedRoleId: bItem.roleId,
            spreadEvenly: payload.projectType === 'fee_monthly' || undefined, // Fee: las actividades del alcance nacen «Todo el mes» (§37.13)
            assigneeIds: activityUser ? [activityUser.id] : [],
            assignee: activityUser ? {
              id: activityUser.id,
              name: activityUser.name,
              role: bItem.roleName,
              avatarBg: activityUser.avatarBg || 'bg-[#501f92]',
              initials: activityUser.initials || activityUser.name.slice(0, 2).toUpperCase()
            } : {
              id: undefined,
              name: `Sin asignar (${bItem.roleName})`,
              role: bItem.roleName,
              avatarBg: 'bg-[#94a3b8]',
              initials: '--'
            }
          });
        });
      });
    }

    // Ronda 2: el proyecto guarda quién es el Comercial responsable (owner del negocio) y la
    // Relación con clientes de la cuenta, para que les lleguen las alertas (p. ej. tareas bloqueadas).
    {
      const commercialUser = users.find((u) => u.id === opp.commercialOwner || u.name === opp.commercialOwner);
      const accountClient = clients.find((c) => c.id === resolvedClientId);
      projectsToCreate.forEach((p) => {
        p.commercialOwnerId = commercialUser?.id || p.commercialOwnerId;
        p.commercialOwnerName = commercialUser?.name || opp.commercialOwner || p.commercialOwnerName;
        if (!p.accountManagerName && accountClient?.accountManagerName) {
          p.accountManagerId = accountClient.accountManagerId;
          p.accountManagerName = accountClient.accountManagerName;
        }
      });
    }

    // Responsable de cliente (23 Nov 2026): el del cliente si ya existe; si no, quien tenga Relación con
    // clientes (Client Relationship); si no hay, el comercial del negocio. Nunca queda vacío.
    const relationshipUser = users.find((u) => u.status === 'Active' && u.accessLevel === 'client_relationship');
    const ownerFallback = users.find((u) => u.id === opp.commercialOwner || u.name === opp.commercialOwner);
    const defaultAccountManager = relationshipUser || ownerFallback;
    projectsToCreate.forEach((p) => {
      if (!p.accountManagerName && defaultAccountManager) {
        p.accountManagerId = defaultAccountManager.id;
        p.accountManagerName = defaultAccountManager.name;
      }
    });

    // Actualizar Cliente en ECO
    if (!resolvedClientId) {
      resolvedClientId = `cli-${Date.now()}`;
      projectsToCreate.forEach((p) => { p.clientId = resolvedClientId!; });

      const newClient: ClientProfile = {
        id: resolvedClientId,
        name: resolvedClientName,
        status: 'active',
        type: isMixed ? 'Proyecto único' : (payload.projectType === 'fee_monthly' ? 'Fee mensual' : 'Proyecto único'),
        hubspotCompanyId: opp.hubspotCompanyId || undefined,
        driveFolderUrl: opp.driveFolderUrl || null,
        accountManagerId: defaultAccountManager?.id,
        accountManagerName: defaultAccountManager?.name,
        projectsCount: projectsToCreate.length,
        activeProjectsCount: projectsToCreate.length,
        projectsHistory: historyItemsToCreate,
        taxEntities: effectiveTaxEntityId ? [
          {
            id: effectiveTaxEntityId,
            businessName: resolvedClientName,
            nit: '',
            billingEmail: opp.administrativeChecklist?.billingEmail || opp.contactEmail || undefined,
            alegraCreated: opp.administrativeChecklist?.alegraCreated || false,
            alegraContactId: opp.administrativeChecklist?.alegraContactId || undefined,
            alegraContactUrl: opp.administrativeChecklist?.alegraContactUrl || undefined,
            isPrimary: true
          }
        ] : [],
        contacts: opp.contactName
          ? [
              {
                id: `con-${Date.now()}`,
                name: opp.contactName,
                email: opp.contactEmail || '',
                phone: opp.contactPhone,
                contactType: 'comercial',
                isPrimary: true
              }
            ]
          : [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      setClients((prev) => [newClient, ...prev]);
    } else {
      const existing = clients.find((c) => c.id === resolvedClientId);
      if (existing) {
        resolvedClientName = existing.name;
        projectsToCreate.forEach((p) => { p.clientName = existing.name; });
        setClients((prev) =>
          prev.map((c) => {
            if (c.id === resolvedClientId) {
              const updatedTaxEntities = [...(c.taxEntities || [])];
              if (effectiveTaxEntityId && !updatedTaxEntities.some(te => te.id === effectiveTaxEntityId)) {
                updatedTaxEntities.push({
                  id: effectiveTaxEntityId,
                  businessName: c.name,
                  nit: '',
                  billingEmail: opp.administrativeChecklist?.billingEmail || opp.contactEmail || undefined,
                  alegraCreated: opp.administrativeChecklist?.alegraCreated || false,
                  alegraContactId: opp.administrativeChecklist?.alegraContactId || undefined,
                  alegraContactUrl: opp.administrativeChecklist?.alegraContactUrl || undefined,
                  isPrimary: updatedTaxEntities.length === 0
                });
              }
              const currentHistory = c.projectsHistory || [];
              const updatedHistory = [...historyItemsToCreate, ...currentHistory];

              return {
                ...c,
                status: c.status === 'archived' ? 'active' : c.status, // negocio ganado: el cliente vuelve (§41.7)
                hubspotCompanyId: c.hubspotCompanyId || opp.hubspotCompanyId || undefined,
                driveFolderUrl: c.driveFolderUrl || opp.driveFolderUrl || null,
                accountManagerId: c.accountManagerName ? c.accountManagerId : defaultAccountManager?.id,
                accountManagerName: c.accountManagerName || defaultAccountManager?.name,
                taxEntities: updatedTaxEntities,
                projectsCount: (c.projectsCount || 0) + projectsToCreate.length,
                activeProjectsCount: (c.activeProjectsCount || 0) + projectsToCreate.length,
                projectsHistory: updatedHistory
              };
            }
            return c;
          })
        );
      }
    }

    // Agregar proyectos a la lista
    setProjectsList((prev) => [...projectsToCreate, ...prev]);

    // Agregar tareas operativas
    if (newTasksToCreate.length > 0) {
      setTasks((prev) => [...newTasksToCreate, ...prev]);
    }

    // Actualizar negocio a ganada y vincularla a los proyectos
    const mainCreatedProjectId = projectsToCreate[0]?.id || `prj-${Date.now()}`;

    const updatedOpp: NewBusinessOpportunity = {
      ...opp,
      status: 'won',
      convertedProjectId: mainCreatedProjectId,
      convertedAt: new Date().toISOString(),
      clientId: resolvedClientId,
      quotes: opp.quotes.map((q) =>
        q.id === quote.id
          ? {
              ...q,
              status: 'approved',
              convertedToProjectId: mainCreatedProjectId,
              commercialStructure: q.commercialStructure?.map((item) => ({
                ...item,
                approved: (payload.approvedServiceIds || []).includes(item.serviceId)
              }))
            }
          : q
      )
    };

    setOpportunities((prev) =>
      prev.map((o) => (o.id === opp.id ? updatedOpp : o))
    );

    setSelectedProjectIdForView(mainCreatedProjectId);
  };

  // Guardar cotización en negocio existente de New Business
  const handleSaveQuoteToOpportunity = (opportunityId: string, quote: QuoteProposal) => {
    const current = getOperationalQuote(opportunities.find((item) => item.id === opportunityId));
    const targetQuoteId = current?.id || quote.id;
    const importedTemplate = productTemplates.find((item) => item.id === quote.templateId);
    // Semanas precargadas desde la plantilla (editables por el líder)
    const service = serviceDraftFromTemplate(importedTemplate, quote.id,
      quote.deliverables.map((_, index) => `qdel-import-${quote.id}-${index}`));
    setScopeUi((previous) => ({ ...previous, [targetQuoteId]: { saved: false,
      services: [...(previous[targetQuoteId]?.services || []).filter((item) => item.id !== service.id), service] } }));
    setOpportunities((prev) =>
      prev.map((opp) => {
        if (opp.id === opportunityId) {
          const current = getOperationalQuote(opp);
          const suggested = suggestActivityOwners(quote.deliverables, usersWithLoad, current?.deliverables || []);
          const imported = suggested.map((del, index) => {
            const id = `qdel-import-${quote.id}-${index}`;
            return { ...del, id, quoteId: current?.id || quote.id,
              order: (current?.deliverables.length || 0) + index + 1,
              roleBudgets: del.roleBudgets.map((budget, budgetIndex) => ({ ...budget,
                id: `${id}-rb-${budgetIndex}`, quoteDeliverableId: id })),
              backlogItems: del.backlogItems.map((activity, activityIndex) => ({ ...activity,
                id: `${id}-act-${activityIndex}`, quoteDeliverableId: id, order: activityIndex + 1,
                suggestedUserId: activity.suggestedUserId, suggestedUserName: activity.suggestedUserName })) };
          });
          const deliverables = [...(current?.deliverables || []), ...imported];
          const updatedQuote: QuoteProposal = { ...(current || quote), deliverables,
            totalHoursRollup: deliverables.reduce((total, del) => total + del.backlogItems.reduce((sum, activity) => sum + activity.estimatedHours, 0), 0),
            updatedAt: new Date().toISOString() };
          return {
            ...withOperationalQuote(opp, updatedQuote),
            updatedAt: new Date().toISOString()
          };
        }
        return opp;
      })
    );
  };

  // Crear nuevo negocio a partir de Brief/Prospecto y adjuntar la cotización inmediatamente
  const handleCreateOpportunityWithQuote = (
    opportunityData: {
      title: string;
      prospectAccountName?: string;
      leadUserId: string;
      leadUserName?: string;
    },
    quote: QuoteProposal
  ) => {
    const mainLead = users.find((user) => user.id === opportunityData.leadUserId && isEligibleScopingLeader(user));
    if (!mainLead) return;
    const newOpportunityId = quote.opportunityId || `opp-${Date.now()}`;
    const finalizedQuote: QuoteProposal = {
      ...quote,
      deliverables: quote.templateId ? suggestActivityOwners(quote.deliverables, usersWithLoad) : quote.deliverables,
      opportunityId: newOpportunityId
    };

    if (quote.templateId) {
      const importedTemplate = productTemplates.find((item) => item.id === quote.templateId);
      setScopeUi((previous) => ({ ...previous, [finalizedQuote.id]: { saved: false, services: [
        serviceDraftFromTemplate(importedTemplate, quote.id, quote.deliverables.map((item) => item.id))
      ] } }));
    }
    const newOpp: NewBusinessOpportunity = {
      id: newOpportunityId,
      title: opportunityData.title,
      type: 'new_client',
      prospectAccountName: opportunityData.prospectAccountName || 'Prospecto New Business',
      leadUserId: mainLead.id,
      leadUserName: mainLead.name,
      status: 'quoting',
      quotes: [finalizedQuote],
      createdAt: new Date().toISOString().split('T')[0],
      updatedAt: new Date().toISOString().split('T')[0],
      briefSummary: 'Negocio generado desde plantilla.'
    };

    setOpportunities((prev) => [newOpp, ...prev]);
  };

  // Add task
  /**
   * Aviso de asignación (§15.2, 27 Nov 2026): le llega a la persona asignada, no a todos, con el texto de
   * producción: «{Quién} te asignó "{Tarea}" ({Cliente} · {Proyecto}). Prioridad {P}, entrega {fecha}.»
   * Al hacer clic abre la tarea. No avisa a quien se asigna a sí mismo.
   */
  const notifyAssignment = (task: TaskItem, people: { id?: string; name?: string }[], when?: string, by = currentUser?.name || 'Alguien') => {
    const ids = Array.from(
      new Set(
        people
          .map((p) => p.id || users.find((u) => u.name.toLowerCase() === (p.name || '').toLowerCase())?.id)
          .filter((id): id is string => Boolean(id) && (id !== currentUser?.id || by === 'ECO'))
      )
    );
    if (ids.length === 0) return;
    const prio =
      task.priority === 'urgent' ? 'Urgente'
      : task.priority === 'High' || task.priority === 'high' ? 'Alta'
      : task.priority === 'Low' || task.priority === 'low' ? 'Baja'
      : 'Media';
    const due = /^\d{4}-\d{2}-\d{2}/.test(task.dueDate || '')
      ? new Date(`${task.dueDate!.slice(0, 10)}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' })
      : '';
    const where = [task.clientName, task.projectName].filter(Boolean).join(' · ');
    setActiveAlerts((prev) => [
      {
        id: `alt-asig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'ASIGNACIÓN',
        title: `${by === 'ECO' ? by : callName(by, users)} te asignó «${task.title}»`,
        client: task.clientName || 'ECO',
        description: `${where ? `${where}. ` : ''}Prioridad ${prio}${due ? `, entrega ${due}` : ''}.${when ? ` Está en tu agenda para ${when}.` : ''}`,
        impactLevel: prio === 'Alta' || prio === 'Urgente' ? 'alto' : 'medio',
        severity: prio === 'Alta' || prio === 'Urgente' ? 'high' : 'info',
        read: false,
        timeAgo: 'Ahora',
        date: 'Hoy',
        recipientUserIds: ids,
        taskId: task.id
      },
      ...prev
    ]);
  };

  /** Varias tareas de una vez (preparar el mes, importar): cada persona recibe un solo aviso, no uno por tarea (§56.6). */
  const notifyAssignments = (items: { task: TaskItem; people: { id?: string; name?: string }[] }[], by = currentUser?.name || 'Alguien') => {
    const byPerson = new Map<string, TaskItem[]>();
    items.forEach(({ task, people }) => {
      const ids = new Set(people.map((p) => p.id || users.find((u) => u.name.toLowerCase() === (p.name || '').toLowerCase())?.id));
      ids.forEach((id) => { if (id && (id !== currentUser?.id || by === 'ECO')) byPerson.set(id, [...(byPerson.get(id) || []), task]); });
    });
    const grouped: OperationalAlert[] = [];
    byPerson.forEach((list, id) => {
      if (list.length === 1) { notifyAssignment(list[0], [{ id }], undefined, by); return; }
      const places = Array.from(new Set(list.map((t) => [t.clientName, t.projectName].filter(Boolean).join(' · '))));
      grouped.push({
        id: `alt-asig-${Date.now()}-${id}`,
        type: 'ASIGNACIÓN',
        title: `Tienes ${list.length} tareas nuevas`,
        client: list[0].clientName || 'ECO',
        description: `${by} te asignó ${list.length} tareas${places.length === 1 ? ` en ${places[0]}` : ''}: ${list.slice(0, 2).map((t) => `«${t.title}»`).join(', ')}${list.length > 2 ? ` y ${list.length - 2} más` : ''}.`,
        impactLevel: 'medio',
        severity: 'info',
        read: false,
        timeAgo: 'Ahora',
        date: 'Hoy',
        recipientUserIds: [id],
        view: 'capacidad'
      });
    });
    if (grouped.length) setActiveAlerts((prev) => [...grouped, ...prev]);
  };

  /**
   * Margen operativo por debajo del 25 % (reunión con Ana, 4 Dic 2026): al guardar la cotización le llega
   * un aviso a Dirección para aprobarla; al aprobarla, le llega a quien la pidió.
   */
  /**
   * Webhook de HubSpot para un negocio que ECO no conocía (§35.13, 5 Dic 2026). Si no existe, nace en
   * New Business con su etapa («Ganado en HubSpot · sin alcance en ECO») y avisa a Comercial y Dirección.
   * Si ya existe, refleja la etapa nueva (también si lo devuelven). Si ya quedó unido a un servicio, mueve
   * ese servicio y recalcula el estado del negocio, mientras no se haya convertido en proyecto.
   */
  const handleHubspotDealWebhook = (d: { dealId: string; dealName: string; companyName: string; stage: HubSpotDealStage; amount?: number; ownerName?: string }) => {
    const now = new Date().toISOString();
    const isWonStage = (st?: string) => st === 'Cierre ganado' || st === 'Información enviada para facturación';
    const existing = opportunities.find((o) => o.hubspotOrphanDeal?.dealId === d.dealId);
    const executives = users.filter((u) => u.accessLevel === 'executive' || u.accessLevel === 'system_admin').map((u) => u.id);
    const commercialIds = (ownerName?: string) => {
      const byOwner = users.filter((u) => ownerName && u.name.toLowerCase() === ownerName.toLowerCase()).map((u) => u.id);
      return byOwner.length ? byOwner : users.filter((u) => u.accessLevel === 'commercial').map((u) => u.id);
    };
    let oppId = existing?.id || `opp-hs-${Date.now()}`;
    if (existing) {
      const od = existing.hubspotOrphanDeal!;
      if (od.stage === d.stage) return;
      setOpportunities((prev) => prev.map((o) => {
        if (o.id !== existing.id) return o;
        const nextOrphan = { ...od, stage: d.stage, history: [...od.history, { stage: d.stage, at: now }] };
        if (!od.linkedServiceId) return { ...o, hubspotOrphanDeal: nextOrphan, updatedAt: now };
        const quotes = o.quotes.map((q) => ({
          ...q,
          commercialStructure: q.commercialStructure?.map((s) => (s.hubspotDealId === d.dealId ? { ...s, hubspotDealStage: d.stage } : s))
        }));
        // Todos los servicios de la cotización vigente, también los que aún no tienen negocio en HubSpot (§68.1)
        const services = getOperationalQuote({ ...o, quotes })?.commercialStructure || [];
        // El estado sale de las etapas: ganado, perdido, propuesta enviada o cotizado (§68)
        const status = statusFromStages(o.status, services.map((s) => s.hubspotDealStage), { converted: Boolean(o.convertedProjectId), changed: true });
        return {
          ...o,
          quotes,
          status,
          hubspotOrphanDeal: nextOrphan,
          ...(status === 'won' && o.status !== 'won' ? { wonViaHubspotAt: now, wonCelebrationSeenBy: [] } : {}),
          updatedAt: now
        };
      }));
    } else {
      const clientMatch = clients.find((c) => c.name.toLowerCase().trim() === d.companyName.toLowerCase().trim()) || null;
      const quoteId = `quote-${oppId}`;
      const newOpp: NewBusinessOpportunity = {
        id: oppId,
        title: d.dealName,
        type: clientMatch ? 'upsell' : 'new_client',
        clientId: clientMatch ? clientMatch.id : null,
        prospectAccountName: d.companyName,
        leadUserId: '',
        leadUserIds: [],
        leadUserName: 'Sin asignar',
        commercialOwner: d.ownerName || users.find((u) => u.accessLevel === 'commercial')?.name || '',
        // La empresa viene asociada al negocio en HubSpot: queda vinculada desde el inicio
        hubspotCompanyId: `hs-co-${d.companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        hubspotContactId: null,
        hubspotBriefNoteId: null,
        hubspotDealStage: null,
        status: 'discovery',
        briefSummary: `Llegó desde HubSpot (${d.stage}) sin alcance ni cotización en ECO.`,
        quotes: [{ id: quoteId, opportunityId: oppId, versionLabel: 'V1 - Alcance Base', order: 1, status: 'draft', deliverables: [], totalHoursRollup: 0, createdAt: now, updatedAt: now }],
        startConditions: {
          contractSignedRequired: true, contractSignedCompleted: false, downPaymentRequired: 'required', downPaymentPercentage: 50,
          downPaymentReceived: false, fiscalDocsRequiredBeforeBilling: true, fiscalDocsCompleted: false, onboardingCompleted: false
        },
        hubspotOrphanDeal: { dealId: d.dealId, dealName: d.dealName, companyName: d.companyName, ownerName: d.ownerName, amount: d.amount, stage: d.stage, receivedAt: now, history: [{ stage: d.stage, at: now }] },
        createdAt: now,
        updatedAt: now
      };
      setOpportunities((prev) => [newOpp, ...prev]);
    }
    const ownerName = existing ? getCommercialOwnerName(existing, users) : d.ownerName;
    const recipients = Array.from(new Set([...(ownerName || '').split(',').flatMap((n) => commercialIds(n.trim())), ...executives]));
    const linked = Boolean(existing?.hubspotOrphanDeal?.linkedServiceId);
    setActiveAlerts((prev) => [
      {
        id: `alt-hs-orphan-${d.dealId}-${Date.now()}`,
        type: 'RENTABILIDAD',
        title: !existing
          ? (isWonStage(d.stage) ? `Ganado en HubSpot sin alcance en ECO: ${d.dealName}` : `Negocio nuevo desde HubSpot: ${d.dealName}`)
          : `${d.dealName} pasó a «${d.stage}» en HubSpot`,
        client: d.companyName,
        description: !existing
          ? `Se ${isWonStage(d.stage) ? 'marcó ganado' : 'creó'} directo en HubSpot y no pasó por ECO. Está en New Business: baja el alcance y cotiza, o únelo al negocio de ECO que corresponde.`
          : linked
            ? `ECO actualizó la etapa del servicio unido a este negocio.`
            : `Sigue sin alcance en ECO. La etapa se actualizó en New Business.`,
        impactLevel: isWonStage(d.stage) ? 'alto' : 'medio',
        severity: isWonStage(d.stage) ? 'high' : 'info',
        read: false,
        timeAgo: 'Ahora',
        date: 'Hoy',
        recipientUserIds: recipients,
        opportunityId: oppId
      },
      ...prev
    ]);
  };

  // Solo QA del prototipo: simula el webhook de HubSpot de un negocio que ECO no conocía
  useEffect(() => {
    const onQa = (event: Event) => handleHubspotDealWebhook((event as CustomEvent).detail);
    window.addEventListener('eco:qa-hubspot-deal', onQa);
    return () => window.removeEventListener('eco:qa-hubspot-deal', onQa);
  });

  /** Une un negocio que llegó solo desde HubSpot a un negocio de ECO del mismo cliente (§35.13). */
  const handleMergeHubspotOrphan = (orphanId: string, targetId: string) => {
    setOpportunities((prev) => {
      const orphan = prev.find((o) => o.id === orphanId);
      if (!orphan?.hubspotOrphanDeal) return prev;
      return prev
        .filter((o) => o.id !== orphanId)
        .map((o) => (o.id === targetId ? { ...o, hubspotOrphanDeal: orphan.hubspotOrphanDeal, updatedAt: new Date().toISOString() } : o));
    });
  };

  const handleMarginApprovalEvent = (event: MarginApprovalEvent) => {
    const opp = event.opportunity;
    const clientName = clients.find((c) => c.id === opp.clientId)?.name || opp.prospectAccountName || 'ECO';
    const dealName = opp.title || clientName;
    const byName = (name?: string) => users.filter((u) => name && u.name.toLowerCase() === name.toLowerCase()).map((u) => u.id);
    // Dirección = nivel executive; también system_admin (si en producción Ana está como administradora, igual le llega)
    const recipients = event.kind === 'requested'
      ? users.filter((u) => u.accessLevel === 'executive' || u.accessLevel === 'system_admin').map((u) => u.id)
      : Array.from(new Set([
          ...getCommercialOwnerName(opp, users).split(',').flatMap((n) => byName(n.trim())),
          ...byName(event.requestedBy)
        ]));
    if (recipients.length === 0) return;
    const byMargin = event.reasons.includes('margen');
    const byRequest = event.reasons.includes('comercial');
    const why = [byMargin ? `margen operativo de ${event.marginPercent} % (mínimo sin aprobación: 25 %)` : '', byRequest ? `motivo: ${event.note || 'pedida por Comercial'}` : ''].filter(Boolean).join('; ');
    setActiveAlerts((prev) => [
      {
        id: `alt-approval-${event.kind}-${opp.id}-${Date.now()}`,
        type: 'RENTABILIDAD',
        title: event.kind === 'requested'
          ? (byMargin && !byRequest ? `Margen de ${event.marginPercent} % en ${dealName}: necesita tu aprobación` : `${dealName}: ${event.requestedBy || 'Comercial'} pide tu aprobación`)
          : `Cotización aprobada en ${dealName}`,
        client: clientName,
        description: event.kind === 'requested'
          ? `${event.requestedBy || 'Comercial'} guardó la cotización y necesita tu aprobación: ${why}. Hasta que la apruebes no se puede marcar como ganada.`
          : `${event.approvedBy || 'Dirección'} aprobó la cotización (${why}). Ya puedes enviarla y marcar el negocio como ganado.`,
        impactLevel: event.kind === 'requested' ? 'alto' : 'medio',
        severity: event.kind === 'requested' ? 'high' : 'info',
        read: false,
        timeAgo: 'Ahora',
        date: 'Hoy',
        recipientUserIds: recipients,
        opportunityId: opp.id
      },
      ...prev
    ]);
  };

  /**
   * «Se habilita cuando termine…» (27 Nov 2026): cuando terminan todas las tareas que otra espera, a quien
   * la hace le llega «Ya puedes empezar». Reemplaza el «go» que se daba por Google Chat.
   */
  const notifyUnlocked = (finishedIds: string[], next: TaskItem[]) => {
    const unlocked = new Map<string, TaskItem>();
    finishedIds.forEach((fid) => tasksUnlockedBy(fid, next).forEach((t) => unlocked.set(t.id, t)));
    unlocked.forEach((t) => {
      const who = t.assignee?.id || users.find((u) => u.name.toLowerCase() === (t.assignee?.name || '').toLowerCase())?.id;
      // Si es quien acaba de terminar la anterior, ya se lo dice su aviso de entrega (§66.1)
      if (!who || who === currentUser?.id) return;
      const preds = predecessorsOf(t, next).map((p) => p.title);
      setActiveAlerts((prev) => [
        {
          id: `alt-go-${t.id}-${Date.now()}`,
          type: 'ASIGNACIÓN',
          title: `Ya puedes empezar «${t.title}»`,
          client: t.clientName || 'ECO',
          description: `Terminó lo que esperaba: ${preds.join(' y ')}.${t.projectName ? ` (${t.projectName})` : ''}`,
          impactLevel: 'medio',
          severity: 'info',
          read: false,
          timeAgo: 'Ahora',
          date: 'Hoy',
          recipientUserIds: [who],
          taskId: t.id
        },
        ...prev
      ]);
    });
  };

  /** Lo que ya se avisó por otro camino en esta misma acción: la entrega con su texto, o la aprobación con su mensaje. */
  const announced = useRef(new Set<string>());
  /**
   * Una tarea se entregó o se completó, desde donde sea (la tarea, el proyecto o el tablero): le llega a quien le
   * sirve saberlo (§67). Nunca a quien lo hizo.
   */
  function announceStatus(before: TaskItem, status: TaskStatus) {
    const to = normalizeTaskStatus(status);
    const from = normalizeTaskStatus(before.status);
    if (to === from) return;
    if (announced.current.delete(`${before.id}|${to === 'completed' ? 'Done' : 'Review'}`)) return;
    const project = projectOfTask(before);
    const leads: { id?: string; name?: string }[] = before.projectLead ? [before.projectLead] : (project?.responsibleNames?.length ? project.responsibleNames : [project?.leadName]).map((name) => ({ name }));
    const tell = (people: ({ id?: string; name?: string } | null | undefined)[], title: string, description: string, type: OperationalAlert['type']) => {
      const ids = Array.from(new Set(people.map((p) => (p?.id && users.some((u) => u.id === p.id)) ? p.id : users.find((u) => u.name.toLowerCase() === (p?.name || '').replace(/\s*\(.*?\)\s*/g, '').trim().toLowerCase())?.id)))
        .filter((id): id is string => Boolean(id) && id !== currentUser?.id);
      if (ids.length) setActiveAlerts((prev) => [...ids.map((id): OperationalAlert => ({
        id: `alt-st-${Date.now()}-${before.id}-${id}`, type, title, client: before.clientName || 'ECO', description,
        impactLevel: 'medio', severity: 'info', read: false, timeAgo: 'Ahora', date: 'Hoy', recipientUserIds: [id], taskId: before.id
      })), ...prev]);
    };
    if (to === 'in_review') {
      tell([...taskReviewers({ ...before, status: 'Review' }), ...leads.filter((l) => !isCoveredNow(before, l.name))], `${myFirstName} entregó «${before.title}»`, 'Está lista para revisar.', 'REVISIÓN');
    } else if (to === 'completed') {
      // Completarla estando en revisión es aprobarla: llega igual que desde la tarea (§66.2)
      if (from === 'in_review' && !isMyTask(before)) {
        notifyComment(before, { id: `sys-${Date.now()}`, content: '', authorName: currentUser?.name || 'ECO', authorInitials: '', timestamp: 'Ahora mismo', approval: { first: approvedFirstTime(before), ...(before.clientReview ? { byClient: true } : {}) } });
        return;
      }
      tell([...peopleOf(before).map((id) => ({ id })), ...leads], `${myFirstName} completó «${before.title}»`, before.projectName || 'Tarea completada', 'ASIGNACIÓN');
    }
  }

  /** Tareas guardadas desde un proyecto: avisa a quien queda como responsable de una tarea nueva o reasignada. */
  const handleProjectTasksUpdate = (next: TaskItem[]) => {
    const prevById = new Map(tasks.map((t) => [t.id, t] as const));
    const finished: string[] = [];
    const assigned: { task: TaskItem; people: { id?: string; name?: string }[] }[] = [];
    next.forEach((t) => {
      const before = prevById.get(t.id);
      const who = (x?: TaskItem) => (x?.assignee?.name || '').toLowerCase();
      // Primer mes de un fee: la tarea ya existía, pero hasta ahora no estaba en ningún mes
      const placed = before && !before.cycleKey && !before.repeatsMonthly && t.cycleKey && t.repeatsMonthly;
      if (!before || placed) assigned.push({ task: t, people: [t.assignee, ...(t.collaborators || [])].filter(Boolean) as { id?: string; name?: string }[] });
      else {
        const names = (x: TaskItem) => [x.assignee?.name, ...(x.collaborators || []).map((c) => c?.name)].filter((n): n is string => Boolean(n && n !== '-'));
        const [was, now] = [names(before), names(t)];
        const added = now.filter((n) => !was.includes(n));
        if (added.length) assigned.push({ task: t, people: added.map((name) => ({ name })) });
        was.filter((n) => !now.includes(n)).forEach((n) => (who(t) && who(t) !== who(before) && n === before.assignee?.name ? notifyHandedOver(t, n, t.assignee!.name) : notifyLeft(t, n)));
        if (t.status !== before.status) announceStatus(before, t.status);
      }
      if (before && !isTaskFinished(before) && isTaskFinished(t)) finished.push(t.id);
    });
    setTasks(next);
    notifyAssignments(assigned);
    if (finished.length) notifyUnlocked(finished, next);
  };

  // Si nadie preparó el mes, el primer día ECO crea las que se repiten (§56.6). En producción lo hace el servidor
  const autoPrepared = useRef(new Set<string>());
  useEffect(() => {
    const today = toIsoLocal(new Date());
    const made = projectsList.filter(isOpenProject).flatMap((project) => {
      const result = autoPrepareMonth({ project, tasks: tasks.filter((t) => t.projectId === project.id), users, todayIso: today });
      const key = result && `${project.id}|${result.monthKey}`;
      if (!key || autoPrepared.current.has(key)) return [];
      autoPrepared.current.add(key);
      return [{ project, result }];
    });
    if (made.length === 0) return;
    const placed = new Map(made.flatMap(({ result }) => result.placed).map((t) => [t.id, t]));
    const created = made.flatMap(({ result }) => result.created);
    setTasks((prev) => [...prev.map((t) => placed.get(t.id) || t), ...created]);
    setProjectsList((prev) => prev.map((p) => {
      const mine = made.find(({ project }) => project.id === p.id)?.result;
      return mine ? { ...p, deliverables: mine.deliverables, preparedMonths: [...(p.preparedMonths || []), mine.monthKey] } : p;
    }));
    notifyAssignments([...placed.values(), ...created].map((task) => ({ task, people: [task.assignee, ...(task.collaborators || [])] })), 'ECO');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectsList, tasks, users]);

  // Crear tareas (27 Nov 2026): solo quien tiene «crear» en Tareas (líder, Comercial, Relación con clientes,
  // system_admin). El colaborador ejecuta lo que se cotizó y planeó; si falta algo, lo pide a su líder.
  const canCreateTasks = !currentUser || can(currentUser, 'create', 'tareas');
  // Nuevo proyecto solo con `proyectos:create` (líder, system_admin); Comercial crea proyectos al convertir un negocio
  const canCreateProjects = !currentUser || can(currentUser, 'create', 'proyectos');

  // Acceso (22 Dic 2026, §39.4): el proyecto completo lo ven sus responsables; quien solo tiene una tarea, esa tarea
  const projectOfTask = useMemo(() => makeTaskProjectResolver(projectsList), [projectsList]);
  const visibleProjects = useMemo(() => projectsList.filter((p) => canViewProject(currentUser, p)), [projectsList, currentUser]);
  const canSeeProject = useCallback((p: Partial<ProjectSummaryItem>) => canViewProject(currentUser, p), [currentUser]);
  const visibleTasks = useMemo(
    () => tasks.filter((t) => canViewTask(currentUser, t, projectOfTask(t))),
    [tasks, currentUser, projectOfTask]
  );

  /** Tareas donde la persona es colaboradora; revisar o seguir no cuenta. */
  const isMyTask = useMemo(() => {
    const matches = makePersonMatcher(currentUser, users);
    return (t: TaskItem) => isTaskOwner(t, currentUser, matches);
  }, [currentUser, users]);

  /** Avisa un comentario nuevo: en Mi Día y en la campana de cada persona (§47.2). */
  const notifyComment = (task: TaskItem, comment: TaskComment) => {
    const to = commentRecipients(task, comment, users, currentUser?.id);
    if (!to.length) return;
    const author = currentUser?.name || comment.authorName;
    const text = commentSnippet(comment.content);
    const fresh: UnreadComment[] = to.map((userId) => ({ id: comment.id, taskId: task.id, userId, author, text, approval: comment.approval }));
    setUnreadComments((prev) => [...prev, ...fresh]);
    setActiveAlerts((prev) => [
      // Uno por persona: leerlo una no lo marca leído para las demás
      ...fresh.map((c) => commentAlert(c, task)),
      ...prev
    ]);
  };

  /** El mensaje de quien aprobó (§66.2) va en el mismo aviso. Si la persona ya lo había leído, vuelve a quedar sin leer. */
  const handlePraise = (taskId: string, commentId: string, praise: string) => {
    const task = tasks.find((t) => t.id === taskId);
    const comment = task?.messages?.find((m) => m.id === commentId);
    if (!task || !comment) return;
    setUnreadComments((prev) => prev.filter((c) => c.id !== commentId));
    setActiveAlerts((prev) => prev.filter((a) => !a.id.startsWith(`alt-com-${commentId}-`)));
    notifyComment(task, { ...comment, content: praise, approval: { first: Boolean(comment.approval?.first), praise } });
  };

  // Al abrir la tarea en sus comentarios quedan leídos (no si entró directo a entregar)
  const openDetailId = isTaskDetailModalOpen ? selectedTaskForDetail?.id : undefined;
  useEffect(() => {
    if (!openDetailId || taskDetailFocus === 'entregables') return;
    const isRead = (c: UnreadComment) => c.taskId === openDetailId && c.userId === currentUser?.id;
    if (!unreadComments.some(isRead)) return;
    setUnreadComments((prev) => prev.filter((c) => !isRead(c)));
    setActiveAlerts((prev) => markRead(prev, currentUser?.id, (a) => a.type === 'COMENTARIO' && a.taskId === openDetailId));
  }, [openDetailId, taskDetailFocus, currentUser?.id, unreadComments]);
  // Los demás avisos de esa tarea (entregada, asignada, movida) quedan leídos con solo abrirla (§67)
  useEffect(() => {
    if (openDetailId) setActiveAlerts((prev) => markRead(prev, currentUser?.id, (a) => a.type !== 'COMENTARIO' && a.taskId === openDetailId));
  }, [openDetailId, currentUser?.id]);
  const commentThreads = unreadThreads(unreadComments, currentUser?.id);

  // «¿Estás trabajando en esta tarea?»: una vez al día por tarea, con la tarea abierta un rato (§47.3)
  const openDetailTask = openDetailId ? tasks.find((t) => t.id === openDetailId) : undefined;
  const mayAskFocus =
    taskDetailFocus !== 'entregables' &&
    canAskFocus(openDetailTask, { isMine: Boolean(openDetailTask && isMyTask(openDetailTask)), activeTaskId: activeTimer?.taskId });
  useEffect(() => {
    setFocusAskTaskId(null);
    if (!mayAskFocus || !openDetailId) return;
    const key = `${currentUser?.id}|${toIsoLocal(new Date())}|${openDetailId}`;
    if (focusAsked.current.has(key)) return;
    const t = setTimeout(() => { focusAsked.current.add(key); setFocusAskTaskId(openDetailId); }, ASK_AFTER_SECONDS * 1000);
    return () => clearTimeout(t);
  }, [mayAskFocus, openDetailId, currentUser?.id]);
  const focusNotice = focusAskTaskId && openDetailTask?.id === focusAskTaskId && mayAskFocus ? (
    <EcoNotice
      testId="focus-ask"
      onDismiss={() => setFocusAskTaskId(null)}
      inline
      title={activeTimer ? '¿Cambiaste a esta tarea?' : '¿Estás trabajando en esta tarea?'}
      detail={activeTimer ? `El cronómetro va en «${activeTimer.taskTitle}».` : 'Si dices que sí, empiezo a contar el tiempo.'}
      secondary={{ label: 'Solo la miraba', onClick: () => setFocusAskTaskId(null) }}
      primary={{
        label: activeTimer ? 'Sí, cambiar' : 'Sí, iniciar',
        onClick: () => {
          setFocusAskTaskId(null);
          // Con otra tarea en curso, primero revisa y guarda ese tiempo
          if (activeTimer) { setQueuedTaskAfterStop(openDetailTask); handleStopTimer(); } else startTimerForTask(openDetailTask);
        }
      }}
    />
  ) : null;

  // «¿Sigues en…?» cada 2 horas de cronómetro
  const askStillOn = Boolean(
    activeTimer && !isStopTimerModalOpen && !isAssistedRecoveryOpen &&
    shouldConfirmTimer(activeTimer.elapsedSeconds, activeTimer.isPaused, timerConfirmed?.startTime === activeTimer.startTime ? timerConfirmed.seconds : 0)
  );
  // El momento de entregar, en todas las pantallas (§50.6 y §66.1). En Mi Día no dice qué sigue: ya lo dice la tarjeta.
  const modalOpen = isTaskDetailModalOpen || isStopTimerModalOpen || isAssistedRecoveryOpen || isConflictModalOpen || isManualLogModalOpen || isTimerSummaryOpen;
  const followUpId = followUp?.userId === currentUser?.id && !modalOpen ? followUp?.taskId : undefined;
  const nextUp = useMemo(() => {
    const done = followUpId ? tasks.find((t) => t.id === followUpId) : undefined;
    // Si la devolvieron a trabajo, ya no hay nada que contar
    if (!done || (!done.completed && done.status !== 'Review')) return null;
    const matches = makePersonMatcher(currentUser, users);
    const relationOf = (t: TaskItem) => getTaskRelation(t, currentUser, matches);
    const todayIso = toIsoLocal(new Date());
    const activeTaskId = activeTimer?.taskId;
    const agenda = buildLoadContext({ allTasks: tasks, users, absences: absenceEvents, timeLogs }).agendaOf(currentUser?.id || '');
    const { today, upcoming } = myDayTasks(tasks, { relationOf, activeTaskId, todayIso });
    return nextUpNotice(done, planDayBlocks(today, upcoming, { relationOf, activeTaskId, todayIso, hoursTodayOf: (t) => agenda.byTask.get(t.id)?.get(todayIso) || 0, order: dayOrders[dayOrderKey(currentUser?.id || '', todayIso)] }), { tasks, activeTaskId, me: currentUser?.name, inMyDay: currentView === 'mi-dia' });
  }, [followUpId, tasks, users, currentUser, absenceEvents, timeLogs, activeTimer?.taskId, currentView, dayOrders]);
  // Suena una vez por entrega. Si era lo último de hoy, el castor celebra, una sola vez al día
  const celebrated = useRef<typeof followUp>(null);
  const nextUpShown = Boolean(nextUp);
  const nextUpDayDone = Boolean(nextUp?.dayDone);
  useEffect(() => {
    if (!nextUpShown || celebrated.current === followUp) return;
    celebrated.current = followUp;
    playDoneSound();
    if (nextUpDayDone && claimDayCelebration(currentUser?.id, toIsoLocal(new Date()))) {
      window.dispatchEvent(new CustomEvent('orbit-mascot-reaction', { detail: { action: 'celebrate', phrase: '¡Eso! Lo de hoy ya está 🎉', silent: true } }));
    }
  }, [nextUpShown, nextUpDayDone, followUp, currentUser?.id]);

  const [isDayCloseOpen, setIsDayCloseOpen] = useState(false);
  // La notificación es la campana con su punto rojo (§67). Además, un comentario o una aprobación sale en pantalla fuera de Mi Día (§47.2)
  const [shownAlerts, setShownAlerts] = useState<Set<string>>(loadShown);
  const popup = useMemo(() => (modalOpen || isDayCloseOpen || currentView === 'mi-dia' ? null : nextPopup(activeAlerts, currentUser?.id, shownAlerts)), [modalOpen, isDayCloseOpen, currentView, activeAlerts, currentUser?.id, shownAlerts]);
  const dismissPopup = (ids: string[]) => setShownAlerts((prev) => {
    const next = new Set([...prev, ...ids.map((id) => `${currentUser?.id}|${id}`)]);
    saveShown(next);
    return next;
  });
  /** Abrir un aviso, desde la campana o desde la pantalla: lleva a su tarea, su negocio o su módulo, y queda leído. */
  const openAlert = (alert: OperationalAlert) => {
    setActiveAlerts((prev) => markRead(prev, currentUser?.id, (a) => a.id === alert.id));
    if (alert.taskId && tasks.some((t) => t.id === alert.taskId)) { handleOpenTaskDetail(alert.taskId); return; }
    if (alert.view) { handleSelectView(alert.view); return; }
    if (!alert.opportunityId) { handleSelectView('dashboard'); return; }
    // Aviso de margen: abre la cotización del negocio
    handleSelectView('new-business');
    setNewBusinessFocus({ id: alert.opportunityId, tab: alert.opportunityTab || 'cotizacion', nonce: Date.now() });
  };

  /** Primer día del mes que se está viendo en un proyecto por meses. */
  const monthStartOf = (projectId?: string, monthKey?: string) => (monthKey ? monthStartDate(monthKey, projectsList.find((p) => p.id === projectId)?.contractStartDate) : undefined);

  // Varias tareas de una vez (§37.2): en un proyecto interno, una tarea por participante. El entregable nuevo
  // se crea una sola vez y todas quedan en el mismo entregable y el mismo mes.
  const handleAddTask = (input: TaskItem | TaskItem[]) => {
    const list = Array.isArray(input) ? input : [input];
    if (list.length === 0) return undefined;
    const first = addOneTask(list[0]);
    list.slice(1).forEach((t) => addOneTask({ ...t, projectId: first.projectId, deliverableId: first.deliverableId, cycleKey: first.cycleKey }));
    return list.length === 1 ? first : undefined;
  };

  const addOneTask = (newTask: TaskItem): TaskItem => {
    // Queda quién la creó: puede eliminarla mientras no tenga horas ni esté entregada (26 Nov 2026)
    let stamped: TaskItem = newTask.createdByUserId ? newTask : { ...newTask, createdByUserId: currentUser?.id, createdByName: currentUser?.name };
    // Vincular al proyecto y a su entregable (27 Nov 2026). «Nueva tarea» guardaba solo el nombre del entregable
    // y la tarea no aparecía dentro del entregable en Proyecto › Tareas. Si el entregable es nuevo, se crea.
    const prj = projectsList.find((p) => p.id === stamped.projectId) || projectsList.find((p) => p.name.toLowerCase() === (stamped.projectName || '').toLowerCase());
    if (prj) {
      stamped = { ...stamped, projectId: prj.id, clientId: stamped.clientId || prj.clientId };
      const frenteName = (stamped.frente || '').trim();
      if (!stamped.deliverableId && frenteName) {
        const existing = (prj.deliverables || []).find((d) => d.name.trim().toLowerCase() === frenteName.toLowerCase());
        if (existing) {
          stamped = { ...stamped, deliverableId: existing.id };
        } else {
          const newDel: ProjectDeliverable = {
            id: `del-${prj.id}-${Date.now()}`,
            projectId: prj.id,
            name: frenteName,
            order: (prj.deliverables || []).length + 1,
            monthKey: runsByMonth(prj) ? stamped.cycleKey || taskCycleKey(stamped, prj.contractStartDate) : undefined,
            status: 'pending',
            roleBudgets: [],
            totalQuotedHours: 0,
            totalExecutedHours: 0,
            progressPercentage: 0
          };
          setProjectsList((prev) => prev.map((p) => (p.id === prj.id ? { ...p, deliverables: [...(p.deliverables || []), newDel] } : p)));
          stamped = { ...stamped, deliverableId: newDel.id };
        }
      }
      // Fee mensual: la tarea cuenta en el mes en que empieza
      if (prj.projectType === 'fee_monthly' && !stamped.cycleKey) {
        // El mes en que empieza, si está en el contrato; si no, el mes en curso (si no, no se vería en ningún mes)
        const startKey = taskCycleKey({ scheduledDate: stamped.scheduledDate || stamped.startDate || toIsoLocal(new Date()) }, prj.contractStartDate);
        const cycles = prj.monthlyCycles || [];
        const inContract = cycles.some((c) => c.monthKey === startKey);
        const activeKey = cycles.find((c) => c.status === 'active')?.monthKey || cycles[cycles.length - 1]?.monthKey;
        stamped = { ...stamped, cycleKey: inContract || !activeKey ? startKey : activeKey };
      }
    }
    setTasks((prev) => [stamped, ...prev]);
    notifyAssignment(stamped, [stamped.assignee, ...(stamped.collaborators || [])].filter(Boolean) as { id?: string; name?: string }[]);
    return stamped;
  };

  // Add user
  const handleAddUser = (newUser: UserItem) => {
    setUsers((prev) => [...prev, newUser]);
    // A la persona nueva se le habilita sola la capacitación (§42)
    assignTraining([newUser.id], [newUser]);
  };

  // Capacitación en video (§42): temas, avance por persona y a quién se le habilitó
  const [trainingTopics, setTrainingTopics] = useState(INITIAL_TRAINING_TOPICS);
  const [trainingProgress, setTrainingProgress] = useState(INITIAL_TRAINING_PROGRESS);
  const [trainingEnrollments, setTrainingEnrollments] = useState(INITIAL_TRAINING_ENROLLMENTS);
  const canManageTraining = can(currentUser, 'create', 'capacitacion');
  /** Los temas como los ve cada persona, según su rol. */
  const topicsOf = (userId: string, topics = trainingTopics) => topicsFor(topics, users.find((u) => u.id === userId) || (userId === currentUser.id ? currentUser : undefined));
  const notifyTraining = (title: string, description: string, recipientUserIds: string[], view: OrbitView, kind = 'aviso') => {
    if (!recipientUserIds.length) return;
    // Los avisos de videos nuevos y los recordatorios reemplazan al anterior del mismo tipo: no se acumulan
    const prefix = `alt-cap-${kind}-${recipientUserIds.join('+')}-`;
    setActiveAlerts((prev) => [
      {
        id: `${prefix}${Date.now()}`, type: 'ASIGNACIÓN', title, client: 'ECO', description,
        impactLevel: 'medio', severity: 'info', read: false, timeAgo: 'Ahora', date: 'Hoy', recipientUserIds, view
      },
      ...prev.filter((a) => !a.id.startsWith(prefix))
    ]);
  };
  // Se avisa si ya puede abrir Capacitación y hay algo por ver. Si no, el aviso sale cuando se cumplan las dos cosas.
  const notifyTrainingReady = (userIds: string[], people = users, topics = trainingTopics) => userIds.forEach((id) => {
    const person = people.find((u) => u.id === id);
    if (!person || person.status === 'Inactive' || !canAccessModule(person, 'capacitacion') || !unseenRequired(topicsFor(topics, person), trainingProgress[id]).length) return;
    notifyTraining('Tu capacitación está lista', 'Mira los videos por tema, a tu ritmo. ECO guarda dónde vas.', [id], 'capacitacion');
  });
  const assignTraining = (userIds: string[], people = users) => {
    const now = new Date().toISOString();
    const added = userIds.filter((id) => !trainingEnrollments[id]);
    // Si se le vuelve a habilitar a alguien que ya vio todo, queda terminada de una vez
    const alreadySeen = (id: string) => hasFinishedRequired(topicsOf(id), trainingProgress[id]);
    setTrainingEnrollments((prev) => ({
      ...prev, ...Object.fromEntries(added.map((id) => [id, { assignedAt: now, completedAt: alreadySeen(id) ? now : null }]))
    }));
    notifyTrainingReady(added, people);
  };
  const remindTraining = (userIds: string[]) => {
    const now = new Date().toISOString();
    setTrainingEnrollments((prev) => ({ ...prev, ...Object.fromEntries(userIds.filter((id) => prev[id]).map((id) => [id, { ...prev[id], lastReminderAt: now }])) }));
    userIds.forEach((id) => {
      const left = unseenRequired(topicsOf(id), trainingProgress[id]);
      if (left.length) notifyTraining('Recordatorio: tu capacitación', `Te ${left.length === 1 ? 'falta 1 video' : `faltan ${left.length} videos`}. Sigue: «${left[0].title}».`, [id], 'capacitacion', 'recordatorio');
    });
  };
  // Al publicar algo obligatorio, quien ya había terminado recibe un aviso; sigue «Terminada»
  const changeTrainingTopics = (topics: TrainingTopic[]) => {
    const { notify, finished, ready } = topicsChangeEffects(trainingTopics, topics, trainingProgress, trainingEnrollments, (list, id) => topicsOf(id, list));
    setTrainingTopics(topics);
    if (finished.length) {
      const now = new Date().toISOString();
      setTrainingEnrollments((prev) => ({ ...prev, ...Object.fromEntries(finished.map((id) => [id, { ...prev[id], completedAt: now }])) }));
    }
    notifyTrainingReady(ready, users, topics);
    notify.filter((n) => users.some((u) => u.id === n.userId && u.status !== 'Inactive')).forEach(({ userId, videos }) =>
      notifyTraining(
        'Hay contenido nuevo en tu capacitación',
        `«${videos[0].title}»${videos.length > 1 ? ` y ${videos.length - 1} más` : ''}. Lo que ya viste sigue contando.`,
        [userId], 'capacitacion', 'nuevos'
      ));
  };
  // Al cambiarle el rol a alguien se le suman los temas de su rol nuevo; lo que ya vio se conserva
  const syncTrainingRole = (before: UserItem | undefined, after: UserItem) => {
    const enrollment = trainingEnrollments[after.id];
    if (!before || !enrollment || after.status === 'Inactive') return;
    if (!canAccessModule(before, 'capacitacion')) { notifyTrainingReady([after.id], [after]); return; }
    if (rolesOf(before).join() === rolesOf(after).join()) return;
    const mine = topicsFor(trainingTopics, after);
    const videos = addedVideos(topicsFor(trainingTopics, before), mine, trainingProgress[after.id]);
    if (videos.length) {
      notifyTraining(
        'Se sumaron videos a tu capacitación',
        `Son para tu rol: «${videos[0].title}»${videos.length > 1 ? ` y ${videos.length - 1} más` : ''}. Lo que ya viste sigue contando.`,
        [after.id], 'capacitacion', 'nuevos'
      );
    } else if (!enrollment.completedAt && hasFinishedRequired(mine, trainingProgress[after.id])) {
      setTrainingEnrollments((prev) => ({ ...prev, [after.id]: { ...prev[after.id], completedAt: new Date().toISOString() } }));
    }
  };
  const unassignTraining = (userId: string) =>
    setTrainingEnrollments((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => id !== userId)));
  const saveVideoProgress = (videoId: string, progress: VideoProgress) => {
    const uid = currentUser.id;
    setTrainingProgress((prev) => ({ ...prev, [uid]: { ...prev[uid], [videoId]: progress } }));
  };
  // Con el último video obligatorio, la capacitación queda terminada y se le avisa a quien la administra
  useEffect(() => {
    const uid = currentUser.id;
    const enrollment = trainingEnrollments[uid];
    if (!enrollment || enrollment.completedAt || !hasFinishedRequired(topicsOf(uid), trainingProgress[uid])) return;
    setTrainingEnrollments((prev) => ({ ...prev, [uid]: { ...prev[uid], completedAt: new Date().toISOString() } }));
    notifyTraining(
      `${currentUser.name} terminó su capacitación`,
      `Vio los ${requiredTopics(topicsOf(uid)).reduce((n, t) => n + t.videos.length, 0)} videos obligatorios.`,
      users.filter((u) => u.id !== uid && u.status === 'Active' && can(u, 'create', 'capacitacion')).map((u) => u.id),
      'usuarios'
    );
    // Solo cuando cambia lo que vio: los cambios de temas los maneja changeTrainingTopics
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trainingProgress]);
  const myTraining = trainingStatus(topicsOf(currentUser.id), trainingProgress[currentUser.id], trainingEnrollments[currentUser.id]);
  const myNextVideo = nextVideo(topicsOf(currentUser.id), trainingProgress[currentUser.id]);
  const teamTraining: TeamTraining = {
    topics: trainingTopics, progress: trainingProgress, enrollments: trainingEnrollments,
    canManage: canManageTraining, onAssign: assignTraining, onRemind: remindTraining, onUnassign: unassignTraining
  };

  // Delete user
  const handleDeleteUser = (userId: string) => {
    setUsers((prev) => prev.filter((u) => u.id !== userId));
  };

  // Update user profile and permissions
  const handleUpdateUser = (updatedUser: UserItem) => {
    syncTrainingRole(users.find((u) => u.id === updatedUser.id), updatedUser);
    setUsers((prev) => prev.map((u) => (u.id === updatedUser.id ? updatedUser : u)));
    // Prototipo: si la persona ya hizo la bienvenida, lo que edite después en su perfil o su ficha también se recuerda.
    if (updatedUser.welcomeCompletedAt) {
      saveWelcomeProfile(updatedUser.id, {
        hobbies: updatedUser.hobbies,
        personalDream: updatedUser.personalDream,
        petNames: updatedUser.petNames,
        welcomeCompletedAt: updatedUser.welcomeCompletedAt
      });
    }
  };

  // «Bienvenida a ECO» (§36.6): sale antes de Mi Día y de la guía si la persona no la ha hecho.
  const welcomeUser = withWelcomeProfile(users.find((u) => u.id === currentUser.id) || currentUser);
  const welcomeOpen = needsWelcome(welcomeUser);

  // Guías de ECO (§36). «welcome» = guía de Mi Día; el resto = guía de un módulo. La inducción queda completa
  // cuando la persona termina la de Mi Día y la de cada módulo al que tiene acceso (§36.9, 14 Dic 2026).
  const [activeGuide, setActiveGuide] = useState<'welcome' | ModuleGuideView | null>(null);
  const tourOpen = activeGuide !== null;
  // Usuarios de prueba del Simulador QA que no están en la lista: sus guías terminadas se recuerdan aquí.
  const [extraGuides, setExtraGuides] = useState<Record<string, Record<string, string>>>({});
  const meForGuides = users.find((u) => u.id === currentUser.id) || currentUser;
  const guidesOf = (u: UserItem) => (users.some((x) => x.id === u.id) ? u.guidesCompleted : extraGuides[u.id]) || {};
  const myInduction = inductionProgress(
    { guidesCompleted: guidesOf(meForGuides), inductionCompletedAt: meForGuides.inductionCompletedAt },
    (view) => canAccessModule(currentUser, view)
  );
  const tourSteps = useMemo(
    () => buildTourSteps(currentUser, (m) => canAccessModule(currentUser, m)),
    [currentUser]
  );
  const currentModuleGuide = useMemo(() => buildModuleGuide(currentView), [currentView]);
  const openGuide = useMemo(() => {
    if (activeGuide === 'welcome') return { label: 'Guía de ECO', steps: tourSteps };
    if (activeGuide) return buildModuleGuide(activeGuide);
    return null;
  }, [activeGuide, tourSteps]);
  const startTour = () => {
    handleSelectView('mi-dia');
    setActiveGuide('welcome');
  };
  const startModuleGuide = () => {
    if (isModuleGuideView(currentView)) setActiveGuide(currentView);
  };
  // ¿Terminó la guía de Mi Día? (no basta con saltarla). Quien ya tenía la inducción completa también.
  const hasFinishedTour = () => {
    const me = users.find((u) => u.id === currentUser.id) || currentUser;
    return Boolean(me.inductionCompletedAt) || Boolean(guidesOf(me)[WELCOME_GUIDE_KEY]);
  };
  // ¿La guía de Mi Día está pendiente? (sin terminar y no la saltó en este navegador)
  const isWelcomePending = () => {
    if (hasFinishedTour()) return false;
    try {
      return localStorage.getItem(tourSkippedKey(currentUser.id)) !== '1';
    } catch {
      return true;
    }
  };
  useEffect(() => {
    setActiveGuide(null);
    // Con la «Bienvenida a ECO» pendiente, la guía se abre al terminarla («Conocer ECO»).
    if (welcomeOpen || !isWelcomePending()) return;
    const t = window.setTimeout(startTour, 900);
    return () => window.clearTimeout(t);
    // Solo al cambiar de persona (Simulador QA o nuevo ingreso).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser.id]);
  // Guía de un módulo: se abre sola la primera vez que la persona entra a ese módulo, solo si ya terminó la guía
  // de bienvenida. Quien la saltó no recibe guías sueltas en cada módulo: las tiene en su foto (QA de diseño, 12 Dic 2026).
  useEffect(() => {
    if (activeGuide || !isModuleGuideView(currentView)) return;
    if (welcomeOpen || hasSeenModuleGuide(currentUser.id, currentView) || !hasFinishedTour()) return;
    const view = currentView;
    const t = window.setTimeout(() => setActiveGuide((prev) => prev ?? view), 700);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentView, currentUser.id]);
  // «Conocer ECO»: guarda las respuestas y la fecha, abre Mi Día y arranca la guía (aunque la inducción ya estuviera completa).
  const completeWelcome = (answers: WelcomeAnswers) => {
    const patch = { ...answers, welcomeCompletedAt: new Date().toISOString() };
    saveWelcomeProfile(currentUser.id, patch);
    const me = users.find((u) => u.id === currentUser.id) || currentUser;
    handleUpdateUser({ ...me, ...patch });
    setCurrentUser((prev) => ({ ...prev, ...patch }));
    startTour();
  };
  // «Terminar» una guía la cuenta para la inducción; con la última que le faltaba, la inducción queda completa (§36.9).
  const completeGuide = (key: string) => {
    const me = users.find((u) => u.id === currentUser.id) || currentUser;
    const at = new Date().toISOString();
    const previous = guidesOf(me);
    const guidesCompleted = { ...previous, [key]: previous[key] || at };
    const progress = inductionProgress(
      { guidesCompleted, inductionCompletedAt: me.inductionCompletedAt },
      (view) => canAccessModule(currentUser, view)
    );
    const patch = {
      guidesCompleted,
      ...(progress.complete && !me.inductionCompletedAt ? { inductionCompletedAt: at } : {})
    };
    setExtraGuides((prev) => ({ ...prev, [currentUser.id]: guidesCompleted }));
    handleUpdateUser({ ...me, ...patch });
    setCurrentUser((prev) => ({ ...prev, ...patch }));
  };
  // Abre una guía que le falta (desde la foto): la de Mi Día o la de un módulo, en su pantalla.
  const openPendingGuide = (key: string) => {
    if (key === WELCOME_GUIDE_KEY) {
      startTour();
      return;
    }
    if (!isModuleGuideView(key)) return;
    handleSelectView(key);
    window.setTimeout(() => setActiveGuide(key), 350);
  };
  // «Tus primeros pasos» en Mi Día (§42.6): solo con capacitación pendiente. Primero las guías y después los videos
  const myMissing = missingSteps(welcomeOpen, myInduction.complete, canAccessModule(currentUser, 'capacitacion') ? myTraining : undefined);
  const nextGuide = myMissing.includes('induction') ? myInduction.pending[0] : undefined;
  const nextTrainingVideo = myMissing.includes('training') ? myNextVideo : null;
  const myFirstSteps = nextTrainingVideo ? {
    steps: (['welcome', 'induction', 'training'] as const)
      .filter((key) => key !== 'training' || trainingCounts(myTraining))
      .map((key) => ({ key, done: !myMissing.includes(key) })),
    next: nextGuide ? `la guía de ${nextGuide.name}` : `el video «${nextTrainingVideo.video.title}»`,
    onlyNewVideos: myTraining.newVideos > 0 && myMissing.length === 1,
    onContinue: () => (nextGuide ? openPendingGuide(nextGuide.key) : handleSelectView('capacitacion'))
  } : null;
  // Si le queda tiempo y no tiene más tareas, Mi Día le ofrece un video (§62)
  const freeVideo = canAccessModule(currentUser, 'capacitacion') ? suggestedVideo(topicsOf(currentUser.id), trainingProgress[currentUser.id]) : null;
  const myLearn = freeVideo && {
    title: freeVideo.video.title,
    detail: `${freeVideo.topic.title} · ${formatLength(freeVideo.video.durationSeconds)}`,
    onOpen: () => handleSelectView('capacitacion', freeVideo.video.id)
  };
  const finishTour = () => {
    if (activeGuide && activeGuide !== 'welcome') {
      markModuleGuideSeen(currentUser.id, activeGuide);
      completeGuide(activeGuide);
      setActiveGuide(null);
      return;
    }
    setActiveGuide(null);
    completeGuide(WELCOME_GUIDE_KEY);
  };
  const skipTour = () => {
    if (activeGuide && activeGuide !== 'welcome') {
      // Saltar la guía de un módulo hace que no vuelva a abrirse sola, pero no cuenta para la inducción:
      // queda en «Te faltan» en la foto (§36.9).
      markModuleGuideSeen(currentUser.id, activeGuide);
      setActiveGuide(null);
      return;
    }
    setActiveGuide(null);
    try {
      localStorage.setItem(tourSkippedKey(currentUser.id), '1');
    } catch {
      /* sin almacenamiento: la guía vuelve a salir en el próximo ingreso */
    }
  };

  // Calculate live logged hours today from timesheets (strictly currentUser + today)
  const todayTimeLogs = (() => {
    const now = new Date();
    const monthsShort = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const todayShortStr = `${now.getDate()} ${monthsShort[now.getMonth()]}`;
    const todayIsoStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const cId = currentUser?.id?.toLowerCase();
    const cName = currentUser?.name?.toLowerCase();

    return timeLogs.filter((l) => {
      const matchesUser = !currentUser
        ? true
        : (l.userId && l.userId.toLowerCase() === cId) ||
          (l.userName && cName && l.userName.toLowerCase().includes(cName));
      if (!matchesUser) return false;
      const dLow = (l.date || '').toLowerCase().trim();
      return dLow.startsWith('hoy') || dLow.includes(todayShortStr) || dLow.includes(todayIsoStr);
    });
  })();

  // Sin redondear: con un decimal, 8 minutos se veían como 0.1 h (6 min)
  const loggedHoursToday = todayTimeLogs.reduce((acc, log) => acc + (log.durationSeconds || 0) / 3600, 0);

  // Registro semanal (30 Nov 2026): el recordatorio sale solo al cierre de la semana si lo registrado queda por
  // debajo del 80 % de la capacidad neta de la semana (días hábiles sin festivos, menos ausencias).
  const { loggedHoursWeek, weekLogGoalHours } = (() => {
    const now = new Date();
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const monday = new Date(now); monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    const weekIsos = Array.from({ length: 5 }, (_, k) => { const d = new Date(monday); d.setDate(monday.getDate() + k); return iso(d); });
    const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const logDay = (raw: string) => {
      const r = (raw || '').trim().toLowerCase();
      if (/^\d{4}-\d{2}-\d{2}/.test(r)) return r.slice(0, 10);
      if (r.startsWith('hoy')) return iso(now);
      const m = r.match(/(\d{1,2})\s+([a-záéíóú]{3})/);
      return m && months.indexOf(m[2]) >= 0 ? `${now.getFullYear()}-${String(months.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
    };
    const cId = currentUser?.id?.toLowerCase();
    const cName = currentUser?.name?.toLowerCase();
    const mine = timeLogs.filter((l) => !currentUser || (l.userId && l.userId.toLowerCase() === cId) || (l.userName && cName && l.userName.toLowerCase().includes(cName)));
    const logged = mine.filter((l) => weekIsos.includes(logDay(l.date || ''))).reduce((a, l) => a + (l.durationSeconds || 0) / 3600, 0);
    const daily = (currentUser?.capacityHours || 40) / 5;
    const workDays = weekIsos.filter((d) => !isColombianHoliday(d));
    const absentHours = workDays.reduce((sum, d) => sum + Math.min(daily, absenceEvents
      .filter((a) => a.userId === currentUser?.id && a.status === 'active' && d >= a.startDate && d <= (a.endDate || a.startDate))
      .reduce((s, a) => s + ((a as { allDay?: boolean }).allDay ? daily : (a.impactHoursPerDay || daily)), 0)), 0);
    return {
      loggedHoursWeek: Number(logged.toFixed(1)),
      weekLogGoalHours: Number((Math.max(0, workDays.length * daily - absentHours) * 0.8).toFixed(1))
    };
  })();

  // ── Racha de días cargados y «Cerrar mi día» (dayStreak.ts) ──
  const targetDayHoursValue = Number(((currentUser?.capacityHours || 40) / 5).toFixed(1));
  const todayIsoKey = toIsoLocal(new Date());
  const [returnToDayClose, setReturnToDayClose] = useState(false);
  const [dayClosedTick, setDayClosedTick] = useState(0);
  useEffect(() => {
    const h = () => setDayClosedTick((n) => n + 1);
    window.addEventListener(DAY_CLOSED_EVENT, h);
    return () => window.removeEventListener(DAY_CLOSED_EVENT, h);
  }, []);
  const myAbsentDays = React.useMemo(() => {
    const set = new Set<string>();
    for (const a of absenceEvents) {
      if (a.userId !== currentUser?.id || a.status !== 'active') continue;
      const d = new Date(`${a.startDate}T00:00:00`);
      const end = new Date(`${a.endDate || a.startDate}T00:00:00`);
      for (let i = 0; d <= end && i < 120; i++) {
        set.add(toIsoLocal(d));
        d.setDate(d.getDate() + 1);
      }
    }
    return set;
  }, [absenceEvents, currentUser?.id]);
  const myStreak = React.useMemo(
    () => computeStreak({ hours: hoursByDay(timeLogs, currentUser), targetDayHours: targetDayHoursValue, absentDays: myAbsentDays }),
    [timeLogs, currentUser, targetDayHoursValue, myAbsentDays]
  );
  const dayClosedToday = React.useMemo(
    () => isDayClosed(currentUser?.id, todayIsoKey),
    [currentUser?.id, todayIsoKey, dayClosedTick]
  );
  const myTodayLogs = timeLogs.filter((l) => isOwnLog(l, currentUser) && logIsoDate(l) === todayIsoKey);
  const dayCloseSuggestions = React.useMemo(() => {
    if (!currentUser) return [];
    const matches = makePersonMatcher(currentUser, users);
    const loggedTaskIds = new Set(myTodayLogs.map((l) => l.taskId));
    return tasks.filter((t) => !t.completed && isTaskOwner(t, currentUser, matches) && isScheduledForDay(t, todayIsoKey) && !loggedTaskIds.has(t.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, currentUser, users, timeLogs, todayIsoKey]);
  /** Reuniones de la persona ese día que aún no tienen tiempo (§56.7). */
  const pendingMeetingsOn = (iso: string) =>
    myMeetingsOn(meetings.filter((m) => !m.fromCalendar || isCalendarOn(currentUser?.id || '')).filter((m) => { const p = projectsList.find((x) => x.id === m.projectId); return p && isOpenProject(p); }), currentUser?.id, iso).filter((m) => !isMissed(currentUser?.id, m.id, iso) && !hasMeetingLog(timeLogs, m.id, currentUser?.id, iso, logIsoDate));
  const openMeeting = meetings.find((m) => m.id === openMeetingId && canSeeMeeting(m, currentUser?.id));
  /** Para decir de qué proyecto es: los abiertos que ve. */
  const meetingProjects = visibleProjects.filter(isOpenProject);
  const projectForMeeting = meetings.find((m) => m.id === projectForMeetingId);
  const chooseMeetingProject = (id: string, project: ProjectSummaryItem | null, deliverable?: ProjectDeliverable) => {
    const before = allMeetings.find((m) => m.id === id);
    if (!before) return;
    const after = correctingMeeting ? correctProject(before, project, deliverable) : withProject(before, project, deliverable);
    setMeetings((prev) => prev.map((m) => (m.id === id ? after : m)));
    if (correctingMeeting) setTimeLogs((prev) => moveMeetingLogs(prev, [after]));
  };
  const myMeetingsToday = meetingsOfDay(dayMeetings, currentUser?.id, todayIsoKey);
  /** «Cargar» en Mi Día: guarda la duración prevista y dice en qué proyecto quedó. Sin proyecto, primero lo pide. */
  const logMeetingToday = (m: TeamMeeting) => {
    if (!m.projectId) {
      setLogAfterProject(true);
      setProjectForMeetingId(m.id);
      return;
    }
    const logId = handleSaveManualLog(buildMeetingLog(m, currentUser, m.durationMinutes * 60, todayIsoKey));
    setMissedNotice(null);
    setLoadedNotice({ logId, time: durationLabel(m.durationMinutes), projectName: m.projectName });
  };
  const markToday = (m: TeamMeeting) => meetingMarks[markKey(currentUser?.id, m.id, todayIsoKey)];
  const joinMeeting = (m: TeamMeeting) => {
    const now = new Date();
    const joinedAt = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const key = markKey(currentUser?.id, m.id, todayIsoKey);
    // Si sale y vuelve a entrar, vale la primera vez
    setMeetingMarks((prev) => (prev[key]?.joinedAt ? prev : { ...prev, [key]: { joinedAt } }));
    stopBell();
    // El tiempo de la reunión va aparte: si el cronómetro siguiera, contaría dos veces
    if (activeTimer && !activeTimer.isPaused) {
      setActiveTimer((prev) => (prev ? { ...prev, isPaused: true } : null));
      setPausedByMeeting({ taskId: activeTimer.taskId, title: activeTimer.taskTitle, userId: currentUser.id });
    }
  };
  // Ya la reanudó o la guardó: el aviso no vuelve si más tarde la pausa a mano
  const timerIsWaiting = Boolean(activeTimer?.isPaused);
  useEffect(() => { if (!timerIsWaiting) setPausedByMeeting(null); }, [timerIsWaiting]);
  const pausedNotice = pausedByMeeting && pausedByMeeting.userId === currentUser?.id && activeTimer?.taskId === pausedByMeeting.taskId && activeTimer.isPaused ? pausedByMeeting : null;
  const missMeeting = (m: TeamMeeting) => {
    const key = markKey(currentUser?.id, m.id, todayIsoKey);
    setMeetingMarks((prev) => ({ ...prev, [key]: { missed: true } }));
    setLoadedNotice(null);
    setMissedNotice({ key, title: m.title });
  };
  const { ringing, stop: stopBell } = useMeetingBell(myMeetingsToday.filter((m) => !markToday(m)?.joinedAt && !hasMeetingLog(timeLogs, m.id, currentUser?.id, todayIsoKey, logIsoDate)), currentUser?.id || '');
  /** Horas registradas en una reunión; con mes, el del contrato y no el del calendario: puede ir del 4 al 3. */
  const meetingHours = (meetingId: string, monthKey?: string) => {
    const contractStart = projectsList.find((p) => p.id === allMeetings.find((m) => m.id === meetingId)?.projectId)?.contractStartDate;
    return timeLogs.filter((l) => !l.isDeleted && l.meetingId === meetingId && (!monthKey || taskCycleKey({ scheduledDate: logIsoDate(l) || '' }, contractStart) === monthKey)).reduce((sum, l) => sum + l.durationSeconds / 3600, 0);
  };
  // Todas: el tiempo de una reunión eliminada, o de un calendario que se desconectó, se queda en su proyecto
  const projectMeetingHours = (projectId: string, monthKey?: string) => allMeetings.filter((m) => m.projectId === projectId).reduce((sum, m) => sum + meetingHours(m.id, monthKey), 0);
  /** Lo que la persona entregó o terminó hoy (§66.3). */
  const doneToday = tasks.filter((t) => isMyTask(t) && wasDoneOn(t, todayIsoKey));
  const handleConfirmDayClose = () => {
    markDayClosed(currentUser?.id, todayIsoKey);
    setIsDayCloseOpen(false);
    const streakNow = myStreak.current;
    window.dispatchEvent(
      new CustomEvent('orbit-mascot-reaction', {
        detail: {
          // Si ya celebró al terminar lo de hoy, aquí solo se despide (§66.3)
          action: claimDayCelebration(currentUser?.id, todayIsoKey) ? 'celebrate' : 'wave',
          phrase: myStreak.todayCounts
            ? `¡Día cerrado! 🔥 ${streakLabel(streakNow)} con tu día cargado. ¡A descansar!`
            : '¡Día cerrado! Mañana vamos por la racha 🔥 ¡A descansar!'
        }
      })
    );
  };

  // Quick Log Hours for Beaver Feeding & Uhura Bags
  const handleQuickLogHours = (
    hours: number,
    label: string,
    category: 'client' | 'internal' = 'internal',
    projectName: string = 'Uhura Group'
  ) => {
    const durationSeconds = Math.round(hours * 3600);
    const newLog: TimeLog = {
      id: `log-${Date.now()}`,
      taskId: 'quick-log',
      taskTitle: label,
      clientName: 'UHURA GROUP',
      projectName: projectName,
      categoryType: category,
      userId: currentUser?.id,
      budgetedRoleId: 'Creative Designer',
      source: 'manual',
      createdAt: new Date().toISOString(),
      userName: currentUser?.name,
      userInitials: (currentUser?.name || '').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase(),
      userAvatarBg: '#501f92',
      isLiveTimer: false,
      date: toIsoLocal(new Date()),
      durationSeconds: durationSeconds
    };
    setTimeLogs((prev) => [newLog, ...prev]);
  };

  const getHeaderSection = (): string | undefined => {
    if (['mi-dia', 'dashboard', 'proyectos', 'tareas', 'capacidad', 'timesheets'].includes(currentView)) return 'Operación';
    if (['finanzas', 'new-business', 'clientes', 'plantillas-producto'].includes(currentView)) return 'Comercial';
    if (currentView === 'la-colonia' || currentView === 'capacitacion') return 'Experiencia';
    if (['licencias', 'hardware'].includes(currentView)) return 'Costos de operación';
    if (['usuarios', 'config-roles', 'config-permisos'].includes(currentView)) return 'Sistema';
    return undefined;
  };

  const getHeaderTitle = () => {
    switch (currentView) {
      case 'mi-dia':
        return 'Mi Día';
      case 'la-colonia':
        return 'La Colonia';
      case 'capacitacion':
        return 'Capacitación';
      case 'dashboard':
        return 'Dashboard';
      case 'proyectos':
        return 'Proyectos';
      case 'tareas':
        return 'Tareas';
      case 'timesheets':
        return 'Horas cargadas';
      case 'capacidad':
        return 'Capacidad';
      case 'clientes':
        return 'Clientes';
      case 'plantillas-producto':
        return 'Servicios';
      case 'new-business':
        return 'New Business';
      case 'finanzas':
        return 'Dirección y Finanzas';
      case 'hardware':
        return 'Hardware';
      case 'licencias':
        return 'Licencias';
      case 'el-muro':
        return 'El Muro';
      case 'reportes':
        return 'Reportes';
      case 'nova-ia':
        return 'Nova IA';
      case 'usuarios':
        return 'Equipo & Accesos';
      case 'config-roles':
        return 'Roles';
      case 'config-permisos':
        return 'Permisos';
      case 'portal-cliente':
        return 'Portal de Clientes';
      default:
        return 'Dashboard';
    }
  };

  const sowOpportunity = opportunities.find((item) => item.id === sowOpportunityId);
  const sowQuote = getOperationalQuote(sowOpportunity);
  const sowClient = clients.find((client) => client.id === sowOpportunity?.clientId);

  return (
    <div className="orbit-saas-root min-h-screen bg-[#0d0718] text-white selection:bg-[#ddd6fe] selection:text-[#0f172a] flex flex-col flex-1">
      {sowOpportunity && sowQuote && (
        <SOWModal key={sowOpportunity.id} isOpen opportunity={sowOpportunity} quote={sowQuote}
          client={sowClient} documentVersion={sowVersions[sowOpportunity.id] || '1.0'}
          onChangeDocumentVersion={(version) => setSowVersions((previous) => ({ ...previous, [sowOpportunity.id]: version }))}
          onClose={() => setSowOpportunityId(null)}
          onSaveSOWData={(sowData) => setOpportunities((previous) => previous.map((item) =>
            item.id === sowOpportunity.id ? { ...item, sowData: { ...item.sowData, ...sowData }, updatedAt: new Date().toISOString() } : item))} />
      )}
      {/* SaaS Live Demo Utility Bar (Compact single header) — oculta instalada como app */}
      {!ecoAppMode && (
      <section className="bg-gradient-to-r from-[#1b0d33] to-[#0d0718] py-2.5 px-4 sm:px-6 lg:px-8 border-b border-[#261845]/60">
        <div className="max-w-[1880px] w-full mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#f2ecfb] text-[#501f92] text-[11px] font-bold">
              <Sparkles className="w-3 h-3 text-[#501f92]" />
              <span>ECO</span>
            </span>
            <span className="text-xs text-[#c9b7ff] font-medium hidden sm:inline">
              Sistema Operativo Uhura Group
            </span>
          </div>

          {/* Typography Switcher Bar */}
          <div className="flex items-center gap-2 bg-[#140b24] px-2 py-1 rounded-xl border border-[#261845]">
            <span className="text-[10px] font-bold text-[#c9b7ff] px-1 flex items-center gap-1">
              <Type className="w-3 h-3 text-[#8a4dff]" />
              <span>Fuente:</span>
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setSaasFont('jakarta')}
                className={`px-2.5 py-0.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                  saasFont === 'jakarta'
                    ? 'bg-[#501f92] text-white shadow-xs'
                    : 'text-[#c9b7ff]/70 hover:text-white hover:bg-[#261845]'
                }`}
              >
                Plus Jakarta Sans
              </button>
              <button
                onClick={() => setSaasFont('inter')}
                className={`px-2.5 py-0.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                  saasFont === 'inter'
                    ? 'bg-[#501f92] text-white shadow-xs'
                    : 'text-[#c9b7ff]/70 hover:text-white hover:bg-[#261845]'
                }`}
              >
                Inter
              </button>
              <button
                onClick={() => setSaasFont('montserrat')}
                className={`px-2.5 py-0.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                  saasFont === 'montserrat'
                    ? 'bg-[#501f92] text-white shadow-xs'
                    : 'text-[#c9b7ff]/70 hover:text-white hover:bg-[#261845]'
                }`}
              >
                Montserrat
              </button>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* Main SaaS Canvas Box (instalada como app: a pantalla completa, sin marco de demo) */}
      <main className={ecoAppMode ? 'w-full flex-1 flex flex-col min-h-0 pt-[env(safe-area-inset-top)]' : 'max-w-[1880px] w-full mx-auto px-2 sm:px-4 lg:px-6 mt-3 pb-8 flex-1 flex flex-col min-h-0'}>
        <div className={`bg-[#f9fafb] overflow-hidden flex flex-col flex-1 ${ecoAppMode ? 'min-h-[100dvh]' : 'rounded-2xl border border-[#261845] shadow-2xl min-h-[calc(100vh-140px)]'} ${
          saasFont === 'jakarta' ? 'font-saas' : saasFont === 'inter' ? 'font-inter' : 'font-montserrat'
        }`}>
          {/* Top Prototype Navigation Chrome (solo en la demo, no instalada como app) */}
          {!ecoAppMode && (
          <div className="bg-[#140b24] px-5 py-2.5 border-b border-[#261845] flex items-center justify-between text-xs text-[#c9b7ff]/80">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#ef4444] inline-block" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b] inline-block" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#10b981] inline-block" />
              <span className="ml-3 font-mono font-bold text-white text-[11px]">
                app.uhuragroup.com / {currentView}
              </span>
            </div>
            <div className="hidden sm:flex items-center gap-4 text-[11px]">
              <span className="flex items-center gap-1 text-[#d4ff4a] font-semibold">
                <Clock className="w-3.5 h-3.5 text-[#d4ff4a]" />
                <span>Timer en Vivo: <strong>{activeTimer ? 'Activo (Sin redondeo)' : 'En espera'}</strong></span>
              </span>
              <span className="text-[#8a4dff]/40">|</span>
              <span className="flex items-center gap-1 text-white font-medium">
                <ShieldCheck className="w-3.5 h-3.5 text-[#8a4dff]" />
                Uhura Operating System 2.0
              </span>
            </div>
          </div>
          )}

          {/* Prototype App Body */}
          <div className="flex-1 flex overflow-hidden relative min-h-0">
            {/* Sidebar Desktop (Hidden on mobile and tablet < lg so dashboard doesn't cramp) */}
            <div className="hidden lg:flex flex-col shrink-0 self-stretch min-h-full">
              <TaskflowSidebar
                currentView={currentView}
                onSelectView={handleSelectView}
                collapsed={sidebarCollapsed}
                onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
                currentUser={currentUser}
              />
            </div>

            {/* En móvil y tablet la navegación es la barra inferior + «Más» (sin menú hamburguesa). */}

            {/* Main Content Area */}
            <div className={`flex-1 flex flex-col ${currentView === 'la-colonia' ? 'bg-[#0a0418]' : 'bg-[#f8fafc]'} min-w-0 overflow-y-auto`}>
              {/* Header with live timer capsule & global task search */}
              <TaskflowHeader
                currentViewTitle={getHeaderTitle()}
                currentViewSection={getHeaderSection()}
                sidebarCollapsed={sidebarCollapsed}
                onToggleSidebarCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
                onNavigateToDashboard={() => handleSelectView('dashboard')}
                activeTimer={dayClockVisible ? null : activeTimer}
                onPauseResumeTimer={handlePauseResumeTimer}
                onStopTimer={handleStopTimer}
                onOpenTaskDetail={handleOpenTaskDetail}
                tasks={visibleTasks}
                projects={visibleProjects}
                isMyTask={isMyTask}
                onSelectProject={(projectId) => {
                  setSelectedProjectIdForView(projectId);
                  setCurrentView('proyectos');
                }}
                onCreateTask={canCreateTasks ? ({ title, projectId }) => {
                  setNewTaskPreselectedContext({ projectId, quickStart: { title } });
                  setIsNewTaskModalOpen(true);
                } : undefined}
                loggedHoursToday={loggedHoursToday}
                todayTimeLogs={todayTimeLogs}
                onOpenManualLog={() => handleOpenManualLogWithTask()}
                onNavigateToCapacity={() => handleSelectView('capacidad')}
                targetDayHours={Number(((currentUser?.capacityHours || 40) / 5).toFixed(1))}
                currentUser={currentUser}
                isDarkTheme={false}
                alerts={activeAlerts}
                onUpdateAlerts={setActiveAlerts}
                onSelectAlert={(alertId) => { const alert = activeAlerts.find((a) => a.id === alertId); if (alert) openAlert(alert); }}
                onOpenMyProfile={() => setIsMyProfileModalOpen(true)}
                onStartTour={startTour}
                inductionProgress={myInduction}
                onOpenPendingGuide={openPendingGuide}
                moduleGuideLabel={currentModuleGuide?.name}
                onStartModuleGuide={currentModuleGuide ? startModuleGuide : undefined}
                onSelectTask={(task) => {
                  setSelectedTaskForDetail(task);
                  setIsTaskDetailModalOpen(true);
                }}
              />

              {/* View Content with RBAC Protection */}
              <div className={currentView === 'la-colonia' ? 'p-0 flex-1 flex flex-col min-h-0' : 'p-4 sm:p-6 lg:p-8 pb-28 lg:pb-8 flex-1'}>
                {!canAccessModule(currentUser, currentView) ? (
                  <AccessDeniedCard
                    currentUser={currentUser}
                    targetModule={viewToModule(currentView)}
                    onReturnHome={() => handleSelectView('mi-dia')}
                  />
                ) : (
                  <>
                {/* 0. MI DÍA & BUCKY EL CASTOR */}
                {currentView === 'mi-dia' && (
                  <MiDiaView
                    dayOrder={dayOrders[dayOrderKey(currentUser?.id || '', todayIsoKey)]}
                    onClockVisible={setDayClockVisible}
                    calendar={{
                      connected: isCalendarOn(currentUser?.id || ''),
                      meetings: myMeetingsToday,
                      isLogged: (m) => hasMeetingLog(timeLogs, m.id, currentUser?.id, todayIsoKey, logIsoDate),
                      onConnect: () => setCalendarOpen(true),
                      onDismissConnect: calendars[currentUser?.id || ''] ? undefined : () => setCalendar(currentUser.id, 'later'),
                      onOpen: (m) => setOpenMeetingId(m.id),
                      onLog: logMeetingToday,
                      markOf: markToday,
                      onJoin: joinMeeting,
                      onMissed: missMeeting,
                      onChooseProject: (m) => setProjectForMeetingId(m.id)
                    }}
                    commentThreads={commentThreads}
                    justDeliveredId={lastDelivered?.userId === currentUser?.id ? lastDelivered?.taskId : null}
                    tasks={tasks}
                    currentUser={currentUser}
                    users={users}
                    absenceEvents={absenceEvents}
                    timeLogs={timeLogs}
                    onDeleteTimeLog={handleDeleteTimeLog}
                    activeTimer={activeTimer}
                    onStartTimer={handleStartTimer}
                    onPauseResumeTimer={handlePauseResumeTimer}
                    onStopTimer={handleStopTimer}
                    onOpenTaskDetail={handleOpenTaskDetail}
                    onOpenManualLog={handleOpenManualLogWithTask}
                    onToggleTask={handleToggleTask}
                    onQuickLogHours={handleQuickLogHours}
                    loggedHoursToday={loggedHoursToday}
                    targetDayHours={Number(((currentUser?.capacityHours || 40) / 5).toFixed(1))}
                    onNavigateToView={handleSelectView}
                    onOpenOpportunity={(id, tab) => {
                      handleSelectView('new-business');
                      setNewBusinessFocus({ id, tab, nonce: Date.now() });
                    }}
                    onOpenProject={(projectId) => {
                      setSelectedProjectIdForView(projectId);
                      setCurrentView('proyectos');
                    }}
                    streakDays={myStreak.current}
                    streakTodayCounts={myStreak.todayCounts}
                    isDayClosedToday={dayClosedToday}
                    onOpenDayClose={() => setIsDayCloseOpen(true)}
                    guideOpen={tourOpen || welcomeOpen}
                    firstSteps={myFirstSteps}
                    learn={myLearn}
                    opportunities={opportunities}
                    projects={projectsList}
                    clients={clients}
                    onUpdateUser={handleUpdateUser}
                  />
                )}

                {/* 0.1 LA COLONIA · HÁBITAT EXPERIENCIAL DE BUCKY */}
                {currentView === 'la-colonia' && (
                  <LaColoniaView
                    tasks={tasks}
                    loggedHoursToday={loggedHoursToday}
                    targetDayHours={Number(((currentUser?.capacityHours || 40) / 5).toFixed(1))}
                    plannedHoursToday={4.0}
                    currentUser={currentUser}
                    teamUsers={users}
                    timeLogs={timeLogs}
                    absenceEvents={absenceEvents}
                    onNavigateToView={handleSelectView}
                    onUpdateUser={handleUpdateUser}
                  />
                )}

                {/* 0.2 CAPACITACIÓN EN VIDEO (§42) */}
                {currentView === 'capacitacion' && (
                  <TrainingView
                    key={currentUser.id}
                    user={users.find((u) => u.id === currentUser.id) || currentUser}
                    people={users.filter((u) => u.status !== 'Inactive')}
                    topics={trainingTopics}
                    progress={trainingProgress[currentUser.id] || {}}
                    enrollment={trainingEnrollments[currentUser.id]}
                    canManage={canManageTraining}
                    startVideoId={startVideoId}
                    onSaveProgress={saveVideoProgress}
                    onChangeTopics={changeTrainingTopics}
                    onOpenTeam={canAccessModule(currentUser, 'usuarios') ? () => handleSelectView('usuarios') : undefined}
                  />
                )}

                {/* COSTOS DE OPERACIÓN */}
                {currentView === 'hardware' && (
                  <HardwareView
                    assets={hardwareAssets}
                    users={users}
                    projects={projectsList}
                    services={productTemplates.map((t) => ({ id: t.id, name: t.name, code: (t as any).code }))}
                    canEdit={can(currentUser, 'edit', 'costos-operacion')}
                    onChange={setHardwareAssets}
                  />
                )}
                {currentView === 'licencias' && (
                  <LicensesView
                    licenses={softwareLicenses}
                    users={users}
                    projects={projectsList}
                    canEdit={can(currentUser, 'edit', 'costos-operacion')}
                    onChange={setSoftwareLicenses}
                  />
                )}

                {/* 1. DASHBOARD EJECUTIVO */}
                {currentView === 'dashboard' && (
                  <DashboardView
                    tasks={tasks}
                    activeTimer={activeTimer}
                    onStartTimer={handleStartTimer}
                    onPauseResumeTimer={handlePauseResumeTimer}
                    onStopTimer={handleStopTimer}
                    onOpenTaskDetail={handleOpenTaskDetail}
                    onOpenManualLog={handleOpenManualLogWithTask}
                    onNavigateToTasks={() => handleSelectView('tareas')}
                    onNavigateToProjects={() => handleSelectView('proyectos')}
                    onNavigateToClients={() => handleSelectView('clientes')}
                    onNavigateToCapacity={() => handleSelectView('capacidad')}
                    onNavigateToFinance={() => handleSelectView('finanzas')}
                    onNavigateToColonia={() => handleSelectView('la-colonia')}
                    onSelectClientDetail={(clientName) => {
                      const match = orbitClientsData.find(
                        (c) =>
                          c.name.toLowerCase().includes(clientName.toLowerCase()) ||
                          clientName.toLowerCase().includes(c.name.toLowerCase())
                      );
                      if (match) {
                        setSelectedClientId(match.id);
                      }
                      setCurrentView('clientes');
                    }}
                  />
                )}

                {/* 2. PROYECTOS & JERARQUÍA */}
                {currentView === 'proyectos' && (
                  <ProjectsView
                    productTemplates={productTemplates}
                    tasks={tasks}
                    onUpdateAllTasks={handleProjectTasksUpdate}
                    onUpdateTaskDates={handleUpdateTaskDates}
                    clients={clients}
                    onUpdateClient={handleUpdateClient}
                    projectsList={projectsList}
                    currentUser={currentUser}
                    users={users}
                    selectedProjectId={selectedProjectIdForView}
                    onSelectProject={(id) => setSelectedProjectIdForView(id)}
                    onOpenNewProjectModal={canCreateProjects ? () => {
                      setNewProjectPreselectedClientId(null);
                      setIsNewProjectModalOpen(true);
                    } : undefined}
                    onOpenNewTask={canCreateTasks ? (projectId, deliverable, monthKey) => {
                      setNewTaskPreselectedContext({ projectId, deliverableName: deliverable?.name, monthKey, startFrom: monthStartOf(projectId, monthKey) });
                      setIsNewTaskModalOpen(true);
                    } : undefined}
                    activeTimer={activeTimer}
                    onStartTimer={handleStartTimer}
                    onPauseResumeTimer={handlePauseResumeTimer}
                    onStopTimer={handleStopTimer}
                    onOpenTaskDetail={handleOpenTaskDetail}
                    onToggleTask={handleToggleTask}
                    onNavigateToClient={(clientName) => {
                      const match = clients.find(
                        (c) =>
                          c.name.toLowerCase().includes(clientName.toLowerCase()) ||
                          clientName.toLowerCase().includes(c.name.toLowerCase())
                      );
                      if (match) {
                        setSelectedClientId(match.id);
                      }
                      setCurrentView('clientes');
                    }}
                    onUpdateProject={handleUpdateProject}
                    onChangeProjectReviewer={handleChangeProjectReviewer}
                    onArchiveProject={handleArchiveProject}
                    onDeleteProject={handleDeleteProject}
                    meetings={{
                      meetings,
                      withHours: allMeetings,
                      loggedHours: projectMeetingHours,
                      meetingHours,
                      onOpen: setOpenMeetingId,
                      onCreate: (projectId, title, monthKey, deliverableId) => setMeetingForm({ projectId, title, monthKey, deliverableId }),
                      onChoosePlace: (id, monthKey) => { setPlaceMonth(monthKey); setProjectForMeetingId(id); },
                      onStop: (ids, fromDay) => setMeetings((prev) => prev.map((m) => (ids.includes(m.id) ? stopFrom(m, fromDay) : m)))
                    }}
                  />
                )}

                {/* 3. TAREAS */}
                {currentView === 'tareas' && (
                  <MyTasksView
                    tasks={visibleTasks}
                    currentUser={currentUser}
                    users={users}
                    projects={projectsList}
                    onToggleTask={handleToggleTask}
                    onOpenNewTaskModal={canCreateTasks ? () => setIsNewTaskModalOpen(true) : undefined}
                    activeTimer={activeTimer}
                    onStartTimer={handleStartTimer}
                    onPauseResumeTimer={handlePauseResumeTimer}
                    onStopTimer={handleStopTimer}
                    onOpenTaskDetail={handleOpenTaskDetail}
                    onOpenManualLogModal={handleOpenManualLogWithTask}
                    onUpdateTaskBudgetHours={handleUpdateTaskBudgetHours}
                    onUpdateTaskStatus={handleUpdateTaskStatus}
                  />
                )}

                {/* 4. TIMESHEETS / TIME-TRACKING */}
                {currentView === 'timesheets' && (
                  <div className="space-y-6 animate-in fade-in duration-200">
                    {/* Solo las horas de hoy de quien está en sesión (30 Nov 2026): antes sumaba y dejaba borrar las de todos */}
                    <BandejaDelDiaWidget
                      timeLogs={todayTimeLogs}
                      configuredDailyHours={targetDayHoursValue}
                      onOpenManualModal={() => handleOpenManualLogWithTask()}
                      onDeleteLog={handleDeleteTimeLog}
                      onOpenTaskDetail={handleOpenTaskDetail}
                    />
                  </div>
                )}

                {/* 5. CAPACIDAD DE EQUIPO & PERSONAL */}
                {currentView === 'capacidad' && (
                  <CapacityView
                    calendarConnected={isCalendarOn(currentUser?.id || '')}
                    onOpenCalendar={() => setCalendarOpen(true)}
                    meetingsOn={(userId, iso) => meetingsOfDay(dayMeetings, userId, iso).map((m) => {
                      const logged = iso === todayIsoKey ? meetingLoggedHours(timeLogs, m.id, userId, iso, logIsoDate) : 0;
                      return { id: m.id, title: meetingLabel(m, currentUser?.id), time: m.time, hours: logged || m.durationMinutes / 60, logged: logged > 0, asks: asksProject(m, currentUser?.id), open: m.projectId && canSeeMeeting(m, currentUser?.id) ? () => setOpenMeetingId(m.id) : choosesProject(m, currentUser?.id) ? () => setProjectForMeetingId(m.id) : undefined };
                    })}
                    tasks={tasks}
                    timeLogs={timeLogs}
                    users={users}
                    currentUser={currentUser}
                    absenceEvents={absenceEvents}
                    activeTimer={activeTimer}
                    onStartTimer={handleStartTimer}
                    onPauseResumeTimer={handlePauseResumeTimer}
                    onStopTimer={handleStopTimer}
                    onOpenTaskDetail={handleOpenTaskDetail}
                    onOpenManualLog={handleOpenManualLogWithTask}
                    onNavigateToTasks={() => handleSelectView('tareas')}
                    onNavigateToProjects={() => handleSelectView('proyectos')}
                    openMyWeek={openMyWeek}
                    openTeam={openTeam}
                    onMoveTask={handlePlanMove}
                    onUndoMove={handleUndoMove}
                    dayOrders={dayOrders}
                    onOrderDay={handleOrderDay}
                    canPlanTask={canPlanTask}
                    canReassignTask={canReassignTask}
                    onNavigateToMyDay={() => handleSelectView('mi-dia')}
                  />
                )}

                {/* 6. CLIENTES & CARTERA */}
                {currentView === 'clientes' && (
                  <ClientsView
                    clients={clients}
                    tasks={tasks}
                    meetingHours={projectMeetingHours}
                    onViewProjectSow={(projectId) => {
                      const opportunity = opportunities.find((item) => item.convertedProjectId === projectId);
                      if (opportunity) setSowOpportunityId(opportunity.id);
                    }}
                    sowProjectIds={opportunities.flatMap((item) => item.convertedProjectId ? [item.convertedProjectId] : [])}
                    currentUser={currentUser}
                    selectedClientId={selectedClientId}
                    onSelectClient={(id) => setSelectedClientId(id)}
                    onNavigateToDashboard={() => {
                      setSelectedClientId(null);
                      setCurrentView('dashboard');
                    }}
                    onNavigateToProject={(projectName) => {
                      const match = projectsList.find((p) => p.name === projectName);
                      if (match) {
                        setSelectedProjectIdForView(match.id);
                      }
                      setCurrentView('proyectos');
                    }}
                    onOpenNewProjectForClient={(clientId) => {
                      setNewProjectPreselectedClientId(clientId);
                      setIsNewProjectModalOpen(true);
                    }}
                    projects={projectsList}
                    canSeeProject={canSeeProject}
                    onUpdateClient={handleUpdateClient}
                    onCreateClient={handleCreateClient}
                  />
                )}

                {/* 6.5. BIBLIOTECA DE PLANTILLAS MAESTRAS DE PRODUCTO */}
                {currentView === 'plantillas-producto' && (
                  <TemplateLibraryView
                    users={users}
                    templates={productTemplates}
                    onUpdateTemplates={setProductTemplates}
                    opportunities={opportunities}
                    currentUser={currentUser}
                    onSaveToOpportunity={(oppId, quote) => {
                      handleSaveQuoteToOpportunity(oppId, quote);
                      setCurrentView('new-business');
                    }}
                    onCreateOpportunityWithQuote={(oppData, quote) => {
                      handleCreateOpportunityWithQuote(oppData, quote);
                      setCurrentView('new-business');
                    }}
                    onQuoteCreated={(newQuote) => {
                      if (newQuote.opportunityId) {
                        handleSaveQuoteToOpportunity(newQuote.opportunityId, newQuote);
                      }
                      setCurrentView('new-business');
                    }}
                  />
                )}

                {/* 6.7. NEW BUSINESS & SCOPING OPERATIVO (FASE 1) */}
                {currentView === 'new-business' && (
                  <NewBusinessView
                    resetToOverviewSignal={newBusinessResetSignal}
                    focusOpportunity={newBusinessFocus}
                    scopeUi={scopeUi}
                    onChangeScopeUi={(quoteId, state) => setScopeUi((previous) => ({ ...previous, [quoteId]: state }))}
                    onOpenSow={setSowOpportunityId}
                    savedQuotes={savedQuotes}
                    onSetQuoteSaved={(quoteId, signature) => setSavedQuotes((previous) => {
                      const next = { ...previous };
                      if (signature) next[quoteId] = signature;
                      else delete next[quoteId];
                      return next;
                    })}
                    opportunities={opportunities}
                    clients={clients}
                    templates={productTemplates}
                    currentUser={currentUser}
                    users={usersWithLoad}
                    tasks={tasks}
                    timeLogs={timeLogs}
                    activeTimer={activeTimer}
                    onStartTimer={handleStartTimer}
                    onStopTimer={handleStopTimer}
                    onPauseResumeTimer={handlePauseResumeTimer}
                    onOpenManualLog={handleOpenManualLogWithTask}
                    onMarginApprovalEvent={handleMarginApprovalEvent}
                    onMergeHubspotOrphan={handleMergeHubspotOrphan}
                    onUpdateOpportunity={(updatedOpp) => {
                      // La tarea de preventa («Scoping · …») sigue al alcance (25 Nov 2026): se cierra cuando
                      // cualquier responsable marca el alcance listo (o el negocio se cierra) y se reabre si
                      // Comercial pide un ajuste de alcance. Así sale del Mi Día de todos los responsables.
                      const scopeOpen = updatedOpp.status === 'discovery' || updatedOpp.status === 'quoting';
                      const scopingTaskId = updatedOpp.preventaTimeLogTaskId || `task-scoping-${updatedOpp.id}`;
                      setTasks((prev) => prev.map((t) => {
                        if (t.id !== scopingTaskId) return t;
                        const isDone = t.completed || t.status === 'completed' || t.status === 'Done';
                        if (!scopeOpen && !isDone) return { ...t, status: 'completed', completed: true };
                        if (scopeOpen && isDone) return { ...t, status: 'todo', completed: false };
                        return t;
                      }));
                      // Aviso en la campana cuando Comercial pide un ajuste de alcance (16 Dic 2026, Pao: «Cata pidió
                      // un ajuste y no me llegó notificación»). Le llega a cada responsable del alcance y abre Alcance.
                      const prevOpp = opportunities.find((o) => o.id === updatedOpp.id);
                      const req = updatedOpp.scopeChangeRequest;
                      if (req && req.requestedAt !== prevOpp?.scopeChangeRequest?.requestedAt) {
                        const leaders = (updatedOpp.leadUserIds?.length ? updatedOpp.leadUserIds : [updatedOpp.leadUserId])
                          .filter((id): id is string => Boolean(id) && id !== currentUser?.id);
                        if (leaders.length) {
                          const clientName = updatedOpp.prospectAccountName || clients.find((c) => c.id === updatedOpp.clientId)?.name || 'ECO';
                          setActiveAlerts((prevAlerts) => [
                            {
                              id: `alt-scope-change-${updatedOpp.id}-${Date.now()}`,
                              type: 'REVISIÓN',
                              title: `${req.requestedByName} pide ajustar el alcance de ${updatedOpp.title}`,
                              client: clientName,
                              description: `«${req.note}». Edita los servicios y vuelve a «Marcar alcance listo» para avisar a Comercial.`,
                              impactLevel: 'alto',
                              severity: 'high',
                              read: false,
                              timeAgo: 'Ahora',
                              date: 'Hoy',
                              recipientUserIds: leaders,
                              opportunityId: updatedOpp.id,
                              opportunityTab: 'scoping'
                            },
                            ...prevAlerts
                          ]);
                        }
                      }
                      // Aviso a Comercial cuando el alcance se marca listo: la primera vez («ya puedes cotizar») y cada
                      // vez que se vuelve a marcar tras un ajuste o un cambio (16 Dic 2026, Pao). Abre la Cotización.
                      const markedReady = Boolean(updatedOpp.scopeReadySignature) && (
                        updatedOpp.scopeReadySignature !== prevOpp?.scopeReadySignature ||
                        (Boolean(prevOpp?.scopeChangeRequest) && !updatedOpp.scopeChangeRequest)
                      );
                      if (markedReady) {
                        const ownerNames = (updatedOpp.commercialOwner || '').split(',').map((n) => n.trim().toLowerCase()).filter(Boolean);
                        const named = users.filter((u) => ownerNames.includes(u.name.toLowerCase())).map((u) => u.id);
                        const recipients = (named.length ? named : users.filter((u) => u.accessLevel === 'commercial').map((u) => u.id))
                          .filter((id) => id !== currentUser?.id);
                        if (recipients.length) {
                          const clientName = updatedOpp.prospectAccountName || clients.find((c) => c.id === updatedOpp.clientId)?.name || 'ECO';
                          const again = Boolean(prevOpp?.scopeReadySignature);
                          const notice = updatedOpp.scopeUpdateNotice;
                          const hours = Math.round(updatedOpp.scopeReadyHours || 0);
                          const changes = again && notice && notice.at !== prevOpp?.scopeUpdateNotice?.at
                            ? [
                                notice.added.length ? `se agregó ${notice.added.join(', ')}` : '',
                                notice.removed.length ? `se quitó ${notice.removed.join(', ')}` : '',
                                notice.hoursBefore != null ? `${Math.round(notice.hoursBefore)} h → ${Math.round(notice.hoursAfter || 0)} h` : ''
                              ].filter(Boolean).join(' · ')
                            : '';
                          setActiveAlerts((prevAlerts) => [
                            {
                              id: `alt-scope-ready-${updatedOpp.id}-${Date.now()}`,
                              type: 'COTIZAR',
                              title: again ? `Alcance actualizado: ${updatedOpp.title}` : `Alcance listo para cotizar: ${updatedOpp.title}`,
                              client: clientName,
                              description: again
                                ? `${currentUser?.name || 'El líder'} volvió a marcar el alcance listo${changes ? ` (${changes})` : ' sin cambios en los servicios'}. Revisa y ajusta la cotización.`
                                : `${currentUser?.name || 'El líder'} marcó el alcance listo (${hours} h). Ya puedes cotizar.`,
                              impactLevel: 'medio',
                              severity: 'info',
                              read: false,
                              timeAgo: 'Ahora',
                              date: 'Hoy',
                              recipientUserIds: recipients,
                              opportunityId: updatedOpp.id,
                              opportunityTab: 'cotizacion'
                            },
                            ...prevAlerts
                          ]);
                        }
                      }
                      setOpportunities((prev) =>
                        prev.map((o) => (o.id === updatedOpp.id ? updatedOpp : o))
                      );
                    }}
                    onCreateOpportunity={(newOpp) => {
                      const scopingTaskId = `task-scoping-${newOpp.id}`;
                      const slaHours = newOpp.handoffHours || 36;
                      const deadlineDate = new Date(Date.now() + slaHours * 3600 * 1000).toISOString().slice(0, 10);
                      const oppWithTask: NewBusinessOpportunity = {
                        ...newOpp,
                        preventaTimeLogTaskId: scopingTaskId,
                        handoffHours: slaHours
                      };

                      // Dynamic Leader resolution from users
                      const assignedUser = users.find((user) => user.status === 'Active' && user.id === newOpp.leadUserId);
                      if (!assignedUser) {
                        setOpportunities((prev) => [oppWithTask, ...prev]);
                        return;
                      }

                      // Resolución dinámica del proyecto interno de preventa (UHURA Group -> Comercial & Prospección New Business)
                      const matchedProject = projectsList.find(
                        (p) =>
                          (p.brand === 'UHURA Group' || p.clientName === 'UHURA Group' || p.clientId === 'cli-uhu-internal') &&
                          (p.name.toLowerCase().includes('comercial') ||
                            p.name.toLowerCase().includes('new business') ||
                            p.name.toLowerCase().includes('prospección'))
                      ) || {
                        id: 'prj-uhu-3',
                        name: 'Comercial & Prospección New Business',
                        clientName: 'UHURA Group'
                      };

                      // Crear tarea interna en UHURA Group -> Comercial & Prospección New Business
                      const newScopingTask: TaskItem = {
                        id: scopingTaskId,
                        title: `Scoping · ${newOpp.prospectAccountName || 'Cliente'} · ${newOpp.title}`,
                        status: 'todo',
                        priority: 'High',
                        projectId: matchedProject.id,
                        projectName: matchedProject.name,
                        clientName: matchedProject.clientName || 'UHURA Group',
                        department: 'Operaciones',
                        frente: 'Preventa & Scoping',
                        board: 'New Business',
                        date: new Date().toISOString().slice(0, 10),
                        dueDate: deadlineDate,
                        dueStatus: 'normal',
                        dueText: `Plazo del alcance: ~${slaHours} h hábiles`,
                        budgetedHours: 4,
                        consumedSeconds: 0,
                        completed: false,
                        budgetedRole: assignedUser.officialRole || assignedUser.jobTitle || assignedUser.professionalRole || 'Product Lead',
                        assignee: {
                          id: assignedUser.id,
                          name: assignedUser.name,
                          role: userRoleLabel(assignedUser, 'Leader'),
                          avatarBg: assignedUser.avatarBg || 'bg-[#501f92]',
                          initials: assignedUser.initials || assignedUser.name.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()
                        }
                      };

                      setTasks((prev) => [newScopingTask, ...prev]);
                      setOpportunities((prev) => [oppWithTask, ...prev]);
                    }}
                    onNavigateToView={handleSelectView}
                    onConvertOpportunityToProject={handleConvertOpportunityToProject}
                  />
                )}

                {/* 7.5. DIRECCIÓN Y FINANZAS */}
                {currentView === 'finanzas' && (
                  <DireccionFinanzasView
                    opportunities={opportunities}
                    clients={clients}
                    tasks={tasks}
                    timeLogs={timeLogs}
                    currentUser={currentUser}
                    users={users}
                    onNavigateToView={handleSelectView}
                  />
                )}

                {/* 8. USUARIOS & PERMISOS */}
                {(currentView === 'usuarios' || currentView === 'config-roles' || currentView === 'config-permisos') && (
                  <UsersView
                    users={users}
                    currentUser={currentUser}
                    onInviteUser={() => setIsInviteModalOpen(true)}
                    onDeleteUser={handleDeleteUser}
                    onUpdateUser={handleUpdateUser}
                    absenceEvents={absenceEvents}
                    onAddAbsenceEvent={(ev) => setAbsenceEvents((prev) => [...prev, ev])}
                    clients={clients}
                    projects={projectsList}
                    training={teamTraining}
                  />
                )}

                {/* 9. INTELIGENCIA & OTROS */}
                {(currentView === 'el-muro' || currentView === 'reportes' || currentView === 'nova-ia' || currentView === 'portal-cliente') && (
                  <div className="bg-white p-6 rounded-2xl border border-[#e2e8f0] shadow-xs space-y-3 animate-in fade-in duration-200">
                    <div className="flex items-center gap-2">
                      <BrainCircuit className="w-5 h-5 text-[#8a4dff]" />
                      <span className="text-sm font-bold text-[#0f172a]">{getHeaderTitle()}</span>
                    </div>
                    <p className="text-xs text-[#64748b] leading-relaxed">
                      Módulo integrado en ECO para análisis predictivo de desvíos en entregas y rentabilidad.
                    </p>
                  </div>
                )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Mobile Sticky Timer Mini-Player (Floating above Bottom Navigation) */}
        <MobileTimerMiniPlayer
          activeTimer={dayClockVisible ? null : activeTimer}
          onPauseResumeTimer={handlePauseResumeTimer}
          onStopTimer={handleStopTimer}
          onOpenTaskDetail={handleOpenTaskDetail}
        />

        {/* Mobile Bottom Navigation Bar */}
        <MobileBottomNav
          currentView={currentView}
          onSelectView={handleSelectView}
          onOpenManualLogModal={() => handleOpenManualLogWithTask()}
          onOpenNewTaskModal={canCreateTasks ? () => setIsNewTaskModalOpen(true) : undefined}
          hasActiveTimer={Boolean(activeTimer)}
          currentUser={currentUser}
        />
      </main>

      {/* En celular van arriba: abajo los taparían el cronómetro, el menú y la mascota */}
      {(createdTaskNotice || askStillOn || popup || nextUp || missedNotice || loadedNotice || pausedNotice || (ringing && currentView !== 'mi-dia')) && (
        <div className="fixed z-40 top-20 lg:top-auto lg:bottom-20 left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[min(680px,calc(100vw-2rem))] sm:pointer-events-none sm:[&>*]:pointer-events-auto space-y-2">
          {/* En Mi Día no sale: ahí ya late la fila de la reunión (§63.8) */}
          {ringing && currentView !== 'mi-dia' && (
            <EcoNotice
              testId="meeting-bell"
              title={ringing.title}
              detail={`Empieza a las ${timeLabel(ringing.time!)}`}
              onClose={stopBell}
              primary={ringing.meetUrl ? { label: 'Unirse', onClick: () => { window.open(ringing.meetUrl, '_blank', 'noopener'); joinMeeting(ringing); } } : undefined}
            />
          )}
          {pausedNotice && (
            <EcoNotice
              testId="meeting-paused"
              title={`Pausé «${pausedNotice.title}»`}
              detail="Reanúdala cuando salgas de la reunión."
              onClose={() => setPausedByMeeting(null)}
              primary={{ label: 'Reanudar', onClick: () => { handlePauseResumeTimer(); setPausedByMeeting(null); } }}
            />
          )}
          {loadedNotice && (
            <EcoNotice
              key={loadedNotice.logId}
              testId="meeting-loaded"
              done
              title={`Cargaste ${loadedNotice.time}`}
              detail={`Quedó en «${loadedNotice.projectName}».`}
              onClose={() => setLoadedNotice(null)}
              primary={{ label: 'Deshacer', onClick: () => { setTimeLogs((prev) => prev.filter((l) => l.id !== loadedNotice.logId)); setLoadedNotice(null); } }}
            />
          )}
          {missedNotice && (
            <EcoNotice
              key={missedNotice.key}
              testId="meeting-missed"
              title={`No asististe a «${missedNotice.title}»`}
              detail="No se cargaron horas."
              onClose={() => setMissedNotice(null)}
              primary={{ label: 'Deshacer', onClick: () => { setMeetingMarks(({ [missedNotice.key]: _, ...rest }) => rest); setMissedNotice(null); } }}
            />
          )}
          {askStillOn && activeTimer && (
            <EcoNotice
              testId="still-on"
              onDismiss={() => setTimerConfirmed({ startTime: activeTimer.startTime, seconds: activeTimer.elapsedSeconds })}
              title={`¿Sigues en «${activeTimer.taskTitle}»?`}
              detail={`El cronómetro lleva ${formatWorkedTime(activeTimer.elapsedSeconds / 3600)}.`}
              secondary={{ label: 'No, detener', onClick: handleStopTimer }}
              primary={{ label: 'Sí, sigo', onClick: () => setTimerConfirmed({ startTime: activeTimer.startTime, seconds: activeTimer.elapsedSeconds }) }}
            />
          )}
          {nextUp && (
            <EcoNotice
              testId="next-up"
              done
              lasts={4}
              title={nextUp.title}
              detail={nextUp.detail || undefined}
              onClose={() => setFollowUp(null)}
              primary={nextUp.task && nextUp.action ? {
                label: nextUp.action,
                onClick: () => {
                  const { task, action } = nextUp;
                  setFollowUp(null);
                  if (action === 'Revisar') handleOpenTaskDetail(task!.id); else handleStartTimer(task!);
                }
              } : undefined}
            />
          )}
          {popup && (
            <EcoNotice
              key={popup.ids.join()}
              testId="new-alert"
              lasts={6}
              done={popup.done}
              title={popup.title}
              detail={popup.detail}
              onClose={() => dismissPopup(popup.ids)}
              primary={{
                label: popup.action,
                onClick: () => {
                  dismissPopup(popup.ids);
                  if (popup.alert) openAlert(popup.alert);
                  else window.dispatchEvent(new CustomEvent('eco:open-alerts'));
                }
              }}
            />
          )}
          {createdTaskNotice && (
            <EcoNotice
              title="Tarea creada"
              onClose={() => setCreatedTaskNotice(null)}
              detail={`${createdTaskNotice.title} · ${createdTaskNotice.projectName}`}
              secondary={{ label: 'Ver', onClick: () => { handleOpenTaskDetail(createdTaskNotice.id); setCreatedTaskNotice(null); } }}
              primary={isMyTask(createdTaskNotice) ? { label: 'Iniciar', onClick: () => { handleStartTimer(createdTaskNotice); setCreatedTaskNotice(null); } } : undefined}
            />
          )}
        </div>
      )}

      {/* Task Detail & Deliverables Modal (COR Visual Split View) */}
      {isTaskDetailModalOpen && selectedTaskForDetail && (
        <ErrorBoundary
          fallbackTitle="Error al abrir el detalle de la tarea"
          onReset={() => setIsTaskDetailModalOpen(false)}
        >
          <TaskDetailModal
            isOpen={isTaskDetailModalOpen}
            onClose={() => { setIsTaskDetailModalOpen(false); setTaskDetailFocus(null); }}
            task={selectedTaskForDetail}
            users={users}
            onUpdateReviewers={handleUpdateTaskReviewers}
            onUpdateReviewSettings={handleUpdateReviewSettings}
            onApprove={handleApproveTask}
            onSendToClient={handleSendToClient}
            onPraise={handlePraise}
            absenceEvents={absenceEvents}
            focusSection={taskDetailFocus}
            onDelivered={currentView === 'mi-dia' || isMyTask(selectedTaskForDetail) ? () => { setIsTaskDetailModalOpen(false); setTaskDetailFocus(null); } : undefined}
            notice={focusNotice}
            currentUser={currentUser}
            tasksList={tasks}
            onSelectTask={(t) => { setTaskDetailFocus(null); setSelectedTaskForDetail(t); }}
            activeTimer={activeTimer}
            onStartTimer={handleStartTimer}
            onPauseResumeTimer={handlePauseResumeTimer}
            onStopTimer={handleStopTimer}
            onUpdateTitle={handleUpdateTaskTitle}
            onAddRework={handleAddRework}
            isInternalTask={isInternalProject(projectOfTask(selectedTaskForDetail))}
            isFeeTask={projectOfTask(selectedTaskForDetail)?.projectType === 'fee_monthly' && !isInternalProject(projectOfTask(selectedTaskForDetail))}
            includedReworkRounds={projectOfTask(selectedTaskForDetail)?.scheduleConfig?.includedReworkRounds}
            onUpdateBudgetHours={handleUpdateTaskBudgetHours}
            onUpdateTaskStatus={handleUpdateTaskStatus}
            onUpdateTaskPriority={handleUpdateTaskPriority}
            onUpdateDates={handleUpdateTaskDates}
            onUpdateTeam={handleUpdateTaskTeam}
            onUpdateCriteria={handleUpdateTaskCriteria}
            onAddDeliverable={handleAddDeliverable}
            onAddComment={handleAddComment}
            onUpdateComments={handleUpdateTaskComments}
            onRecalibrateDates={handleRecalibrateTaskDates}
            onUpdateBlockerInfo={handleUpdateBlockerInfo}
            onUpdatePhase={handleUpdateTaskPhase}
            deliverables={projectOfTask(selectedTaskForDetail)?.deliverables}
            onUpdatePlacement={handleUpdateTaskPlacement}
            // Eliminar (26 Nov 2026): comité operativo siempre; quien la creó, mientras no tenga horas ni esté entregada.
            onDeleteTask={taskDeleteBlock(selectedTaskForDetail, currentUser, timeLogs, canManageProject(currentUser, projectOfTask(selectedTaskForDetail))) !== undefined ? handleDeleteTask : undefined}
            deleteBlockedReason={taskDeleteBlock(selectedTaskForDetail, currentUser, timeLogs, canManageProject(currentUser, projectOfTask(selectedTaskForDetail))) || null}
            onArchiveTask={handleArchiveTask}
            onDuplicateTask={handleDuplicateTask}
            onNavigateToClient={(clientName) => {
              setIsTaskDetailModalOpen(false);
              const match = orbitClientsData.find(
                (c) =>
                  c.name.toLowerCase().includes(clientName.toLowerCase()) ||
                  clientName.toLowerCase().includes(c.name.toLowerCase())
              );
              if (match) {
                setSelectedClientId(match.id);
              }
              setCurrentView('clientes');
            }}
            canManageTaskProject={canManageProject(currentUser, projectOfTask(selectedTaskForDetail))}
            onNavigateToProject={!canViewProject(currentUser, projectOfTask(selectedTaskForDetail)) ? undefined : (projectName) => {
              setIsTaskDetailModalOpen(false);
              const match = projectsList.find(
                (p) =>
                  p.name.toLowerCase().includes(projectName.toLowerCase()) ||
                  projectName.toLowerCase().includes(p.name.toLowerCase())
              );
              if (match) {
                setSelectedProjectIdForView(match.id);
              } else {
                setSelectedProjectIdForView(null);
              }
              setCurrentView('proyectos');
            }}
            onOpenManualLog={handleOpenManualLogWithTask}
            onMoveTask={handleMoveTask}
          />
        </ErrorBoundary>
      )}

      {/* Manual Time Log Modal (Rendered with z-60 above TaskDetailModal) */}
      {isManualLogModalOpen && (
        <ManualTimeLogModal
          isOpen={isManualLogModalOpen}
          onClose={() => {
            setIsManualLogModalOpen(false);
            // Si venía de «Cerrar mi día», vuelve al resumen, ya con lo que cargó (§43)
            if (returnToDayClose) {
              setReturnToDayClose(false);
              setIsDayCloseOpen(true);
            }
          }}
          tasks={visibleTasks}
          defaultTaskId={manualLogDefaultTaskId}
          currentUser={currentUser}
          users={users}
          projects={visibleProjects}
          canCreateTasks={canCreateTasks}
          meetingsOn={pendingMeetingsOn}
          defaultMeetingId={manualLogMeetingId}
          onSaveManualLog={handleSaveManualLog}
          onCreateTaskWithLog={(task, log) => {
            const created = addOneTask(task);
            handleSaveManualLog({ ...log, taskId: created.id });
          }}
        />
      )}

      {/* Modals */}
      <InviteUserModal
        isOpen={isInviteModalOpen}
        onClose={() => setIsInviteModalOpen(false)}
        onAddUser={handleAddUser}
      />

      {/* La única «Nueva tarea» de ECO (§69.3). Se monta al abrirse: siempre empieza limpia, con el entregable desde el que se abrió */}
      {isNewTaskModalOpen && <NewTaskModal
        fromMeeting={newTaskPreselectedContext?.fromMeeting}
        preselectedDeliverableName={newTaskPreselectedContext?.deliverableName}
        isOpen
        onClose={() => {
          setIsNewTaskModalOpen(false);
          setNewTaskPreselectedContext(null);
        }}
        onAddTask={(input) => {
          const created = handleAddTask(input);
          // Desde una reunión, lo dice la misma reunión, que vuelve a abrirse (§56.7)
          if (created?.meetingId) setMeetingTaskId(created.id);
          else if (created) setCreatedTaskNotice(created);
        }}
        existingTasks={tasks}
        preselectedProjectId={newTaskPreselectedContext?.projectId}
        quickStart={newTaskPreselectedContext?.quickStart}
        projectsList={visibleProjects}
        clientsList={clients}
        currentUserName={currentUser?.name}
        initialTitle={newTaskPreselectedContext?.title}
        startFrom={newTaskPreselectedContext?.startFrom}
        onSwitchToMeeting={(projectId, title, deliverableId) => {
          const monthKey = projectId === newTaskPreselectedContext?.projectId ? newTaskPreselectedContext?.monthKey : undefined;
          setIsNewTaskModalOpen(false);
          setNewTaskPreselectedContext(null);
          setMeetingForm({ projectId: projectId || undefined, title, monthKey, deliverableId });
        }}
      />}

      {/* Mientras se crea una tarea de la reunión, espera; al terminar vuelve y la muestra */}
      {openMeeting && !meetingForm && !isNewTaskModalOpen && !projectForMeeting && (
        <MeetingModal
          key={openMeeting.id}
          meeting={openMeeting}
          users={users}
          currentUser={currentUser}
          tasks={meetingTasks(visibleTasks, openMeeting.id)}
          isLogged={(iso) => hasMeetingLog(timeLogs, openMeeting.id, currentUser?.id, iso, logIsoDate)}
          canManage={!openMeeting.fromCalendar && canCreateTasks && canManageProject(currentUser, projectsList.find((p) => p.id === openMeeting.projectId))}
          canCreateTasks={canCreateTasks}
          onJoin={() => joinMeeting(openMeeting)}
          onLogTime={(seconds, iso) => handleSaveManualLog(buildMeetingLog(openMeeting, currentUser, seconds, iso))}
          createdTaskId={meetingTaskId}
          onCreateTask={() => {
            setMeetingTaskId(null);
            const project = projectsList.find((p) => p.id === openMeeting.projectId);
            const other = isOneOnOne(openMeeting) ? users.find((u) => u.id !== currentUser.id && openMeeting.participantIds.includes(u.id)) : undefined;
            setNewTaskPreselectedContext({
              projectId: openMeeting.projectId || undefined,
              deliverableName: project && meetingDeliverableName(openMeeting, project, tasks, todayIsoKey),
              fromMeeting: { id: openMeeting.id, title: openMeeting.title, personName: other?.name }
            });
            setIsNewTaskModalOpen(true);
          }}
          onOpenTask={(t) => { setOpenMeetingId(null); handleOpenTaskDetail(t); }}
          onChangeProject={choosesProject(openMeeting, currentUser?.id) || (openMeeting.fromCalendar && canCreateTasks && canManageProject(currentUser, projectsList.find((p) => p.id === openMeeting.projectId))) ? () => { setCorrectingMeeting(true); setProjectForMeetingId(openMeeting.id); } : undefined}
          onOpenTeamWeek={currentUser?.accessLevel === 'collaborator' ? undefined : () => { setOpenMeetingId(null); handleSelectView('capacidad', 'equipo'); }}
          onChange={(m) => setMeetings((prev) => prev.map((x) => (x.id === m.id ? m : x)))}
          onEdit={() => setMeetingForm({ projectId: openMeeting.projectId, meetingId: openMeeting.id })}
          onDelete={() => { setMeetings((prev) => prev.map((m) => (m.id === openMeeting.id ? { ...m, isDeleted: true } : m))); setOpenMeetingId(null); }}
          onClose={() => setOpenMeetingId(null)}
        />
      )}

      {calendarOpen && (
        <ConnectCalendarDialog
          connected={isCalendarOn(currentUser.id)}
          onConnect={() => { setCalendar(currentUser.id, 'on'); setCalendarOpen(false); }}
          onDisconnect={() => { setCalendar(currentUser.id, 'off'); setCalendarOpen(false); }}
          onClose={() => setCalendarOpen(false)}
        />
      )}
      {projectForMeeting && (
        <MeetingProjectDialog
          key={projectForMeeting.id}
          meeting={projectForMeeting}
          projects={meetingProjects}
          tasks={tasks}
          day={monthStartOf(projectForMeeting.projectId, placeMonth) || nextMeetingDate(projectForMeeting, todayIsoKey) || lastMeetingDate(projectForMeeting, todayIsoKey) || todayIsoKey}
          correcting={correctingMeeting}
          loggedHours={meetingHours(projectForMeeting.id)}
          suggested={suggestProject(projectForMeeting.title, meetingProjects)}
          saveLabel={logAfterProject ? `Cargar ${durationLabel(projectForMeeting.durationMinutes)}` : undefined}
          onSave={(project, deliverable) => {
            chooseMeetingProject(projectForMeeting.id, project, deliverable);
            if (logAfterProject && project) logMeetingToday(withProject(projectForMeeting, project, deliverable));
            setLogAfterProject(false);
            setPlaceMonth(undefined);
            setCorrectingMeeting(false);
            setProjectForMeetingId(null);
            if (!project) setOpenMeetingId(null);
          }}
          onClose={() => { setLogAfterProject(false); setPlaceMonth(undefined); setCorrectingMeeting(false); setProjectForMeetingId(null); }}
        />
      )}

      {meetingForm && (
        <MeetingFormModal
          key={meetingForm.meetingId || 'nueva'}
          projects={projectsList.filter((p) => p.id === meetingForm.projectId || (isOpenProject(p) && canManageProject(currentUser, p)))}
          projectId={meetingForm.projectId}
          deliverableId={meetingForm.deliverableId}
          tasks={tasks}
          users={users}
          meeting={meetings.find((m) => m.id === meetingForm.meetingId)}
          initialTitle={meetingForm.title}
          startFrom={monthStartOf(meetingForm.projectId, meetingForm.monthKey)}
          currentUserId={currentUser?.id}
          onSave={(list) => {
            setMeetings((prev) => [...prev.map((x) => list.find((m) => m.id === x.id) || x), ...list.filter((m) => !prev.some((x) => x.id === m.id))]);
            setTimeLogs((prev) => moveMeetingLogs(prev, list));
            setMeetingForm(null);
            if (list.length === 1) setOpenMeetingId(list[0].id);
          }}
          onClose={() => setMeetingForm(null)}
          onSwitchToTask={(title, projectId) => {
            const { monthKey } = meetingForm;
            const sameProject = projectId === meetingForm.projectId ? projectsList.find((p) => p.id === projectId) : undefined;
            setNewTaskPreselectedContext({
              projectId: projectId || undefined, title, monthKey: sameProject && monthKey, startFrom: monthStartOf(meetingForm.projectId, monthKey),
              deliverableName: sameProject?.deliverables?.find((d) => d.id === meetingForm.deliverableId)?.name
            });
            setMeetingForm(null);
            setIsNewTaskModalOpen(true);
          }}
        />
      )}

      <NewProjectModal
        isOpen={isNewProjectModalOpen}
        onClose={() => {
          setIsNewProjectModalOpen(false);
          setNewProjectPreselectedClientId(null);
        }}
        onAddProject={handleAddProject}
        clients={clients}
        users={users}
        currentUser={currentUser}
        templates={productTemplates}
        preselectedClientId={newProjectPreselectedClientId || undefined}
      />

      {/* Assisted Timer Recovery Modal for Prolonged Timers (> 10h) */}
      <AssistedTimerRecoveryModal
        isOpen={isAssistedRecoveryOpen}
        onClose={() => setIsAssistedRecoveryOpen(false)}
        activeTimer={activeTimer}
        onConfirmDecision={handleConfirmAssistedRecovery}
      />

      {/* Conflict Timer Modal (No transferencias silenciosas; confirmación explícita) */}
      <ConflictTimerModal
        isOpen={isConflictModalOpen}
        activeTimer={activeTimer}
        pendingTask={pendingTaskForTimer}
        onConfirmSwitch={handleConfirmSwitchTimer}
        onCancel={handleCancelSwitchTimer}
      />

      {/* Modal para detener y registrar el timer (Revisión y ajuste previo) */}
      <StopTimerRegisterModal
        isOpen={isStopTimerModalOpen}
        activeTimer={activeTimer}
        task={activeTimer ? tasks.find((t) => t.id === activeTimer.taskId) || null : null}
        onCloseAndResume={handleResumeTimerFromModal}
        delivered={timerTaskDelivered}
        onDiscardSession={handleDiscardTimerSession}
        onConfirmRegistration={handleConfirmTimerRegistration}
      />

      {/* Timer Summary Modal on Stop (Confirmación posterior al registro) */}
      <TimerSummaryModal
        isOpen={isTimerSummaryOpen}
        onClose={() => setIsTimerSummaryOpen(false)}
        data={timerSummaryData}
        onOpenTaskDetail={(taskId) => {
          const found = tasks.find((t) => t.id === taskId);
          if (found) {
            setSelectedTaskForDetail(found);
            setIsTaskDetailModalOpen(true);
          }
        }}
      />

      {/* Cerrar mi día con ECO */}
      <DayCloseModal
        isOpen={isDayCloseOpen}
        onClose={() => setIsDayCloseOpen(false)}
        todayLabel={new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' })}
        todayLogs={myTodayLogs}
        doneTasks={doneToday}
        suggestedTasks={dayCloseSuggestions}
        loggedHours={loggedHoursToday}
        targetDayHours={targetDayHoursValue}
        streak={myStreak.current}
        todayCounts={myStreak.todayCounts}
        todayIsWorkday={myStreak.todayIsWorkday}
        alreadyClosed={dayClosedToday}
        onAddTime={(taskId) => {
          setIsDayCloseOpen(false);
          setReturnToDayClose(true);
          handleOpenManualLogWithTask(taskId);
        }}
        meetings={pendingMeetingsOn(todayIsoKey).filter((m) => !m.time || Boolean(markToday(m)?.joinedAt) || meetingMoment(m, new Date()) === 'past')}
        onMissedMeeting={missMeeting}
        onLogMeeting={(m) => handleSaveManualLog(buildMeetingLog(m, currentUser, m.durationMinutes * 60, todayIsoKey))}
        onAdjustMeeting={(m) => {
          setIsDayCloseOpen(false);
          setReturnToDayClose(true);
          handleOpenManualLogWithTask();
          setManualLogMeetingId(m.id);
        }}
        onConfirm={handleConfirmDayClose}
      />

      {/* Floating Beaver Mascot Companion (Codex-Style Interactive Character with Vida Propia) */}
      {/* Durante la guía de bienvenida, Bucky habla desde la guía (no dos Buckys a la vez). */}
      <div className={tourOpen || welcomeOpen ? 'hidden' : undefined}>
      <FloatingBeaverWidget
        currentView={currentView}
        loggedHoursToday={loggedHoursToday}
        loggedHoursWeek={loggedHoursWeek}
        weekLogGoalHours={weekLogGoalHours}
        targetDayHours={Number(((currentUser?.capacityHours || 40) / 5).toFixed(1))}
        onQuickLogHours={handleQuickLogHours}
        onNavigateToView={handleSelectView}
        isDayClosedToday={dayClosedToday}
        onOpenDayClose={() => setIsDayCloseOpen(true)}
        tasks={tasks}
        users={users}
        absenceEvents={absenceEvents}
        activeTimer={activeTimer}
        onUpdateUser={handleUpdateUser}
        currentUser={currentUser}
      />
      </div>

      {/* Modal de Perfil Personal (Solo usuario autenticado, desde Header) */}
      <TeamHumanProfileModal
        isOpen={isMyProfileModalOpen}
        onClose={() => setIsMyProfileModalOpen(false)}
        users={users}
        selectedUserId={currentUser?.id}
        onUpdateUser={handleUpdateUser}
        currentUser={currentUser}
        singleUserMode={true}
      />

      {/* Herramienta de QA / Simulación de Roles & Permisos (RBAC Bloque 3) */}
      {taskMovePrompt && (
        <TaskMoveModal
          taskTitle={taskMovePrompt.task.title}
          due={taskMovePrompt.due}
          shift={taskMovePrompt.shift}
          showDelivery={normalizeProjectType(taskMovePrompt.project.projectType) === 'fixed_project'}
          onMoveAll={handleMoveWhatFollows}
          onOnlyTask={() => setTaskMovePrompt(null)}
        />
      )}

      {openGuide && (
        <GuidedTour
          key={`${currentUser.id}-${activeGuide}`}
          label={openGuide.label}
          steps={openGuide.steps}
          onFinish={finishTour}
          onSkip={skipTour}
        />
      )}

      {welcomeOpen && (
        <WelcomeFlow
          key={currentUser.id}
          user={welcomeUser}
          onComplete={completeWelcome}
        />
      )}

      <DevQaRoleSimulator
        currentUser={currentUser}
        availableUsers={users}
        onSelectUser={setCurrentUser}
      />
    </div>
  );
};
