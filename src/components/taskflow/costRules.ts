/**
 * Reglas de costo (Dirección, 30 Nov 2026).
 *
 * - Referencia de la calculadora de costos: 176 h al mes (22 días × 8 h).
 * - Costo por hora = costo mensual de la persona ÷ 150 h productivas (85 % de 176, redondeado).
 *   Ese 85 % se usa SOLO para costos; la planeación usa la jornada real (40 h/semana, hasta el 80 %).
 * - Un festivo ajusta el cronograma, no el costo por hora.
 * - Factor prestacional según el tipo de contrato (nómina Colombia, prestación de servicios, México);
 *   los valores los define Administración.
 * BACKEND (Indunova): §34.33.
 */
export const COST_REFERENCE_HOURS_PER_MONTH = 176;
export const COST_PRODUCTIVE_RATIO = 0.85;
/** 176 × 85 % = 149,6 → 150 h productivas al mes. */
export const COST_PRODUCTIVE_HOURS_PER_MONTH = 150;

export type ContractType = 'nomina_colombia' | 'prestacion_servicios' | 'mexico';
export const CONTRACT_TYPE_LABEL: Record<ContractType, string> = {
  nomina_colombia: 'Nómina Colombia',
  prestacion_servicios: 'Prestación de servicios',
  mexico: 'México'
};

/** Costo por hora a partir del costo mensual (salario × factor prestacional del tipo de contrato). */
export const hourlyCostFromMonthly = (monthlyCost: number): number => monthlyCost / COST_PRODUCTIVE_HOURS_PER_MONTH;
