/**
 * «Editar proyecto» (§54.2). Desde el 30 Dic 2026 se ve igual que «Nuevo proyecto»: las mismas dos partes, los mismos
 * campos y en el mismo sitio (los comparten en `ProjectFormFields.tsx`). La diferencia es que aquí se pasa de una parte
 * a la otra con un clic, porque quien edita viene a cambiar una sola cosa. Solo aquí están el código, las horas no
 * facturables, el calendario de festivos y el plan original. Las reglas de guardado están en `projectConfig.ts`.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Briefcase, X } from 'lucide-react';
import type { ClientProfile, ProjectMonthlyCycle, ProjectSummaryItem, UserItem } from '../types';
import { formatDate } from '../../../utils/formatters';
import { InfoTip } from '../ui/InfoTip';
import { useDiscardGuard } from '../ui/useDiscardGuard';
import { ProjectCardTitle, projectCard, projectField as field, projectHoursGrid, projectLabel as label, ProjectTypeField, ProjectValueField, RoleHoursRows, RoleHoursSummary, RolloverField } from './ProjectFormFields';
import { ProjectResponsiblesField } from './ProjectResponsiblesField';
import { applyProjectConfig, configDraftOf, configProblems, feeEndDate, feeHoursScope, roleHoursOf, withProjectType, type HolidayCalendar, type ProjectConfigDraft } from './projectConfig';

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

type Part = 'project' | 'hours';
const PARTS: [Part, string][] = [['project', 'Proyecto'], ['hours', 'Horas y fechas']];
const hint = 'mt-1 text-[11px] text-[#64748b]';
const optional = <span className="font-normal text-[#64748b]">(opcional)</span>;

export const ProjectConfigModal: React.FC<Props> = ({ project, responsibles, soldValue, cycles, client, users, currentUserName, started, losesAccess, onSave, onClose }) => {
  const entities = (client?.taxEntities || []).filter((t) => t.isActive !== false);
  const [initial] = useState<ProjectConfigDraft>(() => configDraftOf(project, { responsibles, soldValue, cycles, taxEntityId: (entities.find((t) => t.isPrimary) || entities[0])?.id }));
  const [d, setD] = useState(initial);
  const [part, setPart] = useState<Part>('project');
  const [attempted, setAttempted] = useState(false);
  const guard = useDiscardGuard({ isOpen: true, onClose, title: '¿Salir sin guardar los cambios?', discardLabel: 'Salir sin guardar' });
  const set = (patch: Partial<ProjectConfigDraft>) => { guard.markDirty(); setD((prev) => ({ ...prev, ...patch })); };

  const problems = configProblems(d, initial);
  const hoursScope = initial.isFee && d.isFee ? feeHoursScope(cycles) : 'all';
  const planFixed = Boolean(project.baselineEndDate);
  const total = Number(d.hours) || 0;
  const nonBillableTotal = roleHoursOf(d.nonBillableRows);
  const roleHoursFromScope = !project.roleBudgets?.length && initial.roleRows.length > 0;
  const managers = users.filter((u) => u.status !== 'Inactive' && (['commercial', 'client_relationship'].includes(u.accessLevel || '') || u.id === initial.accountManagerId));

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
    onSave(applyProjectConfig(project, d, initial, { started, cycles, accountManagerName: users.find((u) => u.id === d.accountManagerId)?.name }));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-config-title"
      onMouseDown={(e) => { if (e.target === e.currentTarget) guard.requestClose(); }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs"
    >
      <form onSubmit={save} noValidate data-testid="project-config" className="bg-white rounded-2xl w-full max-w-5xl max-h-[94dvh] flex flex-col shadow-2xl border border-[#e2e8f0] overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 pt-5 pb-4 border-b border-[#f1f5f9]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#f5f3ff] text-[#501f92] flex items-center justify-center shrink-0">
              <Briefcase className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="project-config-title" className="text-lg font-extrabold text-[#0f172a]">Editar proyecto</h2>
              <p className="text-xs text-[#64748b] truncate">{project.name}</p>
            </div>
          </div>
          <button type="button" onClick={guard.requestClose} aria-label="Cerrar" className="p-1.5 rounded-lg text-[#64748b] hover:bg-[#f1f5f9] hover:text-[#0f172a] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div role="group" aria-label="Partes del proyecto" className="flex gap-2 px-5 sm:px-6 py-3 border-b border-[#f1f5f9] text-xs">
          {PARTS.map(([key, text]) => (
            <button
              key={key}
              type="button"
              aria-pressed={part === key}
              onClick={() => setPart(key)}
              className={`px-3 py-1.5 rounded-full font-bold cursor-pointer ${part === key ? 'bg-[#501f92] text-white' : 'bg-[#f1f5f9] text-[#475569] hover:bg-[#ede9fe] hover:text-[#501f92]'}`}
            >
              {text}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar px-5 sm:px-6 py-5 text-xs">
          {part === 'project' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-3">
                  <div>
                    <label className={label} htmlFor="pc-client">Cliente</label>
                    <input id="pc-client" value={project.clientName} disabled className={field} />
                  </div>
                  <div>
                    <label className={label} htmlFor="pc-code">Código</label>
                    <input id="pc-code" value={d.code} onChange={(e) => set({ code: e.target.value })} className={field} />
                  </div>
                </div>
                {!d.nonBillable && (
                  <div>
                    <label className={label} htmlFor="pc-entity">
                      Razón social / NIT {optional}
                      <InfoTip label="Razón social">Es con la que se empieza a facturar. El proyecto puede facturarse a más de un NIT.</InfoTip>
                    </label>
                    <select id="pc-entity" value={d.taxEntityId || 'none'} disabled={entities.length === 0} onChange={(e) => set({ taxEntityId: e.target.value })} className={field}>
                      {entities.length === 0 && <option value="none">Este cliente no tiene razón social</option>}
                      {entities.map((t) => <option key={t.id} value={t.id}>{t.businessName} · {t.nit ? `NIT ${t.nit}` : 'NIT por completar'}{t.isPrimary && entities.length > 1 ? ' (principal)' : ''}</option>)}
                    </select>
                  </div>
                )}
                <div>
                  <label className={label} htmlFor="pc-name">Nombre del proyecto *</label>
                  <input id="pc-name" value={d.name} onChange={(e) => set({ name: e.target.value })} className={field} />
                </div>
                <div>
                  <label className={label} htmlFor="pc-manager">Responsable de cliente {optional}</label>
                  <select id="pc-manager" value={d.accountManagerId} onChange={(e) => set({ accountManagerId: e.target.value })} className={field}>
                    <option value="">{!initial.accountManagerId && project.accountManagerName ? project.accountManagerName : 'Sin asignar'}</option>
                    {managers.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </div>
                <ProjectTypeField
                  value={d.isFee ? 'fee_monthly' : 'fixed_project'}
                  onChange={(type) => { guard.markDirty(); setD((prev) => withProjectType(prev, type === 'fee_monthly')); }}
                  nonBillable={d.nonBillable}
                  onNonBillableChange={(nonBillable) => set({ nonBillable })}
                />
                <div>
                  <label className={label} htmlFor="pc-drive">
                    Carpeta de Drive {d.nonBillable ? optional : initial.driveFolderUrl ? '*' : ''}
                    <InfoTip label="Para qué es la carpeta">Donde Comercial deja los insumos del cliente y el equipo guarda los entregables.</InfoTip>
                  </label>
                  <input id="pc-drive" type="url" value={d.driveFolderUrl} onChange={(e) => set({ driveFolderUrl: e.target.value })} placeholder="https://drive.google.com/drive/folders/..." className={field} />
                </div>
              </div>

              <div>
                <label className={label} htmlFor="pc-responsibles">Responsables del proyecto *</label>
                <ProjectResponsiblesField id="pc-responsibles" value={d.responsibles} onChange={(names) => set({ responsibles: names })} users={users} currentUserName={currentUserName} />
                {d.responsibles.length > 0 && losesAccess(d.responsibles) && (
                  <p role="alert" className="mt-1 text-xs font-semibold text-[#b45309]">Si guardas así, dejarás de ver este proyecto.</p>
                )}
              </div>

              <div>
                <label className={label} htmlFor="pc-brief">Brief o contexto {optional}</label>
                <textarea id="pc-brief" rows={3} value={d.brief} onChange={(e) => set({ brief: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-white text-xs text-[#0f172a] focus:outline-none focus:border-[#501f92]" />
              </div>
            </div>
          )}

          {part === 'hours' && (
            <div className="space-y-4">
              {/* Vendidas y no facturables van juntas, con la misma forma (Pao, 30 Dic) */}
              <div data-testid="project-hours" className={projectCard}>
                <ProjectCardTitle icon="hours">{d.nonBillable ? 'Horas estimadas' : 'Horas aprobadas'}</ProjectCardTitle>
                <div className={projectHoursGrid}>
                  <div>
                    <label className={label} htmlFor="pc-hours">
                      {d.nonBillable ? 'Horas estimadas' : 'Horas vendidas'}{d.isFee ? ' al mes' : ''} {d.nonBillable ? optional : '*'}
                      <InfoTip label={d.nonBillable ? 'Horas estimadas' : 'Horas vendidas'}>{d.nonBillable ? 'Las horas que se planean para el' : 'La bolsa de horas del'} {d.isFee ? 'mes (se renueva cada ciclo)' : 'proyecto'}. Con ella se mide el consumo y la salud.</InfoTip>
                    </label>
                    <input id="pc-hours" type="number" min={0} step={0.5} inputMode="decimal" value={d.hours} disabled={hoursScope === 'ended'} onChange={(e) => set({ hours: e.target.value })} className={field} />
                    {hoursScope === 'from_now' && <p className={hint}>Si las cambias, valen desde este mes. Los meses cerrados quedan igual.</p>}
                    {hoursScope === 'ended' && <p className={hint}>El contrato terminó: las nuevas se acuerdan con «Renovar fee».</p>}
                  </div>
                  <div>
                    <p className={label}>
                      Horas por rol <span className="font-normal text-[#64748b]">(opcional{d.isFee ? ', al mes' : ''})</span>
                      <InfoTip label="Horas por rol">Las horas {d.nonBillable ? 'estimadas' : 'aprobadas'} de cada rol. Al crear tareas, ECO muestra cuánto le queda a cada rol (guía, nunca bloqueo) y la salud del proyecto avisa si un rol se pasa.{roleHoursFromScope ? ' Hoy salen del alcance; si las cambias, mandan las que escribas aquí.' : ''}</InfoTip>
                    </p>
                    <RoleHoursRows rows={d.roleRows} onChange={(roleRows) => set({ roleRows })} summary={<RoleHoursSummary roleHours={roleHoursOf(d.roleRows)} total={total} nonBillable={d.nonBillable} />} />
                  </div>
                </div>

                {!d.nonBillable && (
                  <div role="group" aria-label="Horas no facturables" className={`${projectHoursGrid} pt-4 border-t border-[#f1f5f9]`}>
                    <div>
                      <p className={label}>
                        Horas no facturables{d.isFee ? ' al mes' : ''}
                        <InfoTip label="Horas no facturables">Trabajo que no se le cobra al cliente, como la gestión comercial. No suman a las horas vendidas.</InfoTip>
                      </p>
                      <p data-testid="nb-total" className="h-9 flex items-center text-sm font-semibold text-[#0f172a]">{nonBillableTotal} h</p>
                      <p className={hint}>No se le cobran al cliente.</p>
                    </div>
                    <div>
                      <p className={label}>Por rol <span className="font-normal text-[#64748b]">(opcional{d.isFee ? ', al mes' : ''})</span></p>
                      <RoleHoursRows rows={d.nonBillableRows} onChange={(nonBillableRows) => set({ nonBillableRows })} roleLabel="Rol no facturable" />
                    </div>
                  </div>
                )}
              </div>

              {!d.nonBillable && <ProjectValueField id="pc-value" isFee={d.isFee} months={d.months} value={d.value} onChange={(value) => set({ value })} />}

              <div className={projectCard}>
                <ProjectCardTitle icon="dates">{d.isFee ? 'Contrato' : 'Fechas'}</ProjectCardTitle>
                <div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label className={label} htmlFor="pc-start">Fecha de inicio</label>
                      <input id="pc-start" type="date" value={d.startDate} disabled={started} onChange={(e) => set({ startDate: e.target.value })} className={field} />
                    </div>
                    {d.isFee ? (
                      <div>
                        <label className={label} htmlFor="pc-months">Meses del contrato</label>
                        <input id="pc-months" type="number" min={1} max={120} value={d.months || ''} disabled={started} onChange={(e) => set({ months: Number(e.target.value) })} className={field} />
                      </div>
                    ) : (
                      <div>
                        <label className={label} htmlFor="pc-end">Entrega</label>
                        <input id="pc-end" type="date" value={d.endDate} min={d.startDate || undefined} disabled={started} onChange={(e) => set({ endDate: e.target.value })} className={field} />
                      </div>
                    )}
                    {d.isFee && <RolloverField id="pc-rollover" value={d.rollover} onChange={(rollover) => set({ rollover })} />}
                    <div>
                      <label className={label} htmlFor="pc-calendar">
                        Calendario de festivos
                        <InfoTip label="Calendario de festivos">Con qué festivos se planean las horas de este proyecto. Las fechas de las tareas no se mueven.</InfoTip>
                      </label>
                      <select id="pc-calendar" value={d.holidayCalendar} onChange={(e) => set({ holidayCalendar: e.target.value as HolidayCalendar })} className={field}>
                        <option value="person">El de cada persona</option>
                        <option value="CO">Calendario Colombia</option>
                        <option value="MX">Calendario México</option>
                      </select>
                    </div>
                  </div>
                  {(started || d.isFee) && (
                    <p className="mt-2 text-[11px] text-[#64748b]">
                      {d.isFee && (started ? d.endDate : feeEndDate(d)) ? `El contrato termina el ${formatDate(started ? d.endDate : feeEndDate(d))}. ` : ''}
                      {started && (initial.isFee ? 'El fee ya inició: los meses cambian con «Renovar fee», en el Resumen.' : 'El proyecto ya inició: las fechas se cambian con «Ajustar», arriba en el proyecto, que también mueve las tareas.')}
                    </p>
                  )}
                </div>
                {planFixed ? (
                  <p className="text-[11px] text-[#64748b]">Plan original: {project.baselineStartDate ? `${formatDate(project.baselineStartDate)} a ` : ''}{formatDate(project.baselineEndDate)}. Ya no se cambia.</p>
                ) : (
                  <label className="inline-flex items-center gap-1.5 text-xs text-[#334155] cursor-pointer">
                    <input type="checkbox" checked={d.fixPlan} onChange={(e) => set({ fixPlan: e.target.checked })} className="w-3.5 h-3.5 shrink-0 accent-[#501f92] cursor-pointer" />
                    Fijar estas fechas como plan original (después no se puede cambiar)
                  </label>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-t border-[#f1f5f9] bg-[#f8fafc]">
          <button type="button" onClick={guard.requestClose} className="h-9 px-3 rounded-xl text-xs font-bold text-[#475569] hover:bg-[#e2e8f0] cursor-pointer">Cancelar</button>
          {/* Junto al botón: lo que falta puede estar en la otra parte */}
          {attempted && problems.length > 0 && <p role="alert" className="flex-1 min-w-0 text-right text-[11px] font-semibold text-[#dc2626]">Para guardar falta: {problems.join(', ')}.</p>}
          <button type="submit" className="h-9 px-4 rounded-xl bg-[#501f92] hover:bg-[#3d1572] text-white text-xs font-bold whitespace-nowrap cursor-pointer">Guardar configuración</button>
        </div>
      </form>
      {guard.dialog}
    </div>
  );
};
