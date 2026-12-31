import { scopeTimeLeft, SCOPE_TONE_CLASS, useScopeClock } from './scopeDeadline';
import { clientAskedChanges, statusFromStages } from './hubspotStatus';
import { ScopeDeadlineChip } from './ScopeDeadlineChip';
import { useMascotImage } from '../mascot/ecoMascot';
import { formatDate } from '../../../utils/formatters';
import { MoneyInput } from '../ui/MoneyInput';
import { Tooltip } from '../../ui/Tooltip';
import { TimerControls } from '../time/TimerControls';
import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  NewBusinessOpportunity,
  QuoteProposal,
  ClientProfile,
  ProductBacklogTemplate,
  ProjectType,
  StartConditionsConfig,
  SowDocumentData,
  UserItem,
  TaskItem,
  TimeLog,
  ActiveTimerState,
  ServiceCommercialItem,
  ServiceCommercialModality,
  ProposalCommercialType,
  HubSpotDealStage,
  HubSpotSyncAuditEntry
} from '../types';
import {
  getOperationalQuote,
  withOperationalQuote,
  getCommercialOwnerName,
  getScopeLeadNames,
  isValidFinanceSheetUrl,
  quoteSignature,
  quoteMissingRequirements,
  commercialStructureSignature,
  validateCommercialStructure
} from './quoteRules';
import { can, canEditOpportunityScoping, canEditOpportunityFinancials } from '../auth/permissions';
import { serviceValidationMessages, isScopeReadyForReview, isEligibleScopingLeader, getScopeWeeks } from './teamCandidates';
import { BacklogScoper, type ScopeServiceDraft } from './BacklogScoper';
import { NewOpportunityModal } from './NewOpportunityModal';
import { ConvertOpportunityModal } from './ConvertOpportunityModal';
import { HubSpotCreateDealsModal } from './HubSpotCreateDealsModal';
import { useHubSpotConnected } from './hubspotConnection';
import { HUBSPOT_STAGES, HUBSPOT_INITIAL_STAGE, searchHubspotCompanies, getHubspotCompanyById, isWonHubSpotStage, hubspotCompanyUrl, hubspotDealRecordUrl, getOpenHubspotDealsForCompany } from './hubspotSimulatedData';
import { BillingCurrencyFields } from './BillingCurrencyFields';
import { billingCurrencyErrors, billingValueFromRate, fixQuoteRates } from '../billing/billingCurrency';
import { UHURA_LEGAL_SIGNER } from './slaEngine';
import { formatCurrency, formatHours } from '../../../utils/formatters';
import { ExternalResourcesEditor } from './ExternalResourcesEditor';
import {
  Target,
  Plus,
  Layers,
  Sparkles,
  FileText,
  Calculator,
  Building2,
  User,
  Mail,
  Phone,
  Calendar,
  Clock,
  ArrowRight,
  Undo2,
  ArrowLeft,
  CheckCircle2,
  Share2,
  ExternalLink,
  Search,
  Filter,
  ChevronRight,
  Briefcase,
  TrendingUp,
  FolderPlus,
  Folder,
  ShieldCheck,
  CheckSquare,
  AlertTriangle,
  FileCheck,
  DollarSign,
  AlertCircle,
  HelpCircle,
  Copy,
  Printer,
  Play,
  Square,
  Sliders,
  X,
  Trophy,
  Lock,
  Info,
  Pencil,
  Edit3,
  ThumbsDown,
  RefreshCw,
  History,
  XCircle,
  Webhook,
  Activity,
  Ruler,
  Rows3,
  LayoutGrid
} from 'lucide-react';
import { userRoleLabel } from '../userRoleLabel';
/** Margen mínimo sin aprobación de Dirección (30 Nov 2026). */
const MIN_MARGIN_WITHOUT_APPROVAL = 25;

/** Aviso de aprobación de Dirección (margen < 25 % y/o pedida por Comercial). */
export interface MarginApprovalEvent {
  kind: 'requested' | 'approved';
  opportunity: NewBusinessOpportunity;
  marginPercent: number;
  reasons: ('margen' | 'comercial')[];
  note?: string;
  requestedBy?: string;
  approvedBy?: string;
}
import { InfoTip } from '../ui/InfoTip';

interface NewBusinessViewProps {
  resetToOverviewSignal?: number;
  /** Abre esta negocio en la pestaña indicada (desde Mi Día). */
  focusOpportunity?: { id: string; tab: 'resumen' | 'scoping' | 'cotizacion'; nonce: number } | null;
  scopeUi: Record<string, { saved: boolean; services: ScopeServiceDraft[] }>;
  onChangeScopeUi: (quoteId: string, state: { saved: boolean; services: ScopeServiceDraft[] }) => void;
  onOpenSow: (opportunityId: string) => void;
  savedQuotes: Record<string, string>;
  onSetQuoteSaved: (quoteId: string, signature?: string) => void;
  opportunities: NewBusinessOpportunity[];
  clients: ClientProfile[];
  templates: ProductBacklogTemplate[];
  onUpdateOpportunity: (updatedOpp: NewBusinessOpportunity) => void;
  /** Margen operativo por debajo del 25 %: avisa a Dirección al pedir la aprobación y a quien la pidió al aprobarla (4 Dic 2026). */
  onMarginApprovalEvent?: (event: MarginApprovalEvent) => void;
  /** Une un negocio que llegó solo desde HubSpot a un negocio de ECO (§35.13). */
  onMergeHubspotOrphan?: (orphanId: string, targetId: string) => void;
  onCreateOpportunity: (newOpp: NewBusinessOpportunity) => void;
  onNavigateToView?: (view: any, targetId?: string | null) => void;
  onConvertOpportunityToProject?: (payload: {
    opportunity: NewBusinessOpportunity;
    selectedQuote: QuoteProposal;
    projectName: string;
    projectType: ProjectType;
    leadUserId: string;
    leadUserIds?: string[];
    specialistUserIds?: string[];
    leadName: string;
    startDate?: string;
    endDate?: string;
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
      deliverableIds: string[];
      leadUserId?: string;
      leadUserName?: string;
    }>;
  }) => void;
  currentUser?: UserItem;
  users?: UserItem[];
  tasks?: TaskItem[];
  timeLogs?: TimeLog[];
  activeTimer?: ActiveTimerState | null;
  onStartTimer?: (task: TaskItem) => void;
  onStopTimer?: () => void;
  onPauseResumeTimer?: () => void;
  onOpenManualLog?: (taskId?: string) => void;
}

const EMPTY_SCOPE_STATE: { saved: boolean; services: ScopeServiceDraft[] } = { saved: false, services: [] };

// Motivos de «No ganado» (los mismos del modal), para mostrarlos en texto (§37.8)
// Hora de la última sincronización con HubSpot: «hoy, 8:57 p. m.» o «15 Dic, 8:57 p. m.» (15 Dic)
const SHORT_MONTHS_ES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const formatHubspotSyncTime = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString()
    ? `hoy, ${time}`
    : `${d.getDate()} ${SHORT_MONTHS_ES[d.getMonth()]}, ${time}`;
};

const LOST_REASON_LABEL: Record<string, string> = {
  precio: 'Precio / fuera de presupuesto del cliente',
  tiempos: 'Tiempos de entrega / urgencia no alineada',
  competencia: 'Eligieron a otra agencia o proveedor',
  cancelado_cliente: 'Proyecto postergado o cancelado internamente',
  sin_respuesta: 'Cliente no respondió / stand-by prolongado',
  otro: 'Otro motivo'
};

