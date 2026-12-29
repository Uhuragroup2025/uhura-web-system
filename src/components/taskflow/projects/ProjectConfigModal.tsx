/**
 * «Editar proyecto» (§54.2, 29 Dic 2026). Antes solo tenía nombre, código, estado, responsables y brief; ahora trae
 * los campos de producción, en su mismo orden. Las reglas de guardado están en `projectConfig.ts`.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type { ClientProfile, ProjectMonthlyCycle, ProjectSummaryItem, UserItem } from '../types';
import { STANDARD_UHURA_ROLES } from '../types';
import { formatDate, formatMillions } from '../../../utils/formatters';
import { MoneyInput } from '../ui/MoneyInput';
import { useDiscardGuard } from '../ui/useDiscardGuard';
import { ProjectResponsiblesField } from './ProjectResponsiblesField';
import { applyProjectConfig, configDraftOf, configProblems, feeHoursScope, type HolidayCalendar, type ProjectConfigDraft } from './projectConfig';

interface Props {
  project: ProjectSummaryItem;
  /** Responsables con su nombre real; el principal, primero. */
  responsibles: string[];
  /** Valor vendido que ya se conoce (cotización), si el proyecto no lo tiene escrito. */
  soldValue?: number;
  /** Meses del fee iniciado. */
  cycles?: ProjectMonthlyCycle[];
  client?: ClientProfile;
  users: UserItem[];
  currentUserName?: string;
  /** Ya pasó por «Iniciar proyecto»: las fechas se cambian desde el Resumen, que también mueve las tareas. */
  started: boolean;
  losesAccess: (responsibles: string[]) => boolean;
  onSave: (project: ProjectSummaryItem) => void;
  onClose: () => void;
}

const field = 'w-full h-10 px-3 rounded-xl border border-[#cbd5e1] bg-white text-sm text-[#0f172a] focus:outline-none focus:border-[#501f92] focus:ring-2 focus:ring-[#501f92]/20 disabled:bg-[#f8fafc] disabled:text-[#475569]';
const label = 'block text-sm font-medium text-[#334155] mb-1.5';
const hint = 'mt-1.5 text-xs text-[#475569]';

