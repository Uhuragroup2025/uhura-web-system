/**
 * Facturación del proyecto (Resumen del proyecto). Prototipo, 1 Dic 2026 (§34.35).
 * Valor vendido, facturado en Alegra (por el código del proyecto en la factura), fechas de facturación y
 * «ejecutado no facturado». Solo lo ven quienes manejan dinero del proyecto (no colaboradores).
 *
 * Ejecutado = proyecto único: valor vendido × avance en horas (horas ejecutadas ÷ cotizadas, máx. 100 %);
 *             fee mensual: fee × meses transcurridos del contrato (incluido el mes en curso), sin pasar
 *             del fin del contrato, menos las notas crédito (ajustes por lo no entregado). Un mes después
 *             del fin solo cuenta si el contrato se renueva.
 * Ejecutado no facturado = ejecutado − facturado (si es positivo).
 */
import React from 'react';
import { Receipt } from 'lucide-react';
import {
  useAlegra, invoicesForProject, sumCop, invoicedCop, receivableCop, BILLING_MILESTONES, PROJECT_SOLD_VALUE, PROJECT_QUOTED_RATE, formatCop,
  invoiceExchangeSplit
} from './alegraBilling';
import { formatDate } from '../../../utils/formatters';
import type { BillingCurrency } from '../types';
import { todayLocalIso } from '../schedule/scheduleEngine';

interface Props {
  projectId: string;
  isFee: boolean;
  budgetedHours: number;
  consumedHours: number;
  /** Fin del contrato del fee (YYYY-MM-DD). Lo ejecutado no pasa de este mes. */
  contractEndDate?: string | null;
  /** Moneda de facturación y tasa cotizada del proyecto (§35). */
  billingCurrency?: BillingCurrency;
  quoteExchangeRate?: number;
  /** Valor del contrato escrito en «Editar proyecto» (sin IVA). Manda sobre el de ejemplo (§54.2). */
  soldValueCOP?: number;
  contractMonths?: number | null;
  contractStartDate?: string | null;
}

