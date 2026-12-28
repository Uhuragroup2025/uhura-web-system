/**
 * Archivar o reactivar un cliente (23 Dic 2026, §41.7). Archivar no borra nada: el cliente sale de la lista y de los
 * selectores, y vuelve con «Reactivar». Con proyectos sin cerrar no se puede archivar.
 */
import React from 'react';
import { ClientProfile, ProjectSummaryItem } from './types';
import { computeClientMetrics } from './clientMetrics';

interface ClientArchiveDialogProps {
  client: ClientProfile | null;
  projects: ProjectSummaryItem[];
  onCancel: () => void;
  onConfirm: (client: ClientProfile) => void;
}

export const ClientArchiveDialog: React.FC<ClientArchiveDialogProps> = ({ client, projects, onCancel, onConfirm }) => {
  if (!client) return null;
  const archived = client.status === 'archived';
  // Cuenta todos los proyectos del cliente, también los que la persona no puede ver
  const metrics = computeClientMetrics(client, projects);
  const open = metrics.total - metrics.closed;
  const blocked = !archived && open > 0;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="client-archive-title"
      onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}
      className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
    >
      <div className="bg-white rounded-2xl max-w-sm w-full border border-[#e2e8f0] shadow-2xl p-5 space-y-3 text-xs">
        <h3 id="client-archive-title" className="font-extrabold text-base text-[#0f172a]">
          {archived ? `¿Reactivar ${client.name}?` : blocked ? `${client.name} tiene proyectos sin cerrar` : `¿Archivar ${client.name}?`}
        </h3>
        <p className="text-[#475569] leading-relaxed">
          {archived
            ? 'Vuelve a la lista de clientes con todo su historial y se le pueden crear proyectos.'
            : blocked
            ? `Primero cierra o archiva ${open === 1 ? 'su proyecto' : `sus ${open} proyectos`}. Después podrás archivar el cliente.`
            : 'Sale de la lista y no se le pueden crear proyectos. No se borra nada: lo encuentras en «Archivados» y lo puedes reactivar cuando quieras.'}
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" autoFocus onClick={onCancel} className="px-4 py-2 rounded-xl border border-[#e2e8f0] bg-white text-[#64748b] font-semibold cursor-pointer">
            {blocked ? 'Entendido' : 'Cancelar'}
          </button>
          {!blocked && (
            <button type="button" onClick={() => onConfirm(client)} className="px-4 py-2 rounded-xl bg-[#501f92] hover:bg-[#381566] text-white font-bold cursor-pointer">
              {archived ? 'Reactivar cliente' : 'Archivar cliente'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