export const NewBusinessView: React.FC<NewBusinessViewProps> = ({
  resetToOverviewSignal,
  focusOpportunity,
  scopeUi,
  onChangeScopeUi,
  savedQuotes,
  onSetQuoteSaved,
  opportunities,
  clients,
  templates,
  onUpdateOpportunity,
  onMarginApprovalEvent,
  onMergeHubspotOrphan,
  onCreateOpportunity,
  onNavigateToView,
  onConvertOpportunityToProject,
  currentUser,
  users: teamUsers = [],
  tasks = [],
  timeLogs = [],
  activeTimer = null,
  onStartTimer,
  onStopTimer,
  onPauseResumeTimer,
  onOpenManualLog
}) => {
  // El plazo del alcance se recalcula solo cada 5 minutos («Quedan ~N h hábiles»)
  const scopeNow = useScopeClock();
  const ecoCelebratingImg = useMascotImage('celebrating');
  const users = teamUsers.filter((user) => user.status === 'Active');

  // Leaders, Commercial, Executives, and System Admins can create and manage opportunities
  // Permisos por rol (30 Nov 2026): antes cualquiera que no fuera colaborador podía todo.
  // Crear: según la matriz. Alcance: Comercial y el líder del negocio. Precio, ganada y conversión: Comercial.
  const isSysAdmin = currentUser?.accessLevel === 'system_admin';
  const canCreateOpp = !currentUser || can(currentUser, 'create', 'new-business');
  const canEditOppBase = !currentUser || isSysAdmin || canEditOpportunityScoping(currentUser);

  const [selectedOppId, setSelectedOppId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'resumen' | 'scoping' | 'cotizacion'>('resumen');
  const [isNewOppModalOpen, setIsNewOppModalOpen] = useState<boolean>(false);
  const [oppModalMode, setOppModalMode] = useState<'hubspot' | 'manual'>('hubspot');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [isConvertModalOpen, setIsConvertModalOpen] = useState<boolean>(false);
  const [isMarkWonModalOpen, setIsMarkWonModalOpen] = useState<boolean>(false);
  const [selectedWonServiceIds, setSelectedWonServiceIds] = useState<string[]>([]);
  const [unselectedAction, setUnselectedAction] = useState<'lost' | 'keep'>('lost');
  const [searchQuery, setSearchQuery] = useState<string>('');
  // Por defecto se ven solo los negocios en proceso (16 Dic 2026, Pao: «si no, vamos a ver una lista muy grande»).
  const [statusFilter, setStatusFilter] = useState<'in_progress' | 'scoping' | 'won' | 'lost'>('in_progress');
  const [orphanMergeTarget, setOrphanMergeTarget] = useState('');
  const [qaWebhookOpen, setQaWebhookOpen] = useState(false);
  const [qaDeal, setQaDeal] = useState({ dealName: 'PRUEBA ECO SAS · Branding', companyName: 'PRUEBA ECO SAS', stage: 'Cierre ganado' as HubSpotDealStage });
  const [bannerNotification, setBannerNotification] = useState<{
    message: string;
    showProjectLink?: boolean;
    actionButton?: {
      label: string;
      onClick: () => void;
    };
  } | null>(null);
  const [copiedNotification, setCopiedNotification] = useState<string | null>(null);
  const [wonCelebrationOpp, setWonCelebrationOpp] = useState<NewBusinessOpportunity | null>(null);
  const [isQuoteSavedFeedback, setIsQuoteSavedFeedback] = useState<boolean>(false);
  const [isEditingQuoteFields, setIsEditingQuoteFields] = useState<boolean>(false);
  const [isEditingBrief, setIsEditingBrief] = useState<boolean>(false);
  const [isLostModalOpen, setIsLostModalOpen] = useState<boolean>(false);
  // Última vez que se pulsó «Actualizar» de HubSpot, por negocio (para mostrar la hora)
  const [hubspotRefreshedAtByOpp, setHubspotRefreshedAtByOpp] = useState<Record<string, string>>({});
  const [lostReason, setLostReason] = useState<string>('precio');
  const [lostNotes, setLostNotes] = useState<string>('');
  const [isHubspotCreateDealsOpen, setIsHubspotCreateDealsOpen] = useState<boolean>(false);

  // Retorno a la pantalla principal de New Business al hacer clic en el sidebar
  useEffect(() => {
    if (resetToOverviewSignal && resetToOverviewSignal > 0) {
      setSelectedOppId(null);
    }
  }, [resetToOverviewSignal]);

  // Va después del reinicio: así «Abrir negocio» en Mi Día cae en el negocio y no en la lista
  useEffect(() => {
    if (!focusOpportunity) return;
    setSelectedOppId(focusOpportunity.id);
    setActiveTab(focusOpportunity.tab);
  }, [focusOpportunity?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  // Two-Way Sync Audit Trail & QA controls
  const [syncAuditTrail, setSyncAuditTrail] = useState<HubSpotSyncAuditEntry[]>([]);
  const [isQaSimulationOpen, setIsQaSimulationOpen] = useState<boolean>(false);
  const [simulateSyncError, setSimulateSyncError] = useState<boolean>(false);
  const [qaOverrideCommercialPermissions, setQaOverrideCommercialPermissions] = useState<boolean | null>(null);

  // Fanfarria triunfal Web Audio para celebrar propuesta ganada
  const playWonFanfare = () => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      // Arpegio mayor triunfal: C5, E5, G5, C6, E6
      const notes = [523.25, 659.25, 783.99, 1046.50, 1318.51];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.11);
        gain.gain.setValueAtTime(0.18, ctx.currentTime + idx * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.11 + 0.4);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + idx * 0.11);
        osc.stop(ctx.currentTime + idx * 0.11 + 0.45);
      });
    } catch {
      // AudioContext bloqueado o no disponible en navegador
    }
  };

  const handleMarkOpportunityWon = (opp: NewBusinessOpportunity) => {
    // Se recibe el negocio YA actualizada (con los servicios ganados/perdidos): usar `activeOpp`
    // aquí sobrescribiría esa selección con una copia anterior.
    if (opp.id !== activeOpp?.id || !isQuoteDiligenciada) return;
    const updated: NewBusinessOpportunity = {
      ...opp,
      status: 'won',
      hubspotDealStage: 'closedwon',
      wonCelebrationSeenBy: currentUser ? [currentUser.id] : [],
      updatedAt: new Date().toISOString()
    };
    onUpdateOpportunity(updated);
    setWonCelebrationOpp(updated);
    playWonFanfare();
    setConversionSuccessMessage('🎉 ¡FIESTA TOTAL EN LA COLONIA! ¡Propuesta GANADA! Puedes convertir el negocio a Cliente y Proyecto. La formalización fiscal se gestiona en la ficha del Cliente y no bloquea la conversión.', {
      timeoutMs: 9000
    });
  };

  // Los avisos de validación (falta algo) se muestran en rojo; las confirmaciones en verde.
  const isErrorBanner = (message: string) =>
    /^(Falta|Agrega|Guarda |Haz clic|No hay|El servicio|El enlace|Define)|: (Define|Falta)/.test(message.trim());

  // Helper de notificación unificado con auto-dismiss
  const setConversionSuccessMessage = (
    message: string | null,
    options?: {
      showProjectLink?: boolean;
      actionButton?: { label: string; onClick: () => void };
      timeoutMs?: number;
    }
  ) => {
    if (!message) {
      setBannerNotification(null);
    } else {
      setBannerNotification({
        message,
        showProjectLink: options?.showProjectLink ?? false,
        actionButton: options?.actionButton
      });
      setTimeout(() => setBannerNotification(null), options?.timeoutMs || 6000);
    }
  };

  // SLA inline editing state
  const [isEditingSla, setIsEditingSla] = useState<boolean>(false);
  const [customSlaInput, setCustomSlaInput] = useState<number>(36);

  // Leader reassign state
  const [isReassigningLead, setIsReassigningLead] = useState<boolean>(false);
  // El popover de «Reasignar» se cierra al hacer clic por fuera o con Esc
  const reassignLeadRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isReassigningLead) return;
    const onDown = (e: MouseEvent) => {
      if (reassignLeadRef.current && !reassignLeadRef.current.contains(e.target as Node)) setIsReassigningLead(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsReassigningLead(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [isReassigningLead]);

  // Loss reason modal
  const [lossModalOpen, setLossModalOpen] = useState<boolean>(false);
  const [lossReasonInput, setLossReasonInput] = useState<string>('Presupuesto fuera de rango');

  // Popover / Tooltip: ¿Cómo funciona New Business?
  const [showFlowInfo, setShowFlowInfo] = useState<boolean>(false);
  const flowInfoRef = useRef<HTMLDivElement>(null);

  // Close flow info popover on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (flowInfoRef.current && !flowInfoRef.current.contains(event.target as Node)) {
        setShowFlowInfo(false);
      }
    };
    if (showFlowInfo) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showFlowInfo]);

  const activeOpp = opportunities.find((o) => o.id === selectedOppId);
  /** Editar el alcance de ESTE negocio: Comercial o su líder (no cualquier líder). */
  const canEditOpp = canEditOppBase && (!currentUser || isSysAdmin || canEditOpportunityScoping(currentUser, activeOpp));
  /** Cotización, «Marcar como ganada» y conversión: Comercial (o el responsable comercial del negocio). */
  // Cotizan: Comercial, el responsable comercial del negocio, Dirección (executive) y el administrador del sistema (4 Dic 2026)
  // Pueden ser varios responsables comerciales, separados por coma: vale ser cualquiera de ellos
  const isCommercialOwner = Boolean(currentUser && (activeOpp?.commercialOwner || '').split(',').some((n) => n.trim() === currentUser.name || n.trim() === currentUser.id));
  const canQuote = !currentUser || isSysAdmin || currentUser.accessLevel === 'executive' || canEditOpportunityFinancials(currentUser) || isCommercialOwner;
  /** Aprobar un margen por debajo del 25 %: Dirección. */
  const canApproveMargin = !currentUser || currentUser.accessLevel === 'executive' || isSysAdmin;

  const activeQuote = getOperationalQuote(activeOpp);
  // Referencia estable para «sin alcance»: un objeto nuevo en cada render disparaba la sincronización
  // de borradores en bucle (y reiniciaba la edición de la cotización).
  const rawScopeState = (activeQuote && scopeUi[activeQuote.id]) || EMPTY_SCOPE_STATE;
  const activeDeliverableIds = useMemo(() => new Set(activeQuote?.deliverables.map((d) => d.id) || []), [activeQuote?.deliverables]);
  const scopeState = useMemo(() => {
    if (!activeQuote) return rawScopeState;
    const sanitizedServices = rawScopeState.services
      .map((s) => ({
        ...s,
        deliverableIds: (s.deliverableIds || []).filter((id) => activeDeliverableIds.has(id))
      }))
      .filter((s) => s.deliverableIds.length > 0);
    return {
      ...rawScopeState,
      services: sanitizedServices
    };
  }, [rawScopeState, activeQuote, activeDeliverableIds]);
  const allServicesValid = scopeState.services.every((service) => serviceValidationMessages(service).length === 0);
  const allServicesPrepared = allServicesValid && scopeState.services.every((service) => service.saved === true);
  const isScopeReadOnly = scopeState.saved && allServicesPrepared;

  // Controlled Draft State for Cotización (prevents premature locking on keystroke)
  const [quoteValueDraft, setQuoteValueDraft] = useState<string>('');
  const [quoteCurrencyDraft, setQuoteCurrencyDraft] = useState<'COP' | 'USD'>('COP');
  const [quoteSheetUrlDraft, setQuoteSheetUrlDraft] = useState<string>('');
  /** Margen de la calculadora (%). Por debajo del 25 % pide aprobación de Dirección (30 Nov 2026). */
  const [quoteMarginDraft, setQuoteMarginDraft] = useState<string>('');
  // «Requiere aprobación de Dirección» por otras razones distintas al margen (5 Dic 2026)
  const [approvalRequestedDraft, setApprovalRequestedDraft] = useState(false);
  const [approvalNoteDraft, setApprovalNoteDraft] = useState('');
  const [hubspotCompanyQuery, setHubspotCompanyQuery] = useState<string>('');
  const [quoteNotesDraft, setQuoteNotesDraft] = useState<string>('');
  const [commercialStructureDraft, setCommercialStructureDraft] = useState<ServiceCommercialItem[]>([]);
  const [hasAttemptedSaveQuote, setHasAttemptedSaveQuote] = useState<boolean>(false);

  // Controlled Draft State for Resumen Discovery Brief
  const [briefDraft, setBriefDraft] = useState<string>('');

  // Servicios activos en el alcance (de scopeState o deliverables de la cotización)
  const currentScopeServices = useMemo((): { id: string; name: string; weeks: number; deliverableIds: string[]; modality?: 'fixed_project' | 'fee_monthly' }[] => {
    if (scopeState.services.length > 0) {
      return scopeState.services.map((s) => ({
        id: s.id,
        name: s.name,
        weeks: Number(s.weeks) || 0,
        deliverableIds: s.deliverableIds || [],
        modality: s.modality
      }));
    }
    if (activeQuote?.commercialStructure && activeQuote.commercialStructure.length > 0) {
      return activeQuote.commercialStructure.map((cs) => ({
        id: cs.serviceId,
        name: cs.serviceName,
        weeks: cs.weeksRef || 0,
        deliverableIds: cs.deliverableIds || []
      }));
    }
    if (activeQuote?.deliverables && activeQuote.deliverables.length > 0) {
      return activeQuote.deliverables.map((d) => ({
        id: d.id,
        name: d.name,
        weeks: activeQuote.estimatedWeeks || 0,
        deliverableIds: [d.id]
      }));
    }
    return [];
  }, [scopeState.services, activeQuote]);

  // Sync draft states when quote changes or services change
  useEffect(() => {
    if (activeQuote) {
      const val = activeQuote.totalQuotedValue ?? activeQuote.totalQuotedValueCOP ?? 0;
      setQuoteValueDraft(val > 0 ? String(val) : '');
      // Precio oficial siempre en COP (§35); la moneda de facturación va por servicio
      setQuoteCurrencyDraft('COP');
      setQuoteSheetUrlDraft(activeQuote.externalFinanceSheetUrl || '');
      setQuoteNotesDraft(activeQuote.commercialNotes || '');
      setQuoteMarginDraft(activeQuote.marginPercent !== undefined ? String(activeQuote.marginPercent) : '');
      setApprovalRequestedDraft(Boolean(activeQuote.marginApproval?.reasons?.includes('comercial')));
      setApprovalNoteDraft(activeQuote.marginApproval?.note || '');
      // Solo quien cotiza (Comercial responsable, Comercial o administrador del sistema) la edita
      setIsEditingQuoteFields(canQuote && !savedQuotes[activeQuote.id]);
      setIsQuoteSavedFeedback(false);

      // Reconciliar estructura comercial con los servicios del alcance
      const savedStructure = activeQuote.commercialStructure || [];
      setCommercialStructureDraft((prevDraft) => {
        return currentScopeServices.map((svc) => {
          const inPrev = prevDraft.find((item) => item.serviceId === svc.id);
          if (inPrev) {
            return {
              ...inPrev,
              serviceName: svc.name,
              weeksRef: svc.weeks,
              deliverableIds: svc.deliverableIds
            };
          }
          const inSaved = savedStructure.find((item) => item.serviceId === svc.id);
          if (inSaved) {
            return {
              ...inSaved,
              serviceName: svc.name,
              weeksRef: svc.weeks,
              deliverableIds: svc.deliverableIds
            };
          }
          return {
            serviceId: svc.id,
            serviceName: svc.name,
            weeksRef: svc.weeks,
            // Modalidad sugerida por la plantilla; el comercial la puede cambiar
            // Sin sugerencia del catálogo queda sin elegir: el comercial decide primero la modalidad
            modality: svc.modality as ServiceCommercialItem['modality'],
            totalValue: undefined,
            monthlyValue: undefined,
            monthsDuration: svc.modality === 'fee_monthly' ? 6 : undefined,
            deliverableIds: svc.deliverableIds
          };
        });
      });
    }
  }, [activeQuote?.id, currentScopeServices, canQuote]);

  // La etapa cambió en HubSpot con el negocio abierto: solo se actualiza la etapa, no lo que se esté escribiendo
  const savedStages = (activeQuote?.commercialStructure || []).map((s) => `${s.serviceId}:${s.hubspotDealStage || ''}`).join('|');
  useEffect(() => {
    const saved = activeQuote?.commercialStructure || [];
    setCommercialStructureDraft((prev) => prev.map((s) => {
      const now = saved.find((x) => x.serviceId === s.serviceId);
      return now?.hubspotDealStage && now.hubspotDealStage !== s.hubspotDealStage && s.hubspotSyncStatus !== 'syncing'
        ? { ...s, hubspotDealId: now.hubspotDealId, hubspotDealStage: now.hubspotDealStage, approved: now.approved }
        : s;
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedStages]);

  // Sync brief draft when opportunity changes
  useEffect(() => {
    if (activeOpp) {
      const bText = activeOpp.briefSummary || activeOpp.discoveryNotes || '';
      setBriefDraft(bText);
      setIsEditingBrief(!bText);
    }
  }, [activeOpp?.id]);

  // ECO determina automáticamente el tipo general de la propuesta:
  // - todos los servicios son proyecto único → Proyecto único
  // - todos son fee mensual → Fee mensual
  // - existen servicios de ambas modalidades → Propuesta mixta
  const derivedProposalType: ProposalCommercialType = useMemo(() => {
    if (commercialStructureDraft.length === 0) return 'fixed_project';
    const hasFixed = commercialStructureDraft.some((item) => item.modality === 'fixed_project');
    const hasFee = commercialStructureDraft.some((item) => item.modality === 'fee_monthly');
    if (hasFixed && hasFee) return 'mixed';
    if (hasFee) return 'fee_monthly';
    return 'fixed_project';
  }, [commercialStructureDraft]);

  // Resumen comercial:
  // - Total proyectos únicos (excluyendo servicios en Cierre perdido)
  // - Fee mensual total (excluyendo servicios en Cierre perdido)
  // - Valor estimado del contrato = proyectos únicos + (fee mensual × vigencia)
  const commercialTotals = useMemo(() => {
    let totalOneOff = 0;
    let totalMonthlyFee = 0;
    let estimatedContractValue = 0;
    let lostCount = 0;
    let lostTotalValue = 0;

    commercialStructureDraft.forEach((item) => {
      const isLost = item.hubspotDealStage === 'Cierre perdido';
      const itemTotalVal =
        item.modality === 'fixed_project'
          ? Number(item.totalValue) || 0
          : (Number(item.monthlyValue) || 0) * (Number(item.monthsDuration) || 0);

      if (isLost) {
        lostCount += 1;
        lostTotalValue += itemTotalVal;
        return; // Excluir de la sumatoria de contrato ganado/activo
      }

      if (item.modality === 'fixed_project') {
        const val = Number(item.totalValue) || 0;
        totalOneOff += val;
        estimatedContractValue += val;
      } else if (item.modality === 'fee_monthly') {
        const monthly = Number(item.monthlyValue) || 0;
        const months = Number(item.monthsDuration) || 0;
        totalMonthlyFee += monthly;
        estimatedContractValue += (monthly * months);
      }
    });

    return { totalOneOff, totalMonthlyFee, estimatedContractValue, lostCount, lostTotalValue };
  }, [commercialStructureDraft]);

  // Firma determinista y validación de estructura comercial
  const currentCommercialSignature = useMemo(() => {
    return commercialStructureSignature(commercialStructureDraft, quoteSheetUrlDraft);
  }, [commercialStructureDraft, quoteSheetUrlDraft]);

  const commercialValidationErrors = useMemo(() => {
    return validateCommercialStructure(currentScopeServices, commercialStructureDraft, quoteSheetUrlDraft);
  }, [currentScopeServices, commercialStructureDraft, quoteSheetUrlDraft]);

  // Helper: ¿La cotización ya fue guardada con su estructura comercial completa?
  const isQuoteDiligenciada = Boolean(
    activeQuote &&
    savedQuotes[activeQuote.id] &&
    savedQuotes[activeQuote.id] === currentCommercialSignature &&
    isValidFinanceSheetUrl(quoteSheetUrlDraft) &&
    commercialStructureDraft.length > 0 &&
    commercialValidationErrors.length === 0 &&
    !isEditingQuoteFields
  );

  // Sin credencial de HubSpot se opera en modo manual (§12.4): se ocultan las acciones de HubSpot
  const hubspotConnected = useHubSpotConnected();
  const hasAnyHubSpotDeals = useMemo(() => {
    return commercialStructureDraft.some((s) => Boolean(s.hubspotDealId));
  }, [commercialStructureDraft]);
  const missingHubspotDeals = commercialStructureDraft.filter(
    (s) => !s.hubspotDealId && s.hubspotDealStage !== 'Cierre perdido'
  ).length;

  // La cotización guardada ya no coincide (p. ej. el alcance sumó un servicio): mientras el negocio no
  // esté ganado, se puede volver a guardar sin pasar por «Editar cotización».
  const quoteOutdated = Boolean(
    activeQuote && activeOpp?.status !== 'won' && !isEditingQuoteFields &&
    savedQuotes[activeQuote.id] && savedQuotes[activeQuote.id] !== currentCommercialSignature
  );
  const quoteAddedServices = activeQuote
    ? currentScopeServices.filter((sv) => !(activeQuote.commercialStructure || []).some((it) => it.serviceId === sv.id)).map((sv) => sv.name)
    : [];

  // Guardar cotización (primera vez o cambios tras el feedback del cliente). Ronda 2: cada guardado
  // crea una versión y, si ya hay negocios en HubSpot, se envían los valores nuevos (ECO → HubSpot).
  const [quoteRevisionSig, setQuoteRevisionSig] = useState<string | null>(null);
  // Qué falta para guardar la cotización (16 Dic 2026, pedido por Pao): se dice junto al botón, se marca cada
  // campo en rojo y la pantalla baja o sube hasta el primero. Antes el aviso salía arriba, fuera de la vista.
  const quoteMarginMissing = quoteMarginDraft.trim() === '' || !Number.isFinite(Number(quoteMarginDraft.replace(',', '.')));
  const quoteApprovalNoteMissing = approvalRequestedDraft && !approvalNoteDraft.trim();
  const quoteSaveErrors: string[] = activeQuote
    ? [
        ...validateCommercialStructure(currentScopeServices, commercialStructureDraft, quoteSheetUrlDraft),
        ...billingCurrencyErrors(commercialStructureDraft, currentScopeServices),
        ...(quoteMarginMissing ? ['Falta el margen operativo (%) de la calculadora.'] : []),
        ...(quoteApprovalNoteMissing ? ['Falta el motivo de la aprobación de Dirección.'] : [])
      ]
    : [];
  const handleSaveQuote = () => {
    if (!activeQuote) return;
    setHasAttemptedSaveQuote(true);
    if (quoteSaveErrors.length > 0) {
      setIsQuoteSavedFeedback(false);
      // Lleva al primer campo que falta y lo deja listo para escribir
      requestAnimationFrame(() => {
        const first = document.querySelector<HTMLElement>('[data-quote-field][aria-invalid="true"]');
        if (first) {
          first.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
          first.focus({ preventScroll: true });
        }
      });
      return;
    }

    const marginValue = Number(quoteMarginDraft.replace(',', '.'));
    const approvalReasons: ('margen' | 'comercial')[] = [
      ...(marginValue < MIN_MARGIN_WITHOUT_APPROVAL ? ['margen' as const] : []),
      ...(approvalRequestedDraft ? ['comercial' as const] : [])
    ];
    const needsMarginApproval = approvalReasons.length > 0;
    const nextVersion = (activeQuote.commercialVersions?.length || 0) + 1;
    // La tasa de cada servicio en MXN/USD queda fija al guardar la versión (§35)
    const structureWithRates = fixQuoteRates(commercialStructureDraft, activeQuote.commercialStructure, new Date().toISOString());
    setCommercialStructureDraft(structureWithRates);
    const sig = commercialStructureSignature(structureWithRates, quoteSheetUrlDraft);
    const updatedQuote: QuoteProposal = {
      ...activeQuote,
      commercialStructure: structureWithRates,
      commercialProposalType: derivedProposalType,
      commercialTotalOneOff: commercialTotals.totalOneOff,
      commercialTotalMonthlyFee: commercialTotals.totalMonthlyFee,
      commercialEstimatedContractValue: commercialTotals.estimatedContractValue,
      totalQuotedValue: commercialTotals.estimatedContractValue,
      totalQuotedValueCOP: quoteCurrencyDraft === 'USD' ? 0 : commercialTotals.estimatedContractValue,
      currency: quoteCurrencyDraft,
      externalFinanceSheetUrl: quoteSheetUrlDraft.trim(),
      commercialNotes: quoteNotesDraft.trim(),
      marginPercent: marginValue,
      // Cada versión por debajo del 25 % vuelve a pedir aprobación; con 25 % o más no se necesita
      marginApproval: needsMarginApproval
        ? { status: 'pending', requestedAt: new Date().toISOString(), requestedBy: currentUser?.name, reasons: approvalReasons, note: approvalRequestedDraft ? approvalNoteDraft.trim() : undefined }
        : null,
      updatedAt: new Date().toISOString(),
      commercialVersions: [
        ...(activeQuote.commercialVersions || []),
        {
          version: nextVersion,
          savedAt: new Date().toISOString(),
          savedBy: currentUser?.name,
          total: commercialTotals.estimatedContractValue,
          currency: quoteCurrencyDraft,
          syncedToHubspot: hasAnyHubSpotDeals
        }
      ]
    };
    // Una sola actualización: la cotización nueva y, si había, se apaga el aviso de «alcance actualizado»
    // para Comercial (antes eran dos llamadas y la segunda pisaba la cotización con la versión anterior).
    if (activeOpp) {
      onUpdateOpportunity({
        ...withOperationalQuote(activeOpp, updatedQuote),
        scopeUpdateNotice: activeOpp.scopeUpdateNotice ? null : activeOpp.scopeUpdateNotice,
        updatedAt: new Date().toISOString()
      });
      if (needsMarginApproval) onMarginApprovalEvent?.({ kind: 'requested', opportunity: activeOpp, marginPercent: marginValue, reasons: approvalReasons, note: approvalRequestedDraft ? approvalNoteDraft.trim() : undefined, requestedBy: currentUser?.name });
    }
    onSetQuoteSaved(activeQuote.id, sig);
    setIsQuoteSavedFeedback(true);
    setIsEditingQuoteFields(false);
    setQuoteRevisionSig(null);
    setHasAttemptedSaveQuote(false);
    setConversionSuccessMessage(
      nextVersion > 1
        ? `✅ Cambios guardados: cotización v${nextVersion}.${hasAnyHubSpotDeals ? ' Valores actualizados en los negocios de HubSpot.' : ''}`
        : '✅ Cotización guardada. El siguiente paso está arriba, en la Cotización.'
    );
    if (needsMarginApproval) {
      setConversionSuccessMessage(`Cotización v${nextVersion} guardada con margen de ${marginValue} %: por debajo del 25 % necesita la aprobación de Dirección antes de marcarla como ganada.`);
    }
    setTimeout(() => {
      setIsQuoteSavedFeedback(false);
      setConversionSuccessMessage(null);
    }, 4000);
  };
  // ── Alcance (ronda 2): Guardar junto al enlace, sin lista de requisitos; los campos que faltan se
  // resaltan al intentar guardar o marcar listo. «Marcar alcance listo» pide confirmación porque
  // varios líderes pueden aportar servicios a la misma negocio.
  const [scopeAttempted, setScopeAttempted] = useState(false);
  const [isConfirmScopeReadyOpen, setIsConfirmScopeReadyOpen] = useState(false);
  useEffect(() => {
    setScopeAttempted(false);
    setIsConfirmScopeReadyOpen(false);
  }, [activeOpp?.id]);
  const scopeHasLink = Boolean(activeQuote?.commercialProposalUrl?.trim() && activeQuote.commercialProposalUrl.trim().length > 5);
  // La presentación es opcional (25 Nov 2026): no bloquea guardar ni marcar listo; la confirmación avisa si falta.
  const scopeMissingLink = false;
  // Alcance editado después de marcarlo listo (p. ej. se sumó una landing tras cotizar): ECO compara la
  // huella del alcance (servicios + horas por entregable) con la de cuando se marcó listo. Si cambió y el
  // negocio no está ganado, vuelve a estar «por marcar listo» y, al marcarlo, Comercial recibe el aviso.
  const scopeSignatureNow = useMemo(() => {
    if (!activeQuote) return '';
    const services = currentScopeServices.map((sv) => sv.id).sort().join(',');
    const hours = activeQuote.deliverables
      .map((d) => `${d.id}:${Math.round(d.backlogItems.reduce((h, a) => h + (a.estimatedHours || 0), 0) * 10) / 10}`)
      .join(',');
    return `${services}|${hours}`;
  }, [activeQuote, currentScopeServices]);
  const isScopeStatusReady = Boolean(activeOpp && ['internal_review', 'quoted', 'proposal_sent', 'negotiation', 'won'].includes(activeOpp.status));
  const scopeChangedSinceReady = Boolean(
    activeOpp && isScopeStatusReady && activeOpp.status !== 'won' && activeOpp.scopeReadySignature && activeOpp.scopeReadySignature !== scopeSignatureNow
  );
  const isScopeMarkedReady = isScopeStatusReady && !scopeChangedSinceReady;
  // Negocios marcadas listas antes de este cambio: se toma la huella actual como punto de partida
  useEffect(() => {
    if (!activeOpp || !activeQuote || !isScopeStatusReady || activeOpp.scopeReadySignature || !scopeSignatureNow) return;
    onUpdateOpportunity({
      ...activeOpp,
      scopeReadySignature: scopeSignatureNow,
      scopeReadyServices: currentScopeServices.map(({ id, name }) => ({ id, name })),
      scopeReadyHours: activeQuote.totalHoursRollup
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOpp?.id, activeOpp?.status, activeOpp?.scopeReadySignature, activeQuote?.id]);
  // Todo listo para marcar: enlace, servicios guardados y alcance completo
  const scopeCanBeMarkedReady = Boolean(activeQuote && scopeState.services.length > 0
    && scopeState.services.every((service) => service.saved) && isScopeReadyForReview(activeQuote, scopeState.services));

  const handleSaveScope = () => {
    if (!activeQuote) return;
    setScopeAttempted(true);
    const invalidServices = scopeState.services.filter((service) => serviceValidationMessages(service).length > 0);
    if (scopeState.services.length === 0 || invalidServices.length) {
      setConversionSuccessMessage(
        [
          scopeState.services.length === 0 ? 'Agrega al menos un servicio.' : '',
          ...invalidServices.map((service) => `${service.name}: ${serviceValidationMessages(service).join(' ')}`)
        ].filter(Boolean).join(' ')
      );
      return;
    }
    handleUpdateQuote({ ...activeQuote, estimatedWeeks: getScopeWeeks(activeQuote, scopeState.services) });
    onChangeScopeUi(activeQuote.id, {
      ...scopeState,
      saved: true,
      services: scopeState.services.map((sv) => ({ ...sv, saved: true }))
    });
    setScopeAttempted(false);
    setConversionSuccessMessage('Alcance técnico guardado.');
    setTimeout(() => setConversionSuccessMessage(null), 3000);
  };

  const handleRequestMarkScopeReady = () => {
    if (!activeQuote || isScopeMarkedReady) return;
    setScopeAttempted(true);
    const hasHours = activeQuote.deliverables.some((d) => d.backlogItems.some((a) => a.estimatedHours > 0));
    const unsaved = scopeState.services.filter((sv) => !sv.saved);
    const invalid = scopeState.services.filter((sv) => serviceValidationMessages(sv).length > 0);
    const problems = [
      scopeState.services.length === 0 || !hasHours ? 'Agrega al menos un servicio con tareas y horas.' : '',
      ...invalid.map((sv) => `${sv.name}: ${serviceValidationMessages(sv).join(' ')}`),
      unsaved.length ? `Guarda ${unsaved.length === 1 ? 'el servicio' : 'los servicios'}: ${unsaved.map((sv) => sv.name).join(', ')}.` : ''
    ].filter(Boolean);
    if (problems.length) {
      setConversionSuccessMessage(problems.join(' '));
      return;
    }
    setIsConfirmScopeReadyOpen(true);
  };

  const handleConfirmMarkScopeReady = () => {
    if (!activeOpp || !activeQuote) return;
    // Marcar listo también guarda el alcance (el enlace ya está validado): no hace falta otro «Guardar»
    if (!scopeState.saved) onChangeScopeUi(activeQuote.id, { ...scopeState, saved: true });
    const nowServices = currentScopeServices.map(({ id, name }) => ({ id, name }));
    // ¿Ya se había marcado listo con otro alcance? Entonces es una actualización: se le dice a Comercial qué cambió
    const isUpdate = Boolean(activeOpp.scopeReadySignature && activeOpp.scopeReadySignature !== scopeSignatureNow);
    const prev = activeOpp.scopeReadyServices || [];
    const added = isUpdate ? nowServices.filter((sv) => !prev.some((p) => p.id === sv.id)).map((sv) => sv.name) : [];
    const removed = isUpdate ? prev.filter((p) => !nowServices.some((sv) => sv.id === p.id)).map((p) => p.name) : [];
    // Si Comercial ya avanzó (propuesta enviada / negociación), el negocio conserva su etapa
    const keepStatus = activeOpp.status === 'quoted' || activeOpp.status === 'proposal_sent' || activeOpp.status === 'negotiation';
    onUpdateOpportunity({
      ...activeOpp,
      status: keepStatus ? activeOpp.status : 'internal_review',
      scopeChangeRequest: null,
      scopeReadySignature: scopeSignatureNow,
      scopeReadyServices: nowServices,
      scopeReadyHours: activeQuote.totalHoursRollup,
      scopeUpdateNotice: isUpdate
        ? { at: new Date().toISOString(), byName: currentUser?.name || 'Líder', added, removed, hoursBefore: activeOpp.scopeReadyHours, hoursAfter: activeQuote.totalHoursRollup }
        : activeOpp.scopeUpdateNotice ?? null,
      updatedAt: new Date().toISOString()
    });
    setIsConfirmScopeReadyOpen(false);
    setScopeAttempted(false);
    setConversionSuccessMessage(isUpdate
      ? `✓ Alcance actualizado${added.length ? ` (+ ${added.join(', ')})` : ''} · ${Math.round(activeQuote.totalHoursRollup)}h. Comercial recibe el aviso para ajustar la cotización.`
      : `✓ Alcance técnico listo (${Math.round(activeQuote.totalHoursRollup)}h). Comercial recibe el aviso para cotizar.`);
    setTimeout(() => setConversionSuccessMessage(null), 6000);
  };

  // Pedir ajuste de alcance (Comercial, tras presentar al cliente): el alcance vuelve a elaboración y
  // los líderes del alcance lo ven en Mi Día con la nota, como una tarea por hacer.
  const [scopeChangeNote, setScopeChangeNote] = useState('');
  const [isScopeChangeOpen, setIsScopeChangeOpen] = useState(false);
  const handleRequestScopeChange = () => {
    if (!activeOpp || !scopeChangeNote.trim()) return;
    onUpdateOpportunity({
      ...activeOpp,
      status: 'quoting',
      scopeChangeRequest: { requestedAt: new Date().toISOString(), requestedByName: currentUser?.name || 'Comercial', note: scopeChangeNote.trim() },
      updatedAt: new Date().toISOString()
    });
    setIsScopeChangeOpen(false);
    setScopeChangeNote('');
    setConversionSuccessMessage('Ajuste pedido: a los responsables del alcance les llegó el aviso y lo ven en Mi Día. Al terminar, vuelven a marcar el alcance listo.');
    setTimeout(() => setConversionSuccessMessage(null), 6000);
  };

  const handleCancelQuoteEdit = () => {
    if (!activeQuote || !quoteRevisionSig) return;
    setCommercialStructureDraft(activeQuote.commercialStructure || []);
    setQuoteCurrencyDraft('COP');
    setQuoteSheetUrlDraft(activeQuote.externalFinanceSheetUrl || '');
    setQuoteNotesDraft(activeQuote.commercialNotes || '');
    onSetQuoteSaved(activeQuote.id, quoteRevisionSig);
    setQuoteRevisionSig(null);
    setIsEditingQuoteFields(false);
    setConversionSuccessMessage(null);
  };

  const hasAnyWonServices = useMemo(() => {
    return commercialStructureDraft.some(
      (s) => s.hubspotDealStage === 'Cierre ganado' || s.hubspotDealStage === 'Información enviada para facturación' || s.approved === true
    );
  }, [commercialStructureDraft]);

  // El paso de la Cotización es el de HubSpot (crear o usar negocios): un solo módulo de HubSpot, sin la línea
  // de HubSpot bajo el título (16 Dic 2026, Pao: «se ve como dos módulos y debe ser uno solo»). Mismas condiciones
  // que «Siguiente paso».
  const hubspotSyncStepShowing = Boolean(
    activeOpp && activeQuote && hubspotConnected &&
    !activeOpp.convertedProjectId && activeOpp.status !== 'lost' && !(hasAnyWonServices || activeOpp.status === 'won') &&
    !(isEditingQuoteFields || !isQuoteDiligenciada || quoteOutdated) &&
    activeQuote.marginApproval?.status !== 'pending' &&
    (!hasAnyHubSpotDeals || missingHubspotDeals > 0)
  );

  const quotePendingMessage = useMemo(() => {
    if (currentScopeServices.length === 0) {
      return 'Falta definir servicios en el alcance.';
    }
    if (commercialValidationErrors.length > 0) {
      return commercialValidationErrors[0];
    }
    return '';
  }, [currentScopeServices.length, commercialValidationErrors]);

  // Permisos comerciales para editar la etapa (Reglas 2 y 5)
  const hasCommercialPermissions = useMemo(() => {
    if (qaOverrideCommercialPermissions !== null) return qaOverrideCommercialPermissions;
    if (!currentUser) return true;
    return (
      currentUser.accessLevel === 'commercial' ||
      currentUser.accessLevel === 'system_admin' ||
      currentUser.accessLevel === 'executive' || // Dirección también cambia la etapa (§37.7)
      isCommercialOwner
    );
  }, [currentUser, isCommercialOwner, qaOverrideCommercialPermissions]);

  // Scoping task and preventa hours calculation
  const scopingTask = tasks.find(
    (t) =>
      (activeOpp?.preventaTimeLogTaskId && t.id === activeOpp.preventaTimeLogTaskId) ||
      (activeOpp?.title && t.title.includes(activeOpp.title) && (t.clientName === 'UHURA Group' || t.board === 'New Business' || t.projectId === 'prj-uhu-3'))
  );

  const preventaHoursLogged = useMemo(() => {
    if (!scopingTask || !timeLogs) return 0;
    return timeLogs
      .filter((l) => l.taskId === scopingTask.id)
      .reduce((sum, l) => sum + ((l.durationSeconds || 0) / 3600), 0);
  }, [scopingTask, timeLogs]);

  // Esfuerzo de preventa por persona (ronda 2): cuánto le tomó al equipo esta propuesta.
  const preventaByPerson = useMemo(() => {
    if (!scopingTask || !timeLogs) return [] as { id: string; name: string; hours: number }[];
    const map = new Map<string, { id: string; name: string; hours: number }>();
    for (const l of timeLogs) {
      if (l.taskId !== scopingTask.id) continue;
      const key = l.userId || (l as { userName?: string }).userName || 'sin-persona';
      const name = users.find((u) => u.id === l.userId)?.name || (l as { userName?: string }).userName || 'Sin persona';
      const prev = map.get(key) || { id: key, name, hours: 0 };
      prev.hours += (l.durationSeconds || 0) / 3600;
      map.set(key, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.hours - a.hours);
  }, [scopingTask, timeLogs, users]);
  // Solo horas, sin costo en pesos (decisión 24 Nov 2026): el costo en la propuesta generaba ansiedad.

  // Context counts for pipeline overview
  // Filtros simplificados (16 Dic 2026, Pao): Abiertos | En alcance · Ganados · No ganados
  const isOppInScope = (o: NewBusinessOpportunity) => o.status === 'discovery' || o.status === 'quoting' || o.status === 'internal_review';
  const isOppWon = (o: NewBusinessOpportunity) => o.status === 'won' || o.status === 'partial_won';
  const scopingCount = opportunities.filter(isOppInScope).length;
  const wonCount = opportunities.filter(isOppWon).length;

  const isScopingTimerRunning = activeTimer?.taskId === scopingTask?.id;

  // Todos los responsables del alcance de un negocio (leadUserIds; si no hay, leadUserId)
  const getLeadUsers = (opp: NewBusinessOpportunity) => {
    const ids = opp.leadUserIds?.length ? opp.leadUserIds : opp.leadUserId ? [opp.leadUserId] : [];
    return ids.map((id) => users.find((user) => user.id === id)).filter((user): user is NonNullable<typeof user> => Boolean(user));
  };

  // Líder productivo actual (1 líder con persistencia canónica en leadUserId)
  const currentLeadDisplayName = useMemo(() => {
    const ids = activeOpp?.leadUserIds?.length ? activeOpp.leadUserIds : [activeOpp?.leadUserId];
    return users.filter((user) => ids.includes(user.id)).map((user) => user.name).join(', ') || 'Sin asignar';
  }, [activeOpp?.leadUserIds, activeOpp?.leadUserId, users]);

  // Preparación interna desacoplada (futuro soporte multi-lead cuando backend soporte relación 1..N)
  const currentLeadUserIds: string[] = useMemo(() => {
    if (Array.isArray(activeOpp?.leadUserIds) && activeOpp.leadUserIds.length > 0) {
      return activeOpp.leadUserIds;
    }
    return activeOpp?.leadUserId ? [activeOpp.leadUserId] : [];
  }, [activeOpp?.leadUserIds, activeOpp?.leadUserId]);

  // HubSpot connection & simulation controls:
  // - En producción (import.meta.env.PROD) la simulación está deshabilitada/oculta.
  // - Si el negocio está conectada a HubSpot real (isHubspotConnected = true), la simulación está bloqueada.
  // - En desarrollo/staging/demo desconectado, permite simular 'closedwon' como herramienta de prototipado.
  const isDevEnvironment = import.meta.env.DEV || !import.meta.env.PROD;
  const isHubspotRealConnected = !!activeOpp?.isHubspotConnected;
  const canSimulateWon = isDevEnvironment && !isHubspotRealConnected;

  // Formalization Gates & Conversion eligibility
  const isWon = activeOpp?.status === 'won';
  const isContractSignedRequired = activeOpp?.startConditions?.contractSignedRequired !== false;
  const isContractSignedCompleted = !!activeOpp?.startConditions?.contractSignedCompleted;
  const contractGatePassed = !isContractSignedRequired || isContractSignedCompleted;

  const isDownPaymentRequired = activeOpp?.startConditions?.downPaymentRequired === 'required';
  const isDownPaymentReceived = !!activeOpp?.startConditions?.downPaymentReceived;
  const downPaymentGatePassed = !isDownPaymentRequired || isDownPaymentReceived;

  const isFormalizationGatesMet = contractGatePassed && downPaymentGatePassed;
  const canConvertToProject = isWon;

  // Handle updating start conditions directly
  const handleUpdateStartConditions = (patch: Partial<StartConditionsConfig>) => {
    if (!activeOpp) return;
    const currentConditions: StartConditionsConfig = activeOpp.startConditions || {
      contractSignedRequired: true,
      contractSignedCompleted: false,
      downPaymentRequired: 'required',
      downPaymentPercentage: 50,
      downPaymentReceived: false,
      fiscalDocsRequiredBeforeBilling: true,
      fiscalDocsCompleted: false,
      onboardingCompleted: false
    };
    const updatedOpp: NewBusinessOpportunity = {
      ...activeOpp,
      startConditions: { ...currentConditions, ...patch },
      updatedAt: new Date().toISOString()
    };
    onUpdateOpportunity(updatedOpp);
  };

  // Handle updating a quote within the current opportunity
  const handleUpdateQuote = (updatedQuote: QuoteProposal) => {
    if (!activeOpp) return;
    const updatedOpp: NewBusinessOpportunity = {
      ...withOperationalQuote(activeOpp, updatedQuote),
      updatedAt: new Date().toISOString()
    };
    onUpdateOpportunity(updatedOpp);
  };

  // Callback when a new opportunity is created
  const [commercialTeamUi, setCommercialTeamUi] = useState<Record<string, string[]>>({});
  // «Pedir ajuste de alcance» es de Comercial (§31): quien trae el negocio, Client Relationship,
  // Dirección y Admin. Un líder lo ve solo si es el comercial de esta negocio (23 Nov 2026).
  const canRequestScopeChange = useMemo(() => {
    if (qaOverrideCommercialPermissions !== null) return qaOverrideCommercialPermissions;
    if (!currentUser) return true;
    const team = (activeOpp && commercialTeamUi[activeOpp.id]) || [];
    return isCommercialOwner || team.includes(currentUser.id) ||
      ['commercial', 'client_relationship', 'executive', 'system_admin'].includes(currentUser.accessLevel || '');
  }, [currentUser, activeOpp, isCommercialOwner, commercialTeamUi, qaOverrideCommercialPermissions]);

  const handleCreatedOpportunity = (newOpp: NewBusinessOpportunity, commercialUserIds: string[] = []) => {
    setCommercialTeamUi((previous) => ({ ...previous, [newOpp.id]: commercialUserIds }));
    onCreateOpportunity(newOpp);
    setSelectedOppId(newOpp.id);
    setActiveTab('scoping');
  };

  // Handle conversion confirmation
  const handleConfirmConversion = (payload: {
    projectName: string;
    projectType: ProjectType;
    leadUserId: string;
    leadUserIds?: string[];
    specialistUserIds?: string[];
    leadName: string;
    startDate?: string;
    endDate?: string;
    initialFormalizationStatus?: 'pendiente_formalizacion' | 'activo';
    startConditionsConfig?: any;
    approvedServiceIds?: string[];
    isMixed?: boolean;
    fixedProjectName?: string;
    feeProjectName?: string;
    projects?: any[];
  }) => {
    if (!activeOpp || !activeQuote || !users.some((user) => user.id === payload.leadUserId)) return;
    if (onConvertOpportunityToProject) {
      onConvertOpportunityToProject({
        opportunity: activeOpp,
        selectedQuote: activeQuote,
        ...payload
      });
    } else {
      // Fallback local update if parent handler not provided
      const updatedOpp: NewBusinessOpportunity = {
        ...activeOpp,
        status: 'won',
        convertedAt: new Date().toISOString()
      };
      onUpdateOpportunity(updatedOpp);
    }

    setIsConvertModalOpen(false);
    const count = payload.projects?.length || 1;
    setBannerNotification({
      // Mensaje corto (19 Nov 2026): los nombres completos ya se ven en Proyectos
      message: `🎉 ${count === 1 ? 'Proyecto creado' : `${count} proyectos creados`}. Siguiente paso: ábrelo y define cuándo empieza.`,
      showProjectLink: true
    });
    setTimeout(() => {
      setBannerNotification(null);
    }, 10000);
  };

  // Manejo de creación de negocios en HubSpot (1 servicio = 1 negocio)
  // Etiqueta del negocio que llegó solo desde HubSpot y todavía no tiene alcance en ECO (§35.13)
  const orphanBadge = (opp: NewBusinessOpportunity) => {
    const od = opp.hubspotOrphanDeal;
    // Elegido en «Nuevo negocio» (§37.15): no es un huérfano, ya tiene su negocio de ECO
    if (!od || od.linkedServiceId || od.source === 'nuevo_negocio') return null;
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-lg bg-[#fff7ed] text-[#c2410c] border border-[#fed7aa]" title={`Negocio de HubSpot ${od.dealId}: etapa «${od.stage}». Aún no tiene alcance ni cotización en ECO.`}>
        {isWonHubSpotStage(od.stage) ? 'Ganado en HubSpot' : od.stage === 'Cierre perdido' ? 'Perdido en HubSpot' : `${od.stage} en HubSpot`} · sin alcance en ECO
      </span>
    );
  };

  const handleConfirmCreateDeals = (createdServices: ServiceCommercialItem[]) => {
    if (!activeOpp || !activeQuote) return;
    // §35.13: si el negocio llegó solo desde HubSpot, el primer servicio queda unido a ese negocio y no se crea otro.
    // §37.15: en la ventana se elige qué servicio usa ese negocio (viene marcado el primero); aquí solo se une.
    const orphan = activeOpp.hubspotOrphanDeal && !activeOpp.hubspotOrphanDeal.linkedServiceId ? activeOpp.hubspotOrphanDeal : null;
    const firstNewIdx = orphan ? createdServices.findIndex((s) => s.hubspotDealId === orphan.dealId) : -1;
    const updatedServices = firstNewIdx >= 0 && orphan
      ? createdServices.map((s, i) => (i === firstNewIdx ? { ...s, approved: isWonHubSpotStage(orphan.stage) || s.approved } : s))
      : createdServices;
    const linkedOrphan = firstNewIdx >= 0 && orphan ? { ...orphan, linkedServiceId: updatedServices[firstNewIdx].serviceId } : activeOpp.hubspotOrphanDeal;
    if (orphan && firstNewIdx >= 0 && (isWonHubSpotStage(orphan.stage) || orphan.stage === 'Cierre perdido')) {
      // Ya estaba ganado (o perdido) en HubSpot: se aplica como cualquier cambio de etapa que llega de HubSpot
      handleApplyHubspotSync(updatedServices, 'HubSpot', linkedOrphan);
      return;
    }
    setCommercialStructureDraft(updatedServices);
    const sig = commercialStructureSignature(updatedServices, quoteSheetUrlDraft);
    const updatedQuote: QuoteProposal = {
      ...activeQuote,
      commercialStructure: updatedServices,
      updatedAt: new Date().toISOString()
    };
    // Con los negocios en HubSpot, el negocio pasa a «Cotizado» (§35). ECO no copia las etapas de HubSpot:
    // cada servicio muestra la suya. Ganado/perdido siguen llegando por servicio desde HubSpot.
    const canBeQuoted = ['discovery', 'quoting', 'internal_review'].includes(activeOpp.status);
    const nextStatus = canBeQuoted ? statusFromStages('quoted', updatedServices.map((s) => s.hubspotDealStage)) : activeOpp.status;
    onUpdateOpportunity({
      ...withOperationalQuote(activeOpp, updatedQuote),
      hubspotOrphanDeal: linkedOrphan,
      // Si el negocio ya existía en HubSpot con la propuesta enviada, queda «Propuesta enviada» (§68)
      status: nextStatus,
      updatedAt: new Date().toISOString()
    });
    onSetQuoteSaved(activeQuote.id, sig);
    // Cuántos se crearon y cuántos ya existían (§37.15): no decir «Se crearon» de un negocio que ya estaba
    const existingIds = new Set([orphan?.dealId, ...getOpenHubspotDealsForCompany(activeOpp.hubspotCompanyId).map((d) => d.id)].filter(Boolean) as string[]);
    const newlyLinked = updatedServices.filter((s) => s.hubspotDealId && !commercialStructureDraft.find((d) => d.serviceId === s.serviceId)?.hubspotDealId);
    const reusedCount = newlyLinked.filter((s) => existingIds.has(s.hubspotDealId as string)).length;
    const createdCount = newlyLinked.length - reusedCount;
    const parts = [
      createdCount > 0 ? `Se ${createdCount === 1 ? 'creó 1 negocio' : `crearon ${createdCount} negocios`} en HubSpot (1 por servicio)` : '',
      reusedCount > 0 ? `${reusedCount === 1 ? 'se usó el negocio que ya existía' : `se usaron ${reusedCount} negocios que ya existían`}, ahora con el valor de la cotización` : ''
    ].filter(Boolean).join(' y ');
    setConversionSuccessMessage(`✅ ${parts.charAt(0).toUpperCase()}${parts.slice(1)}. El negocio queda «${canBeQuoted && nextStatus === 'proposal_sent' ? 'Propuesta enviada' : 'Cotizado'}».`, {
      timeoutMs: 6000
    });
  };

  // Manejo de sincronización de etapas desde HubSpot (origen: 'HubSpot')
  // Ganado desde HubSpot (webhook): a Comercial le sale la celebración la primera vez que abre el negocio (5 Dic 2026)
  useEffect(() => {
    if (!activeOpp || !currentUser || activeOpp.status !== 'won' || !activeOpp.wonViaHubspotAt) return;
    const seen = activeOpp.wonCelebrationSeenBy || [];
    if (seen.includes(currentUser.id)) return;
    const owners = getCommercialOwnerName(activeOpp, users).split(',').map((n) => n.trim().toLowerCase());
    const isCommercialSide = owners.includes(currentUser.name.toLowerCase()) || currentUser.accessLevel === 'commercial';
    if (!isCommercialSide) return;
    const updated = { ...activeOpp, wonCelebrationSeenBy: [...seen, currentUser.id] };
    onUpdateOpportunity(updated);
    setWonCelebrationOpp(updated);
    playWonFanfare();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOpp?.id, activeOpp?.status, activeOpp?.wonViaHubspotAt, currentUser?.id]);

  // Solo QA del prototipo: simula el webhook de HubSpot que mueve un servicio a «Cierre ganado»
  useEffect(() => {
    const onQaWebhook = (event: Event) => {
      const detail = (event as CustomEvent<{ serviceIndex?: number }>).detail || {};
      const idx = detail.serviceIndex ?? 0;
      if (!commercialStructureDraft[idx]) return;
      handleApplyHubspotSync(commercialStructureDraft.map((s, i) => (i === idx ? { ...s, hubspotDealStage: 'Cierre ganado' as HubSpotDealStage, approved: true } : s)), 'HubSpot');
    };
    window.addEventListener('eco:qa-hubspot-won', onQaWebhook);
    return () => window.removeEventListener('eco:qa-hubspot-won', onQaWebhook);
  });

  /**
   * `origin`: 'ECO' cuando Comercial cambia la etapa desde «Sincronizar con HubSpot» (la celebración sale ya);
   * 'HubSpot' cuando llega del webhook (la celebración queda pendiente hasta que Comercial abra el negocio).
   */
  const handleApplyHubspotSync = (updatedServices: ServiceCommercialItem[], origin: 'ECO' | 'HubSpot' = 'ECO', orphanOverride?: NewBusinessOpportunity['hubspotOrphanDeal'], loss?: { reason: string; notes?: string }) => {
    if (!activeOpp || !activeQuote) return;
    const nowIso = new Date().toISOString();

    // Regla 8: Registrar trazabilidad por cada servicio que cambió de etapa
    const newAuditEntries: HubSpotSyncAuditEntry[] = [];
    updatedServices.forEach((s) => {
      const prev = commercialStructureDraft.find((item) => item.serviceId === s.serviceId);
      const prevStage = prev?.hubspotDealStage || 'Elaboración de propuesta y cotización';
      const newStage = s.hubspotDealStage || 'Elaboración de propuesta y cotización';

      if (prevStage !== newStage) {
        newAuditEntries.push({
          id: `audit-${Date.now()}-${s.serviceId}`,
          serviceId: s.serviceId,
          serviceName: s.serviceName,
          dealId: s.hubspotDealId,
          previousStage: prevStage,
          newStage: newStage,
          userId: 'hubspot-webhook',
          userName: 'HubSpot CRM Webhook',
          timestamp: nowIso,
          origin: 'HubSpot',
          syncStatus: 'success',
          syncedFields: {
            dealName: `${s.serviceName} — ${activeOpp.prospectAccountName}`,
            companyName: activeOpp.prospectAccountName,
            contactName: activeOpp.contactName,
            commercialOwner: activeOpp.commercialOwner,
            value: s.modality === 'fixed_project' ? s.totalValue : s.monthlyValue,
            currency: quoteCurrencyDraft,
            stage: newStage
          }
        });
      }
    });

    if (newAuditEntries.length > 0) {
      setSyncAuditTrail((prev) => [...newAuditEntries, ...prev]);
    }

    setCommercialStructureDraft(updatedServices);
    const sig = commercialStructureSignature(updatedServices, quoteSheetUrlDraft);

    const hasWonOrBilling = updatedServices.some(
      (s) => s.hubspotDealStage === 'Cierre ganado' || s.hubspotDealStage === 'Información enviada para facturación'
    );
    const allLost = updatedServices.length > 0 && updatedServices.every((s) => s.hubspotDealStage === 'Cierre perdido');
    // La etapa de HubSpot manda, también hacia atrás, mientras no sea proyecto (§35.13 y §68)
    const nextStatus = statusFromStages(activeOpp.status, updatedServices.map((s) => s.hubspotDealStage), {
      converted: Boolean(activeOpp.convertedProjectId),
      changed: newAuditEntries.length > 0
    });

    const updatedQuote: QuoteProposal = {
      ...activeQuote,
      commercialStructure: updatedServices,
      updatedAt: nowIso
    };

    // El negocio que llegó solo desde HubSpot guarda la etapa de su servicio unido (§35.13)
    const baseOrphan = orphanOverride ?? activeOpp.hubspotOrphanDeal;
    const linkedSvc = baseOrphan?.linkedServiceId ? updatedServices.find((s) => s.serviceId === baseOrphan.linkedServiceId) : undefined;
    const orphanNext = baseOrphan && linkedSvc?.hubspotDealStage && linkedSvc.hubspotDealStage !== baseOrphan.stage
      ? { ...baseOrphan, stage: linkedSvc.hubspotDealStage, history: [...baseOrphan.history, { stage: linkedSvc.hubspotDealStage, at: nowIso }] }
      : baseOrphan;
    let updatedOpp: NewBusinessOpportunity = {
      ...withOperationalQuote(activeOpp, updatedQuote),
      hubspotOrphanDeal: orphanNext,
      updatedAt: nowIso
    };

    if (hasWonOrBilling) {
      const becameWon = activeOpp.status !== 'won';
      updatedOpp = {
        ...updatedOpp,
        status: 'won',
        hubspotDealStage: 'closedwon'
      };
      if (becameWon && origin === 'HubSpot') {
        updatedOpp = { ...updatedOpp, wonViaHubspotAt: nowIso, wonCelebrationSeenBy: [] };
      } else if (becameWon) {
        // Mismo festejo que al marcarlo ganado a mano (5 Dic 2026)
        updatedOpp = { ...updatedOpp, wonCelebrationSeenBy: currentUser ? [currentUser.id] : [] };
        setWonCelebrationOpp(updatedOpp);
        playWonFanfare();
      }
    } else if (allLost && !activeOpp.convertedProjectId) {
      updatedOpp = {
        ...updatedOpp,
        status: 'lost',
        lossReason: loss?.reason || 'Cierre perdido en HubSpot para todos los servicios',
        ...(loss?.notes ? { lossNotes: loss.notes } : {})
      };
    } else {
      updatedOpp = { ...updatedOpp, status: nextStatus };
    }

    onUpdateOpportunity(updatedOpp);
    onSetQuoteSaved(activeQuote.id, sig);

    const wonCount = updatedServices.filter((s) => s.hubspotDealStage === 'Cierre ganado' || s.hubspotDealStage === 'Información enviada para facturación').length;
    const lostCount = updatedServices.filter((s) => s.hubspotDealStage === 'Cierre perdido').length;

    let syncMessage = `Sincronización con HubSpot completada: `;
    if (wonCount > 0 && lostCount > 0) {
      syncMessage += `${wonCount} servicio(s) ganado(s) habilitado(s) para conversión, y ${lostCount} perdido(s) descartado(s).`;
    } else if (wonCount > 0) {
      syncMessage += `${wonCount} servicio(s) en Cierre ganado / Información enviada para facturación. ¡Listos para convertir!`;
    } else if (allLost) {
      syncMessage += `Todos los servicios fueron registrados como Cierre perdido.`;
    } else {
      syncMessage += `Etapas actualizadas correctamente.`;
    }

    setConversionSuccessMessage(syncMessage, {
      timeoutMs: 7000
    });
  };

  // Cambiar etapa comercial directamente desde ECO (Sincronización bidireccional ECO -> HubSpot)
  // Lo último de la lista de servicios, para cuando HubSpot responde unos segundos después
  const structureDraftRef = useRef(commercialStructureDraft);
  structureDraftRef.current = commercialStructureDraft;
  const activeQuoteIdRef = useRef(activeQuote?.id);
  activeQuoteIdRef.current = activeQuote?.id;
  const simulateSyncErrorRef = useRef(simulateSyncError);
  simulateSyncErrorRef.current = simulateSyncError;
  /** La etapa que no alcanzó a guardarse, para «Reintentar». */
  const failedStageRef = useRef<Record<string, HubSpotDealStage>>({});
  const handleUpdateStageFromOrbit = (serviceId: string, newStage: HubSpotDealStage) => {
    if (!hasCommercialPermissions || !activeOpp || !activeQuote) return;
    const targetService = commercialStructureDraft.find((s) => s.serviceId === serviceId);
    if (!targetService) return;
    if (targetService.hubspotDealStage === newStage) return; // Regla 9: Evita duplicados o ciclos

    const prevStage = targetService.hubspotDealStage || 'Elaboración de propuesta y cotización';

    // 1. Estado transitorio: Sincronizando con HubSpot...
    setCommercialStructureDraft((prev) =>
      prev.map((s) => s.serviceId === serviceId ? { ...s, hubspotSyncStatus: 'syncing', hubspotSyncError: undefined } : s)
    );

    // 2. Espera de confirmación simulada de HubSpot (850ms)
    setTimeout(() => {
      // Si la simulación QA tiene activo el error de red:
      // ¿Sigue abierto el mismo negocio? Si no, se guarda sobre sus propios servicios y no se toca la pantalla
      const sameQuote = activeQuoteIdRef.current === activeQuote.id;
      if (simulateSyncErrorRef.current) {
        failedStageRef.current[serviceId] = newStage;
        if (sameQuote) setCommercialStructureDraft((prev) =>
          prev.map((s) => s.serviceId === serviceId ? {
            ...s,
            hubspotSyncStatus: 'error',
            hubspotSyncError: 'Error 503: Timeout de conexión con HubSpot Deals API'
          } : s)
        );

        const errorEntry: HubSpotSyncAuditEntry = {
          id: `audit-${Date.now()}-${serviceId}`,
          serviceId,
          serviceName: targetService.serviceName,
          dealId: targetService.hubspotDealId,
          previousStage: prevStage,
          newStage,
          userId: currentUser?.id || 'u-pao',
          userName: currentUser?.name || 'Paola Monsalve',
          timestamp: new Date().toISOString(),
          origin: 'ECO',
          syncStatus: 'error',
          errorMessage: 'Error 503: Timeout de conexión con HubSpot Deals API',
          syncedFields: {
            dealName: `${targetService.serviceName} — ${activeOpp.prospectAccountName}`,
            companyName: activeOpp.prospectAccountName,
            contactName: activeOpp.contactName,
            commercialOwner: activeOpp.commercialOwner,
            value: targetService.modality === 'fixed_project' ? targetService.totalValue : targetService.monthlyValue,
            currency: quoteCurrencyDraft,
            stage: newStage
          }
        };
        setSyncAuditTrail((prev) => [errorEntry, ...prev]);
        return;
      }

      // Confirmación exitosa recibida de HubSpot
      const nowIso = new Date().toISOString();
      const isApproved = newStage === 'Cierre ganado' || newStage === 'Información enviada para facturación';

      const updatedList: ServiceCommercialItem[] = (sameQuote ? structureDraftRef.current : commercialStructureDraft).map((s) => s.serviceId === serviceId ? {
        ...s,
        hubspotDealStage: newStage,
        hubspotLastSyncedAt: nowIso,
        hubspotSyncStatus: 'synced',
        approved: isApproved
      } : s);
      delete failedStageRef.current[serviceId];
      if (sameQuote) setCommercialStructureDraft(updatedList);

      // Guardar en la cotización activa
      const sig = commercialStructureSignature(updatedList, quoteSheetUrlDraft);
      const updatedQuote: QuoteProposal = {
        ...activeQuote,
        // «Sincronizado» es solo un aviso de unos segundos: guardado, dejaba al servicio sin desplegable al volver a abrir
        commercialStructure: updatedList.map((s) => ({ ...s, hubspotSyncStatus: 'idle' as const })),
        updatedAt: nowIso
      };
      // El estado sale de las etapas (§68): «Propuesta enviada» deja de estar en Mi Día
      const nextStatus = statusFromStages(activeOpp.status, updatedList.map((s) => s.hubspotDealStage), { converted: Boolean(activeOpp.convertedProjectId), changed: true });
      onUpdateOpportunity({
        ...withOperationalQuote(activeOpp, updatedQuote),
        status: nextStatus,
        ...(nextStatus === 'won' ? { hubspotDealStage: 'closedwon' } : {}),
        ...(nextStatus === 'lost' && activeOpp.status !== 'lost' ? { lossReason: 'Cierre perdido en HubSpot para todos los servicios' } : {}),
        updatedAt: nowIso
      });
      onSetQuoteSaved(activeQuote.id, sig);

      // Trazabilidad (Regla 8):
      const auditEntry: HubSpotSyncAuditEntry = {
        id: `audit-${Date.now()}-${serviceId}`,
        serviceId,
        serviceName: targetService.serviceName,
        dealId: targetService.hubspotDealId,
        previousStage: prevStage,
        newStage,
        userId: currentUser?.id || 'u-pao',
        userName: currentUser?.name || 'Paola Monsalve',
        timestamp: nowIso,
        origin: 'ECO',
        syncStatus: 'success',
        syncedFields: {
          dealName: `${targetService.serviceName} — ${activeOpp.prospectAccountName}`,
          companyName: activeOpp.prospectAccountName,
          contactName: activeOpp.contactName,
          commercialOwner: activeOpp.commercialOwner,
          value: targetService.modality === 'fixed_project' ? targetService.totalValue : targetService.monthlyValue,
          currency: quoteCurrencyDraft,
          stage: newStage
        }
      };
      setSyncAuditTrail((prev) => [auditEntry, ...prev]);

      // Si pasó a Cierre ganado o Información enviada para facturación, se celebra.
      // Solo la primera vez: si ya estaba ganado (p. ej. con «Marcar como ganada»), no se celebra ni se avisa otra vez (§37.3).
      if (isApproved && activeOpp.status !== 'won') playWonFanfare();

      // Revertir badge 'synced' a 'idle' tras 3s
      setTimeout(() => {
        setCommercialStructureDraft((prev) =>
          prev.map((s) => s.serviceId === serviceId && s.hubspotSyncStatus === 'synced' ? { ...s, hubspotSyncStatus: 'idle' } : s)
        );
      }, 3000);
    }, 850);
  };

  // Reintentar sincronización fallida
  // Un solo lugar para la etapa de HubSpot (§37.7): el desplegable de cada servicio en la tarjeta de HubSpot.
  // «Cierre ganado» abre la ventana de servicios ganados (misma celebración y un solo aviso); las demás etapas
  // se envían directo a HubSpot. Con la aprobación de margen pendiente no se puede ganar.
  const handleStageChange = (serviceId: string, newStage: HubSpotDealStage) => {
    const isWinStage = newStage === 'Cierre ganado' || newStage === 'Información enviada para facturación';
    if (isWinStage && activeQuote?.marginApproval?.status === 'pending') {
      setConversionSuccessMessage('Falta la aprobación de Dirección: mientras esté pendiente, el negocio no se puede marcar como ganado.', { timeoutMs: 7000 });
      return;
    }
    if (newStage === 'Cierre ganado' && activeOpp?.status !== 'won') {
      const alreadyWon = commercialStructureDraft
        .filter((s) => s.hubspotDealStage === 'Cierre ganado' || s.hubspotDealStage === 'Información enviada para facturación')
        .map((s) => s.serviceId);
      setSelectedWonServiceIds(Array.from(new Set([...alreadyWon, serviceId])));
      setUnselectedAction('keep');
      setIsMarkWonModalOpen(true);
      return;
    }
    handleUpdateStageFromOrbit(serviceId, newStage);
  };

  // Negocio de HubSpot que ya existía y todavía no está en un servicio (§37.15): elegido en «Nuevo negocio» o llegado solo.
  // Se muestra sin el nombre de la empresa delante («Danone - Ecommerce Bonafont» → «Ecommerce Bonafont»).
  const pendingHubspotDeal = activeOpp?.hubspotOrphanDeal && !activeOpp.hubspotOrphanDeal.linkedServiceId ? activeOpp.hubspotOrphanDeal : null;
  const pendingHubspotDealShort = pendingHubspotDeal
    ? pendingHubspotDeal.dealName.replace(/^[^-–—]+\s[-–—]\s/, '').trim() || pendingHubspotDeal.dealName
    : '';
  // El primer servicio sin negocio (y no perdido) es el que usará ese negocio al crear los negocios
  const pendingHubspotDealServiceId = pendingHubspotDeal
    ? commercialStructureDraft.find((sv) => !sv.hubspotDealId && sv.hubspotDealStage !== 'Cierre perdido')?.serviceId
    : undefined;

  const renderStageControl = (item: ServiceCommercialItem, interactive: boolean) => {
      if (!hubspotConnected) return null;
      if (!item.hubspotDealId && pendingHubspotDeal && item.serviceId === pendingHubspotDealServiceId) {
        return (
          <span
            className="text-[10px] text-[#9a3412] px-1.5 py-0.5 rounded bg-[#fff7ed] border border-[#fed7aa]"
            title={`Ya existe en HubSpot («${pendingHubspotDeal.dealName}», ${pendingHubspotDeal.stage}). Al sincronizar con HubSpot, este servicio queda en ese y no se crea otro.`}
          >
            Usará: <strong className="font-semibold">{pendingHubspotDealShort}</strong>
          </span>
        );
      }
      if (!item.hubspotDealId) {
        return (
          <span className="text-[10px] text-[#94a3b8] italic px-1.5 py-0.5 rounded bg-[#f8fafc]">
            Sin negocio en HubSpot
          </span>
        );
      }

      if (item.hubspotSyncStatus === 'syncing') {
        return (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[10.5px] font-bold bg-[#eff6ff] text-[#1d4ed8] border border-[#bfdbfe] animate-pulse">
            <RefreshCw className="w-3 h-3 animate-spin text-[#1d4ed8]" />
            <span>Sincronizando con HubSpot...</span>
          </span>
        );
      }

      if (item.hubspotSyncStatus === 'error') {
        return (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[10.5px] font-bold bg-[#fef2f2] text-[#b91c1c] border border-[#fecaca]">
            <AlertCircle className="w-3 h-3 text-red-500" />
            <span>Error de sincronización</span>
            <button
              type="button"
              onClick={() => handleRetrySync(item.serviceId)}
              className="underline font-bold text-red-700 hover:text-red-900 cursor-pointer ml-0.5"
            >
              Reintentar
            </button>
          </span>
        );
      }

      if (item.hubspotSyncStatus === 'synced') {
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10.5px] font-bold bg-[#ecfdf5] text-[#047857] border border-[#a7f3d0]">
            <CheckCircle2 className="w-3 h-3 text-[#10b981]" />
            <span>Sincronizado</span>
          </span>
        );
      }

      if (hasCommercialPermissions && interactive) {
        return (
          <div className="flex items-center gap-1 min-w-0 max-w-full">
            <select
              value={item.hubspotDealStage || 'Elaboración de propuesta y cotización'}
              onChange={(e) => handleStageChange(item.serviceId, e.target.value as HubSpotDealStage)}
              aria-label={`Etapa en HubSpot de ${item.serviceName}`}
              className={`w-72 max-w-full truncate text-xs font-semibold px-3 py-2 rounded-xl border transition-all cursor-pointer focus:ring-1 focus:ring-[#501f92] ${
                item.hubspotDealStage === 'Cierre ganado'
                  ? 'bg-[#ecfdf5] text-[#047857] border-[#a7f3d0]'
                  : item.hubspotDealStage === 'Información enviada para facturación'
                  ? 'bg-[#eff6ff] text-[#1d4ed8] border-[#bfdbfe]'
                  : item.hubspotDealStage === 'Cierre perdido'
                  ? 'bg-[#fff1f2] text-[#be123c] border-[#fecdd3]'
                  : 'bg-white text-[#0f172a] border-[#cbd5e1]'
              }`}
              title="Cambiar etapa en ECO y sincronizar con HubSpot"
            >
              {HUBSPOT_STAGES.map(({ stage }) => (
                <option key={stage} value={stage}>{stage}{stage === 'Cierre ganado' ? ' 🏆' : stage === 'Información enviada para facturación' ? ' 📄' : stage === 'Cierre perdido' ? ' ❌' : ''}</option>
              ))}
            </select>
          </div>
        );
      }

      return (
        <span
          className={`text-[10px] font-bold px-2 py-0.5 rounded-lg flex items-center gap-1 ${
            item.hubspotDealStage === 'Cierre ganado'
              ? 'bg-[#ecfdf5] text-[#047857] border border-[#a7f3d0]'
              : item.hubspotDealStage === 'Información enviada para facturación'
              ? 'bg-[#eff6ff] text-[#1d4ed8] border border-[#bfdbfe]'
              : item.hubspotDealStage === 'Cierre perdido'
              ? 'bg-[#fff1f2] text-[#be123c] border border-[#fecdd3]'
              : 'bg-[#fffbeb] text-[#b45309] border border-[#fde68a]'
          }`}
          title={hasCommercialPermissions ? 'La etapa se cambia al terminar de editar, en la lista de servicios' : 'Solo usuarios con permisos comerciales pueden cambiar la etapa'}
        >
          <Lock className="w-2.5 h-2.5 text-current/60" />
          <span>{item.hubspotDealStage || 'Elaboración de propuesta y cotización'}</span>
        </span>
      );
  };

  const handleRetrySync = (serviceId: string) => {
    setSimulateSyncError(false);
    const targetService = commercialStructureDraft.find((s) => s.serviceId === serviceId);
    if (!targetService) return;
    const stage = failedStageRef.current[serviceId] || targetService.hubspotDealStage || 'Elaboración de propuesta y cotización';
    handleUpdateStageFromOrbit(serviceId, stage);
  };

  // Filter opportunities for catalog view
  // «Abiertos»: todo lo que aún pide algo (alcance, cotización, respuesta del cliente o convertir en proyecto).
  // Fuera: los no ganados, archivados y los ganados que ya son proyecto.
  const isOppInProgress = (o: NewBusinessOpportunity) =>
    o.status === 'won' || o.status === 'partial_won' ? !o.convertedProjectId : o.status !== 'lost' && o.status !== 'archived';
  const inProgressCount = opportunities.filter(isOppInProgress).length;
  const lostOppsCount = opportunities.filter((o) => o.status === 'lost' || o.status === 'archived').length;
  // En celular los filtros se desplazan de lado: que el elegido siempre quede a la vista (p. ej. tras «Ver todos»)
  useEffect(() => {
    document.querySelector(`[data-nb-filter="${statusFilter}"]`)?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
  }, [statusFilter]);
  const filteredOpps = opportunities.filter((o) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      o.title.toLowerCase().includes(q) ||
      (o.prospectAccountName && o.prospectAccountName.toLowerCase().includes(q)) ||
      (o.contactName && o.contactName.toLowerCase().includes(q));

    if (!matchesSearch) return false;
    // Al buscar se mira en todos los negocios, también los cerrados: así no se pierde ninguno (no hay filtro «Todos»)
    if (q.trim()) return true;
    if (statusFilter === 'in_progress') return isOppInProgress(o);
    if (statusFilter === 'lost') return o.status === 'lost' || o.status === 'archived';
    if (statusFilter === 'scoping') return isOppInScope(o);
    if (statusFilter === 'won') return isOppWon(o);
    return true;
  });

  // Global metrics for the header
  const totalQuotingCount = opportunities.filter((o) => o.status !== 'won').length;
  const totalWonCount = opportunities.filter((o) => o.status === 'won').length;
  const totalQuotedHours = opportunities.reduce((acc, o) => {
    const h = getOperationalQuote(o)?.totalHoursRollup || 0;
    return acc + h;
  }, 0);

  // =========================================================================
  // VIEW 1: CATALOG OF OPPORTUNITIES (Grid of Cards)
  // =========================================================================
  if (!selectedOppId || !activeOpp) {
    return (
      <div className="space-y-6 animate-in fade-in duration-200">
        {/* Banner de Notificación Contextual */}
        {bannerNotification && (
          <div
            role={isErrorBanner(bannerNotification.message) ? 'alert' : 'status'}
            className={`p-4 rounded-2xl border flex items-center justify-between gap-3 shadow-xs animate-in slide-in-from-top-2 ${
              isErrorBanner(bannerNotification.message) ? 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]' : 'bg-[#ecfdf5] border-[#a7f3d0] text-[#065f46]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {isErrorBanner(bannerNotification.message) ? (
                <AlertTriangle className="w-5 h-5 text-[#dc2626] shrink-0" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-[#10b981] shrink-0" />
              )}
              <span className="text-xs font-bold leading-relaxed">{bannerNotification.message}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {bannerNotification.actionButton && (
                <button
                  type="button"
                  onClick={bannerNotification.actionButton.onClick}
                  className="px-3 py-1.5 rounded-lg bg-[#501f92] hover:bg-[#3d1572] text-white text-xs font-bold transition-colors cursor-pointer shrink-0 shadow-2xs"
                >
                  {bannerNotification.actionButton.label}
                </button>
              )}
              {bannerNotification.showProjectLink && onNavigateToView && (
                // Enlace de texto discreto: los botones «Ver cliente / Ver proyecto» ya están en el encabezado
                <button
                  type="button"
                  onClick={() => onNavigateToView('proyectos', activeOpp?.convertedProjectId || undefined)}
                  className="text-xs font-semibold text-[#065f46] underline underline-offset-2 hover:text-[#047857] cursor-pointer shrink-0"
                >
                  Ver proyecto
                </button>
              )}
              <button
                type="button"
                onClick={() => setBannerNotification(null)}
                className="p-1 rounded-lg hover:bg-[#d1fae5] text-[#065f46] cursor-pointer"
                title="Cerrar notificación"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* 1. Header Plano Estandarizado (Benchmark Clientes) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#0f172a] tracking-tight">
              New Business
            </h1>
            <p className="text-xs sm:text-sm text-[#64748b] mt-1 flex items-center gap-x-1.5 gap-y-0.5 flex-wrap">
              <span>Dimensionamiento técnico, cotizaciones y transición a proyectos</span>
              <span className="text-[#cbd5e1]" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs" title="Plazo para entregar el alcance desde que llega el negocio">
                <Clock className="w-3.5 h-3.5 text-[#501f92]" aria-hidden="true" />
                Plazo del alcance: ~36 h hábiles
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
            {/* Popover / Tooltip: ¿Cómo funciona New Business? ⓘ */}
            <div className="relative flex items-center gap-2" ref={flowInfoRef}>
              {/* Solo prototipo: simula el webhook de un negocio movido directo en HubSpot (§35.13) */}
              <div className="relative">
                <Tooltip content="QA: simular un negocio que llega de HubSpot (solo prototipo)" position="bottom" contextTheme="dark">
                <button
                  type="button"
                  onClick={() => setQaWebhookOpen((v) => !v)}
                  aria-label="QA: simular webhook de HubSpot"
                  aria-expanded={qaWebhookOpen}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-xl text-[#c2410c] border border-dashed border-[#fdba74] hover:bg-[#fff7ed] cursor-pointer"
                >
                  <Webhook className="w-4 h-4" aria-hidden="true" />
                </button>
                </Tooltip>
                {qaWebhookOpen && (
                  <div className="absolute right-0 top-full mt-2 w-72 bg-white border border-[#e2e8f0] rounded-2xl shadow-xl p-3.5 z-30 space-y-2 text-xs">
                    <p className="text-[11px] text-[#64748b]">Simula un negocio que Comercial movió directo en HubSpot. Con el mismo nombre, un segundo envío cambia su etapa.</p>
                    <input aria-label="Negocio en HubSpot" value={qaDeal.dealName} onChange={(e) => setQaDeal({ ...qaDeal, dealName: e.target.value })} className="w-full p-2 rounded-xl border border-[#cbd5e1]" />
                    <input aria-label="Empresa en HubSpot" value={qaDeal.companyName} onChange={(e) => setQaDeal({ ...qaDeal, companyName: e.target.value })} className="w-full p-2 rounded-xl border border-[#cbd5e1]" />
                    <select aria-label="Etapa en HubSpot" value={qaDeal.stage} onChange={(e) => setQaDeal({ ...qaDeal, stage: e.target.value as HubSpotDealStage })} className="w-full p-2 rounded-xl border border-[#cbd5e1]">
                      {HUBSPOT_STAGES.map(({ stage }) => <option key={stage} value={stage}>{stage}</option>)}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const dealId = `hs-${qaDeal.dealName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
                        window.dispatchEvent(new CustomEvent('eco:qa-hubspot-deal', { detail: { dealId, dealName: qaDeal.dealName, companyName: qaDeal.companyName, stage: qaDeal.stage, ownerName: currentUser?.accessLevel === 'commercial' ? currentUser.name : undefined } }));
                        setQaWebhookOpen(false);
                      }}
                      className="w-full py-2 rounded-xl font-bold bg-[#ea580c] hover:bg-[#c2410c] text-white cursor-pointer"
                    >
                      Enviar webhook
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowFlowInfo((prev) => !prev);
                }}
                aria-label="¿Cómo funciona New Business?"
                aria-expanded={showFlowInfo}
                title="¿Cómo funciona New Business?"
                className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-[#e2e8f0] bg-white text-[#501f92] hover:bg-[#faf5ff] hover:border-[#501f92] transition-colors cursor-pointer"
              >
                <HelpCircle className="w-4 h-4" aria-hidden="true" />
              </button>

              {showFlowInfo && (
                <div className="absolute right-0 top-full mt-2 w-72 sm:w-96 bg-[#140b24] text-white p-4.5 rounded-2xl shadow-2xl border border-[#8a4dff]/40 text-xs z-30 animate-in zoom-in-95 duration-150 backdrop-blur-md">
                  <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-white/10">
                    <span className="font-bold flex items-center gap-1.5 text-[#d4ff4a] text-xs">
                      <Sparkles className="w-3.5 h-3.5" />
                      ¿Cómo funciona New Business?
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowFlowInfo(false)}
                      className="text-white/40 hover:text-white cursor-pointer p-0.5 text-xs font-bold"
                    >
                      ✕
                    </button>
                  </div>
                  <p className="text-[11.5px] text-white/90 leading-relaxed bg-white/5 p-2.5 rounded-xl border border-white/10 mb-3">
                    Aquí cada negocio pasa del brief de Comercial al alcance, la cotización y, si se gana, al proyecto en ECO. HubSpot lleva la etapa comercial; ECO, el alcance y la cotización.
                  </p>
                  <div className="space-y-2.5 text-[11px] text-white/85 leading-relaxed">
                    <div className="flex items-start gap-2">
                      <span className="w-4 h-4 rounded-full bg-[#8a4dff] text-white flex items-center justify-center font-bold text-[9px] shrink-0 mt-0.5">
                        1
                      </span>
                      <p>
                        <strong className="text-white">Negocio y brief:</strong> Comercial crea el negocio con la empresa de HubSpot, el brief y los responsables del alcance.
                      </p>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="w-4 h-4 rounded-full bg-[#8a4dff] text-white flex items-center justify-center font-bold text-[9px] shrink-0 mt-0.5">
                        2
                      </span>
                      <p>
                        <strong className="text-[#d4ff4a]">Alcance:</strong> Los responsables del alcance arman los servicios, entregables y horas por rol, y lo marcan listo. A Comercial le llega el aviso.
                      </p>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="w-4 h-4 rounded-full bg-[#8a4dff] text-white flex items-center justify-center font-bold text-[9px] shrink-0 mt-0.5">
                        3
                      </span>
                      <p>
                        <strong className="text-white">Cotización y HubSpot:</strong> Comercial guarda la cotización y la sincroniza con HubSpot (un negocio por servicio). Si el cliente pide cambios, «Pedir ajuste de alcance».
                      </p>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="w-4 h-4 rounded-full bg-[#8a4dff] text-white flex items-center justify-center font-bold text-[9px] shrink-0 mt-0.5">
                        4
                      </span>
                      <p>
                        <strong className="text-[#d4ff4a]">Ganado y proyecto:</strong> Al ganar, «Convertir a Cliente & Proyecto» crea en ECO el proyecto de cada servicio ganado.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {canCreateOpp && (
              <div className="flex items-center gap-2">

                <button
                  type="button"
                  onClick={() => {
                    // HubSpot manda: con HubSpot conectado se busca allá primero; «Crear sin HubSpot» es el respaldo (5 Dic 2026)
                    setOppModalMode(hubspotConnected ? 'hubspot' : 'manual');
                    setIsNewOppModalOpen(true);
                  }}
                  data-tour="nb-nuevo"
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#501f92] hover:bg-[#381566] text-xs font-bold text-white shadow-2xs transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Nuevo negocio</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Barra única (16 Dic 2026, como Proyecto › Tareas): los conteos son los filtros, con ícono y número;
            búsqueda y vistas con íconos. Antes eran dos módulos (resumen + filtros) que repetían lo mismo. */}
        <div data-tour="nb-filtros" className="bg-white p-3 rounded-2xl border border-[#e2e8f0] shadow-2xs space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[10rem]">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#94a3b8]" aria-hidden="true" />
              <input
                type="search"
                placeholder="Buscar empresa, negocio o contacto…"
                aria-label="Buscar empresa, negocio o contacto"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-9 pl-9 pr-3 text-xs rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-[#0f172a] placeholder:text-[#94a3b8] focus:outline-none focus:bg-white focus:border-[#501f92] transition-all"
              />
            </div>

            {/* Vistas: solo íconos */}
            <div role="group" aria-label="Vista" className="inline-flex items-center h-9 p-0.5 rounded-xl bg-[#f1f5f9]">
              {([
                ['table', 'Vista tabla', Rows3],
                ['cards', 'Vista tarjetas', LayoutGrid]
              ] as const).map(([mode, text, Icon]) => (
                <Tooltip key={mode} content={text} position="bottom" contextTheme="dark">
                  <button
                    type="button"
                    onClick={() => setViewMode(mode)}
                    aria-pressed={viewMode === mode}
                    aria-label={text}
                    className={`inline-flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer transition-all ${
                      viewMode === mode ? 'bg-white text-[#501f92] shadow-2xs' : 'text-[#64748b] hover:text-[#0f172a]'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </button>
                </Tooltip>
              ))}
            </div>
          </div>

          {/* Filtros por etapa: ícono, nombre y número. En celular se desliza de lado. */}
          <div role="group" aria-label="Filtrar por etapa" className="flex items-center gap-1.5 overflow-x-auto -mx-0.5 px-0.5 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {([
              { id: 'in_progress', label: 'Abiertos', count: inProgressCount, Icon: Activity, tone: 'text-[#501f92]', tip: 'Todos los negocios que no se han cerrado: falta el alcance, se está cotizando, esperan respuesta del cliente o están ganados y falta convertirlos en proyecto' },
              { id: 'scoping', label: 'En alcance', count: scopingCount, Icon: Ruler, tone: 'text-[#501f92]', tip: 'Falta el alcance: nadie lo ha empezado, los responsables lo arman o Comercial cotiza' },
              { id: 'won', label: 'Ganados', count: wonCount, Icon: Trophy, tone: 'text-[#059669]', tip: 'Ganados: por convertir en proyecto o ya convertidos' },
              { id: 'lost', label: 'No ganados', count: lostOppsCount, Icon: ThumbsDown, tone: 'text-[#94a3b8]', tip: 'No ganados o archivados' }
            ] as const).map(({ id, label, count, Icon, tone, tip }) => {
              // Mientras se busca, ningún filtro se ve elegido: la búsqueda mira todos los negocios
              const active = !searchQuery.trim() && statusFilter === id;
              return (
                <React.Fragment key={id}>
                <button
                  type="button"
                  onClick={() => setStatusFilter(id)}
                  aria-pressed={active}
                  data-nb-filter={id}
                  title={tip}
                  className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-xl text-xs font-semibold whitespace-nowrap border transition-colors cursor-pointer shrink-0 ${
                    // Filtro elegido: fondo suave y borde, nunca el morado sólido de los botones de acción (regla global)
                    active
                      ? 'bg-[#f5f3ff] border-[#501f92] text-[#501f92] font-bold'
                      : 'bg-white border-[#e2e8f0] text-[#475569] hover:border-[#501f92]/40 hover:bg-[#faf5ff]'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#501f92]' : tone}`} aria-hidden="true" />
                  <span>{label}</span>
                  <span className={`min-w-[1.25rem] px-1.5 py-px rounded-full text-[10.5px] font-bold text-center ${active ? 'bg-[#501f92]/10 text-[#501f92]' : 'bg-[#f1f5f9] text-[#475569]'}`}>
                    {count}
                  </span>
                </button>
                {/* Raya: «Abiertos» reúne todo lo abierto; a la derecha, etapa por etapa */}
                {id === 'in_progress' && <span aria-hidden="true" className="shrink-0 w-px h-5 bg-[#cbd5e1] mx-1" />}
                </React.Fragment>
              );
            })}
          </div>
          {searchQuery.trim() && (
            <p className="text-[11px] text-[#64748b]">Buscando en todos los negocios, también los cerrados.</p>
          )}
        </div>

        {/* Opportunities Listing: Table View or Cards View */}
        {filteredOpps.length === 0 ? (
          <div data-tour="nb-lista" className="bg-white p-12 text-center rounded-2xl border border-dashed border-[#cbd5e1] space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[#501f92]/10 text-[#501f92] flex items-center justify-center mx-auto">
              <Target className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-[#0f172a]">
              No hay negocios con estos criterios
            </h3>
            <p className="text-xs text-[#64748b] max-w-sm mx-auto">
              {searchQuery.trim()
                ? `Ningún negocio coincide con «${searchQuery.trim()}». Prueba con el nombre de la empresa o del contacto.`
                : statusFilter !== 'in_progress' && opportunities.length > 0
                ? 'Puede estar en otra etapa o ya cerrado. Para encontrar uno en particular, búscalo arriba.'
                : 'Comercial lo trae desde HubSpot con «Nuevo negocio» para iniciar el dimensionamiento técnico.'}
            </p>
            {!searchQuery.trim() && statusFilter !== 'in_progress' && opportunities.length > 0 && (
              <button
                type="button"
                onClick={() => setStatusFilter('in_progress')}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-[#cbd5e1] bg-white text-xs font-semibold text-[#501f92] hover:bg-[#faf5ff] hover:border-[#501f92] cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                Ver abiertos
              </button>
            )}
          </div>
        ) : viewMode === 'table' ? (
          /* TABLA OPERATIVA COMPACTA (Recomendada para Comercial & Líderes) */
          <div data-tour="nb-lista" className="bg-white rounded-2xl border border-[#e2e8f0] shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#f8fafc] border-b border-[#e2e8f0] text-[#64748b] font-bold text-[11px] uppercase tracking-wider">
                    <th className="py-3 px-4">Cuenta / Negocio</th>
                    <th className="py-3 px-4">Responsable de alcance</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4">Tiempo / SLA</th>
                    <th className="py-3 px-4">Próxima Acción</th>
                    <th className="py-3 px-4 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1f5f9]">
                  {filteredOpps.map((opp) => {
                    const isWon = opp.status === 'won';
                    const mainQuote = getOperationalQuote(opp);
                    const totalHours = mainQuote?.totalHoursRollup || 0;

                    let statusBadge = {
                      label: 'Por dimensionar',
                      bg: 'bg-[#501f92]/10 text-[#501f92] border-[#501f92]/20'
                    };
                    let nextAction = 'Iniciar dimensionamiento en Alcance';

                    if (opp.status === 'quoting') {
                      statusBadge = {
                        label: 'En alcance',
                        bg: 'bg-[#3b82f6]/10 text-[#2563eb] border-[#3b82f6]/20'
                      };
                      nextAction = 'Terminar alcance y notificar a Comercial';
                    } else if (opp.status === 'internal_review') {
                      statusBadge = {
                        label: 'Cotización / Pricing',
                        bg: 'bg-[#f59e0b]/10 text-[#b45309] border-[#f59e0b]/20'
                      };
                      nextAction = 'Comercial: Revisar precio y margen';
                    } else if (opp.status === 'quoted') {
                      statusBadge = {
                        label: 'Cotizado',
                        bg: 'bg-[#0ea5e9]/10 text-[#0369a1] border-[#0ea5e9]/20'
                      };
                      nextAction = clientAskedChanges((mainQuote?.commercialStructure || []).map((s) => s.hubspotDealStage))
                        ? 'Ajustar la propuesta y volver a enviarla'
                        : 'Enviar la propuesta y avanzar la etapa en HubSpot';
                    } else if (opp.status === 'proposal_sent') {
                      statusBadge = {
                        label: 'Propuesta enviada',
                        bg: 'bg-[#8b5cf6]/10 text-[#6d28d9] border-[#8b5cf6]/20'
                      };
                      nextAction = 'Esperando respuesta del cliente';
                    } else if (opp.status === 'negotiation') {
                      statusBadge = {
                        label: 'En negociación',
                        bg: 'bg-[#8b5cf6]/10 text-[#6d28d9] border-[#8b5cf6]/20'
                      };
                      nextAction = 'Esperando respuesta / Ajustes';
                    } else if (isWon) {
                      statusBadge = {
                        label: 'Ganado',
                        bg: 'bg-[#10b981]/15 text-[#059669] border-[#10b981]/30'
                      };
                      nextAction = 'Convertir a proyecto';
                    } else if (opp.status === 'lost') {
                      statusBadge = {
                        label: 'No ganado',
                        bg: 'bg-[#ef4444]/10 text-[#b91c1c] border-[#ef4444]/20'
                      };
                      nextAction = 'Cerrado';
                    }

                    return (
                      <tr
                        key={opp.id}
                        onClick={() => {
                          setSelectedOppId(opp.id);
                          setActiveTab('scoping');
                        }}
                        className="hover:bg-[#f8fafc]/80 transition-colors cursor-pointer group"
                      >
                        <td className="py-3.5 px-4">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-extrabold text-[#0f172a] text-xs">
                                {opp.prospectAccountName || 'Nuevo Prospecto'}
                              </span>
                              {opp.hubspotDealId && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.2 rounded-lg bg-[#ff5c35]/10 text-[#ff5c35] border border-[#ff5c35]/20">
                                  HubSpot
                                </span>
                              )}
                              {opp.driveFolderUrl && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.2 rounded-lg bg-[#f1f5f9] text-[#64748b]">
                                  📁 Drive
                                </span>
                              )}
                              {orphanBadge(opp)}
                            </div>
                            <p className="text-[11px] text-[#501f92] font-semibold truncate max-w-sm">
                              {opp.title}
                            </p>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          {(() => {
                            const leads = getLeadUsers(opp);
                            return (
                              <div className="flex items-center gap-2">
                                <div className="flex -space-x-1.5 shrink-0">
                                  {(leads.length ? leads : [null]).slice(0, 3).map((lead, i) => (
                                    <div key={lead?.id || i} title={lead?.name} className="w-6 h-6 rounded-full bg-[#ede9fe] text-[#501f92] font-bold text-[10px] flex items-center justify-center ring-2 ring-white">
                                      {lead?.initials || '--'}
                                    </div>
                                  ))}
                                  {leads.length > 3 && (
                                    <div className="w-6 h-6 rounded-full bg-[#f1f5f9] text-[#475569] font-bold text-[10px] flex items-center justify-center ring-2 ring-white">+{leads.length - 3}</div>
                                  )}
                                </div>
                                <span className="font-semibold text-[#334155] text-xs">
                                  {leads.map((lead) => lead.name).join(', ') || 'Sin asignar'}
                                </span>
                              </div>
                            );
                          })()}
                        </td>

                        <td className="py-3.5 px-4">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadge.bg}`}>
                            {statusBadge.label}
                          </span>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-1.5 text-xs text-[#64748b]">
                            <Clock className="w-3.5 h-3.5 text-[#94a3b8]" />
                            {isWon ? (
                              <span className="font-medium">Completado</span>
                            ) : (() => {
                              const left = scopeTimeLeft(opp, scopeNow);
                              return <span className={`font-medium ${SCOPE_TONE_CLASS[left.tone]}`} title={left.title}>{left.label}</span>;
                            })()}
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <span className="text-[11px] font-medium text-[#475569] bg-[#f1f5f9] px-2.5 py-1 rounded-lg">
                            {nextAction}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                            {opp.driveFolderUrl && (
                              <a
                                href={opp.driveFolderUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="p-1.5 rounded-lg text-[#64748b] hover:text-[#501f92] hover:bg-[#f1f5f9] transition-colors"
                                title="Abrir carpeta Drive"
                              >
                                <Folder className="w-3.5 h-3.5" />
                              </a>
                            )}
                            {opp.hubspotDealUrl && (
                              <a
                                href={opp.hubspotDealUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="p-1.5 rounded-lg text-[#ff5c35] hover:bg-[#ff5c35]/10 transition-colors"
                                title="Abrir en HubSpot"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedOppId(opp.id);
                                setActiveTab('scoping');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#501f92]/10 hover:bg-[#501f92] text-[#501f92] hover:text-white font-bold text-xs transition-colors cursor-pointer"
                            >
                              Abrir →
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* TARJETAS COMPACTAS (Alternativa) */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredOpps.map((opp) => {
              const mainQuote = getOperationalQuote(opp);
              const totalHours = mainQuote?.totalHoursRollup || 0;
              const isWon = opp.status === 'won';

              return (
                <div
                  key={opp.id}
                  onClick={() => {
                    setSelectedOppId(opp.id);
                    setActiveTab('scoping');
                  }}
                  className={`bg-white rounded-2xl border transition-all duration-200 cursor-pointer flex flex-col justify-between hover:shadow-md hover:border-[#501f92] ${
                    isWon
                      ? 'border-[#a7f3d0] hover:border-[#10b981]'
                      : 'border-[#e2e8f0]'
                  }`}
                >
                  <div className="p-5 space-y-3">
                    {/* Header: Company & Status */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <span className="text-[11px] font-bold text-[#501f92] uppercase tracking-wider block truncate">
                          {opp.prospectAccountName || 'Nuevo Prospecto'}
                        </span>
                        <h3 className="text-sm font-extrabold text-[#0f172a] leading-snug line-clamp-2">
                          {opp.title}
                        </h3>
                        {orphanBadge(opp)}
                      </div>

                      {isWon ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#10b981]/15 text-[#10b981] shrink-0 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Ganado</span>
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#501f92]/10 text-[#501f92] shrink-0">
                          En alcance
                        </span>
                      )}
                    </div>

                    {/* Metadata tags */}
                    <div className="flex items-center gap-2 flex-wrap text-[11px] text-[#64748b]">
                      {opp.clientId ? (
                        <span className="px-2 py-0.5 rounded-lg bg-[#6366f1]/10 text-[#6366f1] font-medium">
                          Cliente ECO
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-lg bg-[#f59e0b]/15 text-[#b45309] font-medium">
                          Prospecto Nuevo
                        </span>
                      )}

                      <span className="px-2 py-0.5 rounded-lg bg-[#f1f5f9] text-[#475569] font-bold">
                        {totalHours}h
                      </span>

                      <span className="text-[#94a3b8]">
                        {opp.quotes.length} versión(es)
                      </span>
                    </div>

                    {/* Lead & Contact info */}
                    <div className="pt-2 border-t border-[#f1f5f9] space-y-1 text-xs text-[#64748b]">
                      <div className="flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-[#501f92]" />
                        <span>{getLeadUsers(opp).length > 1 ? 'Responsables de alcance' : 'Responsable de alcance'}: <strong className="text-[#0f172a]">{getLeadUsers(opp).map((lead) => lead.name).join(', ') || 'Sin asignar'}</strong></span>
                      </div>
                      {opp.contactName && (
                        <div className="flex items-center gap-1.5 text-[11px] text-[#64748b] truncate">
                          <Building2 className="w-3.5 h-3.5 text-[#94a3b8]" />
                          <span>Contacto: {opp.contactName}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Footer CTA */}
                  <div className="px-5 py-3 bg-[#fafbfc] border-t border-[#f1f5f9] rounded-b-2xl flex items-center justify-between text-xs font-bold text-[#501f92]">
                    <span>{isWon ? 'Ver Proyecto & Alcance' : 'Abrir Alcance'}</span>
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Modal de Creación */}
        <NewOpportunityModal
          isOpen={isNewOppModalOpen}
          initialMode={oppModalMode}
          existingClients={clients}
          templates={templates}
          users={users}
          currentUser={currentUser}
          opportunities={opportunities}
          onOpenOpportunity={(id) => setSelectedOppId(id)}
          onClose={() => setIsNewOppModalOpen(false)}
          onSaveOpportunity={handleCreatedOpportunity}
        />
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: ACTIVE OPPORTUNITY WORKSPACE (With Breadcrumbs & Convert to Project)
  // =========================================================================
  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Banner de Notificación Contextual */}
      {bannerNotification && (
        <div
          role={isErrorBanner(bannerNotification.message) ? 'alert' : 'status'}
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 shadow-xs animate-in slide-in-from-top-2 ${
            isErrorBanner(bannerNotification.message) ? 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]' : 'bg-[#ecfdf5] border-[#a7f3d0] text-[#065f46]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {isErrorBanner(bannerNotification.message) ? (
              <AlertTriangle className="w-5 h-5 text-[#dc2626] shrink-0" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-[#10b981] shrink-0" />
            )}
            <span className="text-xs font-bold leading-relaxed">{bannerNotification.message}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {bannerNotification.actionButton && (
              <button
                type="button"
                onClick={bannerNotification.actionButton.onClick}
                className="px-3 py-1.5 rounded-lg bg-[#501f92] hover:bg-[#3d1572] text-white text-xs font-bold transition-colors cursor-pointer shrink-0 shadow-2xs"
              >
                {bannerNotification.actionButton.label}
              </button>
            )}
            {bannerNotification.showProjectLink && onNavigateToView && (
              <button
                type="button"
                onClick={() => onNavigateToView('proyectos', activeOpp.convertedProjectId || undefined)}
                className="text-xs font-semibold text-[#065f46] underline underline-offset-2 hover:text-[#047857] cursor-pointer shrink-0"
              >
                Ver proyecto
              </button>
            )}
            <button
              type="button"
              onClick={() => setBannerNotification(null)}
              className="p-1 rounded-lg hover:bg-[#d1fae5] text-[#065f46] cursor-pointer"
              title="Cerrar notificación"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Breadcrumbs minimalistas */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[#64748b] px-1 py-0.5">
        <button
          type="button"
          onClick={() => setSelectedOppId(null)}
          className="font-medium hover:text-[#0f172a] transition-colors cursor-pointer"
        >
          New Business
        </button>
        <span className="text-[#cbd5e1]">/</span>
        <span className="font-medium text-[#475569]">{activeOpp.prospectAccountName}</span>
        <span className="text-[#cbd5e1]">/</span>
        <span className="font-semibold text-[#0f172a] truncate max-w-xs">{activeOpp.title}</span>
      </nav>

      {/* Active Opp Summary Header Banner - Executive & Clean UI */}
      <div className="p-5 bg-white rounded-2xl border border-[#e2e8f0] shadow-2xs flex flex-col sm:flex-row sm:items-start lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-lg font-extrabold text-[#0f172a] tracking-tight">
              {activeOpp.prospectAccountName}
            </span>
            <span className="text-xs text-[#cbd5e1]">·</span>
            <span className="text-base font-semibold text-[#501f92]">
              {activeOpp.title}
            </span>
            {activeOpp.status === 'won' ? (
              <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-[#10b981]/15 text-[#059669] flex items-center gap-1 border border-[#10b981]/25">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Ganado · Proyecto en ECO</span>
              </span>
            ) : activeOpp.status === 'internal_review' ? (
              <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-[#f59e0b]/15 text-[#b45309] border border-[#f59e0b]/25">
                Cotización / Por Pricing
              </span>
            ) : activeOpp.status === 'quoted' ? (
              <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-[#0ea5e9]/15 text-[#0369a1] border border-[#0ea5e9]/25" title="Los negocios ya están en HubSpot. La etapa de cada servicio la lleva HubSpot.">
                Cotizado{(() => {
                  const missing = (activeQuote?.commercialStructure || []).filter((s) => s.hubspotDealStage !== 'Cierre perdido' && !s.hubspotDealId).length;
                  return missing > 0 ? ` · falta${missing === 1 ? '' : 'n'} ${missing} negocio${missing === 1 ? '' : 's'}` : ' · negocios en HubSpot';
                })()}
              </span>
            ) : activeOpp.status === 'proposal_sent' ? (
              <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-[#8b5cf6]/15 text-[#6d28d9] border border-[#8b5cf6]/25">
                Propuesta enviada
              </span>
            ) : activeOpp.status === 'negotiation' ? (
              <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-[#8b5cf6]/15 text-[#6d28d9] border border-[#8b5cf6]/25">
                En Negociación
              </span>
            ) : (
              <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-[#501f92]/10 text-[#501f92] border border-[#501f92]/20">
                En alcance
              </span>
            )}
          </div>

          <div className="flex items-center gap-4 text-xs text-[#64748b] flex-wrap pt-0.5">
            <div ref={reassignLeadRef} className="flex items-center gap-1.5 relative">
              <User className="w-3.5 h-3.5 text-[#501f92]" />
              <span>
                Responsable de alcance:{' '}
                <strong className="text-[#0f172a] font-semibold">{currentLeadDisplayName}</strong>
              </span>
              {canEditOpp && users.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsReassigningLead(!isReassigningLead)}
                  className="text-[11px] text-[#501f92] hover:underline font-bold ml-0.5 cursor-pointer"
                  title="Reasignar responsable de alcance"
                >
                  (Reasignar)
                </button>
              )}

              {/* Popover reasignar líder */}
              {isReassigningLead && (
                <div className="absolute top-6 left-0 z-30 bg-white rounded-xl shadow-xl border border-[#cbd5e1] p-3 w-64 space-y-2">
                  <div className="flex items-center justify-between pb-1 border-b border-[#f1f5f9]">
                    <span className="text-[11px] font-bold text-[#0f172a] block">
                      Reasignar Responsable de alcance:
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsReassigningLead(false)}
                      className="text-[#94a3b8] hover:text-[#0f172a] text-xs font-bold"
                    >
                      ✕
                    </button>
                  </div>
                  <p className="text-[10px] text-[#64748b]">
                    Selecciona las personas responsables del alcance:
                  </p>
                  <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                    {users.filter(isEligibleScopingLeader).map((u) => {
                      const isSelected = currentLeadUserIds.includes(u.id);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            const ids = isSelected ? currentLeadUserIds.filter((id) => id !== u.id) : [...currentLeadUserIds, u.id];
                            if (!ids.length) return;
                            const updated: NewBusinessOpportunity = {
                              ...activeOpp,
                              leadUserId: ids[0],
                              leadUserName: users.find((user) => user.id === ids[0])?.name || 'Sin asignar',
                              leadUserIds: ids,
                              updatedAt: new Date().toISOString()
                            };
                            onUpdateOpportunity(updated);
                          }}
                          className={`w-full text-left flex items-center justify-between p-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-[#501f92]/10 font-bold text-[#501f92]'
                              : 'hover:bg-[#f8fafc] text-[#334155]'
                          }`}
                        >
                          <span className="truncate">
                            {u.name}{' '}
                            <span className="text-[10px] text-[#64748b] font-normal">
                              ({userRoleLabel(u)})
                            </span>
                          </span>
                          {isSelected && <span className="text-[#501f92] text-xs font-bold">✓</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Plazo del alcance (26 Nov 2026): «Plazo: 28 h · quedan ~12 h», editable sin «Guardar plazo» */}
            <ScopeDeadlineChip
              opp={activeOpp}
              now={scopeNow}
              canEdit={canEditOpp}
              onChange={(patch) => onUpdateOpportunity({ ...activeOpp, ...patch, updatedAt: new Date().toISOString() })}
            />

            {activeOpp.contactName && (
              <span className="flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#94a3b8]" />
                <span>
                  {activeOpp.contactName}
                  {activeOpp.contactEmail && (
                    <span className="text-[#64748b] font-normal ml-1">({activeOpp.contactEmail})</span>
                  )}
                </span>
              </span>
            )}

            {/* Chip de HubSpot (§37.15): el negocio que ya existía, o la empresa. Antes mostraba el código interno. */}
            {pendingHubspotDeal ? (
              <a
                href={hubspotDealRecordUrl(pendingHubspotDeal.dealId)}
                target="_blank"
                rel="noopener noreferrer"
                title={`Ya existía en HubSpot («${pendingHubspotDeal.dealName}», ${pendingHubspotDeal.stage}). Al sincronizar con HubSpot, el primer servicio queda en este.`}
                className="inline-flex items-center gap-1 text-[10.5px] text-[#c2410c] font-semibold bg-[#fff7ed] px-2 py-0.5 rounded border border-[#fed7aa] hover:border-[#fb923c]"
              >
                <span>HubSpot · {pendingHubspotDealShort}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            ) : activeOpp.hubspotCompanyId ? (
              <a
                href={hubspotCompanyUrl(activeOpp.hubspotCompanyId)}
                target="_blank"
                rel="noopener noreferrer"
                title="Abrir la empresa en HubSpot"
                className="inline-flex items-center gap-1 text-[10.5px] text-[#c2410c] font-semibold bg-[#fff7ed] px-2 py-0.5 rounded border border-[#fed7aa] hover:border-[#fb923c]"
              >
                <span>HubSpot · {getHubspotCompanyById(activeOpp.hubspotCompanyId)?.name || activeOpp.prospectAccountName || activeOpp.hubspotCompanyId}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            ) : null}
          </div>
        </div>

        {/* Right side: Timer Preventa & Primary CTA (Conversion or HubSpot). Desde tablet va a la derecha (5 Dic 2026). */}
        <div className="flex items-center gap-2.5 flex-wrap sm:justify-end shrink-0 sm:max-w-[50%]">
          {/* Timer: solo íconos, igual que en la tarea (ronda 2). Las horas por persona están en el Resumen. */}
          {scopingTask && onStartTimer && (
            <TimerControls
              size="sm"
              isRunning={isScopingTimerRunning}
              isPaused={Boolean(activeTimer?.isPaused)}
              onStart={() => onStartTimer(scopingTask)}
              onStop={onStopTimer}
              onPauseResume={onPauseResumeTimer}
              onManualLog={onOpenManualLog ? () => onOpenManualLog(scopingTask.id) : undefined}
            />
          )}

          {activeOpp.convertedProjectId ? (
            <div className="flex items-center gap-2">
              {onNavigateToView && (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigateToView('clientes', activeOpp.clientId || undefined)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-[#f8fafc] text-xs font-bold text-[#501f92] border border-[#e2e8f0] transition-colors cursor-pointer shadow-2xs"
                    title="Ver ficha del Cliente"
                  >
                    <Building2 className="w-3.5 h-3.5 text-[#501f92]" />
                    <span>Ver cliente</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateToView('proyectos', activeOpp.convertedProjectId)}
                    className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[#501f92] hover:bg-[#3d1572] text-xs font-semibold text-white whitespace-nowrap transition-colors cursor-pointer shadow-sm"
                    title="Ver proyecto operativo en el módulo de Proyectos"
                  >
                    <span>Ver proyecto</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          ) : canQuote && (hasAnyWonServices || activeOpp.status === 'won') && activeTab !== 'cotizacion' ? (
            // En la Cotización el botón está en «Siguiente paso» (§37.8); aquí sale en Resumen y Alcance
            <button
              type="button"
              onClick={() => setIsConvertModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-xs bg-[#501f92] hover:bg-[#3d1572] text-white cursor-pointer shadow-md animate-pulse hover:scale-[1.02]"
              title="Convertir servicios ganados en proyectos operativos independientes"
            >
              <FolderPlus className="w-4 h-4 text-[#d4ff4a]" />
              <span>Convertir a Cliente & Proyecto →</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Negocio elegido en «Nuevo negocio» (§37.15): sin franja; va en el chip de HubSpot, la Cotización y el servicio */}
      {activeOpp.hubspotOrphanDeal && !activeOpp.hubspotOrphanDeal.linkedServiceId && activeOpp.hubspotOrphanDeal.source !== 'nuevo_negocio' && (() => {
        const od = activeOpp.hubspotOrphanDeal!;
        const targets = opportunities.filter((o) => o.id !== activeOpp.id && !o.hubspotOrphanDeal && o.status !== 'won' && o.status !== 'lost');
        return (
          <div className="p-4 rounded-2xl border border-[#fed7aa] bg-[#fff7ed] text-xs text-[#9a3412] space-y-2.5">
            <p>
              <strong>{isWonHubSpotStage(od.stage) ? 'Ganado en HubSpot sin alcance en ECO.' : 'Llegó desde HubSpot sin alcance en ECO.'}</strong>{' '}
              El negocio «{od.dealName}» se movió directo en HubSpot (etapa actual: <strong>{od.stage}</strong>). Cada cambio de etapa en HubSpot se refleja aquí.
            </p>
            <p>
              Asigna los responsables y baja el alcance; al sincronizar con HubSpot desde la Cotización, el primer servicio queda unido a este negocio y no se crea otro.
              {isWonHubSpotStage(od.stage) ? ' Como ya está ganado, en ese momento queda ganado en ECO y se puede convertir en proyecto.' : ''}
            </p>
            {onMergeHubspotOrphan && targets.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="font-semibold">¿Ya existe en ECO?</span>
                <select
                  aria-label="Unir con un negocio de ECO"
                  value={orphanMergeTarget}
                  onChange={(e) => setOrphanMergeTarget(e.target.value)}
                  className="p-2 rounded-xl border border-[#fed7aa] bg-white text-[#0f172a] text-xs"
                >
                  <option value="">Únelo con un negocio de ECO…</option>
                  {targets.map((o) => (
                    <option key={o.id} value={o.id}>{o.prospectAccountName || 'Prospecto'} · {o.title}</option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!orphanMergeTarget}
                  onClick={() => {
                    onMergeHubspotOrphan(activeOpp.id, orphanMergeTarget);
                    setSelectedOppId(orphanMergeTarget);
                    setOrphanMergeTarget('');
                  }}
                  className="px-3 py-2 rounded-xl font-bold bg-[#ea580c] hover:bg-[#c2410c] text-white disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  Unir
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {/* Navigation Tabs: Resumen | Alcance y propuesta | Documentos | Historial */}
      <div className="flex items-center bg-[#f1f5f9] p-1 rounded-xl flex-wrap gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('resumen')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'resumen'
              ? 'bg-white text-[#501f92] shadow-xs'
              : 'text-[#64748b] hover:text-[#0f172a]'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Resumen</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('scoping')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'scoping'
              ? 'bg-white text-[#501f92] shadow-xs'
              : 'text-[#64748b] hover:text-[#0f172a]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Alcance</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('cotizacion')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'cotizacion'
              ? 'bg-white text-[#501f92] shadow-xs'
              : 'text-[#64748b] hover:text-[#0f172a]'
          }`}
        >
          <DollarSign className="w-3.5 h-3.5" />
          <span>Cotización</span>
        </button>


      </div>

      {/* ========================================================================= */}
      {/* TAB 1: RESUMEN / BRIEF */}
      {/* ========================================================================= */}
      {activeTab === 'resumen' && activeQuote && (
        <div className="space-y-5 animate-in fade-in duration-150">
          {/* Fila 1: Resumen Ejecutivo 360° del negocio */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Columna Izquierda: Información del Prospecto & Brief Discovery (7 cols) */}
            <div className="lg:col-span-7 space-y-4">
              {/* Card 1: Ficha del Prospecto & Contacto */}
              <div className="bg-white rounded-2xl border border-[#e2e8f0] p-5 shadow-2xs space-y-3.5">
                <div className="flex items-center justify-between pb-2.5 border-b border-[#f1f5f9]">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-[#501f92]/10 text-[#501f92]">
                      <Building2 className="w-4 h-4" />
                    </span>
                    <div>
                      <h3 className="text-sm font-bold text-[#0f172a]">
                        Información del Prospecto
                      </h3>
                      <p className="text-[11px] text-[#64748b]">Datos comerciales de entrada y contacto</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#f1f5f9] text-[#475569]">
                    ID: {activeOpp.id}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 bg-[#f8fafc] rounded-xl border border-[#e2e8f0]">
                    <span className="text-[10px] uppercase font-bold text-[#64748b] block">Nombre del Prospecto</span>
                    <strong className="text-sm font-extrabold text-[#0f172a] block truncate mt-0.5">
                      {activeOpp.prospectAccountName}
                    </strong>
                    <span className="text-[10px] text-[#64748b] block mt-0.5">
                      {activeOpp.projectType === 'fee_monthly' ? 'Fee Mensual Recurrente' : 'Proyecto Único'}
                    </span>
                  </div>

                  <div className="p-3 bg-[#f8fafc] rounded-xl border border-[#e2e8f0]">
                    <span className="text-[10px] uppercase font-bold text-[#64748b] block">Contacto Principal</span>
                    <span className="font-bold text-xs text-[#0f172a] block truncate mt-0.5">
                      {activeOpp.contactName || 'No especificado'}
                    </span>
                    <span className="text-[11px] text-[#64748b] block truncate">
                      {activeOpp.contactEmail || activeOpp.contactPhone || 'Sin datos de contacto'}
                    </span>
                  </div>
                </div>

                {/* Identificadores & Enlaces Externos */}
                <div className="pt-2 flex items-center gap-2 flex-wrap text-xs">
                  {activeOpp.hubspotDealUrl ? (
                    <a
                      href={activeOpp.hubspotDealUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#fff7ed] border border-[#fed7aa] text-xs font-bold text-[#c2410c] hover:bg-[#ffedd5] transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Deal HubSpot: {activeOpp.hubspotDealId || 'Ver en CRM'}</span>
                    </a>
                  ) : activeOpp.hubspotDealId ? (
                    <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-xs font-mono text-[#c2410c] font-bold">
                      HubSpot ID: {activeOpp.hubspotDealId}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#f8fafc] border border-[#e2e8f0] text-[11px] text-[#94a3b8]">
                      HubSpot ID: Pendiente de sincronización
                    </span>
                  )}

                  {activeOpp.driveFolderUrl && (
                    <a
                      href={activeOpp.driveFolderUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#501f92]/10 border border-[#501f92]/20 text-xs font-bold text-[#501f92] hover:bg-[#501f92]/20 transition-colors"
                    >
                      <Folder className="w-3.5 h-3.5" />
                      <span>Carpeta Drive</span>
                    </a>
                  )}
                </div>
              </div>

              {/* Card 2: Resumen de Requerimientos / Discovery (Brief con guardado seguro sin congelado) */}
              <div className="bg-white rounded-2xl border border-[#e2e8f0] p-5 shadow-2xs space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-[#f1f5f9]">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-[#10b981]/10 text-[#10b981]">
                      <FileText className="w-4 h-4" />
                    </span>
                    <h3 className="text-sm font-bold text-[#0f172a]">
                      Resumen de Requerimientos / Discovery
                    </h3>
                  </div>
                  {!isEditingBrief && (
                    <button
                      type="button"
                      onClick={() => setIsEditingBrief(true)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#501f92] hover:underline cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Editar brief</span>
                    </button>
                  )}
                </div>

                {!isEditingBrief ? (
                  <div className="p-4 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-xs text-[#334155] leading-relaxed whitespace-pre-wrap">
                    {activeOpp.briefSummary || activeOpp.discoveryNotes || 'Sin brief registrado.'}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <textarea
                      rows={4}
                      value={briefDraft}
                      onChange={(e) => setBriefDraft(e.target.value)}
                      placeholder="Escribe o actualiza los requerimientos comerciales y notas de discovery del cliente..."
                      className="w-full p-3 rounded-xl border border-[#cbd5e1] text-xs text-[#0f172a] placeholder:text-[#94a3b8] focus:ring-2 focus:ring-[#501f92] bg-white transition-all"
                    />
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-[#64748b]">
                        El texto permanecerá editable hasta hacer clic en Guardar Brief.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateOpportunity({
                            ...activeOpp,
                            briefSummary: briefDraft,
                            discoveryNotes: briefDraft,
                            updatedAt: new Date().toISOString()
                          });
                          setIsEditingBrief(false);
                          setConversionSuccessMessage('Brief de Discovery guardado correctamente.');
                          setTimeout(() => setConversionSuccessMessage(null), 3000);
                        }}
                        className="px-4 py-1.5 rounded-lg bg-[#501f92] hover:bg-[#3d1572] text-white text-xs font-bold transition-colors cursor-pointer shadow-2xs"
                      >
                        Guardar Brief
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Columna Derecha: Dimensionamiento, Pricing Acordado & Herramientas (5 cols) */}
            <div className="lg:col-span-5 space-y-4">
              {/* Card 3: Resumen Económico & Solución (Lo que llenaron Líder y Comercial) */}
              <div className="bg-white rounded-2xl border border-[#e2e8f0] p-5 shadow-2xs space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-[#f1f5f9]">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-[#501f92]/10 text-[#501f92]">
                      <DollarSign className="w-4 h-4 text-[#501f92]" />
                    </span>
                    <div>
                      <h3 className="text-sm font-bold text-[#0f172a]">
                        Acuerdo Comercial & Pricing
                      </h3>
                      <p className="text-[11px] text-[#64748b]">Diligenciado por Comercial</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('cotizacion')}
                    className="text-[11px] font-bold text-[#501f92] hover:underline cursor-pointer"
                  >
                    Ir a Cotización →
                  </button>
                </div>

                {/* Precio Acordado */}
                <div className="p-4 rounded-xl bg-gradient-to-br from-[#faf5ff] to-[#f5f3ff] border border-[#e9d5ff] space-y-2">
                  <span className="text-[10px] uppercase font-bold text-[#64748b] block">
                    Precio / Valor Cotizado Acordado
                  </span>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-black text-[#0f172a]">
                      {activeQuote.totalQuotedValue || activeQuote.totalQuotedValueCOP
                        ? formatCurrency(activeQuote.totalQuotedValue ?? activeQuote.totalQuotedValueCOP ?? 0, activeQuote.currency || 'COP')
                        : 'Pendiente cotizar'}
                    </span>
                    <span className="text-xs font-bold text-[#501f92]">{activeQuote.currency || 'COP'}</span>
                  </div>
                  {Boolean(activeQuote.totalQuotedValue || activeQuote.totalQuotedValueCOP) && (
                    <span className="text-[10.5px] text-[#64748b] block">Sin IVA · precio oficial</span>
                  )}
                  {/* Moneda cotizada al cliente (11 Dic 2026, §35.4): por cada moneda distinta de COP, el valor y la tasa fija.
                      Informativo: la rentabilidad y HubSpot usan el valor en COP sin IVA. */}
                  {(() => {
                    const byCurrency = new Map<string, { value: number; rates: Set<number> }>();
                    (activeQuote.commercialStructure || []).forEach((sv) => {
                      if (!sv.billingCurrency || sv.billingCurrency === 'COP' || sv.hubspotDealStage === 'Cierre perdido') return;
                      const entry = byCurrency.get(sv.billingCurrency) || { value: 0, rates: new Set<number>() };
                      entry.value += sv.billingValue || 0;
                      if (sv.quoteExchangeRate) entry.rates.add(sv.quoteExchangeRate);
                      byCurrency.set(sv.billingCurrency, entry);
                    });
                    if (byCurrency.size === 0) return null;
                    return (
                      <div className="space-y-0.5" aria-label="Moneda cotizada al cliente">
                        {[...byCurrency.entries()].map(([currency, { value, rates }]) => (
                          <span key={currency} className="text-[11px] text-[#475569] block">
                            Cotizado al cliente: <strong className="text-[#0f172a]">{currency} {value.toLocaleString('es-CO', { maximumFractionDigits: 2 })}</strong>
                            {rates.size === 1
                              ? ` · tasa ${[...rates][0].toLocaleString('es-CO')} COP`
                              : rates.size > 1 ? ' · varias tasas (ver Cotización)' : ''}
                          </span>
                        ))}
                      </div>
                    );
                  })()}

                  {Boolean(activeQuote.totalQuotedValue || activeQuote.totalQuotedValueCOP) && (
                    <div className="pt-2 border-t border-[#e9d5ff]/80 text-[11px] text-[#64748b] space-y-1">
                      <div className="flex justify-between">
                        <span>Anticipo 50%:</span>
                        <strong className="text-[#501f92]">
                          {formatCurrency(Math.round(((activeQuote.totalQuotedValue ?? activeQuote.totalQuotedValueCOP ?? 0)) / 2), activeQuote.currency || 'COP')}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Total con IVA 19%:</span>
                        <span className="text-[#0f172a] font-medium">
                          {formatCurrency(Math.round(((activeQuote.totalQuotedValue ?? activeQuote.totalQuotedValueCOP ?? 0)) * 1.19), activeQuote.currency || 'COP')}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Alcance Técnico & Esfuerzo */}
                <div className="p-3.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase font-bold text-[#64748b]">
                      Horas de Alcance & Entrega
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('scoping')}
                      className="text-[10.5px] font-bold text-[#501f92] hover:underline"
                    >
                      Ver Entregables →
                    </button>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-xl font-extrabold font-mono text-[#501f92]">
                      {activeQuote.totalHoursRollup}h
                    </span>
                    <span className="text-[11px] text-[#64748b]">
                      en {activeQuote.deliverables.length} entregable(s) · {activeQuote.estimatedWeeks ?? activeQuote.financialConfig?.projectDurationWeeks ?? 0} sem
                    </span>
                  </div>
                </div>

                {/* Enlaces a Herramientas Oficiales (Calculadora + Presentación PPT) */}
                <div className="space-y-2 pt-1 text-xs">
                  <span className="text-[10.5px] font-bold text-[#475569] uppercase tracking-wider block">
                    Fuentes de Verdad & Enlaces:
                  </span>

                  {/* 1. Calculadora / Sheet */}
                  <div className="p-2.5 rounded-xl bg-white border border-[#e2e8f0] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-base shrink-0">📊</span>
                      <div className="min-w-0">
                        <span className="font-bold text-[#0f172a] block truncate text-xs">Calculadora Finanzas (Google Sheets)</span>
                        <span className="text-[10px] text-[#64748b] block truncate">
                          {activeQuote.externalFinanceSheetUrl ? 'Planilla oficial vinculada' : 'Sin registrar aún'}
                        </span>
                      </div>
                    </div>
                    {activeQuote.externalFinanceSheetUrl ? (
                      <a
                        href={activeQuote.externalFinanceSheetUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#501f92]/10 hover:bg-[#501f92]/20 text-[11px] font-bold text-[#501f92] transition-colors shrink-0"
                      >
                        <span>Abrir</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveTab('cotizacion')}
                        className="text-[10.5px] font-semibold text-[#501f92] hover:underline shrink-0"
                      >
                        + Vincular
                      </button>
                    )}
                  </div>

                  {/* 2. Presentación PPT */}
                  <div className="p-2.5 rounded-xl bg-white border border-[#e2e8f0] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-base shrink-0">📑</span>
                      <div className="min-w-0">
                        <span className="font-bold text-[#0f172a] block truncate text-xs">Presentación / Propuesta PPT</span>
                        <span className="text-[10px] text-[#64748b] block truncate">
                          {activeQuote.commercialProposalUrl ? 'Presentación de Drive vinculada' : 'Sin presentación (opcional)'}
                        </span>
                      </div>
                    </div>
                    {activeQuote.commercialProposalUrl ? (
                      <a
                        href={activeQuote.commercialProposalUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#501f92]/10 hover:bg-[#501f92]/20 text-[11px] font-bold text-[#501f92] transition-colors shrink-0"
                      >
                        <span>Abrir</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveTab('scoping')}
                        className="text-[10.5px] font-semibold text-[#501f92] hover:underline shrink-0"
                      >
                        + Vincular
                      </button>
                    )}
                  </div>
                </div>

                {/* Equipo Responsable & Horas Preventa Invertidas */}
                <div className="p-3 bg-[#f8fafc] rounded-xl border border-[#e2e8f0] space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="text-[#64748b]">Responsable de alcance:</span>
                    <strong className="text-[#501f92] font-bold">{currentLeadDisplayName}</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#64748b]">Responsable comercial:</span>
                    <strong className="text-[#0f172a] font-bold">{getCommercialOwnerName(activeOpp, users)}</strong>
                  </div>
                  {/* Esfuerzo de preventa por persona (ronda 2) */}
                  <div className="pt-1.5 border-t border-[#e2e8f0] space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[#64748b]">Esfuerzo de preventa <span className="text-[10px]">(no cobrable)</span>:</span>
                      <span className="font-mono font-bold text-[#501f92]">{preventaHoursLogged.toFixed(1)} h</span>
                    </div>
                    {preventaByPerson.length === 0 ? (
                      <p className="text-[10.5px] text-[#94a3b8]">Aún no hay horas cargadas en esta propuesta.</p>
                    ) : (
                      <ul className="space-y-1">
                        {preventaByPerson.map((p) => (
                          <li key={p.id} className="flex items-center gap-2">
                            <span className="w-24 truncate text-[#334155]" title={p.name}>{p.name}</span>
                            <div className="flex-1 h-1.5 bg-[#e2e8f0] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#8a4dff] rounded-full"
                                style={{ width: `${preventaHoursLogged > 0 ? Math.max(4, (p.hours / preventaHoursLogged) * 100) : 0}%` }}
                              />
                            </div>
                            <span className="font-mono font-semibold text-[#0f172a] w-10 text-right">{p.hours.toFixed(1)} h</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: ALCANCE TÉCNICO (Diligenciado por el Líder Asignado) */}
      {/* ========================================================================= */}
      {activeTab === 'scoping' && activeQuote && (
        <div className="space-y-6 animate-in fade-in duration-150">
          {isConfirmScopeReadyOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="confirm-scope-ready-title"
              className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
              onClick={(e) => e.target === e.currentTarget && setIsConfirmScopeReadyOpen(false)}
            >
              <div className="bg-white rounded-2xl max-w-md w-full border border-[#e2e8f0] shadow-2xl p-5 space-y-4 text-xs">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#501f92]/10 text-[#501f92] flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 id="confirm-scope-ready-title" className="font-extrabold text-base text-[#0f172a]">¿El alcance está completo?</h3>
                    <p className="text-[#64748b] mt-0.5">
                      Revisa que estén todos los servicios. Si otro líder todavía debe agregar el suyo, cancela y espera a que lo guarde.
                    </p>
                  </div>
                </div>
                <ul className="rounded-xl border border-[#e2e8f0] divide-y divide-[#f1f5f9]">
                  {scopeState.services.map((sv) => {
                    const hours = activeQuote.deliverables
                      .filter((d) => sv.deliverableIds.includes(d.id))
                      .flatMap((d) => d.backlogItems)
                      .reduce((sum, it) => sum + (it.estimatedHours || 0), 0);
                    return (
                      <li key={sv.id} className="flex items-center justify-between gap-2 px-3 py-2">
                        <span className="font-semibold text-[#0f172a] truncate">{sv.name}</span>
                        <span className="text-[#64748b] shrink-0">{(Math.round(hours * 10) / 10).toLocaleString('es-CO')} h · {sv.weeks} sem.</span>
                      </li>
                    );
                  })}
                </ul>
                {!scopeHasLink && (
                  <div role="alert" className="rounded-xl border border-[#fde68a] bg-[#fffbeb] px-3 py-2 text-[#92400e]">
                    <strong className="block">No adjuntaste presentación ni propuesta.</strong>
                    Está bien si este alcance es solo de horas. Si el cliente espera una propuesta o una solución técnica, pulsa «Falta algo» y agrega el enlace antes de enviarlo a Comercial.
                  </div>
                )}
                <p className="text-[#475569]">Al confirmar, Comercial recibe el aviso para cotizar y el alcance queda listo.</p>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsConfirmScopeReadyOpen(false)}
                    className="px-4 py-2 rounded-xl border border-[#e2e8f0] bg-white text-[#64748b] font-semibold cursor-pointer"
                  >
                    Falta algo
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmMarkScopeReady}
                    className="px-4 py-2 rounded-xl bg-[#501f92] hover:bg-[#3d1572] text-white font-bold cursor-pointer"
                  >
                    Sí, el alcance está completo
                  </button>
                </div>
              </div>
            </div>
          )}
          {/* Panel Superior del Líder Asignado: Limpio, minimalista y sin ruido visual */}
          <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap border-b border-[#e2e8f0] pb-3">
              <div className="flex items-center gap-2 flex-wrap">
                <Layers className="w-4 h-4 text-[#501f92]" />
                <h3 className="text-base font-bold text-[#0f172a]">Alcance técnico</h3>
                <div className="relative group inline-flex items-center">
                  <Info className="w-3.5 h-3.5 text-[#94a3b8] hover:text-[#501f92] cursor-help" />
                  <div className="absolute left-0 bottom-full mb-1.5 hidden group-hover:block z-30 w-72 p-2.5 bg-[#0f172a] text-white text-[11px] rounded-xl shadow-xl leading-relaxed pointer-events-none">
                    Colaboradores sugeridos por rol y menor carga registrada; editables antes de guardar. Cambiar la persona actualiza el rol cotizado.
                  </div>
                </div>
                <span className="rounded-full bg-[#f5f3ff] px-2 py-1 text-[11px] font-semibold text-[#501f92]">{isScopeMarkedReady ? (['quoted', 'proposal_sent'].includes(activeOpp.status) ? 'Cotizado' : 'Listo para cotizar') : 'En elaboración'}</span>
              </div>
              <div className="flex items-center gap-2">
                {isScopeReadOnly && !isScopeMarkedReady && (
                  <button
                    type="button"
                    onClick={() => onChangeScopeUi(activeQuote.id, { ...scopeState, saved: false })}
                    className="px-3.5 py-1.5 rounded-lg border border-[#cbd5e1] bg-white hover:bg-[#f8fafc] text-xs font-semibold text-[#475569] transition-colors cursor-pointer inline-flex items-center gap-1"
                  >
                    <Pencil className="w-3 h-3" />Editar alcance
                  </button>
                )}
                {/* Ya listo: solo queda el tag «Listo para cotizar» (informativo), sin botón */}
                {!isScopeMarkedReady && canEditOpp && <button
                  type="button"
                  onClick={handleRequestMarkScopeReady}
                  disabled={isScopeMarkedReady}
                  className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shadow-xs ${
                    isScopeMarkedReady
                      ? 'bg-[#059669] text-white ring-2 ring-[#a7f3d0] cursor-default'
                      // Solo es el botón principal cuando ya se puede marcar; antes va en contorno para no competir con «Guardar servicio»
                      : scopeCanBeMarkedReady
                        ? 'bg-[#501f92] hover:bg-[#3d1572] text-white cursor-pointer active:scale-95'
                        : 'bg-white border border-[#cbd5e1] hover:bg-[#f8fafc] text-[#501f92] shadow-none cursor-pointer'
                  }`}
                  title={
                    isScopeMarkedReady
                      ? 'El alcance ya fue marcado como listo para Comercial'
                      : 'Confirmar que todos los servicios están y avisar a Comercial para cotizar'
                  }
                >
                  <CheckCircle2 className={`w-3.5 h-3.5 ${isScopeMarkedReady ? 'text-[#d4ff4a]' : scopeCanBeMarkedReady ? 'text-white' : 'text-[#501f92]'}`} />
                  <span>{isScopeMarkedReady ? (['quoted', 'proposal_sent'].includes(activeOpp.status) ? 'Cotizado' : 'Listo para cotizar') : 'Marcar alcance listo'}</span>
                </button>}
                {isScopeMarkedReady && activeOpp?.status !== 'won' && canEditOpp && canRequestScopeChange && (
                  <button
                    type="button"
                    onClick={() => setIsScopeChangeOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-semibold border border-[#cbd5e1] bg-white text-[#501f92] hover:bg-[#faf5ff] hover:border-[#501f92] cursor-pointer"
                    title="El cliente pidió cambios: devuelve el alcance a los líderes con una nota"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    Pedir ajuste de alcance
                  </button>
                )}
              </div>
            </div>
            {isScopeChangeOpen && (
              <div className="mb-3 p-3 rounded-xl border border-[#fde68a] bg-[#fffbeb] space-y-2 text-xs">
                <label className="font-bold text-[#92400e] block">¿Qué cambió? A los responsables del alcance les llega el aviso en la campana y lo ven en Mi Día</label>
                <textarea
                  rows={2}
                  value={scopeChangeNote}
                  onChange={(e) => setScopeChangeNote(e.target.value)}
                  placeholder="Ej: el cliente quiere 3 bloques menos en la landing y sumar 2 mails"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#fde68a] bg-white text-xs"
                />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setIsScopeChangeOpen(false)} className="px-3 py-1 rounded-lg text-[#64748b] font-semibold cursor-pointer">Cancelar</button>
                  <button type="button" disabled={!scopeChangeNote.trim()} onClick={handleRequestScopeChange} className="px-3 py-1 rounded-lg bg-[#501f92] text-white font-bold disabled:opacity-50 cursor-pointer">Avisar a los líderes</button>
                </div>
              </div>
            )}
            {scopeChangedSinceReady && !activeOpp?.scopeChangeRequest && (
              <div className="mb-3 p-3 rounded-xl border border-[#fde68a] bg-[#fffbeb] text-xs text-[#92400e]">
                <strong>El alcance cambió después de marcarlo listo.</strong> Guarda los servicios y vuelve a «Marcar alcance listo»: Comercial recibe el aviso para ajustar la cotización.
              </div>
            )}
            {activeOpp?.scopeChangeRequest && !isScopeMarkedReady && (
              <div className="mb-3 p-3 rounded-xl border border-[#fde68a] bg-[#fffbeb] text-xs text-[#92400e]">
                <strong>🔁 Ajuste pedido por {activeOpp.scopeChangeRequest.requestedByName}:</strong> {activeOpp.scopeChangeRequest.note}
                <span className="block text-[10.5px] mt-0.5">Edita los servicios y vuelve a «Marcar alcance listo» para avisar a Comercial.</span>
              </div>
            )}
            {isScopeReadOnly ? (
              <div className="space-y-2 text-xs text-[#334155]" aria-label="Datos generales del alcance guardado">
                <p>Presentación / propuesta técnica general: {activeQuote.commercialProposalUrl ? <a className="underline text-[#501f92]" href={activeQuote.commercialProposalUrl} target="_blank" rel="noreferrer">Abrir presentación</a> : 'Sin presentación (opcional)'}</p>


              </div>
            ) : (<>
            {/* Insumos del Líder: 1. Propuesta/Presentación (PPT de Drive) + 2. Duración en Semanas */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 text-xs">
              {/* 1. Propuesta / Presentación (Google Drive / Slides) */}
              <div className="md:col-span-12 space-y-1">
                <label className="font-semibold text-[#475569] flex items-center justify-between">
                  <span>Presentación / Propuesta (Drive) <span className="font-normal text-[#94a3b8]">(opcional)</span></span>
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 flex items-center">
                    <input
                      type="url"
                      value={activeQuote.commercialProposalUrl || ''}
                      onChange={(e) => {
                        handleUpdateQuote({
                          ...activeQuote,
                          commercialProposalUrl: e.target.value
                        });
                      }}
                      placeholder="https://docs.google.com/presentation/d/... o enlace a Drive"
                      className={`w-full pl-3 pr-10 py-2 rounded-xl border text-xs ${scopeMissingLink ? 'border-[#dc2626] ring-1 ring-[#fecaca]' : 'border-[#cbd5e1]'} font-mono text-[#0f172a] placeholder:text-[#94a3b8] placeholder:font-sans focus:ring-1 focus:ring-[#501f92] focus:border-[#501f92] transition-colors`}
                      aria-invalid={scopeMissingLink}
                    />
                    {activeQuote.commercialProposalUrl && (
                      <a
                        href={activeQuote.commercialProposalUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="absolute right-2 p-1.5 text-[#501f92] hover:bg-[#501f92]/10 rounded-lg transition-colors cursor-pointer"
                        title="Abrir presentación en Google Drive"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveScope}
                    className="shrink-0 px-4 py-2 rounded-xl bg-white border border-[#cbd5e1] hover:bg-[#f8fafc] text-[#501f92] text-xs font-bold cursor-pointer"
                    title="Guarda el enlace y los servicios del alcance"
                  >
                    Guardar
                  </button>
                </div>
                <p className="text-[10.5px] text-[#94a3b8]">Súbela cuando el alcance la necesite (propuesta, solución técnica). Si solo son horas, puedes dejarla vacía.</p>
                {scopeAttempted && scopeState.services.length === 0 && <p role="alert" className="text-[11px] font-semibold text-[#dc2626]">Agrega al menos un servicio con tareas y horas.</p>}
              </div>

            </div>

            </>)}
          </div>

          {/* Scoper Operativo de Backlog (Frentes, Entregables y Actividades) */}
          <BacklogScoper
            quote={activeQuote}
            readOnly={isScopeReadOnly || !canEditOpp} // sin permiso de alcance: solo lectura (1 Dic 2026)
            scopeOwnerName={activeOpp.leadUserName}
            onRequestEdit={() => onChangeScopeUi(activeQuote.id, { ...scopeState, saved: false })}
            services={scopeState.services}
            onChangeServices={(services) => {
              onChangeScopeUi(activeQuote.id, { saved: false, services });
              const previousSuggested = getScopeWeeks(activeQuote, scopeState.services);
              const suggested = getScopeWeeks(activeQuote, services);
              if (suggested !== previousSuggested) handleUpdateQuote({ ...activeQuote, estimatedWeeks: suggested });
            }}
            opportunityTitle={activeOpp.title}
            prospectName={activeOpp.prospectAccountName}
            templates={templates}
            users={users}
            onUpdateQuote={(updated) => {
              const changedServices = scopeState.services.map((service) => {
                const before = activeQuote.deliverables.filter((item) => service.deliverableIds.includes(item.id));
                const after = updated.deliverables.filter((item) => service.deliverableIds.includes(item.id));
                return JSON.stringify(before) === JSON.stringify(after) ? service : { ...service, saved: false };
              });
              if (changedServices.some((service, index) => service !== scopeState.services[index])) onChangeScopeUi(activeQuote.id, { saved: false, services: changedServices });
              handleUpdateQuote(updated);
            }}
            onGoToCalculator={() => setActiveTab('cotizacion')}
            onMarkScopeReady={(totalHours) => {
              if (!scopeState.saved || !isScopeReadyForReview(activeQuote, scopeState.services)) return;
              const updatedOpp: NewBusinessOpportunity = {
                ...activeOpp,
                // Si ya se cotizó o Comercial avanzó, el negocio conserva su estado (no retrocede)
                status: ['quoted', 'proposal_sent', 'negotiation'].includes(activeOpp.status) ? activeOpp.status : 'internal_review',
                updatedAt: new Date().toISOString()
              };
              onUpdateOpportunity(updatedOpp);
              setConversionSuccessMessage(
                `✅ Alcance técnico completado (${totalHours}h). Notificación enviada a Comercial para cotizar en la calculadora.`,
                {
                  showProjectLink: false,
                  timeoutMs: 8000
                }
              );
            }}
            opportunityStatus={activeOpp.status}
            commercialOwner={activeOpp.commercialOwner}
          />

          {/* Costos externos y licencias (ronda 2): los agrega el líder en Alcance; Comercial los ve en Cotización. */}
          <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4 shadow-2xs">
            <ExternalResourcesEditor
              items={activeQuote.externalResources || []}
              editable={activeOpp.status !== 'won' && !activeOpp.convertedProjectId}
              currency={activeQuote.currency || 'COP'}
              services={currentScopeServices.map((sv) => ({ id: sv.id, name: sv.name }))}
              onChange={(items) => handleUpdateQuote({ ...activeQuote, externalResources: items })}
            />
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: COTIZACIÓN COMERCIAL & PRICING (Diligenciado por Comercial) */}
      {/* ========================================================================= */}
      {activeTab === 'cotizacion' && activeQuote && (
        <div className="space-y-6 animate-in fade-in duration-150">
          <div className="@container bg-white rounded-2xl border border-[#e2e8f0] p-6 sm:p-7 shadow-xs space-y-6">
            {/* Cabecera: título a la izquierda y «Editar» arriba a la derecha, sin bajar de línea (15 Dic).
                En paneles angostos el botón queda solo con el lápiz. */}
            <div className="flex items-start justify-between gap-3 pb-5 border-b border-[#f1f5f9]">
              <div className="min-w-0 flex-1">
                <div className="flex items-start @xl:items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#501f92]/10 text-[#501f92] flex items-center justify-center shrink-0">
                    <DollarSign className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold text-[#0f172a]">
                        Cotización Comercial
                      </h3>
                      {/* Pill de Tipo de Propuesta sin caja contenedora extra */}
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-tight inline-flex items-center gap-1 ${
                        derivedProposalType === 'mixed'
                          ? 'bg-[#7839ee]/10 text-[#6d28d9]'
                          : derivedProposalType === 'fee_monthly'
                          ? 'bg-[#059669]/10 text-[#047857]'
                          : 'bg-[#501f92]/10 text-[#501f92]'
                      }`}>
                        <Sliders className="w-3 h-3" />
                        <span>
                          {derivedProposalType === 'mixed'
                            ? 'Propuesta mixta'
                            : derivedProposalType === 'fee_monthly'
                            ? 'Fee mensual'
                            : 'Proyecto único'}
                        </span>
                      </span>
                      {/* Estado de HubSpot junto al título (§37.8). Si el paso es el de HubSpot, va en ese módulo. */}
                      {hubspotConnected && !hubspotSyncStepShowing && (() => {
                        const companyLinked = Boolean(activeOpp.hubspotCompanyId);
                        const hsCompany = getHubspotCompanyById(activeOpp.hubspotCompanyId);
                        return (
                <span className="flex items-center gap-1.5 flex-wrap text-[11.5px] text-[#78716c]">
                  <span className={`w-1.5 h-1.5 rounded-full ${hasAnyHubSpotDeals ? 'bg-[#10b981]' : 'bg-[#ea580c]'}`} />
                  <strong className="font-semibold text-[#0f172a]">HubSpot</strong>
                  <InfoTip label="Qué sincroniza HubSpot">Un negocio en HubSpot por cada servicio. La sincronización solo toca datos comerciales: etapa, valor, moneda, nombre, contacto y responsable comercial. Lo operativo de ECO (modalidad, semanas, entregables, horas, enlace de la calculadora y supuestos) nunca lo cambia HubSpot.</InfoTip>
                  <span>·</span>
                  {companyLinked ? (
                    <a
                      href={hubspotCompanyUrl(activeOpp.hubspotCompanyId as string)}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Abrir la empresa en HubSpot"
                      className="inline-flex items-center gap-0.5 hover:text-[#c2410c] hover:underline"
                    >
                      <span>{hsCompany?.name || activeOpp.prospectAccountName || activeOpp.hubspotCompanyId}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : <strong className="text-[#c2410c]">Sin vincular</strong>}
                  <span>·</span>
                  <span>{hasAnyHubSpotDeals
                    ? `${commercialStructureDraft.length - missingHubspotDeals} de ${commercialStructureDraft.length} negocio(s)`
                    : pendingHubspotDeal
                      ? <>1 negocio ya existe: <strong className="font-semibold text-[#9a3412]">{pendingHubspotDealShort}</strong></>
                      : 'Sin negocios'}</span>
                  {(() => {
                    const times = commercialStructureDraft.map((sv) => sv.hubspotLastSyncedAt).filter(Boolean) as string[];
                    const refreshed = hubspotRefreshedAtByOpp[activeOpp.id];
                    if (refreshed) times.push(refreshed);
                    const last = times.sort()[times.length - 1];
                    const label = last ? formatHubspotSyncTime(last) : '';
                    return hasAnyHubSpotDeals && label ? (
                      <>
                        <span>·</span>
                        <span title="Última sincronización con HubSpot">Sincronizado {label}</span>
                      </>
                    ) : null;
                  })()}
                  {hasAnyHubSpotDeals && (
                    <button
                      type="button"
                      onClick={() => {
                        // Solo trae las etapas de HubSpot y envía los valores de la cotización (§37.7)
                        const n = commercialStructureDraft.filter((sv) => sv.hubspotDealId).length;
                        setHubspotRefreshedAtByOpp((prev) => ({ ...prev, [activeOpp.id]: new Date().toISOString() }));
                        setConversionSuccessMessage(`Sincronizado con HubSpot: ${n} negocio(s) leído(s), 0 cambio(s) de etapa. Los valores de la cotización quedaron en HubSpot.`, { timeoutMs: 6000 });
                      }}
                      title="Trae las etapas de HubSpot y envía los valores de la cotización"
                      aria-label="Sincronizar con HubSpot"
                      className="inline-flex items-center gap-1 ml-1 font-bold text-[#c2410c] hover:underline cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      {/* Mismo nombre que en producción y que el módulo de HubSpot (16 Dic 2026) */}
                      <span>Sincronizar con HubSpot</span>
                    </button>
                  )}
                </span>
                        );
                      })()}
                      {!hubspotConnected && activeOpp.status === 'won' && (
                        <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-[#f1f5f9] text-[#475569] border border-[#e2e8f0]">
                          Ganado manualmente · conciliar con HubSpot
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Botón de edición */}
              <div className="flex items-center justify-end flex-wrap gap-2 shrink-0">
                {/* Precio oficial COP y versión: ahora en el total y en «Detalles internos» (§37.8) */}
                {canQuote && !isEditingQuoteFields && isQuoteDiligenciada && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuoteRevisionSig(savedQuotes[activeQuote.id] || null);
                      setIsEditingQuoteFields(true);
                      setIsQuoteSavedFeedback(false);
                      setConversionSuccessMessage(null);
                      onSetQuoteSaved(activeQuote.id);
                    }}
                    aria-label="Editar cotización"
                    title="Editar cotización"
                    className="inline-flex items-center gap-1.5 p-2 @xl:px-3 @xl:py-1.5 rounded-lg border border-[#e2e8f0] hover:border-[#501f92] bg-white text-xs font-semibold text-[#501f92] transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span className="hidden @xl:inline">Editar</span>
                  </button>
                )}
                {isEditingQuoteFields && quoteRevisionSig && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCancelQuoteEdit}
                      className="px-3 py-1.5 rounded-lg border border-[#e2e8f0] bg-white text-xs font-semibold text-[#64748b] hover:text-[#0f172a] cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveQuote}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#501f92] hover:bg-[#3d1572] text-white text-xs font-bold cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Guardar cambios</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Sin aviso «Solo lectura» (§37.8): quien no cotiza ve los campos inhabilitados */}

            {/* Siguiente paso (§37.8): una sola barra arriba dice qué toca y trae el único botón principal. */}
            {(() => {
              const companyLinked = Boolean(activeOpp.hubspotCompanyId);
              const needsCreate = !hasAnyHubSpotDeals || missingHubspotDeals > 0;
              const marginPending = activeQuote.marginApproval?.status === 'pending';
              const isWon = hasAnyWonServices || activeOpp.status === 'won';
              const total = hubspotConnected ? 4 : 3;
              type Step = { n: number; title: string; hint: string; tone?: 'wait' | 'done' | 'lost'; hubspot?: boolean; action?: { label: string; onClick: () => void; disabled?: boolean; title?: string; win?: boolean }; secondary?: { label: string; onClick: () => void } };
              let step: Step;
              if (activeOpp.convertedProjectId) {
                step = { n: total, tone: 'done', title: 'Ya está en operación', hint: 'El proyecto ya se creó. Lo que sigue se maneja en Proyectos.', action: onNavigateToView ? { label: 'Ver proyecto', onClick: () => onNavigateToView('proyectos', activeOpp.convertedProjectId) } : undefined };
              } else if (activeOpp.status === 'lost') {
                step = { n: total, tone: 'lost', title: 'No ganado', hint: LOST_REASON_LABEL[activeOpp.lossReason || ''] || activeOpp.lossReason || 'Todos los servicios quedaron en «Cierre perdido».' };
              } else if (isWon) {
                step = { n: total, title: '¡Ganado! Conviértelo en proyecto', hint: 'Crea el cliente y el proyecto de cada servicio ganado.', action: canQuote ? { label: 'Convertir a Cliente & Proyecto', onClick: () => setIsConvertModalOpen(true) } : undefined };
              } else if (isEditingQuoteFields || !isQuoteDiligenciada || quoteOutdated) {
                step = { n: 1, title: 'Por cotizar', hint: canQuote ? 'Valor, Sheet y margen; luego «Guardar cotización».' : `La llena Comercial${activeOpp.commercialOwner ? ` (${activeOpp.commercialOwner})` : ''}.` };
              } else if (marginPending) {
                const reasons = activeQuote.marginApproval?.reasons?.length ? activeQuote.marginApproval.reasons : ['margen'];
                const why = [
                  reasons.includes('margen') ? `margen de ${activeQuote.marginPercent} %` : '',
                  reasons.includes('comercial') ? (activeQuote.marginApproval?.note || 'pedida por Comercial') : ''
                ].filter(Boolean).join(' · ');
                step = {
                  n: 1, tone: 'wait', title: 'Esperando aprobación de Dirección',
                  hint: `Necesita aprobación (${why}). Ya le llegó el aviso. Hasta que la apruebe no se puede ganar.`,
                  action: canApproveMargin ? { label: 'Aprobar cotización', onClick: () => {
                    handleUpdateQuote({ ...activeQuote, marginApproval: { ...activeQuote.marginApproval!, status: 'approved', approvedAt: new Date().toISOString(), approvedBy: currentUser?.name } });
                    onMarginApprovalEvent?.({ kind: 'approved', opportunity: activeOpp, marginPercent: activeQuote.marginPercent ?? 0, reasons: reasons as ('margen' | 'comercial')[], note: activeQuote.marginApproval?.note, requestedBy: activeQuote.marginApproval?.requestedBy, approvedBy: currentUser?.name });
                  } } : undefined
                };
              } else if (hubspotConnected && needsCreate) {
                // Un solo módulo de HubSpot, como en producción (16 Dic 2026): «Sincronizar con HubSpot» crea los
                // negocios que faltan (uno por servicio) o usa el que ya existe (§37.15). El texto dice qué va a pasar.
                const newToCreate = missingHubspotDeals - (pendingHubspotDealServiceId ? 1 : 0);
                const plural = (n: number) => (n === 1 ? '1 negocio' : `${n} negocios`);
                const hint = !companyLinked
                  ? 'Primero vincula la empresa de HubSpot, aquí abajo.'
                  : pendingHubspotDealServiceId
                    ? newToCreate > 0
                      ? `El primer servicio usa «${pendingHubspotDealShort}», que ya existe en HubSpot. Para los demás se ${newToCreate === 1 ? 'crea' : 'crean'} ${plural(newToCreate)}.`
                      : `Se usa «${pendingHubspotDealShort}», que ya existe en HubSpot, y queda con el valor de la cotización. No se crea otro.`
                    : hasAnyHubSpotDeals
                      ? `${commercialStructureDraft.length - missingHubspotDeals} de ${commercialStructureDraft.length} negocios. Falta${missingHubspotDeals === 1 ? '' : 'n'} ${plural(missingHubspotDeals)}: al sincronizar se ${missingHubspotDeals === 1 ? 'crea' : 'crean'}.`
                      : `Sin negocios todavía. Al sincronizar se ${missingHubspotDeals === 1 ? 'crea' : 'crean'} ${plural(missingHubspotDeals)} en «${HUBSPOT_INITIAL_STAGE}», con el valor de la cotización.`;
                step = {
                  n: 2, hubspot: true, title: 'HubSpot · un negocio por servicio', hint,
                  action: canQuote ? { label: 'Sincronizar con HubSpot', onClick: () => setIsHubspotCreateDealsOpen(true), disabled: !companyLinked, title: companyLinked ? undefined : 'Vincula la empresa de HubSpot' } : undefined
                };
              } else if (hubspotConnected) {
                // «Ganado» / «No ganado» en la barra (§37.8, 15 Dic): la acción principal no depende del desplegable.
                // El desplegable de cada servicio queda para etapas intermedias (propuesta enviada, negociación…).
                step = canQuote ? {
                  n: 3, tone: 'wait', title: '¿El cliente respondió?',
                  hint: 'Si solo ganaron algunos servicios, usa «Ganado» y desmarca los demás.',
                  action: { label: 'Ganado 🏆', win: true, onClick: () => {
                    setSelectedWonServiceIds(commercialStructureDraft.filter((sv) => sv.hubspotDealStage !== 'Cierre perdido').map((sv) => sv.serviceId));
                    setUnselectedAction('lost');
                    setIsMarkWonModalOpen(true);
                  } },
                  secondary: { label: 'No ganado', onClick: () => setIsLostModalOpen(true) }
                } : { n: 3, tone: 'wait', title: 'Esperando respuesta del cliente', hint: `Lo marca Comercial${activeOpp.commercialOwner ? ` (${activeOpp.commercialOwner})` : ''} cuando el cliente responda.` };
              } else {
                step = {
                  n: 2, tone: 'wait', title: 'Cuando el cliente acepte, márcalo como ganado', hint: 'Sin HubSpot: eliges qué servicios se ganaron.',
                  action: canQuote ? { label: 'Marcar como ganado 🏆', onClick: () => {
                    setSelectedWonServiceIds(commercialStructureDraft.filter((sv) => sv.hubspotDealStage !== 'Cierre perdido').map((sv) => sv.serviceId));
                    setUnselectedAction('lost');
                    setIsMarkWonModalOpen(true);
                  } } : undefined
                };
              }
              const dot = step.tone === 'done' ? 'bg-[#10b981]' : step.tone === 'lost' ? 'bg-[#ef4444]' : step.tone === 'wait' ? 'bg-[#f59e0b]' : 'bg-[#94a3b8]';
              // Quien llena la cotización ya tiene los campos y «Guardar cotización» a la vista: no hace falta la barra (§37.8)
              if (step.title === 'Por cotizar' && canQuote) return null;
              if (step.hubspot) {
                const hsCompany = getHubspotCompanyById(activeOpp.hubspotCompanyId);
                return (
                  <section aria-label="HubSpot" className="rounded-2xl border border-[#fed7aa] bg-[#fff7ed]/70 px-4 py-3 flex items-center justify-between gap-x-4 gap-y-2.5 flex-wrap">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#ff5c35] mt-1.5 shrink-0" aria-hidden="true" />
                      <div className="min-w-0 space-y-0.5">
                        <p className="flex items-center gap-1.5 text-sm font-bold text-[#0f172a]">
                          <span>{step.title}</span>
                          <InfoTip label="Qué sincroniza HubSpot">Un negocio en HubSpot por cada servicio. La sincronización solo toca datos comerciales: etapa, valor, moneda, nombre, contacto y responsable comercial. Lo operativo de ECO (modalidad, semanas, entregables, horas, enlace de la calculadora y supuestos) nunca lo cambia HubSpot.</InfoTip>
                        </p>
                        <p className="text-xs text-[#78716c]">
                          <span>Empresa vinculada: </span>
                          {activeOpp.hubspotCompanyId ? (
                            <a href={hubspotCompanyUrl(activeOpp.hubspotCompanyId)} target="_blank" rel="noopener noreferrer" title="Abrir la empresa en HubSpot" className="inline-flex items-center gap-0.5 font-semibold text-[#c2410c] hover:underline">
                              <span>{hsCompany?.name || activeOpp.prospectAccountName || 'abrir en HubSpot'}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : <strong className="text-[#c2410c]">sin vincular</strong>}
                          {activeOpp.contactName ? <span> · contacto {activeOpp.contactName}</span> : null}
                        </p>
                        <p className="text-xs text-[#475569]">{step.hint}</p>
                      </div>
                    </div>
                    {step.action && (
                      <button
                        type="button"
                        onClick={step.action.onClick}
                        disabled={step.action.disabled}
                        title={step.action.title}
                        className="ml-auto inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold border border-[#fdba74] bg-white text-[#c2410c] hover:bg-[#fff7ed] hover:border-[#fb923c] shadow-xs disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer shrink-0"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{step.action.label}</span>
                      </button>
                    )}
                  </section>
                );
              }
              // Sin botón para esta persona: barra discreta. Con botón: se destaca (§37.8)
              return (
                <section
                  aria-label="Siguiente paso"
                  className={`rounded-xl border px-4 flex items-center justify-between gap-x-4 gap-y-2 flex-wrap ${step.action ? 'py-3 border-[#d8c8f5] bg-[#faf8ff]' : 'py-2.5 border-[#e2e8f0] bg-[#f8fafc]'}`}
                >
                  <p className="flex items-start gap-2 text-xs text-[#64748b] min-w-0">
                    {!step.action && <span className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${dot}`} />}
                    <span>
                      <strong className={step.action ? 'block text-sm font-bold text-[#0f172a]' : 'font-semibold text-[#334155]'}>{step.title}{step.action ? '' : '.'}</strong>{' '}
                      <span className={step.action ? 'text-[#475569]' : ''}>{step.hint}</span>
                    </span>
                  </p>
                  <div className="flex items-center gap-2 flex-wrap ml-auto">
                    {step.secondary && (
                      <button
                        type="button"
                        onClick={step.secondary.onClick}
                        className="px-4 py-2.5 rounded-xl text-xs font-bold border border-[#e2e8f0] bg-white text-[#475569] hover:border-[#dc2626] hover:text-[#dc2626] cursor-pointer shrink-0"
                      >
                        {step.secondary.label}
                      </button>
                    )}
                    {step.action && (
                      <button
                        type="button"
                        onClick={step.action.onClick}
                        disabled={step.action.disabled}
                        title={step.action.title}
                        className={`px-4 py-2.5 rounded-xl text-xs font-bold shadow-xs disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer shrink-0 ${
                          // «Ganado» en el verde lima de Uhura (#d4ff4a, design system), con letra morado oscuro (16 Dic, Pao)
                          step.action.win ? 'bg-[#d4ff4a] hover:bg-[#c5f03a] text-[#140b24] focus-visible:ring-2 focus-visible:ring-[#501f92]' : 'bg-[#501f92] hover:bg-[#3d1572] text-white'
                        }`}
                      >
                        {step.action.label}
                      </button>
                    )}
                  </div>
                </section>
              );
            })()}

            {/* HubSpot arriba, como en producción (4 Dic 2026): empresa vinculada, un negocio por servicio y un solo botón.
                «Crear negocios» siempre se ve; se habilita al guardar la cotización y vincular la empresa. */}
            {hubspotConnected && (() => {
              const company = getHubspotCompanyById(activeOpp.hubspotCompanyId);
              const companyLinked = Boolean(activeOpp.hubspotCompanyId);
              const matches = hubspotCompanyQuery.trim().length >= 2 ? searchHubspotCompanies(hubspotCompanyQuery).slice(0, 5) : [];
              return (
                <section aria-label="HubSpot" className="contents">
                  {/* La línea de HubSpot está en «Siguiente paso» (§37.8); aquí solo queda vincular la empresa */}
                  {!companyLinked && canQuote && (
                    <div className="rounded-xl border border-[#fed7aa] bg-white p-3 space-y-2">
                      <p className="text-xs text-[#475569]">Este negocio se creó a mano. Vincúlalo a su empresa en HubSpot para poder sincronizar.</p>
                      <input
                        aria-label="Buscar empresa en HubSpot"
                        value={hubspotCompanyQuery}
                        onChange={(event) => setHubspotCompanyQuery(event.target.value)}
                        placeholder="Escribe al menos 2 letras del nombre de la empresa…"
                        className="w-full p-2 rounded-lg border border-[#cbd5e1] text-xs"
                      />
                      {matches.length > 0 && (
                        <ul className="flex flex-wrap gap-1.5">
                          {matches.map((c) => (
                            <li key={c.id}>
                              <button
                                type="button"
                                onClick={() => { onUpdateOpportunity({ ...activeOpp, hubspotCompanyId: c.id }); setHubspotCompanyQuery(''); }}
                                className="px-2.5 py-1 rounded-lg border border-[#fdba74] bg-[#fff7ed] hover:bg-[#ffedd5] text-xs font-semibold text-[#9a3412] cursor-pointer"
                              >
                                Vincular a {c.name}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {hubspotCompanyQuery.trim().length >= 2 && matches.length === 0 && (
                        <p className="text-[11px] text-[#94a3b8]">No hay empresas con ese nombre en HubSpot. Pídele a Comercial que la cree allá primero.</p>
                      )}
                    </div>
                  )}

                </section>
              );
            })()}

            {/* Estructura comercial de la propuesta (apilado limpio y directo) */}
            <div className="space-y-3.5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h4 className="font-bold text-sm text-[#0f172a] flex items-center gap-2">
                    <span>Servicios</span>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#f1f5f9] text-[#64748b]">
                      {commercialStructureDraft.length} {commercialStructureDraft.length === 1 ? 'servicio' : 'servicios'}
                    </span>
                  </h4>
                  {!(isEditingQuoteFields || !isQuoteDiligenciada) && (
                    <p className="text-xs text-[#64748b]">{hubspotConnected ? 'Valor y etapa de cada servicio. La etapa se cambia aquí.' : 'Valor de cada servicio.'}</p>
                  )}
                </div>
              </div>

              {/* El alcance cambió después de cotizar: qué cambió y qué hacer */}
              {activeOpp?.status !== 'won' && (activeOpp?.scopeUpdateNotice || quoteOutdated) && (
                <div className="mb-3 p-3 rounded-xl border border-[#fde68a] bg-[#fffbeb] text-xs text-[#92400e]">
                  <strong>🔁 {activeOpp?.scopeUpdateNotice ? `${activeOpp.scopeUpdateNotice.byName} actualizó el alcance` : 'El alcance cambió'}</strong>
                  {(() => {
                    const n = activeOpp?.scopeUpdateNotice;
                    const added = n?.added?.length ? n.added : quoteAddedServices;
                    const parts = [
                      added.length ? `+ ${added.join(', ')}` : '',
                      n?.removed?.length ? `− ${n.removed.join(', ')}` : '',
                      n?.hoursBefore != null && n?.hoursAfter != null && Math.round(n.hoursBefore) !== Math.round(n.hoursAfter) ? `${Math.round(n.hoursBefore)}h → ${Math.round(n.hoursAfter)}h` : ''
                    ].filter(Boolean);
                    return parts.length ? <span>: {parts.join(' · ')}.</span> : '.';
                  })()}
                  <span className="block mt-0.5">Completa los valores y guarda la cotización de nuevo{hasAnyHubSpotDeals ? ' (los valores se envían a HubSpot)' : ''}.</span>
                </div>
              )}

              {/* Lista de servicios */}
              {commercialStructureDraft.length === 0 ? (
                <div className="p-4 rounded-xl bg-[#fffbeb] border border-[#fef3c7] text-xs text-[#b45309] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-[#d97706]" />
                  <span>No hay servicios definidos en el alcance. Configúralos en la pestaña "Alcance" primero.</span>
                </div>
              ) : (
                <fieldset disabled={!canQuote} aria-label="Servicios de la cotización" className="@container space-y-3 min-w-0 border-0 p-0 m-0">
                  {commercialStructureDraft.map((item, idx) => {
                    const isFixed = item.modality === 'fixed_project';
                    const isFee = item.modality === 'fee_monthly';

                    // La etapa se cambia solo en la tarjeta de HubSpot (§37.7); aquí solo se ve
                    const renderTwoWayStage = () => renderStageControl(item, false);

                    const isClosedLost = item.hubspotDealStage === 'Cierre perdido';

                    if (!isEditingQuoteFields && isQuoteDiligenciada) {
                      /* Modo lectura limpio: fila horizontal despejada */
                      return (
                        <div
                          key={item.serviceId || idx}
                          className={`p-4 rounded-xl border transition-all flex flex-col @2xl:flex-row @2xl:items-center justify-between gap-3 text-xs ${
                            isClosedLost
                              ? 'border-dashed border-[#cbd5e1] bg-[#f8fafc]/90 opacity-70 hover:opacity-100'
                              : 'border-[#e2e8f0] bg-white hover:border-[#cbd5e1]'
                          }`}
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`font-bold text-sm ${isClosedLost ? 'text-[#64748b] line-through' : 'text-[#0f172a]'}`}>
                                {item.serviceName}
                              </span>
                              {isClosedLost && (
                                <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-[#fee2e2] text-[#b91c1c] border border-[#fecaca]">
                                  Cierre perdido / Descartado
                                </span>
                              )}
                              {/* Modalidad solo si la propuesta mezcla proyecto y fee; semanas y código de HubSpot salen del renglón (§37.8) */}
                              {derivedProposalType === 'mixed' && (
                                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-lg ${isFixed ? 'bg-[#501f92]/10 text-[#501f92]' : 'bg-[#059669]/10 text-[#047857]'}`}>
                                  {isFixed ? 'Proyecto único' : 'Fee mensual'}
                                </span>
                              )}
                              {/* Como en producción: el valor junto al nombre y la etapa a la derecha */}
                              {isFixed && (
                                <span className={`text-sm font-bold whitespace-nowrap ${isClosedLost ? 'line-through text-[#94a3b8]' : 'text-[#0f172a]'}`}>
                                  {formatCurrency(item.totalValue || 0, quoteCurrencyDraft)}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-start @2xl:items-center gap-x-5 gap-y-2 flex-wrap">
                            {!isFixed && (
                              <div className="flex items-start gap-x-4 gap-y-2 flex-wrap text-left @2xl:text-right">
                                <div>
                                  <span className="text-[10px] uppercase font-bold text-[#94a3b8] block">Valor mensual</span>
                                  <span className={`text-sm font-black whitespace-nowrap ${isClosedLost ? 'line-through text-[#94a3b8]' : 'text-[#059669]'}`}>
                                    {formatCurrency(item.monthlyValue || 0, quoteCurrencyDraft)} / mes
                                  </span>
                                </div>
                                <div className="@md:border-l border-[#f1f5f9] @md:pl-4">
                                  <span className="text-[10px] uppercase font-bold text-[#94a3b8] block">Vigencia</span>
                                  <span className={`text-xs font-bold ${isClosedLost ? 'text-[#94a3b8]' : 'text-[#0f172a]'}`}>
                                    {item.monthsDuration || 0} meses
                                  </span>
                                </div>
                                <div className="@md:border-l border-[#f1f5f9] @md:pl-4">
                                  <span className="text-[10px] uppercase font-bold text-[#94a3b8] block">Total estimado</span>
                                  <span className={`text-xs font-extrabold whitespace-nowrap ${isClosedLost ? 'line-through text-[#94a3b8]' : 'text-[#501f92]'}`}>
                                    {formatCurrency((item.monthlyValue || 0) * (item.monthsDuration || 0), quoteCurrencyDraft)}
                                  </span>
                                  {isClosedLost && (
                                    <span className="text-[10px] text-[#dc2626] font-semibold block">Excluido del total</span>
                                  )}
                                </div>
                              </div>
                            )}
                            {item.billingCurrency && item.billingCurrency !== 'COP' && (
                              <div className="text-left @2xl:text-right" title="Informativo: la rentabilidad se mide en COP. La tasa quedó fija al cotizar.">
                                <span className="text-[10px] uppercase font-bold text-[#94a3b8] block">Se factura en {item.billingCurrency}</span>
                                <span className="text-xs font-bold text-[#0f172a]">
                                  {item.billingCurrency} {(item.billingValue || 0).toLocaleString('es-CO', { maximumFractionDigits: 2 })}{isFixed ? '' : ' / mes'}
                                </span>
                                <span className="text-[10px] text-[#64748b] block">Tasa {(item.quoteExchangeRate || 0).toLocaleString('es-CO')} COP</span>
                              </div>
                            )}
                            {hubspotConnected && (
                              <div className="flex flex-col items-start @2xl:items-end gap-1 min-w-0 max-w-full">
                                {renderStageControl(item, true)}
                                {item.hubspotDealId && (
                                  <a
                                    href={hubspotDealRecordUrl(item.hubspotDealId)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={`Abrir el negocio ${item.hubspotDealId} en HubSpot`}
                                    aria-label={`Abrir en HubSpot el negocio de ${item.serviceName}`}
                                    className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#c2410c] hover:underline"
                                  >
                                    <span>Ver en HubSpot</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    }

                    /* Modo edición limpio */
                    return (
                      <div
                        key={item.serviceId || idx}
                        className={`p-4 rounded-xl border transition-all space-y-3.5 text-xs ${
                          isClosedLost
                            ? 'border-dashed border-[#cbd5e1] bg-[#f8fafc]/90 opacity-75 hover:opacity-100'
                            : 'border-[#e2e8f0] bg-white hover:border-[#cbd5e1]'
                        }`}
                      >
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`font-bold text-sm ${isClosedLost ? 'text-[#64748b]' : 'text-[#0f172a]'}`}>
                              {item.serviceName}
                            </span>
                            {isClosedLost && (
                              <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-[#fee2e2] text-[#b91c1c] border border-[#fecaca]">
                                Cierre perdido
                              </span>
                            )}
                            <span className="text-[11px] px-2 py-0.5 rounded-lg bg-[#f8fafc] text-[#64748b] border border-[#f1f5f9]">
                              {item.weeksRef || 0} {item.weeksRef === 1 ? 'semana' : 'semanas'} en alcance
                            </span>
                            {item.hubspotDealId && (
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#fff7ed] text-[#c2410c] border border-[#fed7aa] font-semibold">
                                Deal: {item.hubspotDealId}
                              </span>
                            )}
                            {renderTwoWayStage()}
                          </div>

                        </div>

                        {/* Modalidad primero (como producción): radios; los valores aparecen al elegir */}
                        <div role="radiogroup" aria-label={`Modalidad comercial de ${item.serviceName}`} className="flex items-center gap-5 text-xs text-[#334155]">
                          {([['fixed_project', 'Proyecto único'], ['fee_monthly', 'Fee mensual']] as const).map(([value, label]) => (
                            <label key={value} className="inline-flex items-center gap-2 cursor-pointer">
                              <input
                                type="radio"
                                name={`modality-${item.serviceId}`}
                                checked={item.modality === value}
                                onChange={() =>
                                  setCommercialStructureDraft((prev) =>
                                    prev.map((s) =>
                                      s.serviceId === item.serviceId
                                        ? { ...s, modality: value, monthsDuration: value === 'fee_monthly' ? s.monthsDuration || 6 : s.monthsDuration }
                                        : s
                                    )
                                  )
                                }
                                className="w-4 h-4 accent-[#501f92] cursor-pointer"
                              />
                              <span className="font-medium">{label}</span>
                            </label>
                          ))}
                        </div>
                        {hasAttemptedSaveQuote && !item.modality && (
                          <p role="alert" className="text-[11px] font-semibold text-[#dc2626]">Elige si es proyecto único o fee mensual.</p>
                        )}

                        {/* Valores a la izquierda y moneda de facturación a la derecha; en tablet y celular, uno debajo del otro */}
                        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,34rem)_10rem] gap-3 items-end">
                        <div className="min-w-0">
                        {isFixed ? (
                          <div className="space-y-1">
                            <label className="font-semibold text-[#475569] block text-xs">
                              Valor total del servicio (COP, sin IVA): <span className="text-red-500">*</span>
                            </label>
                            <MoneyInput
                              placeholder="0"
                              value={item.totalValue ?? undefined}
                              onValueChange={(val) =>
                                setCommercialStructureDraft((prev) =>
                                  prev.map((s) => (s.serviceId === item.serviceId ? { ...s, totalValue: val } : s))
                                )
                              }
                              data-quote-field
                                aria-invalid={hasAttemptedSaveQuote && !(item.totalValue && item.totalValue > 0)}
                                className={`w-full p-2.5 rounded-xl border font-bold text-sm text-[#0f172a] focus:ring-2 focus:ring-[#501f92] focus:border-[#501f92] bg-white transition-all ${hasAttemptedSaveQuote && !(item.totalValue && item.totalValue > 0) ? 'border-[#dc2626] ring-1 ring-[#fecaca]' : 'border-[#cbd5e1]'}`}
                            />
                          </div>
                        ) : isFee ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                            <div className="space-y-1">
                              <label className="font-semibold text-[#475569] block text-xs">
                                Valor mensual (COP, sin IVA): <span className="text-red-500">*</span>
                              </label>
                              <MoneyInput
                                placeholder="0"
                                value={item.monthlyValue ?? undefined}
                                onValueChange={(val) =>
                                  setCommercialStructureDraft((prev) =>
                                    prev.map((s) => (s.serviceId === item.serviceId ? { ...s, monthlyValue: val } : s))
                                  )
                                }
                                data-quote-field
                                aria-invalid={hasAttemptedSaveQuote && !(item.monthlyValue && item.monthlyValue > 0)}
                                className={`w-full p-2.5 rounded-xl border font-bold text-sm text-[#059669] focus:ring-2 focus:ring-[#059669] focus:border-[#059669] bg-white transition-all ${hasAttemptedSaveQuote && !(item.monthlyValue && item.monthlyValue > 0) ? 'border-[#dc2626] ring-1 ring-[#fecaca]' : 'border-[#cbd5e1]'}`}
                              />
                            </div>

                            <div className="space-y-1">
                              <label className="font-semibold text-[#475569] block text-xs">
                                Vigencia en meses: <span className="text-red-500">*</span>
                              </label>
                              <input
                                type="number"
                                min="1"
                                max="60"
                                placeholder="6"
                                value={item.monthsDuration !== undefined ? item.monthsDuration : ''}
                                onChange={(e) => {
                                  const val = e.target.value === '' ? undefined : Number(e.target.value);
                                  setCommercialStructureDraft((prev) =>
                                    prev.map((s) => (s.serviceId === item.serviceId ? { ...s, monthsDuration: val } : s))
                                  );
                                }}
                                data-quote-field
                                aria-invalid={hasAttemptedSaveQuote && !(item.monthsDuration && item.monthsDuration > 0)}
                                className={`w-full p-2.5 rounded-xl border font-bold text-sm text-[#0f172a] focus:ring-2 focus:ring-[#501f92] focus:border-[#501f92] bg-white transition-all ${hasAttemptedSaveQuote && !(item.monthsDuration && item.monthsDuration > 0) ? 'border-[#dc2626] ring-1 ring-[#fecaca]' : 'border-[#cbd5e1]'}`}
                              />
                            </div>
                          </div>
                        ) : null}
                        </div>
                        {item.modality && (
                          <BillingCurrencyFields
                            item={item}
                            copValue={isFixed ? item.totalValue || 0 : item.monthlyValue || 0}
                            unitLabel={isFixed ? 'total' : 'mensual'}
                            showErrors={hasAttemptedSaveQuote}
                            onChange={(patch) =>
                              setCommercialStructureDraft((prev) =>
                                prev.map((s, sIdx) => {
                                  if (s.serviceId === item.serviceId) return { ...s, ...patch };
                                  // La moneda y la tasa del primer servicio se precargan en los demás mientras no tengan
                                  // una propia (sin moneda, o con la misma moneda y la tasa que traía el primero)
                                  const isFirst = prev[0]?.serviceId === item.serviceId;
                                  if (!isFirst || sIdx === 0) return s;
                                  const nextCurrency = patch.billingCurrency ?? item.billingCurrency;
                                  if (!nextCurrency || nextCurrency === 'COP') return s;
                                  const followsFirst = !s.billingCurrency || (s.billingCurrency === item.billingCurrency && (s.quoteExchangeRate ?? undefined) === (item.quoteExchangeRate ?? undefined));
                                  if (!followsFirst) return s;
                                  const rate = 'quoteExchangeRate' in patch ? patch.quoteExchangeRate : item.quoteExchangeRate;
                                  const cop = s.modality === 'fee_monthly' ? s.monthlyValue || 0 : s.totalValue || 0;
                                  return { ...s, billingCurrency: nextCurrency, quoteExchangeRate: rate, billingValue: billingValueFromRate(cop, rate) };
                                })
                              )
                            }
                          />
                        )}
                        </div>
                      </div>
                    );
                  })}
                </fieldset>
              )}
            </div>

            {/* Total en una línea si no hay fee (§37.8); con fee, las tres cifras */}
            {commercialTotals.totalMonthlyFee === 0 ? (
              <div className="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] px-4 py-3 flex items-center justify-between flex-wrap gap-2">
                <span className="text-xs font-bold text-[#475569]">Total de la cotización</span>
                <span className="flex items-baseline gap-2">
                  <span className="text-xl font-black text-[#0f172a]">{formatCurrency(commercialTotals.totalOneOff, quoteCurrencyDraft)}</span>
                  <span className="text-[11px] text-[#64748b]" title="El precio oficial es en COP: con él se mide la rentabilidad. Si un servicio se factura en MXN o USD, se indica en el servicio con su tasa.">COP, sin IVA</span>
                </span>
                {commercialTotals.lostCount > 0 && (
                  <span className="w-full text-[11px] font-semibold text-[#b91c1c]">
                    {commercialTotals.lostCount} {commercialTotals.lostCount === 1 ? 'servicio perdido' : 'servicios perdidos'}: {formatCurrency(commercialTotals.lostTotalValue, quoteCurrencyDraft)} fuera del total.
                  </span>
                )}
              </div>
            ) : (
            /* Se adapta al ancho real del panel, no al de la pantalla (tablet y celular, 15 Dic) */
            <div className="@container rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-4 sm:p-5">
              <div className="grid grid-cols-1 @xl:grid-cols-3 divide-y @xl:divide-y-0 @xl:divide-x divide-[#e2e8f0] @xl:gap-6">
                {/* 1. Total proyectos únicos */}
                <div className="pb-4 @xl:pb-0 @xl:pr-4 space-y-1 min-w-0">
                  <span className="text-[10.5px] uppercase font-bold text-[#64748b] tracking-wider block">
                    Total proyectos únicos
                  </span>
                  <div className="text-lg @3xl:text-xl font-black text-[#0f172a] whitespace-nowrap">
                    {formatCurrency(commercialTotals.totalOneOff, quoteCurrencyDraft)}
                  </div>
                  <p className="text-[11px] text-[#64748b]">Suma de servicios de ejecución puntual</p>
                </div>

                {/* 2. Fee mensual total */}
                <div className="py-4 @xl:py-0 @xl:px-4 @3xl:px-6 space-y-1 min-w-0">
                  <span className="text-[10.5px] uppercase font-bold text-[#047857] tracking-wider block">
                    Fee mensual total
                  </span>
                  <div className="flex items-baseline gap-x-1 flex-wrap">
                    <span className="text-lg @3xl:text-xl font-black text-[#059669] whitespace-nowrap">
                      {formatCurrency(commercialTotals.totalMonthlyFee, quoteCurrencyDraft)}
                    </span>
                    <span className="text-xs font-bold text-[#059669]">/ mes</span>
                  </div>
                  <p className="text-[11px] text-[#64748b]">Facturación recurrente mensual</p>
                </div>

                {/* 3. Valor estimado del contrato */}
                <div className="pt-4 @xl:pt-0 @xl:pl-4 @3xl:pl-6 space-y-1 min-w-0">
                  <span className="text-[10.5px] uppercase font-bold text-[#501f92] tracking-wider block">
                    Valor estimado del contrato
                  </span>
                  <div className="text-lg @3xl:text-xl font-black text-[#501f92] whitespace-nowrap">
                    {formatCurrency(commercialTotals.estimatedContractValue, quoteCurrencyDraft)}
                  </div>
                  <p className="text-[11px] text-[#64748b]">Proyectos únicos + (Fee × vigencia)</p>
                </div>
              </div>

              {commercialTotals.lostCount > 0 && (
                <div className="mt-4 pt-3 border-t border-[#e2e8f0] flex items-center justify-between flex-wrap gap-2 text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-[#b91c1c]">
                    <XCircle className="w-4 h-4 text-[#ef4444]" />
                    <span>
                      {commercialTotals.lostCount} {commercialTotals.lostCount === 1 ? 'servicio en Cierre perdido' : 'servicios en Cierre perdido'}
                    </span>
                  </span>
                  <span className="font-semibold text-[#64748b]">
                    {formatCurrency(commercialTotals.lostTotalValue, quoteCurrencyDraft)} excluidos de la suma del contrato ganado
                  </span>
                </div>
              )}
            </div>
            )}

            {/* Detalles internos (§37.8): Sheet, margen y notas se llenan antes de guardar (abiertos al editar); después quedan plegados. */}
            <details
              key={isEditingQuoteFields || !isQuoteDiligenciada ? 'abierto' : 'plegado'}
              open={isEditingQuoteFields || !isQuoteDiligenciada}
              className="group rounded-xl border border-[#e2e8f0] bg-white"
            >
              <summary className="list-none cursor-pointer px-4 py-3 flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#334155]">Detalles internos</span>
                <span className="ml-auto flex items-center gap-3">
                  {isQuoteDiligenciada && !isEditingQuoteFields && isValidFinanceSheetUrl(quoteSheetUrlDraft) && (
                    <a
                      href={quoteSheetUrlDraft}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 font-semibold text-[#501f92] hover:underline"
                    >
                      <Calculator className="w-3.5 h-3.5" />
                      <span>Abrir planilla</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                <span className="text-[#501f92] font-semibold group-open:hidden">Ver</span>
                <span className="text-[#501f92] font-semibold hidden group-open:inline">Ocultar</span>
                </span>
              </summary>
            <fieldset disabled={!canQuote} className="space-y-4 px-4 pb-4 min-w-0 border-0 m-0">
              {/* Sheet y margen en la misma fila (4 Dic 2026); en celular, uno debajo del otro */}
              <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_13rem] gap-4 items-start">
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <label className="font-bold text-[#334155] text-xs flex items-center gap-1.5">
                    <Calculator className="w-3.5 h-3.5 text-[#501f92]" />
                    <span>Sheet oficial de Finanzas:</span>
                    <span className="text-red-500">*</span>
                  </label>
                  {quoteSheetUrlDraft.trim().length > 5 && (
                    <a
                      href={quoteSheetUrlDraft}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#501f92] hover:underline"
                    >
                      <span>Abrir planilla en Google Sheets</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                {isEditingQuoteFields ? (
                  <div className="space-y-1">
                    <input
                      type="url"
                      data-quote-field
                      aria-invalid={hasAttemptedSaveQuote && (!quoteSheetUrlDraft.trim() || !isValidFinanceSheetUrl(quoteSheetUrlDraft))}
                      value={quoteSheetUrlDraft}
                      onChange={(e) => {
                        setQuoteSheetUrlDraft(e.target.value);
                      }}
                      placeholder="https://docs.google.com/spreadsheets/d/..."
                      className={`w-full p-2.5 rounded-xl text-xs font-mono text-[#0f172a] placeholder:font-sans placeholder:font-normal focus:ring-2 bg-white transition-all ${
                        hasAttemptedSaveQuote && (!quoteSheetUrlDraft.trim() || !isValidFinanceSheetUrl(quoteSheetUrlDraft))
                          ? 'border-2 border-red-500 ring-2 ring-red-400/50 bg-red-50/20 placeholder:text-red-400'
                          : 'border border-[#cbd5e1] placeholder:text-[#94a3b8] focus:ring-[#501f92] focus:border-[#501f92]'
                      }`}
                    />
                    {hasAttemptedSaveQuote && (!quoteSheetUrlDraft.trim() || !isValidFinanceSheetUrl(quoteSheetUrlDraft)) && (
                      <p className="text-[11px] text-red-600 font-bold flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                        <span>Falta ingresar el enlace obligatorio de la calculadora oficial (Google Sheet).</span>
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="p-2.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-xs font-mono text-[#0f172a] truncate">
                    {quoteSheetUrlDraft || <span className="text-[#94a3b8] italic">Sin enlace registrado</span>}
                  </div>
                )}
              </div>

              {/* Margen de la calculadora: por debajo del 25 % pide aprobación de Dirección */}
              <div className="space-y-1.5">
                <label htmlFor="nb-margen" className="font-bold text-[#334155] block text-xs">
                  Margen operativo (%) <span className="text-red-500">*</span>
                  <InfoTip label="Margen operativo">El margen operativo que da la calculadora oficial para esta cotización. El margen esperado del proyecto se evalúa después en Dirección y Finanzas. Si queda por debajo del 25 %, a Dirección le llega un aviso y debe aprobarlo antes de marcar el negocio como ganado.</InfoTip>
                </label>
                {isEditingQuoteFields ? (
                  <>
                    <input id="nb-margen" data-quote-field aria-invalid={hasAttemptedSaveQuote && quoteMarginMissing} type="number" step="0.1" value={quoteMarginDraft} onChange={(e) => setQuoteMarginDraft(e.target.value)} placeholder="Ej.: 32" className={`w-full p-2.5 rounded-xl text-xs font-mono text-[#0f172a] focus:ring-2 focus:ring-[#501f92] bg-white ${hasAttemptedSaveQuote && quoteMarginMissing ? 'border-2 border-red-500 ring-2 ring-red-400/50' : 'border border-[#cbd5e1]'}`} />
                    {hasAttemptedSaveQuote && quoteMarginMissing && (
                      <p className="text-[11px] text-red-600 font-bold flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                        <span>Falta el margen de la calculadora.</span>
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-xs font-mono text-[#0f172a]">{activeQuote?.marginPercent !== undefined ? `${activeQuote.marginPercent} %` : '—'}</p>
                )}
              </div>
              </div>

              {/* «Requiere aprobación de Dirección» por otras razones (5 Dic 2026) */}
              {isEditingQuoteFields ? (
                <div className="p-3 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] space-y-2">
                  <label className="flex items-center gap-2 text-xs font-bold text-[#334155] cursor-pointer w-fit">
                    <input type="checkbox" checked={approvalRequestedDraft} onChange={(e) => setApprovalRequestedDraft(e.target.checked)} className="w-4 h-4 accent-[#501f92] cursor-pointer" />
                    Requiere aprobación de Dirección
                    <InfoTip label="Requiere aprobación">Márcalo si esta propuesta debe aprobarla Dirección por algo distinto al margen (cliente estratégico, descuento, condiciones especiales…). Al guardar la cotización le llega el aviso a Dirección. Con margen por debajo del 25 % la aprobación se pide sola.</InfoTip>
                  </label>
                  {approvalRequestedDraft && (
                    <input
                      type="text"
                      aria-label="Motivo de la aprobación"
                      data-quote-field
                      aria-invalid={hasAttemptedSaveQuote && !approvalNoteDraft.trim()}
                      value={approvalNoteDraft}
                      onChange={(e) => setApprovalNoteDraft(e.target.value)}
                      placeholder="Motivo (obligatorio). Ej.: descuento del 15 % por volumen"
                      className={`w-full p-2.5 rounded-xl text-xs text-[#0f172a] bg-white focus:ring-2 focus:ring-[#501f92] ${hasAttemptedSaveQuote && !approvalNoteDraft.trim() ? 'border-2 border-red-500' : 'border border-[#cbd5e1]'}`}
                    />
                  )}
                </div>
              ) : activeQuote?.marginApproval?.reasons?.includes('comercial') && activeQuote.marginApproval.note ? (
                <p className="text-[11px] text-[#475569]"><strong>Requiere aprobación de Dirección:</strong> {activeQuote.marginApproval.note}</p>
              ) : null}

              {activeQuote?.marginApproval?.status === 'approved' && (
                <p className="text-[11px] text-[#047857] font-semibold">Cotización aprobada por {activeQuote.marginApproval.approvedBy || 'Dirección'} (margen operativo {activeQuote.marginPercent} %).</p>
              )}

              {/* Notas comerciales */}
              <div className="space-y-1.5">
                <label className="font-bold text-[#334155] block text-xs">
                  Notas y supuestos comerciales:
                </label>
                {isEditingQuoteFields ? (
                  <textarea
                    rows={2}
                    value={quoteNotesDraft}
                    onChange={(e) => setQuoteNotesDraft(e.target.value)}
                    placeholder="Ej: Términos de pago, vigencia de oferta 15 días, entregables sujetos a insumos."
                    className="w-full p-2.5 rounded-xl border border-[#cbd5e1] text-xs text-[#0f172a] placeholder:text-[#94a3b8] placeholder:font-normal focus:ring-2 focus:ring-[#501f92] focus:border-[#501f92] bg-white transition-all"
                  />
                ) : (
                  <p className="text-xs text-[#475569] italic bg-[#f8fafc] p-2.5 rounded-xl border border-[#e2e8f0]">
                    {quoteNotesDraft || 'Sin condiciones adicionales registradas.'}
                  </p>
                )}
              </div>

              {/* Recursos externos / subcontratados (no son roles de Uhura ni consumen capacidad) */}
              <ExternalResourcesEditor
                items={activeQuote.externalResources || []}
                editable={false}
                summaryForQuote
                currency={activeQuote.currency || 'COP'}
                services={currentScopeServices.map((sv) => ({ id: sv.id, name: sv.name }))}
                onChange={(items) => handleUpdateQuote({ ...activeQuote, externalResources: items })}
              />
            </fieldset>
            </details>

            {/* Footer con CTA Guardar cambios a la derecha como primer botón */}
            <div className="pt-3 border-t border-[#f1f5f9] flex items-center justify-between flex-wrap gap-2">
              <div className="text-xs text-[#64748b]">
                {isQuoteSavedFeedback && (
                  <span className="text-[#059669] font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-4 h-4 text-[#10b981]" />
                    <span>Cotización guardada. El siguiente paso está arriba.</span>
                  </span>
                )}
                {!isQuoteSavedFeedback && hasAttemptedSaveQuote && quoteSaveErrors.length > 0 && canQuote && (isEditingQuoteFields || quoteOutdated) && (
                  <div role="alert" className="text-red-600 flex items-start gap-1.5">
                    <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-px" />
                    <div>
                      <strong className="font-bold">No se guardó. {quoteSaveErrors.length === 1 ? quoteSaveErrors[0] : `Faltan ${quoteSaveErrors.length} datos (en rojo):`}</strong>
                      {quoteSaveErrors.length > 1 && (
                        <ul className="mt-0.5 list-disc pl-4 space-y-0.5">
                          {quoteSaveErrors.map((err) => <li key={err}>{err}</li>)}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap ml-auto">
                {/* Se guarda en edición o cuando la cotización quedó desactualizada frente al alcance. */}
                {canQuote && (isEditingQuoteFields || quoteOutdated) && (
                  <button
                    type="button"
                    onClick={() => {
                      handleSaveQuote();
                    }}
                    className={`px-5 py-2.5 rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center gap-1.5 active:scale-95 ${
                      isQuoteSavedFeedback
                        ? 'bg-[#059669] text-white ring-2 ring-[#a7f3d0]'
                        : 'bg-[#501f92] hover:bg-[#3d1572] active:bg-[#2e0e57] text-white'
                    }`}
                    title="Guardar los valores económicos y condiciones de esta cotización (obligatorio)"
                  >
                    {isQuoteSavedFeedback ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#d4ff4a]" />
                        <span>¡Cotización guardada!</span>
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <span>{quoteRevisionSig || quoteOutdated ? 'Guardar cambios' : 'Guardar cotización'}</span>
                        <span className="text-[#d4ff4a] font-black text-sm leading-none" title="Obligatorio">*</span>
                      </span>
                    )}
                  </button>
                )}

                {/* Ganar, convertir y ver proyecto: en «Siguiente paso», arriba (§37.8) */}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* Modal de Creación de Nuevo negocio */}
      <NewOpportunityModal
        isOpen={isNewOppModalOpen}
        initialMode={oppModalMode}
        existingClients={clients}
        templates={templates}
        users={users}
        currentUser={currentUser}
        opportunities={opportunities}
        onOpenOpportunity={(id) => setSelectedOppId(id)}
        onClose={() => setIsNewOppModalOpen(false)}
        onSaveOpportunity={handleCreatedOpportunity}
      />

      {/* Modal de Confirmación: Registrar como Perdida */}
      {lossModalOpen && activeOpp && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-[#e2e8f0] p-6 space-y-4">
            <div className="space-y-1">
              <h3 className="text-base font-extrabold text-[#dc2626]">
                Marcar negocio como perdido
              </h3>
              <p className="text-xs text-[#64748b]">
                Registra el motivo para estadísticas de cierre comercial en ECO.
              </p>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[#475569] block">Motivo de pérdida:</label>
              <input
                type="text"
                value={lossReasonInput}
                onChange={(e) => setLossReasonInput(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-[#cbd5e1] text-xs text-[#0f172a] placeholder:text-[#7C8AA0] placeholder:font-normal focus:ring-2 focus:ring-[#dc2626]"
                placeholder="Ej: Presupuesto fuera de rango, eligió otro proveedor, cancelado..."
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#f1f5f9]">
              <button
                type="button"
                onClick={() => setLossModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#64748b] hover:bg-[#f1f5f9]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const updated: NewBusinessOpportunity = {
                    ...activeOpp,
                    status: 'lost',
                    lossReason: lossReasonInput.trim() || 'Desestimado por cliente',
                    updatedAt: new Date().toISOString()
                  };
                  onUpdateOpportunity(updated);
                  setLossModalOpen(false);
                  setConversionSuccessMessage('Negocio registrado como perdido.');
                  setTimeout(() => setConversionSuccessMessage(null), 3500);
                }}
                className="px-4 py-2 rounded-xl bg-[#dc2626] hover:bg-[#b91c1c] text-white text-xs font-bold"
              >
                Confirmar Pérdida
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Confirmación Granular: Marcar Servicios Ganados */}
      {isMarkWonModalOpen && activeOpp && activeQuote && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-xl rounded-2xl shadow-2xl border border-[#e2e8f0] p-6 space-y-5 animate-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[#f1f5f9] pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#ecfdf5] border border-[#a7f3d0] flex items-center justify-center text-[#059669] shadow-xs">
                  <Trophy className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-extrabold text-[#0f172a]">
                      Confirmar Servicios Ganados
                    </h3>
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-lg bg-[#d4ff4a]/20 text-[#2e5e04] border border-[#d4ff4a]/50">
                      Cierre Comercial
                    </span>
                  </div>
                  <p className="text-xs text-[#64748b] mt-0.5">
                    {activeOpp.prospectAccountName} · Selecciona qué servicios aprobó el cliente para marcarlos como ganados.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsMarkWonModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-[#f1f5f9] text-[#64748b] hover:text-[#0f172a] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* List of Services with Checkboxes */}
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#0f172a]">
                  Servicios de la propuesta ({commercialStructureDraft.length})
                </span>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedWonServiceIds(commercialStructureDraft.map((s) => s.serviceId));
                    }}
                    className="text-[#501f92] font-semibold hover:underline cursor-pointer"
                  >
                    Seleccionar todos
                  </button>
                  <span className="text-[#cbd5e1]">|</span>
                  <button
                    type="button"
                    onClick={() => setSelectedWonServiceIds([])}
                    className="text-[#64748b] font-semibold hover:underline cursor-pointer"
                  >
                    Deseleccionar todos
                  </button>
                </div>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {commercialStructureDraft.map((service) => {
                  const isChecked = selectedWonServiceIds.includes(service.serviceId);
                  const isCurrentlyLost = service.hubspotDealStage === 'Cierre perdido';
                  const val = service.modality === 'fixed_project' ? (service.totalValue || 0) : (service.monthlyValue || 0);

                  return (
                    <div
                      key={service.serviceId}
                      onClick={() => {
                        setSelectedWonServiceIds((prev) =>
                          prev.includes(service.serviceId)
                            ? prev.filter((id) => id !== service.serviceId)
                            : [...prev, service.serviceId]
                        );
                      }}
                      className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                        isChecked
                          ? 'border-[#10b981] bg-[#ecfdf5]/50 shadow-xs'
                          : 'border-[#e2e8f0] bg-[#f8fafc] opacity-75 hover:opacity-100 hover:border-[#cbd5e1]'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}}
                          className="w-4 h-4 rounded text-[#059669] focus:ring-[#059669] border-[#cbd5e1] cursor-pointer"
                        />
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-[#0f172a]">
                              {service.serviceName}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                                service.modality === 'fee_monthly'
                                  ? 'bg-[#d4ff4a]/20 text-[#2e5e04]'
                                  : 'bg-[#eff6ff] text-[#2563eb]'
                              }`}
                            >
                              {service.modality === 'fee_monthly' ? 'Fee mensual' : 'Proyecto único'}
                            </span>
                          </div>
                          {isCurrentlyLost && (
                            <span className="text-[10px] text-[#dc2626] font-semibold block">
                              (Actualmente en estado: Cierre perdido)
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-right shrink-0 font-mono">
                        <span className="text-xs font-bold text-[#0f172a] block">
                          {formatCurrency(val, quoteCurrencyDraft)}
                        </span>
                        {service.modality === 'fee_monthly' && (
                          <span className="text-[10px] text-[#64748b]">
                            /mes · {service.monthsDuration || 1} meses
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Unselected Services Decision */}
            {commercialStructureDraft.length > selectedWonServiceIds.length && (
              <div className="p-3.5 rounded-2xl bg-[#fff7ed] border border-[#fed7aa] space-y-2">
                <span className="text-[11px] font-bold text-[#9a3412] block">
                  ¿Cómo registrar los servicios no seleccionados? ({commercialStructureDraft.length - selectedWonServiceIds.length})
                </span>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label
                    onClick={(e) => {
                      e.stopPropagation();
                      setUnselectedAction('lost');
                    }}
                    className={`p-2.5 rounded-xl border flex items-center gap-2 cursor-pointer transition-all ${
                      unselectedAction === 'lost'
                        ? 'bg-white border-[#ea580c] shadow-2xs font-bold text-[#9a3412]'
                        : 'border-[#fed7aa] bg-white/60 text-[#64748b]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="unselectedAction"
                      checked={unselectedAction === 'lost'}
                      onChange={() => setUnselectedAction('lost')}
                      className="text-[#ea580c] focus:ring-[#ea580c]"
                    />
                    <span>Marcar como 'Cierre perdido' (No generarán proyecto)</span>
                  </label>

                  <label
                    onClick={(e) => {
                      e.stopPropagation();
                      setUnselectedAction('keep');
                    }}
                    className={`p-2.5 rounded-xl border flex items-center gap-2 cursor-pointer transition-all ${
                      unselectedAction === 'keep'
                        ? 'bg-white border-[#ea580c] shadow-2xs font-bold text-[#9a3412]'
                        : 'border-[#fed7aa] bg-white/60 text-[#64748b]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="unselectedAction"
                      checked={unselectedAction === 'keep'}
                      onChange={() => setUnselectedAction('keep')}
                      className="text-[#ea580c] focus:ring-[#ea580c]"
                    />
                    <span>Mantener pendientes en negociación</span>
                  </label>
                </div>
              </div>
            )}

            {/* Won Summary Strip */}
            <div className="p-3.5 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] flex items-center justify-between text-xs">
              <div>
                <span className="text-[10px] font-bold uppercase text-[#64748b] block">
                  Servicios a ganar
                </span>
                <span className="text-sm font-extrabold text-[#0f172a]">
                  {selectedWonServiceIds.length} de {commercialStructureDraft.length} servicios seleccionados
                </span>
              </div>
              <div className="text-right font-mono">
                <span className="text-[10px] font-bold uppercase text-[#64748b] block">
                  Total aprobado
                </span>
                <span className="text-sm font-black text-[#059669]">
                  {formatCurrency(
                    commercialStructureDraft
                      .filter((s) => selectedWonServiceIds.includes(s.serviceId))
                      .reduce((acc, s) => acc + (s.modality === 'fixed_project' ? (s.totalValue || 0) : (s.monthlyValue || 0) * (s.monthsDuration || 1)), 0),
                    quoteCurrencyDraft
                  )}
                </span>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#f1f5f9]">
              <button
                type="button"
                onClick={() => setIsMarkWonModalOpen(false)}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-[#64748b] hover:bg-[#f1f5f9] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={selectedWonServiceIds.length === 0}
                onClick={() => {
                  const nowIso = new Date().toISOString();
                  const updatedCommercial: ServiceCommercialItem[] = commercialStructureDraft.map((s) => {
                    const isWon = selectedWonServiceIds.includes(s.serviceId);
                    if (isWon) {
                      return {
                        ...s,
                        hubspotDealStage: 'Cierre ganado' as HubSpotDealStage,
                        approved: true
                      };
                    } else if (unselectedAction === 'lost') {
                      return {
                        ...s,
                        hubspotDealStage: 'Cierre perdido' as HubSpotDealStage,
                        approved: false
                      };
                    } else {
                      return {
                        ...s,
                        approved: false
                      };
                    }
                  });
                  setCommercialStructureDraft(updatedCommercial);

                  const wonServices = updatedCommercial.filter((s) => selectedWonServiceIds.includes(s.serviceId));

                  const manualAuditEntries: HubSpotSyncAuditEntry[] = wonServices.map((s) => ({
                    id: `audit-${Date.now()}-${s.serviceId}`,
                    serviceId: s.serviceId,
                    serviceName: s.serviceName,
                    dealId: s.hubspotDealId || null,
                    previousStage: s.hubspotDealStage || 'Elaboración de propuesta y cotización',
                    newStage: 'Cierre ganado' as HubSpotDealStage,
                    userId: currentUser?.id || 'commercial-manual',
                    userName: currentUser?.name || 'Aprobación Comercial Manual',
                    timestamp: nowIso,
                    origin: 'ECO' as const,
                    syncStatus: 'success' as const,
                    syncedFields: {
                      dealName: `${s.serviceName} — ${activeOpp.prospectAccountName}`,
                      companyName: activeOpp.prospectAccountName,
                      contactName: activeOpp.contactName,
                      commercialOwner: activeOpp.commercialOwner,
                      value: s.modality === 'fixed_project' ? s.totalValue : s.monthlyValue,
                      currency: quoteCurrencyDraft,
                      stage: 'Cierre ganado' as HubSpotDealStage
                    }
                  }));

                  if (manualAuditEntries.length > 0) {
                    setSyncAuditTrail((prev) => [...manualAuditEntries, ...prev]);
                  }

                  const updatedQuote: QuoteProposal = {
                    ...activeQuote,
                    commercialStructure: updatedCommercial
                  };
                  if (wonServices.length > 0) {
                    // Una sola actualización con la cotización nueva + estado ganada (#19).
                    handleMarkOpportunityWon({ ...withOperationalQuote(activeOpp, updatedQuote) });
                  } else {
                    handleUpdateQuote(updatedQuote);
                  }

                  setIsMarkWonModalOpen(false);
                  setConversionSuccessMessage(
                    `🏆 ¡Propuesta confirmada con ${wonServices.length} servicio(s) ganado(s)! Listo para convertir a proyectos.`
                  );
                  setTimeout(() => setConversionSuccessMessage(null), 5000);
                }}
                className={`px-5 py-2.5 rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-1.5 cursor-pointer ${
                  selectedWonServiceIds.length > 0
                    ? 'bg-[#059669] hover:bg-[#047857] text-white active:scale-95'
                    : 'bg-[#cbd5e1] text-[#64748b] cursor-not-allowed'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 text-[#d4ff4a]" />
                <span>Confirmar y marcar ganados ({selectedWonServiceIds.length}) 🏆</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Conversión a Cliente & Proyecto */}
      {activeQuote && (
        <ConvertOpportunityModal
          isOpen={isConvertModalOpen}
          opportunity={activeOpp}
          activeQuote={activeQuote}
          users={users}
          clients={clients}
          onClose={() => setIsConvertModalOpen(false)}
          onConfirm={handleConfirmConversion}
        />
      )}

      {/* Modal Crear Negocios en HubSpot (1 servicio = 1 negocio) */}
      {activeQuote && (
        <HubSpotCreateDealsModal
          isOpen={isHubspotCreateDealsOpen}
          opportunity={activeOpp}
          activeQuote={activeQuote}
          commercialServices={commercialStructureDraft}
          currency={quoteCurrencyDraft}
          allOpportunities={opportunities}
          onClose={() => setIsHubspotCreateDealsOpen(false)}
          onConfirmCreateDeals={handleConfirmCreateDeals}
        />
      )}

      {/* Modal Fiesta ECO: ¡Propuesta Ganada! */}
      {wonCelebrationOpp && (
        <div
          className="fixed inset-0 z-80 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setWonCelebrationOpp(null)}
        >
          <div
            className="relative bg-gradient-to-b from-[#140b24] via-[#241142] to-[#0f172a] text-white w-full max-w-xl rounded-2xl p-6 sm:p-8 shadow-2xl border-2 border-[#d4ff4a]/60 text-center overflow-hidden animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Confeti festivo animado en cascada */}
            <div className="absolute inset-0 pointer-events-none overflow-hidden">
              {[
                { left: '8%', delay: '0s', color: '#d4ff4a', size: '10px' },
                { left: '22%', delay: '0.3s', color: '#a78bfa', size: '12px' },
                { left: '36%', delay: '0.7s', color: '#38bdf8', size: '8px' },
                { left: '50%', delay: '0.2s', color: '#f43f5e', size: '10px' },
                { left: '64%', delay: '0.5s', color: '#fbbf24', size: '12px' },
                { left: '78%', delay: '0.1s', color: '#34d399', size: '9px' },
                { left: '92%', delay: '0.8s', color: '#ec4899', size: '11px' },
                { left: '16%', delay: '1.1s', color: '#d4ff4a', size: '9px' },
                { left: '44%', delay: '1.3s', color: '#60a5fa', size: '11px' },
                { left: '84%', delay: '1.0s', color: '#fbbf24', size: '8px' },
              ].map((c, i) => (
                <span
                  key={i}
                  className="absolute rounded-full opacity-80 animate-ping"
                  style={{
                    left: c.left,
                    top: `${12 + (i * 7)}%`,
                    width: c.size,
                    height: c.size,
                    backgroundColor: c.color,
                    animationDuration: '2.5s',
                    animationDelay: c.delay,
                  }}
                />
              ))}
            </div>

            {/* Luces y auras de neón */}
            <div className="absolute -top-20 -left-20 w-56 h-56 bg-[#d4ff4a]/25 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute -bottom-20 -right-20 w-56 h-56 bg-[#501f92]/60 rounded-full blur-3xl pointer-events-none" />

            {/* Botón cerrar */}
            <button
              type="button"
              onClick={() => setWonCelebrationOpp(null)}
              className="absolute top-4 right-4 p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white/70 hover:text-white transition-colors cursor-pointer z-10"
              aria-label="Cerrar celebración"
            >
              <X className="w-5 h-5" />
            </button>

            {/* ECO Celebrando con aura de fiesta */}
            <div className="relative mx-auto w-36 h-36 sm:w-44 sm:h-44 mb-3 flex items-center justify-center">
              <div className="absolute inset-0 bg-gradient-to-tr from-[#d4ff4a]/30 to-[#a78bfa]/30 rounded-full blur-2xl scale-110 animate-pulse" />
              <img
                src={ecoCelebratingImg}
                alt="ECO Celebrando Propuesta Ganada"
                className="relative w-full h-full object-contain drop-shadow-[0_12px_32px_rgba(212,255,74,0.45)] animate-bounce"
                style={{ animationDuration: '1.8s' }}
              />
              <span className="absolute -top-1 -right-2 text-2xl animate-spin" style={{ animationDuration: '6s' }}>
                ✨
              </span>
              <span className="absolute top-2 -left-3 text-2xl animate-pulse">
                🍾
              </span>
            </div>

            {/* Título de Celebración */}
            <div className="space-y-1.5 relative z-10">
              <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-xs font-black uppercase tracking-widest bg-[#d4ff4a] text-[#0f172a] shadow-md shadow-[#d4ff4a]/20">
                <span>🎉 ¡DESTAPEMOS LA CHICHA EN LA COLONIA! 🎉</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight mt-1 flex items-center justify-center gap-2 flex-wrap">
                <span>¡PROPUESTA GANADA!</span>
                <span>🏆</span>
              </h2>
              <p className="text-xs sm:text-sm text-[#cbd5e1] max-w-md mx-auto">
                ¡Tremenda victoria para el equipo! Reconocimiento de honor tanto para el área Comercial como para el Líder de Solución.
              </p>
            </div>

            {/* Reconocimiento Dual: Comercial + Líder Técnico */}
            <div className="mt-5 p-4 rounded-2xl bg-white/5 border border-white/15 backdrop-blur-xs space-y-3 text-left text-xs relative z-10">
              <div className="flex items-center justify-between pb-2 border-b border-white/10 flex-wrap gap-2">
                <span className="text-white/60 font-medium">Cuenta / Prospecto:</span>
                <strong className="text-white font-bold text-sm truncate max-w-[260px]">
                  {wonCelebrationOpp.prospectAccountName || 'Cliente'}
                </strong>
              </div>

              {/* Fila Doble de Héroes: Comercial y Líder Técnico */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {/* 1. Héroe Comercial */}
                <div className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase font-black tracking-wider text-[#d4ff4a] flex items-center gap-1">
                      <span>💼 Comercial Estrella</span>
                    </span>
                    <span className="text-[10px] text-white/50 font-bold">Cierre</span>
                  </div>
                  <div className="text-sm font-black text-white leading-snug">
                    {getCommercialOwnerName(wonCelebrationOpp, users)}
                  </div>
                  <p className="text-[10px] text-white/70 leading-snug">
                    Defensa de pricing, negociación estratégica y cierre formal del acuerdo.
                  </p>
                </div>

                {/* 2. Héroe Líder Técnico */}
                <div className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase font-black tracking-wider text-[#a78bfa] flex items-center gap-1">
                      <span>⚡ Solución & Scoping</span>
                    </span>
                    <span className="text-[10px] text-white/50 font-bold">Técnico</span>
                  </div>
                  <div className="text-sm font-black text-white leading-snug">
                    {getScopeLeadNames(wonCelebrationOpp, users)}
                  </div>
                  <p className="text-[10px] text-white/70 leading-snug">
                    Dimensionamiento técnico de {activeQuote?.totalHoursRollup || 0}h, entregables claros y alcance blindado.
                  </p>
                </div>
              </div>

              {/* Métricas clave del acuerdo comercial */}
              {activeQuote && (
                <div className="pt-2 border-t border-white/10 grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-lg bg-white/5">
                    <span className="text-[9px] uppercase font-bold text-white/60 block">Valor Acordado</span>
                    <span className="text-xs font-black text-[#d4ff4a]">
                      {formatCurrency(
                        activeQuote.totalQuotedValue ?? activeQuote.totalQuotedValueCOP ?? 0,
                        activeQuote.currency || 'COP'
                      )}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-white/5">
                    <span className="text-[9px] uppercase font-bold text-white/60 block">Duración</span>
                    <span className="text-xs font-bold text-white">
                      {activeQuote.estimatedWeeks ?? activeQuote.financialConfig?.projectDurationWeeks ?? 0} sem
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-white/5">
                    <span className="text-[9px] uppercase font-bold text-white/60 block">Esfuerzo</span>
                    <span className="text-xs font-bold text-[#a78bfa]">
                      {activeQuote.totalHoursRollup}h
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Botón único de acción tras ganar la propuesta */}
            <div className="mt-6 flex items-center justify-center relative z-10">
              <button
                type="button"
                onClick={() => {
                  setWonCelebrationOpp(null);
                  setIsConvertModalOpen(true);
                }}
                className="w-full sm:w-auto px-8 py-3.5 rounded-2xl bg-[#d4ff4a] hover:bg-[#bceb34] text-[#0f172a] text-sm font-black shadow-lg shadow-[#d4ff4a]/25 transition-all hover:scale-[1.02] cursor-pointer flex items-center justify-center gap-2.5 animate-pulse"
              >
                <FolderPlus className="w-4 h-4 text-[#0f172a]" />
                <span>Convertir a Cliente & Proyecto →</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Marcar Negocio como No Ganada (Closed-Lost) */}
      {isLostModalOpen && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setIsLostModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-[#e2e8f0] p-6 space-y-4 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#f1f5f9]">
              <div className="flex items-center gap-2 text-[#dc2626]">
                <ThumbsDown className="w-5 h-5" />
                <h3 className="text-sm font-bold text-[#0f172a]">
                  Marcar como no ganado
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsLostModalOpen(false)}
                className="p-1 rounded-lg text-[#94a3b8] hover:text-[#0f172a] hover:bg-[#f1f5f9] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#64748b] leading-relaxed">
              Registra el motivo por el cual el cliente no aprobó la propuesta. El negocio quedará archivado en New Business y se podrá reactivar en el futuro si el cliente retoma el proyecto.
            </p>
            {hubspotConnected && hasAnyHubSpotDeals && (
              <p className="text-[11px] text-[#9a3412] bg-[#fff7ed] border border-[#ffedd5] rounded-xl px-3 py-2">
                Todos los servicios pasan a «Cierre perdido» en HubSpot. Si solo se perdió una parte, usa «Ganado» y desmarca los que no se ganaron.
              </p>
            )}

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-bold text-[#475569] block">
                  Motivo Principal:
                </label>
                <select
                  value={lostReason}
                  onChange={(e) => setLostReason(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-[#cbd5e1] font-medium text-[#0f172a] bg-white focus:ring-2 focus:ring-[#501f92]"
                >
                  <option value="precio">Precio / Fuera de presupuesto del cliente</option>
                  <option value="tiempos">Tiempos de entrega / Urgencia no alineada</option>
                  <option value="competencia">Eligieron a otra agencia o proveedor</option>
                  <option value="cancelado_cliente">Proyecto postergado o cancelado internamente</option>
                  <option value="sin_respuesta">Cliente no respondió / Stand-by prolongado</option>
                  <option value="otro">Otro motivo</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-[#475569] block">
                  Notas de Aprendizaje / Feedback Comercial:
                </label>
                <textarea
                  rows={3}
                  value={lostNotes}
                  onChange={(e) => setLostNotes(e.target.value)}
                  placeholder="Ej: El cliente recortó presupuesto para marketing este trimestre, prometieron evaluar de nuevo en Q3..."
                  className="w-full p-2.5 rounded-xl border border-[#cbd5e1] text-[#0f172a] placeholder:text-[#94a3b8] focus:ring-2 focus:ring-[#501f92]"
                />
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#f1f5f9]">
              <button
                type="button"
                onClick={() => setIsLostModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-[#64748b] hover:bg-[#f1f5f9] rounded-xl transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  // Con negocios en HubSpot, «No ganado» pasa todos los servicios a «Cierre perdido» (§37.8)
                  if (hubspotConnected && hasAnyHubSpotDeals) {
                    handleApplyHubspotSync(
                      commercialStructureDraft.map((sv) => ({ ...sv, hubspotDealStage: 'Cierre perdido' as HubSpotDealStage, approved: false })),
                      'ECO', undefined, { reason: lostReason, notes: lostNotes }
                    );
                    setIsLostModalOpen(false);
                    return;
                  }
                  const updated: NewBusinessOpportunity = {
                    ...activeOpp,
                    status: 'lost',
                    lossReason: lostReason,
                    lossNotes: lostNotes,
                    updatedAt: new Date().toISOString()
                  };
                  onUpdateOpportunity(updated);
                  setIsLostModalOpen(false);
                  setBannerNotification({
                    message: `ℹ️ Negocio "${activeOpp.title}" marcado como no ganado. Queda archivado para reactivación futura.`,
                    showProjectLink: false
                  });
                  setTimeout(() => setBannerNotification(null), 6000);
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-[#dc2626] hover:bg-[#b91c1c] rounded-xl shadow-xs transition-colors cursor-pointer"
              >
                Confirmar no ganado
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Simulación QA / Testing Técnico (Aislado y Etiquetado) */}
      {isQaSimulationOpen && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setIsQaSimulationOpen(false)}
        >
          <div
            className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border-2 border-[#f97316] overflow-hidden flex flex-col animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header con Etiqueta Prominente QA */}
            <div className="p-5 border-b border-[#fed7aa] bg-[#fff7ed] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#ea580c]/15 text-[#ea580c] flex items-center justify-center">
                  <Sliders className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] uppercase font-black tracking-wider px-2 py-0.5 rounded-full bg-[#ea580c] text-white">
                      Simulación QA
                    </span>
                    <h3 className="text-sm font-bold text-[#0f172a]">
                      Herramientas de Validación HubSpot
                    </h3>
                  </div>
                  <p className="text-xs text-[#9a3412] mt-0.5">
                    Ajustes de pruebas para verificar la resiliencia y permisos de la sincronización.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsQaSimulationOpen(false)}
                className="p-1.5 rounded-lg text-[#94a3b8] hover:text-[#0f172a] hover:bg-[#ffedd5] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Controles de Simulación */}
            <div className="p-5 space-y-4 text-xs overflow-y-auto max-h-[75vh]">
              {/* Control 1: Simular error de red 503 / Timeout */}
              <div className="p-3.5 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-bold text-[#0f172a] block">
                      Simular Fallo de Red / Error 503 en HubSpot API
                    </span>
                    <span className="text-[11px] text-[#64748b]">
                      Prueba el estado de error y la acción de reintentar.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSimulateSyncError((prev) => !prev)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      simulateSyncError
                        ? 'bg-[#dc2626] text-white shadow-xs'
                        : 'bg-white text-[#475569] border border-[#cbd5e1] hover:bg-[#f1f5f9]'
                    }`}
                  >
                    {simulateSyncError ? 'Error Activado ⚠️' : 'Normal (200 OK)'}
                  </button>
                </div>
                {simulateSyncError && (
                  <p className="text-[11px] text-[#b91c1c] font-semibold bg-[#fee2e2] p-2 rounded-lg">
                    ⚠️ Al cambiar la etapa de un servicio, HubSpot responderá con error para validar el badge rojo y el botón 'Reintentar'.
                  </p>
                )}
              </div>

              {/* Control 2: Permisos comerciales */}
              <div className="p-3.5 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] space-y-2">
                <span className="font-bold text-[#0f172a] block">
                  Simulación de Permisos de Usuario
                </span>
                <p className="text-[11px] text-[#64748b]">
                  Regla 2 y 5: Sólo usuarios con permisos comerciales pueden cambiar la etapa desde ECO. Los demás roles la ven como sólo lectura.
                </p>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setQaOverrideCommercialPermissions(true)}
                    className={`p-2 rounded-lg font-bold text-xs text-center border cursor-pointer transition-all ${
                      hasCommercialPermissions && qaOverrideCommercialPermissions === true
                        ? 'bg-[#f5f3ff] text-[#501f92] border-[#501f92]'
                        : 'bg-white text-[#334155] border-[#cbd5e1] hover:bg-[#f1f5f9]'
                    }`}
                  >
                    Rol Comercial (Editable)
                  </button>
                  <button
                    type="button"
                    onClick={() => setQaOverrideCommercialPermissions(false)}
                    className={`p-2 rounded-lg font-bold text-xs text-center border cursor-pointer transition-all ${
                      qaOverrideCommercialPermissions === false
                        ? 'bg-[#0f172a] text-white border-[#0f172a]'
                        : 'bg-white text-[#334155] border-[#cbd5e1] hover:bg-[#f1f5f9]'
                    }`}
                  >
                    Sin Permiso (Solo Lectura 🔒)
                  </button>
                </div>
              </div>

              {/* Control 3: Simular Webhook entrante desde HubSpot */}
              <div className="p-3.5 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] space-y-2">
                <span className="font-bold text-[#0f172a] block">
                  Simular Evento Webhook Entrante (HubSpot → ECO)
                </span>
                <p className="text-[11px] text-[#64748b]">
                  Simula que un vendedor o directivo actualizó la etapa directamente en HubSpot.
                </p>
                {commercialStructureDraft.length > 0 ? (
                  <div className="space-y-1.5 pt-1">
                    {commercialStructureDraft.map((service) => (
                      <div key={service.serviceId} className="flex items-center justify-between p-2 rounded-lg bg-white border border-[#e2e8f0]">
                        <span className="font-medium text-[#0f172a] truncate max-w-[180px]">
                          {service.serviceName}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const updated = commercialStructureDraft.map((s) =>
                                s.serviceId === service.serviceId ? { ...s, hubspotDealStage: 'Cierre ganado' as HubSpotDealStage, approved: true } : s
                              );
                              handleApplyHubspotSync(updated, 'HubSpot');
                              setIsQaSimulationOpen(false);
                            }}
                            className="px-2 py-1 rounded bg-[#dcfce7] hover:bg-[#bbf7d0] text-[#15803d] font-bold text-[10.5px] cursor-pointer"
                          >
                            Forzar Ganado
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const updated = commercialStructureDraft.map((s) =>
                                s.serviceId === service.serviceId ? { ...s, hubspotDealStage: 'Cierre perdido' as HubSpotDealStage, approved: false } : s
                              );
                              handleApplyHubspotSync(updated, 'HubSpot');
                              setIsQaSimulationOpen(false);
                            }}
                            className="px-2 py-1 rounded bg-[#fee2e2] hover:bg-[#fecaca] text-[#b91c1c] font-bold text-[10.5px] cursor-pointer"
                          >
                            Forzar Perdido
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-[#94a3b8] italic">
                    Agrega servicios en el alcance para simular eventos de webhook.
                  </p>
                )}
              </div>

              {/* Control 4: Limpiar historial */}
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSyncAuditTrail([]);
                    setConversionSuccessMessage('Historial de auditoría reiniciado.');
                  }}
                  className="text-xs text-[#64748b] hover:text-[#b91c1c] underline font-medium cursor-pointer"
                >
                  Limpiar historial de auditoría ({syncAuditTrail.length} eventos)
                </button>
                <button
                  type="button"
                  onClick={() => setIsQaSimulationOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[#ea580c] hover:bg-[#c2410c] text-white font-bold cursor-pointer"
                >
                  Listo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
