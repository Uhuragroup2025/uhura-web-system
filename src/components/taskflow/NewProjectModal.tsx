/**
 * Nuevo proyecto desde Proyectos (24 Nov 2026): mismo flujo que un proyecto que nace en New Business.
 *
 * Sirve para cualquier área: un proyecto único puede ser una web, un chatbot, una estrategia SEO o una
 * campaña; un fee puede ser soporte web, administración de parrillas o SEO mensual.
 *
 * 1. Proyecto: cliente, nombre, tipo (Proyecto único o Fee mensual, radios como en Cotización) y la
 *    característica «Interno · no facturable».
 * 2. Horas y fechas (15 Dic 2026, §37.12 y §37.14): horas vendidas, horas por rol, valor y fechas.
 *    El ALCANCE Y EL LÍDER YA NO SE PIDEN AQUÍ (16 Dic 2026): cada líder arma sus entregables en Proyecto ›
 *    Tareas (catálogo o a la medida). Un proyecto o un fee puede tener varios líderes: el de cada tarea.
 *    Comercial crea el proyecto con lo que sabe. «Siguiente» y «Crear proyecto» quedan inactivos hasta
 *    llenar lo obligatorio, y abajo se dice qué falta.
 *    Fechas (25 Nov 2026):
 *    - Proyecto único: fecha de inicio, semanas de producción y entrega sugerida con el MISMO cálculo de
 *      «Iniciar proyecto» (producción + revisión del cliente de cada presentación; días hábiles sin
 *      festivos), editable. Muestra el nombre de cada presentación según el área del alcance.
 *    - Fee mensual: fecha de inicio, meses del contrato y horas no usadas del mes. Sin fecha fin ni rondas.
 *
 * El proyecto nace «Por iniciar», sin entregables ni tareas. Cuando el líder arma el alcance, «Iniciar
 * proyecto» programa las fechas de cada tarea con el mismo motor que un proyecto convertido desde New Business.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  ClientProfile,
  FeeRolloverPolicy,
  ProductBacklogTemplate,
  ProjectDeliverable,
  ProjectScheduleConfig,
  ProjectTeamMember,
  ProjectType,
  QuoteProposal,
  STANDARD_UHURA_ROLES,
  TaskItem,
  UserItem
} from './types';
import { initialUsers } from './mockData';
import type { ScopeServiceDraft } from './newbusiness/BacklogScoper';
import { getScopeWeeks, resolveServiceArea } from './newbusiness/teamCandidates';
import { CATALOG_2026 } from './templates/catalog2026';
import { buildDefaultSteps, computePhaseSchedule, rebalanceToTarget } from './schedule/clientTimeline';
import { businessDaysInRange } from './schedule/scheduleEngine';
import { formatDate, formatMillions } from '../../utils/formatters';
import { MoneyInput } from './ui/MoneyInput';
import { InfoTip } from './ui/InfoTip';
import { ProjectResponsiblesField } from './projects/ProjectResponsiblesField';
import { X, Briefcase, ChevronLeft, ChevronRight, CalendarDays, Layers, Plus, Trash2, Clock } from 'lucide-react';
import { useSubmitOnce } from './ui/useSubmitOnce';

export interface NewProjectPayload {
  name: string;
  clientId: string;
  clientName: string;
  taxEntityId?: string | null;
  brand: string;
  projectType: ProjectType;
  /** Interno / no facturable: característica de un proyecto único o un fee (no un tipo aparte). */
  nonBillable?: boolean;
  serviceBase: string;
  areas?: string[];
  leadName: string;
  /** Quienes ven el proyecto completo (§39.4). Incluye a quien lo crea. */
  responsibleNames: string[];
  leadAvatarBg: string;
  leadRole?: string;
  accountManagerId?: string;
  accountManagerName?: string;
  budgetedHours: number;
  soldHours?: number;
  soldValue?: number;
  soldValueCOP?: number;
  soldCurrency?: 'COP' | 'USD';
  startDate: string;
  /** Proyecto único: entrega sugerida (semanas + rondas) o la que eligió el líder. Fee: sin fecha fin. */
  endDate?: string;
  brief?: string;
  /** Carpeta de Drive del proyecto (§37.11): obligatoria salvo en proyectos internos. */
  driveFolderUrl?: string;
  /** Horas por rol aprobadas (§37.12). En fee, por mes. Vacío = sin bolsa por rol. */
  roleBudgets?: { id: string; roleId: string; roleName: string; quotedHours: number }[];
  soldHoursFixed?: boolean;
  deliverables: ProjectDeliverable[];
  coreTeam: ProjectTeamMember[];
  rolloverPolicy?: FeeRolloverPolicy;
  /** Fee mensual: meses del contrato. */
  contractMonths?: number;
  /** Semanas y rondas que usará «Iniciar proyecto» (igual que un proyecto convertido). */
  scheduleConfig?: ProjectScheduleConfig;
  status: 'Activo' | 'Planificación';
  teamMembers?: { name: string; role: string; avatarBg: string; initials: string }[];
  tasksToCreate?: Omit<TaskItem, 'id'>[];
}

interface NewProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  clients: ClientProfile[];
  users?: UserItem[];
  templates?: ProductBacklogTemplate[];
  preselectedClientId?: string | null;
  /** Quien crea el proyecto: queda como responsable (§39.4). */
  currentUser?: UserItem | null;
  onAddProject: (projectData: NewProjectPayload) => void;
}

const today = () => new Date().toISOString().slice(0, 10);

/** La razón social principal del cliente, o la primera si ninguna está marcada (§41.5). */
const primaryTaxEntityId = (c?: ClientProfile): string => (c?.taxEntities?.find((t) => t.isPrimary) || c?.taxEntities?.[0])?.id || 'none';

