/**
 * Campos que comparten «Nuevo proyecto» y «Editar proyecto» (§54.2, 30 Dic 2026). Pao pidió que las dos ventanas se
 * vean igual: quien ya creó un proyecto reconoce dónde está cada cosa al editarlo. Si un campo cambia, cambia aquí
 * y queda igual en las dos.
 */
import React from 'react';
import { CalendarDays, Clock, Plus, Trash2 } from 'lucide-react';
import type { FeeRolloverPolicy } from '../types';
import { STANDARD_UHURA_ROLES } from '../types';
import { formatMillions } from '../../../utils/formatters';
import { InfoTip } from '../ui/InfoTip';
import { MoneyInput } from '../ui/MoneyInput';

export const projectField = 'w-full h-9 px-3 rounded-xl border border-[#cbd5e1] bg-white text-xs text-[#0f172a] focus:outline-none focus:border-[#501f92] disabled:bg-[#f8fafc] disabled:text-[#475569]';
export const projectLabel = 'block text-xs font-bold text-[#334155] mb-1';
export const projectCard = 'rounded-2xl border border-[#e2e8f0] p-4 space-y-4';
/** Horas: el total a la izquierda y el reparto por rol a la derecha. */
export const projectHoursGrid = 'grid grid-cols-1 md:grid-cols-[13rem_minmax(0,1fr)] gap-x-6 gap-y-4 items-start';

export const ProjectCardTitle: React.FC<{ icon: 'hours' | 'dates'; children: React.ReactNode }> = ({ icon, children }) => {
  const Icon = icon === 'hours' ? Clock : CalendarDays;
  return <h3 className="font-extrabold text-sm text-[#0f172a] flex items-center gap-2"><Icon className="w-4 h-4 text-[#501f92]" aria-hidden="true" /> {children}</h3>;
};

export type EditableProjectType = 'fixed_project' | 'fee_monthly';

/** Título a la izquierda e «Interno · no facturable» a la derecha; debajo, los dos tipos. */
export const ProjectTypeField: React.FC<{
  value: EditableProjectType;
  onChange: (value: EditableProjectType) => void;
  nonBillable: boolean;
  onNonBillableChange: (value: boolean) => void;
}> = ({ value: current, onChange, nonBillable, onNonBillableChange }) => (
  <div>
    <div className="flex items-center justify-between gap-2 mb-1">
      <span className={projectLabel.replace('mb-1', '')}>¿Qué tipo de proyecto es? *</span>
      <span className="inline-flex items-center gap-1 text-xs text-[#334155]">
        <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
          <input type="checkbox" checked={nonBillable} onChange={(e) => onNonBillableChange(e.target.checked)} className="w-3.5 h-3.5 accent-[#501f92] cursor-pointer" />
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
        const active = current === value;
        return (
          <div
            key={value}
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(value)}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onChange(value); }
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); onChange(value === 'fixed_project' ? 'fee_monthly' : 'fixed_project'); }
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
);

export interface RoleHoursRow { key: string; role: string; hours: string }

