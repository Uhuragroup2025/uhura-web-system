import React, { useState, useMemo, useEffect } from 'react';
import {
  NewBusinessOpportunity,
  QuoteProposal,
  ProjectType,
  UserItem,
  ClientProfile,
  ServiceCommercialItem,
  QuoteDeliverable
} from '../types';
import { isEligibleTeamMember, resolveServiceArea, leadForArea } from './teamCandidates';
import { CATALOG_2026 } from '../templates/catalog2026';
import { formatCurrency } from '../../../utils/formatters';
import {
  CheckCircle2,
  X,
  Building2,
  Calendar,
  Sparkles,
  FolderOpen,
  AlertCircle
} from 'lucide-react';
import { useSubmitOnce } from '../ui/useSubmitOnce';
import { userRoleLabel } from '../userRoleLabel';

export interface ConvertedProjectPlan {
  serviceId: string;
  serviceName: string;
  projectName: string;
  projectType: ProjectType;
  hubspotDealId?: string | null;
  hubspotDealStage?: string;
  soldValue?: number;
  soldMonthlyValue?: number;
  monthsDuration?: number;
  billingCurrency?: import('../types').BillingCurrency;
  billingValue?: number;
  quoteExchangeRate?: number;
  quoteExchangeRateFixedAt?: string;
  rolloverPolicy?: 'none' | 'carry_over' | 'contractual_cap';
  deliverableIds: string[];
  leadUserId?: string;
  leadUserName?: string;
  includedReworkRounds?: number;
  scheduleConfig?: {
    clientKickoffWaitDays?: number;
    gateApprovalWaitDays?: number; // @deprecated
    gateCount?: number;            // @deprecated
    includedReworkRounds: number;
    reworkRoundDays?: number;
    productionWeeks?: number;
  };
}

export interface ConvertOpportunityPayload {
  projects: ConvertedProjectPlan[];
  leadUserId: string;
  leadUserIds?: string[];
  leadName: string;
  specialistUserIds?: string[];
  /** @deprecated Las fechas se definen al «Iniciar proyecto», nunca en la conversión. */
  startDate?: string;
  /** @deprecated Las fechas se definen al «Iniciar proyecto», nunca en la conversión. */
  endDate?: string;
  initialFormalizationStatus?: 'pendiente_formalizacion' | 'activo';
  startConditionsConfig?: any;
  includedReworkRounds?: number;
  scheduleConfig?: {
    clientKickoffWaitDays?: number;
    gateApprovalWaitDays?: number; // @deprecated
    gateCount?: number;            // @deprecated
    includedReworkRounds: number;
  };

  // Legacy fallback compatibility
  projectName: string;
  projectType: ProjectType;
  approvedServiceIds: string[];
  isMixed: boolean;
  fixedProjectName?: string;
  feeProjectName?: string;
}

interface ConvertOpportunityModalProps {
  isOpen: boolean;
  opportunity: NewBusinessOpportunity;
  activeQuote: QuoteProposal;
  users?: UserItem[];
  clients?: ClientProfile[];
  onClose: () => void;
  onConfirm: (payload: ConvertOpportunityPayload) => void;
}

