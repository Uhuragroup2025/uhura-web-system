import React from 'react';
import {
  NewBusinessOpportunity,
  QuoteProposal,
  ServiceCommercialItem,
  UserItem
} from '../types';
import { HUBSPOT_PIPELINE_NAME, generateSimulatedDealId, getOpenHubspotDealsForCompany, stageAtLeastInitial } from './hubspotSimulatedData';
import type { HubSpotDealStage } from '../types';
import { formatCurrency } from '../../../utils/formatters';
import { InfoTip } from '../ui/InfoTip';
import {
  CheckCircle2,
  X,
  Building2,
  User,
  ArrowRight,
  ShieldCheck,
  Layers,
  Sparkles,
  AlertCircle,
  ExternalLink,
  Info
} from 'lucide-react';

interface HubSpotCreateDealsModalProps {
  isOpen: boolean;
  opportunity: NewBusinessOpportunity;
  activeQuote: QuoteProposal;
  commercialServices: ServiceCommercialItem[];
  currency: 'COP' | 'USD';
  /** Todos los negocios de ECO: un negocio de HubSpot ya unido en otro lado no se ofrece (§37.15). */
  allOpportunities?: NewBusinessOpportunity[];
  onClose: () => void;
  onConfirmCreateDeals: (updatedServices: ServiceCommercialItem[]) => void;
}

// La ventana se monta al abrirla: así la selección (y el negocio de HubSpot marcado) arranca de cero cada vez
// y React no ve cambiar el número de hooks entre abierto y cerrado.
export const HubSpotCreateDealsModal: React.FC<HubSpotCreateDealsModalProps> = (props) =>
  props.isOpen ? <HubSpotCreateDealsModalContent {...props} /> : null;