/** Una fila por rol con sus horas, «Agregar rol» y, a la derecha, cómo va el reparto. */
export const RoleHoursRows: React.FC<{
  rows: RoleHoursRow[];
  onChange: (rows: RoleHoursRow[]) => void;
  /** Para lectores de pantalla: «Rol 1» o «Rol no facturable 1». */
  roleLabel?: string;
  addText?: string;
  summary?: React.ReactNode;
}> = ({ rows, onChange, roleLabel = 'Rol', addText = 'Agregar rol', summary }) => {
  const change = (key: string, patch: Partial<RoleHoursRow>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-2">
      {rows.map((row, idx) => (
        <div key={row.key} className="grid grid-cols-[minmax(0,1fr)_5.5rem_auto] items-center gap-2">
          <select aria-label={`${roleLabel} ${idx + 1}`} value={row.role} onChange={(e) => change(row.key, { role: e.target.value })} className={projectField}>
            <option value="">Elige un rol…</option>
            {[...STANDARD_UHURA_ROLES, ...(row.role && !(STANDARD_UHURA_ROLES as readonly string[]).includes(row.role) ? [row.role] : [])].map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          <input
            aria-label={`Horas de ${row.role || `${roleLabel.toLowerCase()} ${idx + 1}`}`}
            type="number"
            min={0}
            step={0.5}
            inputMode="decimal"
            value={row.hours}
            onChange={(e) => change(row.key, { hours: e.target.value })}
            placeholder="h"
            className={projectField}
          />
          <button type="button" aria-label={`Quitar ${row.role || 'rol'}`} onClick={() => onChange(rows.filter((r) => r.key !== row.key))} className="p-2 rounded-lg text-[#94a3b8] hover:text-[#dc2626] hover:bg-[#fef2f2] cursor-pointer shrink-0">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={() => onChange([...rows, { key: `r-${Date.now()}-${rows.length}`, role: '', hours: '' }])} className="inline-flex items-center gap-1 text-xs font-bold text-[#501f92] hover:underline cursor-pointer">
          <Plus className="w-3.5 h-3.5" /> {addText}
        </button>
        {summary}
      </div>
    </div>
  );
};

/** «Repartidas 30 de 42 h · sin repartir 12 h», o en rojo si los roles suman más que el total. */
export const RoleHoursSummary: React.FC<{ roleHours: number; total: number; nonBillable: boolean }> = ({ roleHours, total, nonBillable }) => {
  if (roleHours <= 0) return null;
  const over = total > 0 && roleHours > total + 0.05;
  return (
    <span className={`text-[11px] font-semibold ${over ? 'text-[#dc2626]' : 'text-[#64748b]'}`}>
      {total <= 0
        ? `${roleHours} h por rol`
        : over
        ? `Las horas por rol (${roleHours} h) pasan las ${nonBillable ? 'estimadas' : 'vendidas'} (${total} h)`
        : `Repartidas ${roleHours} de ${total} h${total - roleHours > 0.05 ? ` · sin repartir ${Number((total - roleHours).toFixed(1))} h` : ''}`}
    </span>
  );
};

/** En un fee se escribe la mensualidad y ECO calcula el contrato (§56.4). */
export const ProjectValueField: React.FC<{
  id: string;
  isFee: boolean;
  months: number;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
}> = ({ id, isFee, months, value, onChange }) => (
  <div className="rounded-2xl border border-[#e2e8f0] p-4 space-y-2">
    <label className={projectLabel} htmlFor={id}>
      {isFee ? 'Valor mensual del fee (COP, sin IVA)' : 'Valor del proyecto (COP, sin IVA)'}
      <InfoTip label="Valor del proyecto">Con él se calcula el margen y lo que falta por facturar. Si el proyecto ya venía en curso antes de ECO, escribe solo lo que <b>falta por ejecutar y facturar</b>, con las horas que faltan: así no sale con margen del 100 %.</InfoTip>
    </label>
    {/* Pesos con los puntos que se ponen solos y su lectura en millones (§35.14) */}
    <MoneyInput id={id} value={value} onValueChange={onChange} placeholder="Ej.: 45.000.000" className={projectField} />
    {Number(value) > 0 && <p className="text-[11px] text-[#64748b]">= {formatMillions(Number(value))}{isFee && months > 1 ? ` al mes · ${formatMillions(Number(value) * months)} en ${months} meses` : ''}</p>}
  </div>
);

export const RolloverField: React.FC<{ id: string; value: FeeRolloverPolicy; onChange: (value: FeeRolloverPolicy) => void }> = ({ id, value, onChange }) => (
  <div>
    <label className={projectLabel} htmlFor={id}>Horas no usadas del mes</label>
    <select id={id} value={value} onChange={(e) => onChange(e.target.value as FeeRolloverPolicy)} className={projectField}>
      <option value="none">No pasan al mes siguiente (regla general)</option>
      <option value="carry_over">Pasan todas (pactado con el cliente)</option>
      <option value="contractual_cap">Pasan hasta el 25 % (pactado)</option>
    </select>
  </div>
);
