/**
 * «Primeros pasos» de una persona en Equipo & Accesos (§42.4): junta bienvenida (§36), inducción (§35) y
 * capacitación (§42) en una sola lectura. Cada proceso conserva su propia cuenta y sus reglas.
 */
import type { TrainingStatus } from '../training/trainingRules';

export type FirstStepKey = 'welcome' | 'induction' | 'training';
export const FIRST_STEP_LABEL: Record<FirstStepKey, string> = { welcome: 'Bienvenida', induction: 'Inducción', training: 'Capacitación' };

/** La capacitación es un paso si la tiene habilitada y hay videos obligatorios publicados para esa persona. */
export const trainingCounts = (training?: TrainingStatus) => Boolean(training && training.state !== 'not_assigned' && training.total > 0);

/**
 * Lo que le falta. `inductionDone` es `inductionProgress(...).complete`: marcada como completa o con todas las guías
 * de sus módulos hechas. Con videos nuevos, la capacitación vuelve a faltar.
 */
export function missingSteps(needsWelcome: boolean, inductionDone: boolean, training?: TrainingStatus): FirstStepKey[] {
  const missing: FirstStepKey[] = [];
  if (needsWelcome) missing.push('welcome');
  if (!inductionDone) missing.push('induction');
  if (training && trainingCounts(training) && (training.state !== 'done' || training.newVideos > 0)) missing.push('training');
  return missing;
}

export const missingLabel = (n: number) => (n === 0 ? 'Al día' : n === 1 ? 'Falta 1 paso' : `Faltan ${n} pasos`);