export const HubSpotCreateDealsModalContent: React.FC<HubSpotCreateDealsModalProps> = ({
  isOpen,
  opportunity,
  activeQuote,
  commercialServices,
  currency,
  allOpportunities = [],
  onClose,
  onConfirmCreateDeals
}) => {
  // Negocios que ya existen en HubSpot y se pueden usar (16 Dic 2026, §37.15): el que llegó solo o se eligió
  // en «Nuevo negocio», más los abiertos de la empresa que no estén unidos a otro servicio de ECO.
  type ExistingDeal = { id: string; name: string; stage: HubSpotDealStage; amount?: number; ownerName?: string; fromOpportunity?: boolean };
  const usedDealIds = new Set<string>([
    ...allOpportunities
      .filter((o) => o.id !== opportunity.id)
      .flatMap((o) => [o.hubspotOrphanDeal?.dealId, o.hubspotDealId, ...o.quotes.flatMap((q) => (q.commercialStructure || []).map((sv) => sv.hubspotDealId))]),
    ...commercialServices.map((sv) => sv.hubspotDealId)
  ].filter(Boolean) as string[]);
  const pendingOrphan = opportunity.hubspotOrphanDeal && !opportunity.hubspotOrphanDeal.linkedServiceId ? opportunity.hubspotOrphanDeal : null;
  const existingDeals: ExistingDeal[] = [
    ...(pendingOrphan ? [{ id: pendingOrphan.dealId, name: pendingOrphan.dealName, stage: pendingOrphan.stage, amount: pendingOrphan.amount, ownerName: pendingOrphan.ownerName, fromOpportunity: true }] : []),
    ...getOpenHubspotDealsForCompany(opportunity.hubspotCompanyId)
      .filter((d) => d.id !== pendingOrphan?.dealId && !usedDealIds.has(d.id))
      .map((d) => ({ id: d.id, name: d.name, stage: d.stage, amount: d.amount, ownerName: d.ownerName }))
  ];

  // Qué negocio existente usa cada servicio ('' = crear uno nuevo). El del negocio viene marcado en el primer servicio.
  const [dealUse, setDealUse] = React.useState<Record<string, string>>(() => {
    if (!pendingOrphan) return {};
    const first = commercialServices.find((sv) => !sv.hubspotDealId && sv.hubspotDealStage !== 'Cierre perdido');
    return first ? { [first.serviceId]: pendingOrphan.dealId } : {};
  });

  const clientName = opportunity.prospectAccountName || 'Cliente';
  const companyId = opportunity.hubspotCompanyId || 'hs-comp-default';
  const contactId = opportunity.hubspotContactId || 'hs-cnt-default';
  const contactName = opportunity.contactName || 'Contacto Comercial';
  const commercialOwnerName = opportunity.commercialOwner || 'Comercial Asignado';

  // Selección con checkboxes: por defecto todos marcados
  const [selectedServiceIds, setSelectedServiceIds] = React.useState<Set<string>>(() => {
    return new Set(commercialServices.map((s) => s.serviceId));
  });

  const toggleServiceSelection = (serviceId: string) => {
    setSelectedServiceIds((prev) => {
      const next = new Set(prev);
      if (next.has(serviceId)) {
        next.delete(serviceId);
      } else {
        next.add(serviceId);
      }
      return next;
    });
  };

  const selectAllServices = () => {
    setSelectedServiceIds(new Set(commercialServices.map((s) => s.serviceId)));
  };

  const deselectAllServices = () => {
    setSelectedServiceIds(new Set());
  };

  // Analizar cuáles servicios ya tienen deal creado vs cuáles son nuevos
  const servicesSummary = commercialServices.map((svc) => {
    const isExisting = Boolean(svc.hubspotDealId);
    const suggestedName = svc.hubspotDealName || `${svc.serviceName} — ${clientName}`;
    const serviceValue =
      svc.modality === 'fixed_project'
        ? svc.totalValue || 0
        : (svc.monthlyValue || 0) * (svc.monthsDuration || 1);

    return {
      service: svc,
      isExisting,
      dealName: suggestedName,
      dealValue: serviceValue,
      modality: svc.modality,
      existingDealId: svc.hubspotDealId
    };
  });

  const selectedCount = selectedServiceIds.size;
  const reuseCount = servicesSummary.filter((s) => !s.isExisting && selectedServiceIds.has(s.service.serviceId) && dealUse[s.service.serviceId]).length;
  const newDealsCount = servicesSummary.filter((s) => !s.isExisting && selectedServiceIds.has(s.service.serviceId)).length - reuseCount;
  const existingDealsCount = servicesSummary.filter((s) => s.isExisting && selectedServiceIds.has(s.service.serviceId)).length;

  const handleConfirm = () => {
    if (selectedCount === 0) return;
    const nowIso = new Date().toISOString();
    const updatedServices: ServiceCommercialItem[] = commercialServices.map((svc) => {
      const isSelected = selectedServiceIds.has(svc.serviceId);
      if (!isSelected) {
        // No crear o dejar como está si ya tenía deal
        return svc;
      }

      const summary = servicesSummary.find((s) => s.service.serviceId === svc.serviceId);
      const reuse = !svc.hubspotDealId ? existingDeals.find((d) => d.id === dealUse[svc.serviceId]) : undefined;
      const dealId = svc.hubspotDealId || reuse?.id || generateSimulatedDealId(svc.serviceName);
      const dealName = svc.hubspotDealName || reuse?.name || `${svc.serviceName} — ${clientName}`;

      return {
        ...svc,
        hubspotDealId: dealId,
        hubspotDealName: dealName,
        // Un negocio que ya existía queda al menos en «Elaboración de propuesta y cotización» (o más adelante si ya iba)
        hubspotDealStage: svc.hubspotDealStage || (reuse ? stageAtLeastInitial(reuse.stage) : 'Elaboración de propuesta y cotización'),
        hubspotLastSyncedAt: nowIso,
        hubspotSyncedValue: summary?.dealValue || 0,
        hubspotSyncedCurrency: currency,
        // Si ya estaba aprobado o en stage ganado, conservarlo
        approved: [svc.hubspotDealStage, reuse?.stage].some((st) => st === 'Cierre ganado' || st === 'Información enviada para facturación')
      };
    });

    onConfirmCreateDeals(updatedServices);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-[#e2e8f0] overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header con branding HubSpot */}
        <div className="p-5 bg-gradient-to-r from-[#1c1917] via-[#292524] to-[#431407] text-white flex items-center justify-between border-b border-[#ff5c35]/30">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#ff5c35]/20 text-[#fed7aa] border border-[#ff5c35]/40">
              <span className="w-2.5 h-2.5 rounded-full bg-[#ff5c35] inline-block animate-pulse" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-extrabold tracking-tight">Sincronizar con HubSpot</h3>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-[#ff5c35]/20 text-[#fed7aa] border border-[#ff5c35]/30">
                  Regla 1:1
                </span>
              </div>
              <p className="text-xs text-white/75">
                1 servicio en ECO = 1 negocio en HubSpot. Se sincronizarán {commercialServices.length} negocio(s) independiente(s).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-white/60 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Contenido */}
        <div className="p-6 overflow-y-auto space-y-4 text-xs text-[#0f172a]">
          {/* Metadatos generales que se asociarán a cada negocio */}
          <div className="p-3.5 rounded-2xl bg-[#fafaf9] border border-[#e7e5e4] space-y-2">
            <span className="text-[10.5px] uppercase font-bold tracking-wider text-[#78716c] flex items-center gap-1.5">
              Datos comerciales comunes en HubSpot
              {/* Privacidad: antes era un aviso fijo; ahora se abre al hacer clic (§37.8) */}
              <span className="normal-case tracking-normal font-normal">
                <InfoTip label="Privacidad y separación de datos">
                  El enlace de la calculadora, las semanas de alcance, la vigencia del fee y las notas comerciales son solo de ECO y no se envían a HubSpot. En HubSpot solo se registra el nombre del negocio, empresa, contacto, valor, moneda, pipeline y etapa.
                </InfoTip>
              </span>
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <span className="text-[11px] text-[#78716c] block">Empresa asociada:</span>
                <strong className="text-[#0f172a] font-bold flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-[#ea580c]" />
                  <span>{clientName}</span>
                </strong>
                <span className="text-[10px] text-[#a8a29e] font-mono">ID: {companyId}</span>
              </div>

              <div>
                <span className="text-[11px] text-[#78716c] block">Contacto asociado:</span>
                <strong className="text-[#0f172a] font-bold flex items-center gap-1">
                  <User className="w-3.5 h-3.5 text-[#ea580c]" />
                  <span>{contactName}</span>
                </strong>
                <span className="text-[10px] text-[#a8a29e] font-mono">ID: {contactId}</span>
              </div>

              <div>
                <span className="text-[11px] text-[#78716c] block">Pipeline & Etapa:</span>
                <strong className="text-[#0f172a] font-bold">{HUBSPOT_PIPELINE_NAME}</strong>
                <span className="text-[10px] text-[#16a34a] font-semibold block">
                  Etapa inicial: Elaboración de propuesta y cotización
                </span>
              </div>
            </div>
          </div>

          {/* Lista de negocios que se crearán / actualizarán */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[#0f172a]">
                  {existingDeals.length > 0 ? 'Servicios para HubSpot' : 'Negocios a crear en HubSpot'} ({selectedCount} de {commercialServices.length} seleccionados):
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={selectAllServices}
                  className="font-semibold text-[#ea580c] hover:underline cursor-pointer"
                >
                  Marcar todos
                </button>
                <span className="text-[#cbd5e1]">·</span>
                <button
                  type="button"
                  onClick={deselectAllServices}
                  className="font-semibold text-[#64748b] hover:text-[#0f172a] cursor-pointer"
                >
                  Desmarcar todos
                </button>
              </div>
            </div>

            {existingDeals.length > 0 && (
              <p className="p-2.5 rounded-xl border border-[#fed7aa] bg-[#fff7ed] text-[11px] text-[#9a3412]">
                {clientName} ya tiene {existingDeals.length === 1 ? 'un negocio' : `${existingDeals.length} negocios`} en HubSpot. En cada servicio elige si usa uno de esos o se crea uno nuevo.
              </p>
            )}

            <div className="space-y-2.5">
              {servicesSummary.map((item, idx) => {
                const isFixed = item.modality === 'fixed_project';
                const isChecked = selectedServiceIds.has(item.service.serviceId);

                return (
                  <div
                    key={item.service.serviceId}
                    onClick={() => toggleServiceSelection(item.service.serviceId)}
                    className={`p-3.5 rounded-2xl border transition-all cursor-pointer space-y-2 ${
                      isChecked
                        ? 'bg-white border-[#ea580c]/40 shadow-xs ring-1 ring-[#ea580c]/20'
                        : 'bg-[#f8fafc] border-[#e2e8f0] opacity-60 hover:opacity-90'
                    }`}
                  >
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-3">
                        {/* Checkbox estilizado */}
                        <div
                          className={`w-5 h-5 rounded-lg border flex items-center justify-center transition-all ${
                            isChecked
                              ? 'bg-[#ea580c] border-[#ea580c] text-white shadow-xs'
                              : 'border-[#cbd5e1] bg-white'
                          }`}
                        >
                          {isChecked && <CheckCircle2 className="w-3.5 h-3.5 text-white" />}
                        </div>

                        <div>
                          <strong className="text-xs text-[#0f172a] block">
                            {/* Si usa un negocio que ya existe, se muestra el nombre que tiene en HubSpot */}
                            {(!item.isExisting && existingDeals.find((d) => d.id === dealUse[item.service.serviceId])?.name) || item.dealName}
                          </strong>
                          <span className="text-[10.5px] text-[#64748b]">
                            Servicio base en ECO: {item.service.serviceName}
                          </span>
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="text-xs font-black text-[#0f172a] block">
                          {formatCurrency(item.dealValue, currency)}
                        </span>
                        <span className="text-[10px] text-[#64748b]">
                          {isFixed ? 'Valor total único' : `Fee mensual (${item.service.monthsDuration || 0} meses)`}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[#f1f5f9] text-[10.5px] text-[#64748b]">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-lg font-semibold ${
                            isFixed
                              ? 'bg-[#501f92]/10 text-[#501f92]'
                              : 'bg-[#059669]/10 text-[#047857]'
                          }`}
                        >
                          Contexto ECO: {isFixed ? 'Proyecto único' : 'Fee mensual'}
                        </span>
                        <span className="italic text-[#94a3b8]">
                          (Modalidad interna no enviada a HubSpot)
                        </span>
                      </div>

                      {isChecked ? (
                        item.isExisting ? (
                          <span className="font-bold text-[#16a34a] flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Ya vinculado: {item.existingDealId}</span>
                          </span>
                        ) : dealUse[item.service.serviceId] ? (
                          <span className="font-bold text-[#16a34a] flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Usa el que ya existe</span>
                          </span>
                        ) : (
                          <span className="font-bold text-[#ea580c] flex items-center gap-1">
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Se creará en HubSpot</span>
                          </span>
                        )
                      ) : (
                        <span className="font-semibold text-[#94a3b8] italic">
                          No se creará negocio ahora
                        </span>
                      )}
                    </div>

                    {/* Unir sin escribir el número: lista de los negocios de la empresa en HubSpot (§37.15) */}
                    {isChecked && !item.isExisting && existingDeals.length > 0 && (
                      <label className="flex items-center gap-2 flex-wrap text-[11px] text-[#475569]" onClick={(e) => e.stopPropagation()}>
                        <span className="font-semibold">Negocio en HubSpot:</span>
                        <select
                          aria-label={`Negocio en HubSpot para ${item.service.serviceName}`}
                          value={dealUse[item.service.serviceId] || ''}
                          onChange={(e) => setDealUse((prev) => ({ ...prev, [item.service.serviceId]: e.target.value }))}
                          className="flex-1 min-w-[220px] p-1.5 rounded-lg border border-[#cbd5e1] bg-white text-[#0f172a] text-[11px]"
                        >
                          <option value="">Crear uno nuevo</option>
                          {existingDeals
                            .filter((d) => d.id === dealUse[item.service.serviceId] || !Object.entries(dealUse).some(([sid, did]) => sid !== item.service.serviceId && did === d.id && selectedServiceIds.has(sid)))
                            .map((d) => (
                              <option key={d.id} value={d.id}>
                                Usar «{d.name}» · {d.stage} · {d.amount ? formatCurrency(d.amount, 'COP') : 'sin valor'}{d.fromOpportunity ? ' (el de este negocio)' : ''}
                              </option>
                            ))}
                        </select>
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-[#f8fafc] border-t border-[#e2e8f0] flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-[#64748b] hover:bg-white rounded-xl transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={selectedCount === 0}
            onClick={handleConfirm}
            className={`px-6 py-2.5 rounded-xl text-xs font-bold shadow-md transition-all flex items-center gap-2 ${
              selectedCount > 0
                ? 'bg-[#ea580c] hover:bg-[#c2410c] text-white shadow-[#ea580c]/20 cursor-pointer hover:scale-[1.01]'
                : 'bg-[#cbd5e1] text-[#64748b] cursor-not-allowed'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 text-current" />
            <span>
              {selectedCount === 0
                ? 'Selecciona al menos 1 servicio'
                : reuseCount > 0 && newDealsCount === 0
                ? (reuseCount === 1 ? 'Confirmar: usar el negocio existente →' : `Confirmar: usar los ${reuseCount} negocios existentes →`)
                : reuseCount > 0
                ? `Confirmar: ${newDealsCount} nuevo(s) y ${reuseCount} que ya existe(n) →`
                : selectedCount === commercialServices.length
                ? 'Confirmar y sincronizar con HubSpot →'
                : `Confirmar y sincronizar ${selectedCount} negocio(s) en HubSpot →`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