export const ProjectConfigModal: React.FC<Props> = ({ project, responsibles, soldValue, cycles, client, users, currentUserName, started, losesAccess, onSave, onClose }) => {
  const entities = (client?.taxEntities || []).filter((t) => t.isActive !== false);
  const [initial] = useState<ProjectConfigDraft>(() => configDraftOf(project, { responsibles, soldValue, cycles, taxEntityId: (entities.find((t) => t.isPrimary) || entities[0])?.id }));
  const [d, setD] = useState(initial);
  const [attempted, setAttempted] = useState(false);
  const set = (patch: Partial<ProjectConfigDraft>) => setD((prev) => ({ ...prev, ...patch }));
  const guard = useDiscardGuard({ isOpen: true, onClose, title: '¿Salir sin guardar los cambios?', discardLabel: 'Salir sin guardar' });
  const problems = configProblems(d);
  const entity = entities.find((t) => t.id === d.taxEntityId);
  const hoursScope = initial.isFee && d.isFee ? feeHoursScope(cycles) : 'all';
  const planFixed = Boolean(project.baselineEndDate);

  const closeRef = useRef(guard.requestClose);
  closeRef.current = guard.requestClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    setAttempted(true);
    if (problems.length) return;
    onSave(applyProjectConfig(project, d, initial, { started, cycles }));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-config-title"
      onMouseDown={(e) => { if (e.target === e.currentTarget) guard.requestClose(); }}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-xs"
    >
      <form onSubmit={save} onChangeCapture={guard.markDirty} data-testid="project-config" className="bg-white rounded-t-2xl sm:rounded-2xl max-w-2xl w-full max-h-[94dvh] flex flex-col border border-[#e2e8f0] shadow-2xl">
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 pt-5 pb-3">
          <div className="min-w-0">
            <h2 id="project-config-title" className="text-lg font-semibold text-[#0f172a]">Editar proyecto</h2>
            <p className="text-sm text-[#475569] truncate">{project.clientName}</p>
          </div>
          <button type="button" onClick={guard.requestClose} aria-label="Cerrar" className="w-10 h-10 -mr-2 -mt-1 shrink-0 rounded-xl flex items-center justify-center text-[#475569] hover:bg-[#f1f5f9] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar px-5 sm:px-6 pb-5 space-y-5">
          <div>
            <label className={label} htmlFor="pc-name">Nombre</label>
            <input id="pc-name" value={d.name} onChange={(e) => set({ name: e.target.value })} className={field} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
            <div>
              <label className={label} htmlFor="pc-code">Código</label>
              <input id="pc-code" value={d.code} onChange={(e) => set({ code: e.target.value })} className={field} />
            </div>
          </div>

          <div>
            <span className={label}>Responsables del proyecto</span>
            <ProjectResponsiblesField id="pc-responsibles" value={d.responsibles} onChange={(names) => set({ responsibles: names })} users={users} currentUserName={currentUserName} />
            {d.responsibles.length > 0 && losesAccess(d.responsibles) && (
              <p role="alert" className="mt-1 text-sm text-[#b45309]">Si guardas así, dejarás de ver este proyecto.</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={label} htmlFor="pc-type">Tipo de proyecto</label>
              <select id="pc-type" value={d.isFee ? 'fee_monthly' : 'fixed_project'} onChange={(e) => set({ isFee: e.target.value === 'fee_monthly' })} className={field}>
                <option value="fixed_project">Proyecto único</option>
                <option value="fee_monthly">Fee mensual</option>
              </select>
              <label className="mt-2 inline-flex items-center gap-2 text-sm text-[#334155] cursor-pointer">
                <input type="checkbox" checked={d.nonBillable} onChange={(e) => set({ nonBillable: e.target.checked })} className="w-4 h-4 accent-[#501f92]" />
                Interno · no facturable
              </label>
            </div>
            <div>
              <label className={label} htmlFor="pc-hours">{d.nonBillable ? 'Horas estimadas' : 'Horas vendidas'}{d.isFee ? ' al mes' : ''}</label>
              <input id="pc-hours" type="number" min={0} step={0.5} inputMode="decimal" value={d.hours} disabled={hoursScope === 'ended'} onChange={(e) => set({ hours: e.target.value })} className={field} />
              {hoursScope === 'from_now' && <p className={hint}>Si las cambias, valen desde este mes. Los meses cerrados quedan igual.</p>}
              {hoursScope === 'ended' && <p className={hint}>El contrato terminó: las nuevas se acuerdan con «Renovar fee».</p>}
            </div>
          </div>

          {!d.nonBillable && (
            <div>
              <label className={label} htmlFor="pc-value">{d.isFee ? 'Valor del contrato sin IVA (mensualidad × meses)' : 'Valor del proyecto sin IVA'}</label>
              <MoneyInput id="pc-value" value={d.value} onValueChange={(value) => set({ value })} className={field} />
              {Boolean(d.value) && <p className={hint}>= {formatMillions(d.value, { cop: true })}</p>}
            </div>
          )}

          <div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={label} htmlFor="pc-start">Inicio</label>
                <input id="pc-start" type="date" value={d.startDate} disabled={started} onChange={(e) => set({ startDate: e.target.value })} className={field} />
              </div>
              <div>
                <label className={label} htmlFor="pc-end">Fin planeado</label>
                <input id="pc-end" type="date" value={d.endDate} min={d.startDate || undefined} disabled={started} onChange={(e) => set({ endDate: e.target.value })} className={field} />
              </div>
            </div>
            {started && (
              <p className={hint}>{initial.isFee ? 'El fee ya inició: el fin cambia con «Renovar fee», en el Resumen.' : 'El proyecto ya inició: se cambian en el Resumen, con «Cambiar fechas», que también mueve las tareas.'}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
            <div>
              <label className={label} htmlFor="pc-calendar">Calendario de festivos</label>
              <select id="pc-calendar" value={d.holidayCalendar} onChange={(e) => set({ holidayCalendar: e.target.value as HolidayCalendar })} className={field}>
                <option value="person">El de cada persona</option>
                <option value="CO">Colombia</option>
                <option value="MX">México</option>
              </select>
              <p className={hint}>Vale para las fechas que se planeen desde ahora; las que ya están no se mueven.</p>
            </div>
          </div>

          {!d.nonBillable && (
            <div role="group" aria-labelledby="pc-nb">
              <p id="pc-nb" className="text-sm font-medium text-[#334155]">Horas no facturables por rol{d.isFee ? ' (al mes)' : ''}</p>
              <p className="mt-0.5 text-xs text-[#475569]">Trabajo que no se le cobra al cliente, como la gestión comercial. No suma a las horas vendidas.</p>
              <div className="mt-2 space-y-2">
                {d.nonBillableRows.map((row, i) => {
                  const change = (patch: Partial<typeof row>) => set({ nonBillableRows: d.nonBillableRows.map((r) => (r.key === row.key ? { ...r, ...patch } : r)) });
                  const known = (STANDARD_UHURA_ROLES as readonly string[]).includes(row.role);
                  return (
                    <div key={row.key} className="grid grid-cols-[minmax(0,1fr)_5.5rem_2.5rem] items-center gap-2">
                      <select aria-label={`Rol no facturable ${i + 1}`} value={row.role} onChange={(e) => change({ role: e.target.value })} className={field}>
                        <option value="">Elige un rol…</option>
                        {[...(row.role && !known ? [row.role] : []), ...STANDARD_UHURA_ROLES].map((r) => <option key={r} value={r}>{r}</option>)}
                      </select>
                      <input aria-label={`Horas no facturables de ${row.role || `la fila ${i + 1}`}`} type="number" min={0} step={0.5} inputMode="decimal" placeholder="h" value={row.hours} onChange={(e) => change({ hours: e.target.value })} className={field} />
                      <button type="button" aria-label={`Quitar ${row.role || `la fila ${i + 1}`}`} onClick={() => { guard.markDirty(); set({ nonBillableRows: d.nonBillableRows.filter((r) => r.key !== row.key) }); }} className="w-10 h-10 rounded-xl flex items-center justify-center text-[#475569] hover:text-[#b91c1c] hover:bg-[#fef2f2] cursor-pointer">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
                <button type="button" onClick={() => { guard.markDirty(); set({ nonBillableRows: [...d.nonBillableRows, { key: `nb-${Date.now()}`, role: '', hours: '' }] }); }} className="h-10 inline-flex items-center gap-1.5 text-sm font-medium text-[#501f92] hover:underline cursor-pointer">
                  <Plus className="w-4 h-4" /> Agregar horas no facturables
                </button>
              </div>
            </div>
          )}

          {d.isFee && (
            <fieldset>
              <legend className={label}>Horas del mes que no se consumen</legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {([
                  ['none', 'No se acumulan', 'El nuevo ciclo arranca con la bolsa contratada.'],
                  ['carry_over', 'Pasan al mes siguiente', 'El remanente pasa como saldo al mes siguiente.'],
                  // Regla vieja del prototipo: solo se muestra si el proyecto ya la tenía
                  ...(initial.rollover === 'contractual_cap' ? [['contractual_cap', 'Pasan hasta un 25 %', 'Pactado con el cliente.'] as const] : [])
                ] as const).map(([value, title, text]) => (
                  <label key={value} className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${d.rollover === value ? 'border-[#501f92] bg-[#f8f6fd]' : 'border-[#cbd5e1] hover:bg-[#f8fafc]'}`}>
                    <input type="radio" name="pc-rollover" value={value} checked={d.rollover === value} onChange={() => set({ rollover: value })} className="mt-0.5 w-4 h-4 shrink-0 accent-[#501f92]" />
                    <span className="text-sm text-[#0f172a]">{title}<span className="block text-xs text-[#475569]">{text}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {planFixed ? (
            <p className="text-sm text-[#475569]">Plan original: {project.baselineStartDate ? `${formatDate(project.baselineStartDate)} a ` : ''}{formatDate(project.baselineEndDate)}. Ya no se cambia.</p>
          ) : (
            <label className="flex items-center gap-2.5 text-sm text-[#334155] cursor-pointer">
              <input type="checkbox" checked={d.fixPlan} onChange={(e) => set({ fixPlan: e.target.checked })} className="w-4 h-4 shrink-0 accent-[#501f92]" />
              Fijar estas fechas como plan original (después no se puede cambiar)
            </label>
          )}

          {!d.nonBillable && (
            <div>
              <label className={label} htmlFor="pc-entity">Entidad fiscal inicial</label>
              {entities.length > 1 ? (
                <select id="pc-entity" value={d.taxEntityId || ''} onChange={(e) => set({ taxEntityId: e.target.value })} className={field}>
                  {entities.map((t) => <option key={t.id} value={t.id}>{t.businessName} · NIT {t.nit}{t.isPrimary ? ' (la principal del cliente)' : ''}</option>)}
                </select>
              ) : (
                <p id="pc-entity" className="text-sm text-[#0f172a]">{entity ? `${entity.businessName} · NIT ${entity.nit}` : 'El cliente todavía no tiene razón social. Se agrega en su ficha.'}</p>
              )}
              <p className={hint}>Es la selección inicial de facturación; el proyecto puede facturarse a más de un NIT.</p>
            </div>
          )}
        </div>

        <div className="px-5 sm:px-6 py-4 border-t border-[#f1f5f9] flex items-center justify-end gap-3 flex-wrap">
          {attempted && problems.length > 0 && <p role="alert" className="flex-1 basis-60 text-sm text-[#b91c1c]">Falta: {problems.join(', ')}.</p>}
          <button type="button" onClick={guard.requestClose} className="h-10 px-4 rounded-xl text-sm font-medium text-[#475569] hover:bg-[#f1f5f9] cursor-pointer">Cancelar</button>
          <button type="submit" className="h-10 px-4 rounded-xl bg-[#501f92] hover:bg-[#3d1572] text-white text-sm font-semibold cursor-pointer">Guardar configuración</button>
        </div>
      </form>
      {guard.dialog}
    </div>
  );
};