export const ConvertOpportunityModal: React.FC<ConvertOpportunityModalProps> = ({
  isOpen,
  opportunity,
  activeQuote,
  users: teamUsers = [],
  clients = [],
  onClose,
  onConfirm
}) => {
  const users = teamUsers.filter(isEligibleTeamMember);

  // Cliente en cartera vs nuevo cliente
  const matchedExistingClient = useMemo(() => {
    if (!clients || clients.length === 0) return null;
    if (opportunity.clientId) {
      return clients.find((c) => c.id === opportunity.clientId) || null;
    }
    return null;
  }, [clients, opportunity]);

  const clientName = matchedExistingClient
    ? matchedExistingClient.name
    : opportunity.prospectAccountName || 'Cliente';

  // Obtener servicios comerciales de la cotización
  const allServices: ServiceCommercialItem[] = useMemo(() => {
    if (activeQuote.commercialStructure && activeQuote.commercialStructure.length > 0) {
      return activeQuote.commercialStructure;
    }
    return activeQuote.deliverables.map((d) => ({
      serviceId: d.id,
      serviceName: d.name,
      modality: (opportunity.projectType || 'fixed_project') as 'fixed_project' | 'fee_monthly',
      weeksRef: activeQuote.estimatedWeeks || 0,
      totalValue: activeQuote.totalQuotedValue || 0,
      deliverableIds: [d.id]
    }));
  }, [activeQuote, opportunity.projectType]);

  // Regla HubSpot: Solo los servicios en 'Cierre ganado' o 'Información enviada para facturación'
  // (o approved: true si se validó previamente) se aprueban para conversión.
  // Los servicios en 'Cierre perdido' son expresamente excluidos.
  const wonServices = useMemo(() => {
    const won = allServices.filter((s) => {
      if (s.hubspotDealStage === 'Cierre perdido') return false;
      if (s.hubspotDealStage === 'Cierre ganado' || s.hubspotDealStage === 'Información enviada para facturación') return true;
      return s.approved === true;
    });

    // Un solo servicio se aprueba automáticamente al convertir (#132). Con varios, solo se
    // convierten los que Comercial marcó como ganados: nunca «todos los no perdidos» (#19).
    if (won.length === 0 && allServices.length === 1 && allServices[0].hubspotDealStage !== 'Cierre perdido') {
      return allServices;
    }
    return won;
  }, [allServices]);

  const lostServices = useMemo(() => {
    return allServices.filter((s) => s.hubspotDealStage === 'Cierre perdido');
  }, [allServices]);

  // Mapear cada servicio a sus entregables correspondientes en activeQuote
  const getDeliverablesForService = (service: ServiceCommercialItem): QuoteDeliverable[] => {
    if (service.deliverableIds && service.deliverableIds.length > 0) {
      const matched = activeQuote.deliverables.filter((d) => service.deliverableIds?.includes(d.id));
      if (matched.length > 0) return matched;
    }
    // Fallback: match by service id or name
    const byIdOrName = activeQuote.deliverables.filter(
      (d) => d.id === service.serviceId || d.name.toLowerCase() === service.serviceName.toLowerCase()
    );
    if (byIdOrName.length > 0) return byIdOrName;
    return activeQuote.deliverables;
  };

  // Nombres sugeridos y editables: [Nombre del servicio] — [Nombre del cliente]
  const [projectNames, setProjectNames] = useState<Record<string, string>>({});
  // Líder operativo asignado independientemente por cada servicio ganado
  const [serviceLeadUserIds, setServiceLeadUserIds] = useState<Record<string, string>>({});
  // Tandas de ajustes permitidas por servicio (default: 2)
  const [serviceReworkRounds, setServiceReworkRounds] = useState<Record<string, number>>({});
  // Días hábiles que consume cada tanda de ajustes (feedback cliente + aplicación). Default: 3
  const [serviceReworkRoundDays, setServiceReworkRoundDays] = useState<Record<string, number>>({});
  // Fee mensual: vigencia del contrato (meses) y política de horas no usadas
  const [serviceContractMonths, setServiceContractMonths] = useState<Record<string, number>>({});
  const [serviceRollover, setServiceRollover] = useState<Record<string, 'none' | 'carry_over' | 'contractual_cap'>>({});

  useEffect(() => {
    setProjectNames((prev) => {
      const missing = wonServices.filter((svc) => !prev[svc.serviceId]);
      if (missing.length === 0) return prev; // sin cambios: evita re-render en bucle
      const next = { ...prev };
      missing.forEach((svc) => {
        next[svc.serviceId] = `${svc.serviceName} — ${clientName}`;
      });
      return next;
    });
  }, [wonServices, clientName]);

  // Resolver usuarios elegibles como líderes
  const eligibleLeaders = useMemo(() => {
    if (users.length === 0) return [];
    const filtered = users.filter(
      (u) =>
        u.accessLevel === 'system_admin' ||
        u.accessLevel === 'executive' ||
        u.accessLevel === 'leader' ||
        u.role?.toLowerCase().includes('lead') ||
        u.role?.toLowerCase().includes('direc') ||
        u.role?.toLowerCase().includes('geren') ||
        u.role?.toLowerCase().includes('ceo')
    );
    return filtered.length > 0 ? filtered : users;
  }, [users]);

  // Preseleccionar al líder del scoping
  const initialLeadUser = useMemo(() => {
    if (opportunity.leadUserId) {
      const match = users.find((u) => u.id === opportunity.leadUserId);
      if (match) return match;
    }
    return eligibleLeaders[0] || null;
  }, [opportunity, users, eligibleLeaders]);

  // Líder por servicio según su área: Producto Digital → Product Lead, Creativo → Creative
  // Strategy Lead, Growth → Growth Manager. Si no se puede inferir, el líder del scoping.
  useEffect(() => {
    setServiceLeadUserIds((prev) => {
      const fallbackId = initialLeadUser?.id || eligibleLeaders[0]?.id || '';
      const missing = wonServices.filter((svc) => !prev[svc.serviceId]);
      if (missing.length === 0) return prev; // sin cambios: evita re-render en bucle
      const preferredIds = opportunity.leadUserIds?.length ? opportunity.leadUserIds : [opportunity.leadUserId];
      const next = { ...prev };
      missing.forEach((svc) => {
        const area = resolveServiceArea({
          serviceName: svc.serviceName,
          catalog: CATALOG_2026,
          activities: getDeliverablesForService(svc).flatMap((d) => d.backlogItems)
        });
        const areaLead = leadForArea(area, users, preferredIds);
        const id = areaLead?.id || fallbackId;
        if (id) next[svc.serviceId] = id;
      });
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wonServices, initialLeadUser, eligibleLeaders, users, opportunity.leadUserIds, opportunity.leadUserId]);

  // Selección múltiple de líderes operativos
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>(() =>
    initialLeadUser ? [initialLeadUser.id] : []
  );

  const selectedSpecialistIds = Array.from(
    new Set(
      activeQuote.deliverables.flatMap((deliverable) =>
        deliverable.backlogItems.flatMap((activity) =>
          activity.suggestedUserId ? [activity.suggestedUserId] : []
        )
      )
    )
  );


  const { busy, claim } = useSubmitOnce(); // evita el doble guardado (§34.17)
  if (!isOpen) return null;

  const currency = activeQuote.currency || 'COP';
  const selectedLeadUsers = users.filter((u) => selectedLeadIds.includes(u.id));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (wonServices.length === 0) return;
    if (opportunity.clientId && !matchedExistingClient) return;
    if (!claim()) return; // doble clic: no crear los proyectos dos veces

    // Regla canónica 1:1:1:
    // 1 servicio en ECO = 1 negocio en HubSpot = 1 proyecto independiente en ECO
    // Cada proyecto tiene su propio Líder Operativo asignado por Comercial
    const fallbackLeadId = selectedLeadUsers[0]?.id || initialLeadUser?.id || eligibleLeaders[0]?.id;

    const convertedProjects: ConvertedProjectPlan[] = wonServices.map((svc) => {
      const customName = (projectNames[svc.serviceId] || `${svc.serviceName} — ${clientName}`).trim();
      const serviceDeliverables = getDeliverablesForService(svc);
      const svcLeadId = serviceLeadUserIds[svc.serviceId] || fallbackLeadId;
      const svcLeadUser = users.find((u) => u.id === svcLeadId);
      const reworkRounds = serviceReworkRounds[svc.serviceId] ?? 2;
      const reworkRoundDays = serviceReworkRoundDays[svc.serviceId] ?? 5;
      const isFixed = svc.modality === 'fixed_project';

      return {
        serviceId: svc.serviceId,
        serviceName: svc.serviceName,
        projectName: customName,
        projectType: svc.modality,
        hubspotDealId: svc.hubspotDealId || null,
        hubspotDealStage: svc.hubspotDealStage,
        soldValue: svc.modality === 'fixed_project' ? svc.totalValue : undefined,
        soldMonthlyValue: svc.modality === 'fee_monthly' ? svc.monthlyValue : undefined,
        monthsDuration: svc.modality === 'fee_monthly' ? (serviceContractMonths[svc.serviceId] ?? svc.monthsDuration ?? 6) : undefined,
        rolloverPolicy: svc.modality === 'fee_monthly' ? (serviceRollover[svc.serviceId] ?? 'none') : undefined,
        billingCurrency: svc.billingCurrency || 'COP',
        billingValue: svc.billingValue,
        quoteExchangeRate: svc.quoteExchangeRate,
        quoteExchangeRateFixedAt: svc.quoteExchangeRateFixedAt,
        deliverableIds: serviceDeliverables.map((d) => d.id),
        leadUserId: svcLeadId,
        leadUserName: svcLeadUser?.name || 'Líder de Proyecto',
        includedReworkRounds: reworkRounds,
        scheduleConfig: {
          includedReworkRounds: isFixed ? reworkRounds : 0,
          reworkRoundDays,
          productionWeeks: svc.weeksRef || undefined
        }
      };
    });

    const isMixed = wonServices.some((s) => s.modality === 'fixed_project') && wonServices.some((s) => s.modality === 'fee_monthly');

    const allAssignedLeadIds = Array.from(
      new Set(convertedProjects.map((p) => p.leadUserId).filter(Boolean) as string[])
    );
    const primaryLeadId = allAssignedLeadIds[0] || fallbackLeadId;
    const primaryLeadUsers = users.filter((u) => allAssignedLeadIds.includes(u.id));

    onConfirm({
      projects: convertedProjects,
      leadUserId: primaryLeadId,
      leadUserIds: allAssignedLeadIds.length > 0 ? allAssignedLeadIds : [primaryLeadId],
      leadName: primaryLeadUsers.map((u) => u.name).join(', ') || 'Líder de Proyecto',
      specialistUserIds: selectedSpecialistIds.filter((id) => users.some((user) => user.id === id)),
      initialFormalizationStatus: 'pendiente_formalizacion',
      startConditionsConfig: {
        contractSignedRequired: true,
        contractSignedCompleted: false,
        downPaymentRequired: 'required',
        downPaymentPercentage: 50,
        downPaymentReceived: false,
        fiscalDocsRequiredBeforeBilling: true,
        fiscalDocsCompleted: false,
        onboardingCompleted: false
      },
      includedReworkRounds: convertedProjects[0]?.includedReworkRounds || 2,
      scheduleConfig: convertedProjects[0]?.scheduleConfig || {
        includedReworkRounds: 2,
        reworkRoundDays: 5
      },
      // Compatibilidad legacy
      projectName: convertedProjects[0]?.projectName || `${clientName} — Proyecto`,
      projectType: convertedProjects[0]?.projectType || 'fixed_project',
      approvedServiceIds: wonServices.map((s) => s.serviceId),
      isMixed,
      fixedProjectName: convertedProjects.find((p) => p.projectType === 'fixed_project')?.projectName,
      feeProjectName: convertedProjects.find((p) => p.projectType === 'fee_monthly')?.projectName
    });
  };

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-[#e2e8f0] overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-[#501f92] to-[#7839ee] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-white/15 text-white">
              <Sparkles className="w-5 h-5 text-[#d4ff4a]" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold">Convertir a Cliente & Proyecto(s)</h3>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-white/20 text-[#d4ff4a]">
                  1 Servicio = 1 Proyecto
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Formulario */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5 text-xs text-[#0f172a]">
          {/* Banner de Detección de Cliente Existente vs Nuevo */}
          {matchedExistingClient ? (
            <div className="p-3.5 rounded-xl bg-[#ecfdf5] border border-[#a7f3d0] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="p-2 rounded-lg bg-[#10b981]/15 text-[#047857] shrink-0">
                  <Building2 className="w-4 h-4" />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <strong className="text-xs text-[#065f46]">
                      Cliente existente detectado: {matchedExistingClient.name}
                    </strong>
                    <span className="text-[10px] font-bold px-2 py-0.2 rounded-full bg-[#10b981]/20 text-[#065f46]">
                      En cartera
                    </span>
                  </div>
                  <p className="text-[11px] text-[#047857] leading-relaxed">
                    Se asociarán los nuevos proyectos a esta cuenta existente en el directorio sin duplicar datos ni exigir RUT previo.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-[#faf5ff] border border-[#e9d5ff] flex items-center gap-2.5">
              <span className="p-2 rounded-lg bg-[#501f92]/10 text-[#501f92] shrink-0">
                <Building2 className="w-4 h-4" />
              </span>
              <div>
                <strong className="text-xs text-[#501f92]">
                  Alta de nuevo Cliente: {clientName}
                </strong>
                <p className="text-[11px] text-[#475569] leading-relaxed">
                  Se creará automáticamente en <em>/app/clientes</em> con el contacto <strong>{opportunity.contactName || 'Contacto Comercial'}</strong> ({opportunity.contactEmail || 'sin correo'}).
                </p>
              </div>
            </div>
          )}

          {/* Información de Servicios Ganados vs Perdidos */}
          {lostServices.length > 0 && (
            <div className="p-3 rounded-xl bg-[#fff1f2] border border-[#fecdd3] text-xs text-[#9f1239] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-[#e11d48]" />
              <span>
                <strong>{lostServices.length} servicio(s) en Cierre perdido:</strong>{' '}
                {lostServices.map((s) => s.serviceName).join(', ')}. Quedan excluidos de la conversión y no generarán proyectos ni tareas.
              </span>
            </div>
          )}

          {/* Vista previa de la conversión: Tarjeta editable por CADA servicio ganado */}
          <div className="p-4 rounded-xl bg-[#faf5ff] border border-[#e9d5ff] space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-[#e9d5ff]/70">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-[#501f92]" />
                <span className="text-xs font-extrabold text-[#501f92] uppercase tracking-wider">
                  Proyectos a crear ({wonServices.length} independiente{wonServices.length === 1 ? '' : 's'})
                </span>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-[#501f92] border border-[#d8b4fe]">
                {wonServices.length} servicio{wonServices.length === 1 ? '' : 's'} ganado{wonServices.length === 1 ? '' : 's'} = {wonServices.length} proyecto{wonServices.length === 1 ? '' : 's'}
              </span>
            </div>

            <p className="text-[11px] text-[#64748b]">
              Conforme a la regla 1:1, cada servicio ganado genera su propio proyecto operativo con sus entregables y horas exclusivas:
            </p>

            {/* Tarjetas de Proyectos independientes */}
            <div className="space-y-3">
              {wonServices.map((service, idx) => {
                const isFixed = service.modality === 'fixed_project';
                const serviceDeliverables = getDeliverablesForService(service);
                const currentName = projectNames[service.serviceId] ?? `${service.serviceName} — ${clientName}`;

                return (
                  <div
                    key={service.serviceId || idx}
                    className="p-3.5 rounded-xl bg-white border border-[#cbd5e1] hover:border-[#94a3b8] transition-all shadow-2xs space-y-3"
                  >
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#501f92]/10 text-[#501f92] flex items-center justify-center font-bold text-[10px]">
                          {idx + 1}
                        </span>
                        <strong className="font-extrabold text-xs text-[#0f172a]">
                          {service.serviceName}
                        </strong>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        {service.hubspotDealId && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#fff7ed] text-[#c2410c] border border-[#fed7aa]">
                            Deal: {service.hubspotDealId}
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-lg ${
                            service.hubspotDealStage === 'Información enviada para facturación'
                              ? 'bg-[#3b82f6]/10 text-[#1d4ed8] border border-[#bfdbfe]'
                              : 'bg-[#059669]/10 text-[#047857] border border-[#a7f3d0]'
                          }`}
                        >
                          {service.hubspotDealStage || 'Cierre ganado'}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-lg ${
                            isFixed
                              ? 'bg-[#501f92]/10 text-[#501f92]'
                              : 'bg-[#059669]/10 text-[#047857]'
                          }`}
                        >
                          {isFixed ? 'Proyecto único' : 'Fee mensual'}
                        </span>
                      </div>
                    </div>

                    {/* Input editable de Nombre del proyecto */}
                    <div className="space-y-1">
                      <label className="font-bold text-[#475569] block text-[11px]">
                        Nombre del proyecto: <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={currentName}
                        onChange={(e) => {
                          const val = e.target.value;
                          setProjectNames((prev) => ({ ...prev, [service.serviceId]: val }));
                        }}
                        placeholder={`Ej: ${service.serviceName} — ${clientName}`}
                        className="w-full p-2.5 rounded-xl border border-[#cbd5e1] text-[#0f172a] text-xs font-bold focus:ring-2 focus:ring-[#501f92] bg-white shadow-2xs"
                      />
                    </div>

                    {/* Selector de Líder Operativo por servicio */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="font-bold text-[#475569] block text-[11px]">
                          Líder operativo asignado a este servicio: <span className="text-red-500">*</span>
                        </label>
                        <span className="text-[10px] text-[#501f92] font-semibold">
                          Responsable operativo
                        </span>
                      </div>
                      <select
                        value={serviceLeadUserIds[service.serviceId] || initialLeadUser?.id || eligibleLeaders[0]?.id || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setServiceLeadUserIds((prev) => ({
                            ...prev,
                            [service.serviceId]: val
                          }));
                        }}
                        className="w-full p-2.5 rounded-xl border border-[#cbd5e1] text-[#0f172a] text-xs font-semibold focus:ring-2 focus:ring-[#501f92] bg-white shadow-2xs cursor-pointer"
                      >
                        {[...eligibleLeaders, ...users.filter((u) => Object.values(serviceLeadUserIds).includes(u.id) && !eligibleLeaders.some((l) => l.id === u.id))].map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} — {userRoleLabel(u, 'Líder de Proyecto')}
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-[#64748b]">
                        {wonServices.length > 1
                          ? 'Comercial puede asignar el mismo líder o diferentes líderes para cada servicio ganado.'
                          : 'Asigna el líder operativo del alcance o cámbialo si otro líder ejecutará el proyecto.'}
                      </p>
                    </div>

                    {/* Entregables asignados exclusivamente a este proyecto */}
                    <div className="space-y-1.5 pt-1 border-t border-[#f1f5f9]">
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span className="uppercase font-bold text-[#64748b]">
                          Entregables de este servicio ({serviceDeliverables.length}):
                        </span>
                        <span className="font-black text-[#0f172a]">
                          {isFixed
                            ? formatCurrency(service.totalValue || 0, currency)
                            : `${formatCurrency(service.monthlyValue || 0, currency)}/mes (${service.monthsDuration || 0}m)`}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {serviceDeliverables.map((d) => (
                          <span
                            key={d.id}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#f8fafc] border border-[#e2e8f0] text-[11px] font-medium text-[#334155]"
                          >
                            <span>{d.name}</span>
                            <span className="text-[10px] text-[#64748b]">
                              ({d.totalHoursRollup || d.backlogItems.reduce((acc, a) => acc + (a.estimatedHours || 0), 0)}h)
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Fee mensual: vigencia del contrato y horas no usadas */}
                    {service.modality === 'fee_monthly' && (
                      <div className="space-y-2 pt-2 border-t border-[#f1f5f9]">
                        <span className="font-bold text-[#475569] block text-[11px]">Contrato del fee</span>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="space-y-1 block">
                            <span className="text-[10.5px] font-semibold text-[#475569] block">Vigencia (meses)</span>
                            <input
                              type="number"
                              min="1"
                              max="36"
                              value={serviceContractMonths[service.serviceId] ?? service.monthsDuration ?? 6}
                              onChange={(e) => {
                                const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                                setServiceContractMonths((prev) => ({ ...prev, [service.serviceId]: val }));
                              }}
                              className="w-full p-2 rounded-xl border border-[#cbd5e1] text-[#0f172a] text-xs font-bold focus:ring-2 focus:ring-[#501f92] bg-white shadow-2xs"
                            />
                          </label>
                          <label className="space-y-1 block">
                            <span className="text-[10.5px] font-semibold text-[#475569] block">Horas no usadas del mes</span>
                            <select
                              value={serviceRollover[service.serviceId] ?? 'none'}
                              onChange={(e) => setServiceRollover((prev) => ({ ...prev, [service.serviceId]: e.target.value as 'none' | 'carry_over' | 'contractual_cap' }))}
                              className="w-full p-2 rounded-xl border border-[#cbd5e1] text-[#0f172a] text-xs font-bold focus:ring-2 focus:ring-[#501f92] bg-white shadow-2xs"
                            >
                              <option value="none">No se acumulan (regla general)</option>
                              <option value="carry_over">Excepción: pasan al mes siguiente</option>
                              <option value="contractual_cap">Excepción: pasan hasta un 25 %</option>
                            </select>
                          </label>
                        </div>
                        <p className="text-[10.5px] text-[#64748b]">
                          Cada mes de la vigencia es un ciclo con la bolsa mensual de horas y roles del alcance. La fecha de inicio se define al preparar el primer mes.
                        </p>
                      </div>
                    )}

                    {/* Rondas de ajuste del cliente (solo proyectos únicos): definen el cronograma al iniciar */}
                    {service.modality === 'fixed_project' && (
                      <div className="space-y-2 pt-2 border-t border-[#f1f5f9]">
                        <div className="grid grid-cols-2 gap-2">
                          <label className="space-y-1 block">
                            <span className="text-[10.5px] font-semibold text-[#475569] block">Rondas de ajuste incluidas</span>
                            <input
                              type="number"
                              min="0"
                              max="10"
                              value={serviceReworkRounds[service.serviceId] ?? 2}
                              onChange={(e) => {
                                const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                                setServiceReworkRounds((prev) => ({ ...prev, [service.serviceId]: val }));
                              }}
                              className="w-full p-2 rounded-xl border border-[#cbd5e1] text-[#0f172a] text-xs font-bold focus:ring-2 focus:ring-[#501f92] bg-white shadow-2xs"
                            />
                          </label>
                          <label className="space-y-1 block">
                            <span className="text-[10.5px] font-semibold text-[#475569] block">Días hábiles por ronda</span>
                            <input
                              type="number"
                              min="0"
                              max="15"
                              value={serviceReworkRoundDays[service.serviceId] ?? 5}
                              onChange={(e) => {
                                const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                                setServiceReworkRoundDays((prev) => ({ ...prev, [service.serviceId]: val }));
                              }}
                              className="w-full p-2 rounded-xl border border-[#cbd5e1] text-[#0f172a] text-xs font-bold focus:ring-2 focus:ring-[#501f92] bg-white shadow-2xs"
                            />
                          </label>
                        </div>
                        <p className="text-[10.5px] text-[#64748b]">
                          Cada ronda: el cliente revisa, devuelve ajustes y aprueba. Una ronda adicional se cobra y mueve la fecha de entrega.
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Resumen de Líderes Asignados & Fechas del Cronograma */}
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] space-y-1.5">
              <span className="text-[10.5px] uppercase font-bold text-[#64748b] block">
                Líder(es) Operativo(s) Asignado(s) a los Proyectos:
              </span>
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {Array.from(new Set(wonServices.map((s) => serviceLeadUserIds[s.serviceId] || initialLeadUser?.id || eligibleLeaders[0]?.id).filter(Boolean))).map((leadId) => {
                  const leadObj = users.find((u) => u.id === leadId);
                  if (!leadObj) return null;
                  return (
                    <span
                      key={leadId}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#cbd5e1] text-xs font-semibold text-[#0f172a] shadow-2xs"
                    >
                      <span className="w-2 h-2 rounded-full bg-[#501f92]" />
                      <span>{leadObj.name}</span>
                      <span className="text-[10px] text-[#64748b]">
                        ({userRoleLabel(leadObj, 'Líder')})
                      </span>
                    </span>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pt-3 border-t border-[#f1f5f9] flex items-center justify-end gap-2.5">
            {/* Ayuda en tooltip (antes eran dos avisos fijos que hacían ruido) */}
            <span className="group relative mr-auto inline-flex items-center gap-1 text-[11px] font-semibold text-[#64748b] cursor-help" tabIndex={0}>
              <Calendar className="w-3.5 h-3.5" />
              ¿Y las fechas?
              <span role="tooltip" className="pointer-events-none absolute bottom-full left-0 mb-2 w-80 rounded-xl bg-[#0f172a] p-3 text-[11px] font-normal leading-snug text-white shadow-lg opacity-0 group-hover:opacity-100 group-focus:opacity-100 transition-opacity z-20">
                Las fechas no se definen aquí: cada proyecto nace <strong>Por iniciar</strong> y el líder fija el arranque con «Iniciar proyecto» (en un fee, preparando el primer mes), donde ECO calcula la entrega con las semanas del alcance y las rondas de ajuste. La formalización (RUT) se gestiona en la ficha del Cliente y no bloquea el proyecto.
              </span>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-[#64748b] hover:bg-[#f1f5f9] rounded-xl transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy || selectedLeadUsers.length === 0 || wonServices.length === 0 || Boolean(opportunity.clientId && !matchedExistingClient)}
              aria-busy={busy}
              className="px-5 py-2.5 text-xs font-bold text-white bg-[#501f92] hover:bg-[#3d1572] rounded-xl shadow-xs transition-all cursor-pointer flex items-center gap-2 hover:scale-[1.01]"
            >
              <CheckCircle2 className="w-4 h-4 text-[#d4ff4a]" />
              <span>{busy ? 'Guardando…' : `${wonServices.length === 1 ? 'Crear proyecto' : 'Crear proyectos'} →`}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