const emptyQuote = (): QuoteProposal => ({
  id: `quote-new-project-${Date.now()}`,
  opportunityId: 'new-project',
  versionLabel: 'Alcance del proyecto',
  order: 1,
  status: 'draft',
  deliverables: [],
  totalHoursRollup: 0,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
});


export const NewProjectModal: React.FC<NewProjectModalProps> = ({
  isOpen,
  onClose,
  clients,
  users = initialUsers,
  templates = [],
  preselectedClientId,
  currentUser,
  onAddProject
}) => {
  const people = users.length ? users : initialUsers;

  const [step, setStep] = useState<1 | 2>(1);
  const [attempted, setAttempted] = useState(false);

  // Paso 1 · Proyecto
  const [clientId, setClientId] = useState('');
  /** Razón social con la que se factura: viene puesta la principal del cliente (§41.5). */
  const [taxEntityId, setTaxEntityId] = useState('none');
  const [name, setName] = useState('');
  const [accountManagerId, setAccountManagerId] = useState('');
  // Responsables del proyecto (§39.4): quien lo crea queda incluido y agrega a los demás
  const [responsibleNames, setResponsibleNames] = useState<string[]>([]);
  const [projectType, setProjectType] = useState<'fixed_project' | 'fee_monthly'>('fixed_project');
  const [nonBillable, setNonBillable] = useState(false);
  const [startDate, setStartDate] = useState(today());
  const [contractMonths, setContractMonths] = useState(6);
  const [rolloverPolicy, setRolloverPolicy] = useState<FeeRolloverPolicy>('none');
  /** Valor sin IVA. En un proyecto vigente al arrancar ECO: solo lo que falta por ejecutar y facturar (30 Nov 2026). */
  const [projectValueCop, setProjectValueCop] = useState<string>('');
  const [brief, setBrief] = useState('');
  // Carpeta de Drive (§37.11): se propone la del cliente si ya tiene una
  const [driveFolderUrl, setDriveFolderUrl] = useState('');
  // Paso 2 (§37.12): horas vendidas y horas por rol. El alcance es opcional: lo puede armar el líder después.
  const [soldHoursInput, setSoldHoursInput] = useState('');
  const [roleRows, setRoleRows] = useState<{ key: string; role: string; hours: string }[]>([]);

  // Paso 2 · Alcance (el mismo editor de New Business)
  const [quote, setQuote] = useState<QuoteProposal>(emptyQuote);
  const [services, setServices] = useState<ScopeServiceDraft[]>([]);

  // Paso 3 · Fechas (solo proyecto único)
  const [weeksOverride, setWeeksOverride] = useState<number | null>(null);
  const [endDateOverride, setEndDateOverride] = useState<string | null>(null);

  // Los archivados no reciben proyectos (§41.7)
  const openClients = clients.filter((c) => c.status !== 'archived');
  const client = clients.find((c) => c.id === clientId);
  const isFee = projectType === 'fee_monthly';
  /** No facturable: no se vendió nada, así que no se dice «vendidas» (§41.3). */
  const hoursLabel = nonBillable ? 'Horas estimadas' : 'Horas vendidas';

  // Al abrir: todo limpio, con el cliente preseleccionado si viene de la ficha del cliente
  useEffect(() => {
    if (!isOpen) return;
    const first = openClients.find((c) => c.id === preselectedClientId) || openClients[0];
    setStep(1);
    setAttempted(false);
    setClientId(first?.id || '');
    setTaxEntityId(primaryTaxEntityId(first));
    setName('');
    setAccountManagerId(first?.accountManagerId || '');
    setResponsibleNames(currentUser ? [currentUser.name] : []);
    setProjectType('fixed_project');
    setNonBillable(Boolean(first?.isInternal));
    setStartDate(today());
    setContractMonths(6);
    setRolloverPolicy('none');
    setBrief('');
    setDriveFolderUrl(first?.driveFolderUrl || '');
    setSoldHoursInput('');
    setRoleRows([]);
    setQuote(emptyQuote());
    setServices([]);
    setProjectValueCop('');
    setWeeksOverride(null);
    setEndDateOverride(null);
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Redondeado a un decimal (antes salía «42.10000000000001 h»)
  const totalHours = Number(quote.deliverables.reduce(
    (sum, d) => sum + d.backlogItems.reduce((s, i) => s + (Number(i.estimatedHours) || 0), 0),
    0
  ).toFixed(1));
  const taskCount = quote.deliverables.reduce((n, d) => n + d.backlogItems.length, 0);
  const hasScope = taskCount > 0;
  const soldHours = Number(soldHoursInput) || 0;
  const roleBudgetRows = roleRows
    .map((r) => ({ role: r.role, hours: Number(r.hours) || 0 }))
    .filter((r) => r.role && r.hours > 0);
  const roleHoursTotal = Number(roleBudgetRows.reduce((s, r) => s + r.hours, 0).toFixed(1));
  const duplicatedRole = roleBudgetRows.some((r, i) => roleBudgetRows.findIndex((x) => x.role === r.role) !== i);
  // Horas del alcance por rol, para «Tomar las del alcance»
  const scopeHoursByRole = (() => {
    const m = new Map<string, number>();
    quote.deliverables.forEach((d) => d.backlogItems.forEach((i) => {
      if (!i.roleName) return;
      m.set(i.roleName, (m.get(i.roleName) || 0) + (Number(i.estimatedHours) || 0));
    }));
    return [...m.entries()].map(([role, hours]) => ({ role, hours: Number(hours.toFixed(1)) }));
  })();
  const scopeWeeks = getScopeWeeks(quote, services);
  const productionWeeks = weeksOverride ?? scopeWeeks;

  // Mismo cálculo que «Iniciar proyecto»: fases por entregable, presentaciones por área del servicio
  // (cada una con su QA del cliente y su ronda de ajustes). Interno: sin presentaciones.
  const suggested = useMemo(() => {
    if (isFee || !startDate || productionWeeks <= 0 || quote.deliverables.length === 0) return null;
    const ordered = [...quote.deliverables].sort((a, b) => a.order - b.order);
    const built = buildDefaultSteps(
      ordered.map((d) => ({ id: d.id, name: d.name, hours: d.backlogItems.reduce((s, i) => s + (Number(i.estimatedHours) || 0), 0) })),
      productionWeeks,
      undefined,
      undefined,
      undefined,
      undefined,
      {
        area: resolveServiceArea({
          serviceName: name,
          catalog: CATALOG_2026,
          activities: ordered.flatMap((d) => d.backlogItems.map((i) => ({ roleName: i.roleName || '', estimatedHours: Number(i.estimatedHours) || 0 })))
        }),
        serviceName: name
      }
    );
    const steps = nonBillable ? rebalanceToTarget(built.map((st) => ({ ...st, rounds: [] })), productionWeeks * 5) : built;
    const { endDate: end } = computePhaseSchedule(startDate, steps);
    const presentations = steps.reduce((n, st) => n + st.rounds.length, 0);
    const presentationLabels = steps.flatMap((st) => st.rounds.map((r) => r.label || st.name));
    const clientQaDays = steps.reduce((n, st) => n + st.rounds.reduce((a, r) => a + Math.max(1, Math.round(r.reviewDays)), 0), 0);
    return {
      endDate: end,
      totalBusinessDays: businessDaysInRange(startDate, end).length,
      productionDays: Math.round(productionWeeks * 5),
      presentations,
      presentationLabels,
      clientQaDays
    };
  }, [isFee, startDate, productionWeeks, quote.deliverables, nonBillable, name]);
  // Sin alcance (§37.12): la entrega sale de las semanas de producción desde el inicio; el líder la ajusta al iniciar
  const noScopeEndDate = (() => {
    if (isFee || hasScope || !startDate || productionWeeks <= 0) return undefined;
    const days = Math.round(productionWeeks * 5);
    const far = new Date(`${startDate}T12:00:00`);
    far.setDate(far.getDate() + days * 2 + 30);
    return businessDaysInRange(startDate, far.toISOString().slice(0, 10))[days - 1];
  })();
  const endDate = isFee ? undefined : endDateOverride || suggested?.endDate || noScopeEndDate;
  // Si el líder cambia la entrega, los días que gana o pierde van a la producción: así «Iniciar proyecto»
  // llega a la misma fecha (producción = días hábiles hasta la entrega − QA del cliente).
  const manualProductionDays = !isFee && endDateOverride && suggested && endDateOverride >= startDate
    ? Math.max(quote.deliverables.length || 1, businessDaysInRange(startDate, endDateOverride).length - suggested.clientQaDays)
    : null;

  // Validación de cada paso: lo que falta se dice en rojo
  const step1Missing = [
    !clientId && 'el cliente',
    !name.trim() && 'el nombre del proyecto',
    !nonBillable && !/^https?:\/\/\S+\.\S+/.test(driveFolderUrl.trim()) && 'el enlace de la carpeta de Drive',
  ].filter(Boolean) as string[];
  const missingRole = quote.deliverables.some((d) => d.backlogItems.some((i) => !i.roleName));
  // El alcance es opcional (§37.12); si se arma, cada tarea necesita rol y cada servicio sus semanas
  const step2Missing = [
    !nonBillable && soldHours <= 0 && (isFee ? 'las horas vendidas al mes' : 'las horas vendidas'),
    soldHours > 0 && roleHoursTotal > soldHours + 0.05 && `que las horas por rol no pasen las ${nonBillable ? 'estimadas' : 'vendidas'} (${roleHoursTotal} de ${soldHours} h)`,
    duplicatedRole && 'un rol repetido en «Horas por rol»',
    hasScope && missingRole && 'el rol de cada tarea',
    hasScope && !isFee && scopeWeeks <= 0 && 'las semanas de cada servicio'
  ].filter(Boolean) as string[];
  const step3Missing = [
    !startDate && 'la fecha de inicio',
    isFee && (!contractMonths || contractMonths < 1) && 'los meses del contrato',
    !isFee && productionWeeks <= 0 && 'las semanas de producción',
    !isFee && endDate && startDate && endDate < startDate && 'una entrega posterior al inicio'
  ].filter(Boolean) as string[];
  const missing = step === 1 ? step1Missing : [...step2Missing, ...step3Missing];

  const next = () => {
    setAttempted(true);
    if (missing.length) return;
    setAttempted(false);
    setStep(2);
  };

  const { busy, claim } = useSubmitOnce(); // evita el doble guardado (§34.17)
  const handleCreate = () => {
    setAttempted(true);
    if (step3Missing.length || step1Missing.length || step2Missing.length) return;
    if (!claim()) return; // doble clic: no crear el proyecto dos veces
    const manager = people.find((u) => u.id === accountManagerId);
    const ordered = [...quote.deliverables].sort((a, b) => a.order - b.order);
    const deliverables: ProjectDeliverable[] = ordered.map((qd, idx) => ({
      id: `del-new-${idx + 1}`,
      projectId: '',
      name: qd.name,
      description: qd.description,
      order: idx + 1,
      status: 'pending',
      roleBudgets: (qd.roleBudgets || []).map((rb) => ({ id: `rb-${rb.id}`, roleId: rb.roleId, roleName: rb.roleName, quotedHours: rb.quotedHours })),
      totalQuotedHours: qd.backlogItems.reduce((s, i) => s + (Number(i.estimatedHours) || 0), 0),
      totalExecutedHours: 0,
      progressPercentage: 0
    } as ProjectDeliverable));
    const tasksToCreate: Omit<TaskItem, 'id'>[] = [];
    ordered.forEach((qd, dIdx) => {
      [...qd.backlogItems].sort((a, b) => a.order - b.order).forEach((item) => {
        const person = people.find((u) => u.id === item.suggestedUserId);
        tasksToCreate.push({
          title: item.title || 'Tarea sin título',
          status: 'todo',
          priority: 'Medium',
          projectName: name.trim(),
          clientName: client?.name,
          deliverableId: `del-new-${dIdx + 1}`,
          frente: qd.name,
          board: name.trim(),
          department: 'Operaciones',
          date: today(),
          dueDate: '', // Se programa al «Iniciar proyecto»
          dueStatus: 'normal',
          dueText: 'Se programa al iniciar el proyecto',
          budgetedHours: Number(item.estimatedHours) || 0,
          consumedSeconds: 0,
          completed: false,
          budgetedRole: item.roleName,
          budgetedRoleId: item.roleId,
          spreadEvenly: isFee || undefined, // Fee: las actividades del alcance nacen «Todo el mes» (§37.13)
          assigneeIds: person ? [person.id] : [],
          assignee: person
            ? { id: person.id, name: person.name, role: item.roleName, avatarBg: person.avatarBg || 'bg-[#501f92]', initials: person.initials || person.name.slice(0, 2).toUpperCase() }
            : { id: undefined, name: `Sin asignar (${item.roleName})`, role: item.roleName, avatarBg: 'bg-[#94a3b8]', initials: '--' }
        } as Omit<TaskItem, 'id'>);
      });
    });

    onAddProject({
      name: name.trim(),
      clientId,
      clientName: client?.name || '',
      taxEntityId: taxEntityId === 'none' ? null : taxEntityId,
      brand: client?.commercialInfo?.brands?.[0] || client?.name || '',
      projectType,
      nonBillable,
      serviceBase: isFee ? 'Servicios Recurrentes & Fee Mensual' : 'Desarrollo & Proyectos Puntuales',
      // Sin líder del proyecto (16 Dic 2026, §37.14): cada entregable o fee puede tener su líder. Lo define
      // el Project Lead de cada tarea (§37.9); quien importa o crea las tareas viene por defecto.
      leadName: '',
      responsibleNames,
      leadAvatarBg: 'bg-[#501f92]',
      leadRole: undefined,
      accountManagerId: manager?.id,
      accountManagerName: manager?.name,
      // Horas vendidas mandan; sin ellas (interno), las del alcance
      budgetedHours: soldHours > 0 ? soldHours : totalHours,
      soldHours: soldHours > 0 ? soldHours : totalHours,
      soldHoursFixed: soldHours > 0 || undefined,
      roleBudgets: roleBudgetRows.length > 0
        ? roleBudgetRows.map((r, i) => ({ id: `rb-prj-${i + 1}`, roleId: r.role, roleName: r.role, quotedHours: r.hours }))
        : undefined,
      // Fee: se escribe la mensualidad y se guarda el contrato completo, como en producción (§54.2)
      ...(Number(projectValueCop) > 0 ? { soldValue: Number(projectValueCop) * (isFee ? contractMonths : 1), soldValueCOP: Number(projectValueCop) * (isFee ? contractMonths : 1) } : {}),
      startDate,
      endDate,
      brief: brief.trim() || undefined,
      driveFolderUrl: driveFolderUrl.trim() || undefined,
      deliverables,
      coreTeam: [],
      rolloverPolicy: isFee ? rolloverPolicy : undefined,
      contractMonths: isFee ? contractMonths : undefined,
      scheduleConfig: {
        clientKickoffWaitDays: 0,
        // Cada presentación al cliente trae su ronda de ajustes (se ajustan en «Iniciar proyecto»)
        includedReworkRounds: isFee || nonBillable ? 0 : suggested?.presentations ?? 2,
        reworkRoundDays: isFee || nonBillable ? 0 : 5,
        productionWeeks: isFee ? 4 : manualProductionDays ? manualProductionDays / 5 : productionWeeks
      },
      status: 'Planificación',
      tasksToCreate
    });
    onClose();
  };

  if (!isOpen) return null;

  const field = 'w-full h-9 px-3 rounded-xl border border-[#cbd5e1] bg-white text-xs text-[#0f172a] focus:outline-none focus:border-[#501f92]';
  const label = 'block text-xs font-bold text-[#334155] mb-1';
  const steps = [
    { n: 1, t: 'Proyecto' },
    { n: 2, t: 'Horas y fechas' }
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs" role="dialog" aria-modal="true" aria-label="Nuevo proyecto">
      <div className="bg-white rounded-2xl w-full max-w-5xl max-h-[94vh] flex flex-col shadow-2xl border border-[#e2e8f0] overflow-hidden">
        {/* Encabezado */}
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 pt-5 pb-4 border-b border-[#f1f5f9]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#f5f3ff] text-[#501f92] flex items-center justify-center shrink-0">
              <Briefcase className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-extrabold text-[#0f172a]">Nuevo proyecto</h2>
              <p className="text-xs text-[#64748b]">Paso {step} de 2 · {steps[step - 1].t}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="p-1.5 rounded-lg text-[#94a3b8] hover:bg-[#f1f5f9] hover:text-[#0f172a] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex gap-2 px-5 sm:px-6 py-3 border-b border-[#f1f5f9] text-xs">
          {steps.map((s) => (
            <span
              key={s.n}
              className={`px-3 py-1.5 rounded-full font-bold ${step === s.n ? 'bg-[#501f92] text-white' : step > s.n ? 'bg-[#ede9fe] text-[#501f92]' : 'bg-[#f1f5f9] text-[#64748b]'}`}
            >
              {s.n}. {s.t}
            </span>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 text-xs">
          {/* ── PASO 1 · PROYECTO ── */}
          {step === 1 && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                <div>
                  <label className={label}>Cliente *</label>
                  <select
                    value={clientId}
                    onChange={(e) => {
                      const c = clients.find((x) => x.id === e.target.value);
                      setClientId(e.target.value);
                      setTaxEntityId(primaryTaxEntityId(c));
                      setAccountManagerId(c?.accountManagerId || '');
                      setNonBillable(Boolean(c?.isInternal));
                      setDriveFolderUrl(c?.driveFolderUrl || '');
                    }}
                    className={field}
                  >
                    {openClients.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}{c.isInternal ? ' (interno Uhura)' : ''}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={label}>Razón social / NIT <span className="font-normal text-[#94a3b8]">(opcional)</span></label>
                  <select value={taxEntityId} onChange={(e) => setTaxEntityId(e.target.value)} className={field}>
                    {(client?.taxEntities || []).length === 0 && <option value="none">Este cliente no tiene razón social</option>}
                    {(client?.taxEntities || []).map((t) => (
                      <option key={t.id} value={t.id}>{t.businessName} · {t.nit ? `NIT ${t.nit}` : 'NIT por completar'}{t.isPrimary && (client?.taxEntities || []).length > 1 ? ' (principal)' : ''}</option>
                    ))}
                  </select>
                </div>
                {/* Paso 1 en dos columnas parejas (16 Dic 2026): cada fila tiene la misma altura a los dos lados */}
                <div>
                  <label className={label}>Nombre del proyecto *</label>
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej.: Tienda online, Campaña Navidad 2026" className={field} />
                </div>
                <div>
                  <label className={label}>Responsable de cliente <span className="font-normal text-[#94a3b8]">(opcional)</span></label>
                  <select value={accountManagerId} onChange={(e) => setAccountManagerId(e.target.value)} className={field}>
                    <option value="">Sin asignar</option>
                    {/* Solo Comercial y Relación con clientes (§8.2, §37.4); se conserva el que ya traía el cliente */}
                    {people.filter((u) => u.status !== 'Inactive' && (['commercial', 'client_relationship'].includes(u.accessLevel || '') || u.id === accountManagerId)).map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  {/* Título a la izquierda e «Interno · no facturable» a la derecha, en la misma línea */}
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className={label.replace('mb-1', '')}>¿Qué tipo de proyecto es? *</span>
                    <span className="inline-flex items-center gap-1 text-xs text-[#334155]">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                        <input type="checkbox" checked={nonBillable} onChange={(e) => setNonBillable(e.target.checked)} className="w-3.5 h-3.5 accent-[#501f92] cursor-pointer" />
                        <span className="font-semibold">Interno · no facturable</span>
                      </label>
                      <InfoTip label="Interno · no facturable">Proyecto de UHURA Group que no se cobra (Gerencia, Administrativo, Rituales…). Sin rondas de ajuste ni insumos del cliente, y la carpeta de Drive es opcional.</InfoTip>
                    </span>
                  </div>
                  {/* Control segmentado de la altura de un campo; la explicación de cada tipo va en su «i» */}
                  <div role="radiogroup" aria-label="Tipo de proyecto" className="grid grid-cols-2 h-9 p-0.5 rounded-xl border border-[#cbd5e1] bg-[#f8fafc]">
                    {([
                      ['fixed_project', 'Proyecto único', 'Tiene inicio y entrega, sea del área que sea: una web, un chatbot, una estrategia SEO, una campaña de Navidad… Se planea con el alcance, las semanas de producción y las aprobaciones del cliente.'],
                      ['fee_monthly', 'Fee mensual', 'Servicio continuo por meses, con una bolsa de horas cada mes: soporte y mantenimiento web, administración de parrillas, SEO mensual… Sin fecha de entrega ni rondas de ajuste: los ajustes del día a día salen de la bolsa de horas.']
                    ] as const).map(([value, text, help]) => {
                      const active = projectType === value;
                      return (
                        <div
                          key={value}
                          role="radio"
                          aria-checked={active}
                          tabIndex={active ? 0 : -1}
                          onClick={() => setProjectType(value)}
                          onKeyDown={(e) => {
                            if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setProjectType(value); }
                            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); setProjectType(value === 'fixed_project' ? 'fee_monthly' : 'fixed_project'); }
                          }}
                          className={`inline-flex items-center justify-center gap-1 rounded-[10px] text-xs font-semibold cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#501f92]/40 ${active ? 'bg-white text-[#501f92] shadow-xs ring-1 ring-[#501f92]/30' : 'text-[#64748b] hover:text-[#0f172a]'}`}
                        >
                          <span>{text}</span>
                          <InfoTip label={text}>{help}</InfoTip>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <label className={label} htmlFor="np-drive">
                    Carpeta de Drive {nonBillable ? <span className="font-normal text-[#94a3b8]">(opcional)</span> : '*'}
                    <InfoTip label="Para qué es la carpeta">Donde Comercial deja los insumos del cliente y el equipo guarda los entregables. Si el cliente ya tiene carpeta, se propone esa; puedes cambiarla por la del proyecto.</InfoTip>
                  </label>
                  <input
                    id="np-drive"
                    type="url"
                    value={driveFolderUrl}
                    onChange={(e) => setDriveFolderUrl(e.target.value)}
                    placeholder="https://drive.google.com/drive/folders/..."
                    className={`${field} ${attempted && !nonBillable && !/^https?:\/\/\S+\.\S+/.test(driveFolderUrl.trim()) ? 'border-red-500 ring-2 ring-red-400/40' : ''}`}
                  />
                </div>
              </div>

              <div>
                <label className={label} htmlFor="np-responsibles">Responsables del proyecto *</label>
                <ProjectResponsiblesField
                  id="np-responsibles"
                  value={responsibleNames}
                  onChange={setResponsibleNames}
                  users={people}
                  currentUserName={currentUser?.name}
                  lockCurrentUser
                />
              </div>

              <div>
                <label className={label}>Brief o contexto <span className="font-normal text-[#94a3b8]">(opcional)</span></label>
                <textarea rows={3} value={brief} onChange={(e) => setBrief(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-white text-xs text-[#0f172a] focus:outline-none focus:border-[#501f92]" />
              </div>
            </div>
          )}

          {/* ── PASO 2 · HORAS Y FECHAS (el alcance lo arma el líder en Proyecto › Tareas, §37.14) ── */}
          {step === 2 && (
            <div className="space-y-4">
              {/* Horas vendidas y horas por rol (§37.12): lo que Comercial sabe al crear el proyecto */}
              <div className="rounded-2xl border border-[#e2e8f0] p-4 space-y-4">
                <p className="font-extrabold text-sm text-[#0f172a] flex items-center gap-2"><Clock className="w-4 h-4 text-[#501f92]" /> {nonBillable ? 'Horas estimadas' : 'Horas aprobadas'}</p>
                <div className="grid grid-cols-1 md:grid-cols-[13rem_minmax(0,1fr)] gap-x-6 gap-y-4 items-start">
                <div>
                  <label className={label} htmlFor="np-sold">
                    {hoursLabel}{isFee ? ' al mes' : ''} {nonBillable ? <span className="font-normal text-[#94a3b8]">(opcional)</span> : '*'}
                    <InfoTip label={hoursLabel}>{nonBillable ? 'Las horas que se planean para el' : 'La bolsa de horas del'} {isFee ? 'mes (se renueva cada ciclo)' : 'proyecto'}. Con ella se mide el consumo y la salud.</InfoTip>
                  </label>
                  <input
                    id="np-sold"
                    type="number"
                    min={0}
                    step={0.5}
                    inputMode="decimal"
                    value={soldHoursInput}
                    onChange={(e) => setSoldHoursInput(e.target.value)}
                    placeholder="Ej.: 120"
                    className={`${field} ${attempted && !nonBillable && soldHours <= 0 ? 'border-red-500 ring-2 ring-red-400/40' : ''}`}
                  />
                  {hasScope && soldHours <= 0 && (
                    <button type="button" onClick={() => setSoldHoursInput(String(totalHours))} className="mt-1 text-[11px] font-bold text-[#501f92] hover:underline cursor-pointer">
                      Usar las del alcance ({totalHours} h)
                    </button>
                  )}
                  {hasScope && soldHours > 0 && Math.abs(soldHours - totalHours) > 0.05 && (
                    <p className="mt-1 text-[11px] text-[#92400e]">El alcance suma {totalHours} h.</p>
                  )}
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <span className={label.replace('mb-1', '')}>
                      Horas por rol <span className="font-normal text-[#94a3b8]">(opcional{isFee ? ', al mes' : ''})</span>
                      <InfoTip label="Horas por rol">Las horas {nonBillable ? 'estimadas' : 'aprobadas'} de cada rol. Al crear tareas, ECO muestra cuánto le queda a cada rol (guía, nunca bloqueo) y la salud del proyecto avisa si un rol se pasa.</InfoTip>
                    </span>
                    {scopeHoursByRole.length > 0 && (
                      <button type="button" onClick={() => setRoleRows(scopeHoursByRole.map((r, i) => ({ key: `scope-${i}-${r.role}`, role: r.role, hours: String(r.hours) })))} className="text-[11px] font-bold text-[#501f92] hover:underline cursor-pointer">
                        Tomar las del alcance
                      </button>
                    )}
                  </div>
                  <div className="space-y-2">
                  {roleRows.map((row, idx) => (
                    <div key={row.key} className="grid grid-cols-[minmax(0,1fr)_5.5rem_auto] items-center gap-2">
                      <select
                        aria-label={`Rol ${idx + 1}`}
                        value={row.role}
                        onChange={(e) => setRoleRows((rows) => rows.map((r) => (r.key === row.key ? { ...r, role: e.target.value } : r)))}
                        className={field}
                      >
                        <option value="">Elige un rol…</option>
                        {[...STANDARD_UHURA_ROLES, ...(row.role && !(STANDARD_UHURA_ROLES as readonly string[]).includes(row.role) ? [row.role] : [])].map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                      <input
                        aria-label={`Horas de ${row.role || `rol ${idx + 1}`}`}
                        type="number"
                        min={0}
                        step={0.5}
                        inputMode="decimal"
                        value={row.hours}
                        onChange={(e) => setRoleRows((rows) => rows.map((r) => (r.key === row.key ? { ...r, hours: e.target.value } : r)))}
                        placeholder="h"
                        className={field}
                      />
                      <button type="button" aria-label="Quitar rol" onClick={() => setRoleRows((rows) => rows.filter((r) => r.key !== row.key))} className="p-2 rounded-lg text-[#94a3b8] hover:text-[#dc2626] hover:bg-[#fef2f2] cursor-pointer shrink-0">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button type="button" onClick={() => setRoleRows((rows) => [...rows, { key: `r-${Date.now()}-${rows.length}`, role: '', hours: '' }])} className="inline-flex items-center gap-1 text-xs font-bold text-[#501f92] hover:underline cursor-pointer">
                      <Plus className="w-3.5 h-3.5" /> Agregar rol
                    </button>
                    {roleBudgetRows.length > 0 && (
                      <span className={`text-[11px] font-semibold ${soldHours > 0 && roleHoursTotal > soldHours + 0.05 ? 'text-[#dc2626]' : 'text-[#64748b]'}`}>
                        {soldHours > 0
                          ? roleHoursTotal > soldHours + 0.05
                            ? `Las horas por rol (${roleHoursTotal} h) pasan las ${nonBillable ? 'estimadas' : 'vendidas'} (${soldHours} h)`
                            : `Repartidas ${roleHoursTotal} de ${soldHours} h${soldHours - roleHoursTotal > 0.05 ? ` · sin repartir ${Number((soldHours - roleHoursTotal).toFixed(1))} h` : ''}`
                          : `${roleHoursTotal} h por rol`}
                      </span>
                    )}
                  </div>
                  </div>
                </div>
                </div>
              </div>

              {!nonBillable && (
                <div className="rounded-2xl border border-[#e2e8f0] p-4 space-y-2">
                  <label className={label} htmlFor="np-valor">
                    {isFee ? 'Valor mensual del fee (COP, sin IVA)' : 'Valor del proyecto (COP, sin IVA)'}
                    <InfoTip label="Valor del proyecto">Con él se calcula el margen y lo que falta por facturar. Si el proyecto ya venía en curso antes de ECO, escribe solo lo que <b>falta por ejecutar y facturar</b>, con las horas que faltan: así no sale con margen del 100 %.</InfoTip>
                  </label>
                  {/* Pesos con los puntos que se ponen solos y su lectura en millones (§35.14) */}
                  <MoneyInput id="np-valor" value={projectValueCop ? Number(projectValueCop) : undefined} onValueChange={(v) => setProjectValueCop(v === undefined ? '' : String(v))} placeholder="Ej.: 45.000.000" className={field} />
                  {Number(projectValueCop) > 0 && <p className="text-[11px] text-[#64748b]">= {formatMillions(Number(projectValueCop))}{isFee && contractMonths > 1 ? ` al mes · ${formatMillions(Number(projectValueCop) * contractMonths)} en ${contractMonths} meses` : ''}</p>}
                </div>
              )}
              {isFee ? (
                <div className="rounded-2xl border border-[#e2e8f0] p-4 space-y-4">
                  <p className="font-extrabold text-sm text-[#0f172a] flex items-center gap-2"><CalendarDays className="w-4 h-4 text-[#501f92]" /> Contrato</p>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label className={label}>Fecha de inicio *</label>
                      <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={field} />
                    </div>
                    <div>
                      <label className={label}>Meses del contrato *</label>
                      <input type="number" min={1} max={36} value={contractMonths} onChange={(e) => setContractMonths(Number(e.target.value))} className={field} />
                    </div>
                    <div>
                      <label className={label}>Horas no usadas del mes</label>
                      <select value={rolloverPolicy} onChange={(e) => setRolloverPolicy(e.target.value as FeeRolloverPolicy)} className={field}>
                        <option value="none">No pasan al mes siguiente (regla general)</option>
                        <option value="carry_over">Pasan todas (pactado con el cliente)</option>
                        <option value="contractual_cap">Pasan hasta el 25 % (pactado)</option>
                      </select>
                    </div>
                  </div>
                  <p className="text-[11px] text-[#64748b]">Cada mes abre su ciclo con {hasScope ? 'las tareas del alcance' : 'las tareas que arme el líder'} y su bolsa de {soldHours > 0 ? soldHours : totalHours} h. Los ajustes del día a día con el cliente salen de esa bolsa: no hay rondas.</p>
                </div>
              ) : (
                <div className="rounded-2xl border border-[#e2e8f0] p-4 space-y-4">
                  <p className="font-extrabold text-sm text-[#0f172a] flex items-center gap-2"><CalendarDays className="w-4 h-4 text-[#501f92]" /> Fechas</p>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label className={label}>Fecha de inicio *</label>
                      <input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); setEndDateOverride(null); }} className={field} />
                    </div>
                    <div>
                      <label className={label}>Semanas de producción *</label>
                      <input type="number" min={1} max={104} value={productionWeeks || ''} onChange={(e) => { setWeeksOverride(Number(e.target.value)); setEndDateOverride(null); }} className={field} />
                      <span className="text-[10.5px] text-[#94a3b8]">{hasScope ? `Del alcance: ${scopeWeeks || '—'}` : 'Sin alcance: escríbelas tú'}</span>
                    </div>
                    <div>
                      <label className={label}>Entrega</label>
                      <input type="date" value={endDate || ''} min={startDate} onChange={(e) => setEndDateOverride(e.target.value || null)} className={field} />
                      {endDateOverride && suggested && endDateOverride !== suggested.endDate && (
                        <>
                          <span className="block text-[10.5px] text-[#92400e]">
                            Elegiste otra entrega: quedan {manualProductionDays} días de producción y «Iniciar proyecto» llegará a esta fecha.
                          </span>
                          <button type="button" onClick={() => setEndDateOverride(null)} className="text-[10.5px] font-bold text-[#501f92] hover:underline cursor-pointer">
                            Volver a la sugerida ({formatDate(suggested.endDate)})
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Presentaciones: aplican a cualquier área (producto, creativo, SEO, contenidos…) */}
                  <div className="rounded-xl border border-[#f1f5f9] bg-[#f8fafc] px-3 py-2.5">
                    <p className="text-xs font-bold text-[#0f172a]">
                      Aprobaciones del cliente<InfoTip label="Aprobación del cliente">Cada vez que el cliente revisa un avance y lo aprueba: un concepto, un diseño, una estrategia, una parrilla… Cada una incluye una ronda: el cliente manda sus comentarios en un solo envío y nosotros ajustamos. Si vuelve a pedir cambios sobre lo mismo, es una ronda adicional.</InfoTip>:{' '}
                      {nonBillable ? 'ninguna (proyecto interno)' : suggested ? `${suggested.presentations}` : 'se definen en «Iniciar proyecto», con el alcance'}
                    </p>
                    {!nonBillable && (
                      <>
                        {suggested && suggested.presentationLabels.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {suggested.presentationLabels.map((l, i) => (
                              <span key={`${l}-${i}`} className="px-2 py-0.5 rounded-full bg-white border border-[#e2e8f0] text-[11px] font-semibold text-[#334155]">{l}</span>
                            ))}
                          </div>
                        )}
                        <p className="mt-1.5 text-[11px] text-[#64748b]">
                          Cada vez que el cliente revisa y aprueba un avance, sea del área que sea: un prototipo, una estrategia SEO, un flujo de chatbot, las piezas de una campaña… Cada una incluye una ronda: el cliente revisa y nosotros ajustamos. Se sugieren según el alcance y se ajustan al «Iniciar proyecto».
                        </p>
                      </>
                    )}
                  </div>

                  {!hasScope && (
                    <p className="text-[11px] text-[#475569] bg-[#faf7ff] border border-[#ede9fe] rounded-xl px-3 py-2">
                      La entrega sale de las semanas de producción. El líder arma el alcance en Proyecto › Tareas y la recalcula en «Iniciar proyecto».
                    </p>
                  )}
                  {suggested && (
                    <p className="text-[11px] text-[#475569] bg-[#faf7ff] border border-[#ede9fe] rounded-xl px-3 py-2">
                      <strong>Entrega sugerida: {formatDate(suggested.endDate)}</strong> · producción {suggested.productionDays} días
                      {suggested.clientQaDays > 0 ? ` + revisión del cliente ${suggested.clientQaDays} días (${suggested.presentations} aprobaci${suggested.presentations === 1 ? 'ón' : 'ones'})` : ''}
                      {` = ${suggested.totalBusinessDays} días hábiles`} (sin fines de semana ni festivos). Es el mismo cálculo de «Iniciar proyecto», donde se programa cada tarea.
                    </p>
                  )}
                </div>
              )}

              <div className="rounded-2xl border border-[#e2e8f0] p-4">
                <p className="font-extrabold text-sm text-[#0f172a] mb-3">Resumen</p>
                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div><dt className="text-[#64748b]">Tipo</dt><dd className="font-bold text-[#0f172a]">{isFee ? 'Fee mensual' : 'Proyecto único'}{nonBillable ? ' · interno' : ''}</dd></div>
                  <div><dt className="text-[#64748b]">Inicio</dt><dd className="font-bold text-[#0f172a]">{formatDate(startDate)}</dd></div>
                  <div><dt className="text-[#64748b]">{isFee ? 'Contrato' : 'Entrega'}</dt><dd className="font-bold text-[#0f172a]">{isFee ? `${contractMonths} meses` : endDate ? formatDate(endDate) : '—'}</dd></div>
                  <div><dt className="text-[#64748b]">{hoursLabel}</dt><dd className="font-bold text-[#0f172a]">{soldHours > 0 ? soldHours : totalHours} h{isFee ? ' / mes' : ''}{roleBudgetRows.length > 0 ? ` · ${roleBudgetRows.length} rol${roleBudgetRows.length === 1 ? '' : 'es'}` : ''}</dd></div>
                  <div className="col-span-2 sm:col-span-4"><dt className="text-[#64748b]">Alcance</dt><dd className="font-bold text-[#0f172a]">{hasScope ? `${quote.deliverables.length} entregables · ${taskCount} tareas · ${totalHours} h${isFee ? ' / mes' : ''}` : 'Lo arma cada líder en Proyecto › Tareas (catálogo o a la medida)'}</dd></div>
                </dl>
                <p className="mt-3 text-[11px] text-[#64748b]">El proyecto nace «Por iniciar». Revisa que las horas y las personas tengan sentido y luego pulsa «Iniciar proyecto»: ahí se programa cada tarea.</p>
              </div>
            </div>
          )}

          {/* «Siguiente» y «Crear proyecto» quedan inactivos hasta llenar lo obligatorio (16 Dic 2026): aquí se dice qué falta */}
          {missing.length > 0 && (
            <p role={attempted ? 'alert' : undefined} aria-live="polite" className={`mt-4 text-[11px] font-semibold ${attempted ? 'text-[#dc2626]' : 'text-[#64748b]'}`}>
              Para {step < 2 ? 'seguir' : 'crear el proyecto'} falta: {missing.join(', ')}.
            </p>
          )}
        </div>

        {/* Pie */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-t border-[#f1f5f9] bg-[#f8fafc]">
          {step > 1 ? (
            <button type="button" onClick={() => { setAttempted(false); setStep(1); }} className="inline-flex items-center gap-1 h-9 px-3 rounded-xl text-xs font-bold text-[#475569] hover:bg-[#e2e8f0] cursor-pointer">
              <ChevronLeft className="w-4 h-4" /> Atrás
            </button>
          ) : (
            <button type="button" onClick={onClose} className="h-9 px-3 rounded-xl text-xs font-bold text-[#475569] hover:bg-[#e2e8f0] cursor-pointer">Cancelar</button>
          )}
          {step < 2 ? (
            <button type="button" onClick={next} disabled={missing.length > 0} title={missing.length ? `Falta: ${missing.join(', ')}` : undefined} className="inline-flex items-center gap-1 h-9 px-4 rounded-xl bg-[#501f92] hover:bg-[#3d1572] disabled:bg-[#cbd5e1] disabled:text-white disabled:cursor-not-allowed text-white text-xs font-bold cursor-pointer">
              Siguiente <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button type="button" onClick={handleCreate} disabled={busy || missing.length > 0} aria-busy={busy} title={missing.length ? `Falta: ${missing.join(', ')}` : undefined} className={`h-9 px-4 rounded-xl bg-[#501f92] hover:bg-[#3d1572] text-white text-xs font-bold cursor-pointer ${busy ? 'disabled:opacity-60 disabled:cursor-wait' : 'disabled:bg-[#cbd5e1] disabled:cursor-not-allowed'}`}>
              {busy ? 'Guardando…' : 'Crear proyecto'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
