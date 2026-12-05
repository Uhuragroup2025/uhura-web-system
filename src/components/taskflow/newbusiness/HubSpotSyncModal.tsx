import React, { useState } from 'react';
import {
  ServiceCommercialItem,
  HubSpotDealStage,
  HubSpotSyncAuditEntry
} from '../types';
import { HUBSPOT_STAGES, HUBSPOT_PIPELINE_NAME } from './hubspotSimulatedData';
import { formatCurrency } from '../../../utils/formatters';
import {
  RefreshCw,
  X,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Sliders,
  Check,
  Building2,
  TrendingUp,
  FileCheck2,
  XCircle
} from 'lucide-react';

interface HubSpotSyncModalProps {
  isOpen: boolean;
  services: ServiceCommercialItem[];
  clientName: string;
  currency: 'COP' | 'USD';
  onClose: () => void;
  onApplySync: (updatedServices: ServiceCommercialItem[]) => void;
  /** Historial de cambios de etapa (antes era el modal «Trazabilidad HubSpot», 5 Dic 2026). */
  auditTrail?: HubSpotSyncAuditEntry[];
}

export const HubSpotSyncModal: React.FC<HubSpotSyncModalProps> = ({
  isOpen,
  services,
  clientName,
  currency,
  onClose,
  onApplySync,
  auditTrail = []
}) => {
  if (!isOpen) return null;

  // Local draft of stages being simulated from HubSpot
  const [stageDrafts, setStageDrafts] = useState<Record<string, HubSpotDealStage>>(() => {
    const init: Record<string, HubSpotDealStage> = {};
    services.forEach((s) => {
      init[s.serviceId] = s.hubspotDealStage || 'Elaboración de propuesta y cotización';
    });
    return init;
  });

  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const handleStageChange = (serviceId: string, stage: HubSpotDealStage) => {
    setStageDrafts((prev) => ({
      ...prev,
      [serviceId]: stage
    }));
  };

  const handleConfirmSync = () => {
    setIsSyncing(true);
    setTimeout(() => {
      const nowIso = new Date().toISOString();
      const updated = services.map((s) => {
        const nextStage = stageDrafts[s.serviceId] || s.hubspotDealStage || 'Elaboración de propuesta y cotización';
        const isApproved = nextStage === 'Cierre ganado' || nextStage === 'Información enviada para facturación';

        return {
          ...s,
          hubspotDealStage: nextStage,
          hubspotLastSyncedAt: nowIso,
          approved: isApproved
        };
      });

      onApplySync(updated);
      setIsSyncing(false);
      onClose();
    }, 400);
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
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-[#1c1917] via-[#292524] to-[#431407] text-white flex items-center justify-between border-b border-[#ff5c35]/30">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#ff5c35]/20 text-[#fed7aa] border border-[#ff5c35]/40">
              <RefreshCw className="w-5 h-5 text-[#ea580c]" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-extrabold tracking-tight">Sincronizar con HubSpot</h3>
              </div>
              <p className="text-xs text-white/75">
                Cada servicio es un negocio en HubSpot. Elige la etapa en la que está.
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

        {/* Content: una fila por servicio con un desplegable de etapas (5 Dic 2026) */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs text-[#0f172a]">
          <ul className="divide-y divide-[#f1f5f9] rounded-xl border border-[#e2e8f0]">
            {services.map((svc) => {
              const currentStage = stageDrafts[svc.serviceId] || svc.hubspotDealStage || 'Elaboración de propuesta y cotización';
              const isWon = currentStage === 'Cierre ganado';
              const isBilling = currentStage === 'Información enviada para facturación';
              const isLost = currentStage === 'Cierre perdido';
              const value = svc.modality === 'fixed_project' ? svc.totalValue || 0 : (svc.monthlyValue || 0) * (svc.monthsDuration || 1);
              return (
                <li key={svc.serviceId} className="p-3.5 grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_18.5rem] gap-2 sm:gap-4 items-center">
                  <div className="min-w-0">
                    <strong className="text-xs text-[#0f172a] block" title={svc.hubspotDealName || svc.serviceName}>{svc.serviceName}</strong>
                    <span className="text-[11px] text-[#64748b]">
                      {formatCurrency(value, currency)} · {svc.modality === 'fixed_project' ? 'Proyecto único' : `Fee mensual (${svc.monthsDuration || 0} m)`}
                      {svc.hubspotDealId ? <span className="font-mono"> · {svc.hubspotDealId}</span> : null}
                    </span>
                    {(isWon || isBilling) && (
                      <p className="text-[11px] text-[#047857] font-semibold flex items-center gap-1 mt-0.5"><CheckCircle2 className="w-3.5 h-3.5 shrink-0" />Ganado: se convierte en un proyecto.</p>
                    )}
                    {isLost && (
                      <p className="text-[11px] text-[#dc2626] font-semibold flex items-center gap-1 mt-0.5"><XCircle className="w-3.5 h-3.5 shrink-0" />Perdido: no se crea proyecto.</p>
                    )}
                  </div>
                  <select
                    aria-label={`Etapa en HubSpot de ${svc.serviceName}`}
                    value={currentStage}
                    onChange={(e) => handleStageChange(svc.serviceId, e.target.value as HubSpotDealStage)}
                    className={`w-full p-2.5 rounded-xl border text-xs font-semibold bg-white cursor-pointer focus:ring-2 focus:ring-[#ff5c35] ${
                      isWon || isBilling ? 'border-[#a7f3d0] text-[#047857]' : isLost ? 'border-[#fecaca] text-[#dc2626]' : 'border-[#cbd5e1] text-[#0f172a]'
                    }`}
                  >
                    {HUBSPOT_STAGES.map((s) => (
                      <option key={s.stage} value={s.stage}>{s.stage}</option>
                    ))}
                  </select>
                </li>
              );
            })}
          </ul>

          {/* Historial de cambios de etapa (antes «Trazabilidad HubSpot») */}
          <details className="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] group">
            <summary className="px-3.5 py-2.5 cursor-pointer font-semibold text-[#475569] select-none">
              Historial de cambios ({auditTrail.length})
            </summary>
            <div className="px-3.5 pb-3 space-y-2">
              {auditTrail.length === 0 ? (
                <p className="text-[#64748b]">Todavía no hay cambios de etapa. Cada cambio queda aquí con fecha, quién lo hizo y de dónde vino (ECO o HubSpot).</p>
              ) : (
                auditTrail.map((entry) => (
                  <div key={entry.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-t border-[#e2e8f0] pt-2 first:border-t-0 first:pt-0">
                    <span className="text-[#0f172a]"><strong>{entry.serviceName}:</strong> {entry.previousStage} → <strong>{entry.newStage}</strong></span>
                    <span className="text-[11px] text-[#64748b]">
                      {entry.userName} · {entry.origin} · {new Date(entry.timestamp).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))
              )}
            </div>
          </details>
        </div>

        {/* Footer */}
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
            disabled={isSyncing}
            onClick={handleConfirmSync}
            className="px-6 py-2.5 rounded-xl bg-[#ff5c35] hover:bg-[#ea580c] text-white text-xs font-bold shadow-md shadow-[#ff5c35]/20 transition-all cursor-pointer flex items-center gap-2 hover:scale-[1.01]"
          >
            <RefreshCw className={`w-4 h-4 text-white ${isSyncing ? 'animate-spin' : ''}`} />
            <span>Sincronizar cambios a ECO →</span>
          </button>
        </div>
      </div>
    </div>
  );
};