export const ProjectBillingCard: React.FC<Props> = ({ projectId, isFee, budgetedHours, consumedHours, contractEndDate, billingCurrency, quoteExchangeRate, soldValueCOP, contractMonths, contractStartDate }) => {
  const alegra = useAlegra();
  const value: { sold: number; monthlyFee?: number; feeSince?: string } | undefined = soldValueCOP
    ? isFee && contractMonths && contractStartDate
      ? { sold: soldValueCOP, monthlyFee: soldValueCOP / contractMonths, feeSince: contractStartDate }
      : { sold: soldValueCOP }
    : PROJECT_SOLD_VALUE[projectId];
  const invoices = invoicesForProject(projectId, alegra);
  const milestones = BILLING_MILESTONES.filter((m) => m.projectId === projectId);
  const hasForeignBilling = Boolean(billingCurrency && billingCurrency !== 'COP') || Boolean(PROJECT_QUOTED_RATE[projectId]);
  if (!value && invoices.length === 0 && milestones.length === 0 && !hasForeignBilling) return null;
  const today = todayLocalIso();
  const quotedRate = quoteExchangeRate || PROJECT_QUOTED_RATE[projectId]?.rate;
  const foreignCurrency = billingCurrency && billingCurrency !== 'COP' ? billingCurrency : PROJECT_QUOTED_RATE[projectId]?.currency;
  const splits = invoices.map((inv) => invoiceExchangeSplit(inv, quotedRate));
  // Facturado operativo: lo de otra moneda a la tasa cotizada. La diferencia cambiaria va aparte (§35)
  const invoiced = splits.reduce((a, x) => a + x.operationalCOP, 0);
  const exchangeDifference = splits.reduce((a, x) => a + x.differenceCOP, 0);
  const receivable = sumCop(invoices, receivableCop);
  let executed = 0;
  if (value?.monthlyFee && value.feeSince) {
    const [y0, m0] = value.feeSince.split('-').map(Number);
    const until = contractEndDate && contractEndDate < today ? contractEndDate : today;
    const [y1, m1] = until.split('-').map(Number);
    executed = value.monthlyFee * Math.max(0, (y1 - y0) * 12 + (m1 - m0) + 1);
    // Las notas crédito del fee son ajustes por lo que no se entregó: también restan de lo ejecutado
    executed += sumCop(invoices.filter((i) => i.kind === 'credit_note'));
  } else if (value) {
    executed = value.sold * Math.min(1, budgetedHours > 0 ? consumedHours / budgetedHours : 0);
  }
  const executedNotInvoiced = Math.max(0, executed - invoiced);
  const toInvoice = value ? Math.max(0, (isFee ? executed : value.sold) - invoiced) : 0;

  return (
    <section className="bg-white rounded-2xl border border-[#e2e8f0] p-5 space-y-3" aria-label="Facturación del proyecto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[#0f172a] flex items-center gap-1.5"><Receipt className="w-4 h-4 text-[#501f92]" /> Facturación de este proyecto</h3>
        <span className="text-[11px] text-[#64748b]">Facturas de Alegra con el código de este proyecto · sin IVA</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <div className="p-2.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]"><span className="block text-[10px] text-[#64748b]">{isFee ? 'Fee mensual' : 'Valor vendido'}</span><strong className="text-[#0f172a]">{value ? formatCop(isFee ? value.monthlyFee || 0 : value.sold) : '—'}</strong></div>
        <div className="p-2.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]"><span className="block text-[10px] text-[#64748b]">Facturado</span><strong className="text-[#0f172a]">{formatCop(invoiced)}</strong>{receivable > 0 && <span className="block text-[10px] text-[#64748b]">Por cobrar {formatCop(receivable)}</span>}</div>
        <div className={`p-2.5 rounded-xl border ${executedNotInvoiced > 0 ? 'bg-[#fffbeb] border-[#fde68a]' : 'bg-[#f8fafc] border-[#e2e8f0]'}`}><span className="block text-[10px] text-[#64748b]">Ejecutado no facturado</span><strong className={executedNotInvoiced > 0 ? 'text-[#b45309]' : 'text-[#0f172a]'}>{formatCop(executedNotInvoiced)}</strong></div>
        <div className="p-2.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]"><span className="block text-[10px] text-[#64748b]">{isFee ? 'Por facturar a la fecha' : 'Por facturar del contrato'}</span><strong className="text-[#0f172a]">{formatCop(toInvoice)}</strong></div>
      </div>

      {(foreignCurrency || exchangeDifference !== 0) && (
        <p className="text-[11px] text-[#475569]">
          {foreignCurrency && <>Se factura en {foreignCurrency}{quotedRate ? ` · tasa de la cotización ${quotedRate.toLocaleString('es-CO')} COP` : ''}. </>}
          {exchangeDifference !== 0 && <>Diferencia cambiaria: <strong className={exchangeDifference > 0 ? 'text-[#047857]' : 'text-[#dc2626]'}>{exchangeDifference > 0 ? '+' : '−'}{formatCop(Math.abs(exchangeDifference))}</strong> (aparte, no entra en el margen).</>}
        </p>
      )}

      {milestones.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-[#e2e8f0]">
          <table className="w-full text-xs">
            <thead className="bg-[#f8fafc] text-[#64748b] text-left">
              <tr><th className="px-3 py-2 font-semibold">Fecha de facturación</th><th className="px-3 py-2 font-semibold">Hito</th><th className="px-3 py-2 font-semibold text-right">Valor</th><th className="px-3 py-2 font-semibold">Estado</th></tr>
            </thead>
            <tbody className="divide-y divide-[#f1f5f9]">
              {milestones.map((m) => {
                const inv = m.invoiceNumber ? invoices.find((i) => i.number === m.invoiceNumber) : undefined;
                const late = !inv && m.date < today;
                return (
                  <tr key={`${m.projectId}-${m.label}`}>
                    <td className="px-3 py-2 whitespace-nowrap">{formatDate(m.date)}</td>
                    <td className="px-3 py-2">{m.label}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatCop(m.amount)}</td>
                    <td className="px-3 py-2">
                      {inv
                        ? <span className="text-[#047857] font-semibold">Facturado · {inv.number}{inv.status === 'paid' ? ' · pagado' : ' · por cobrar'}</span>
                        : late
                        ? <span className="text-[#b45309] font-semibold">Sin facturar (fecha pasada)</span>
                        : m.date === today
                        ? <span className="text-[#1d4ed8] font-semibold">Se factura hoy</span>
                        : <span className="text-[#64748b]">Próximo</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {invoices.some((i) => i.kind === 'credit_note' || i.status === 'void') && (
        <p className="text-[10.5px] text-[#94a3b8]">
          Incluye {invoices.filter((i) => i.kind === 'credit_note').map((i) => `nota crédito ${i.number} (${formatCop(invoicedCop(i))})`).join(', ')}
          {invoices.some((i) => i.status === 'void') ? `${invoices.some((i) => i.kind === 'credit_note') ? '; ' : ''}anuladas que no cuentan: ${invoices.filter((i) => i.status === 'void').map((i) => i.number).join(', ')}` : ''}.
        </p>
      )}
    </section>
  );
};
