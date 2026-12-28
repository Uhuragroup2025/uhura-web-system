/** Prueba de «Primeros pasos» y de «Llegó {persona}» (§42.4 y §42.6). Correr: npx tsx src/components/taskflow/onboarding/firstSteps.test.ts */
import { missingLabel, missingSteps } from './firstSteps';
import { isNewArrival, joinedLabel, needsWelcome } from './welcome';
import type { TrainingStatus } from '../training/trainingRules';
import type { UserItem } from '../types';

let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? '✅' : '❌'} ${name}`); if (!ok) failed++; };

const now = new Date('2026-12-28T15:00:00Z');
const daysAgo = (n: number) => new Date(now.getTime() - n * 86400000).toISOString();
const joined = (n: number) => joinedLabel(new Date(daysAgo(n)));
const person = (extra: Partial<UserItem>) => ({ id: 'p', name: 'Ana', status: 'Invited', ...extra }) as UserItem;
const training = (extra: Partial<TrainingStatus>) => ({ state: 'not_assigned', newVideos: 0, done: 0, total: 8, ...extra }) as TrainingStatus;

const fresh = person({});
check('Quien entra nuevo ve la bienvenida', needsWelcome(fresh));
check('Quien ya la hizo no la vuelve a ver', !needsWelcome(person({ welcomeCompletedAt: daysAgo(10) })));
check('Persona nueva: faltan los 3 pasos', missingSteps(true, false, training({ state: 'not_started' })).length === 3);

check('Todo terminado: al día', missingLabel(missingSteps(false, true, training({ state: 'done', done: 8 })).length) === 'Al día');
check('Sin capacitación habilitada, no cuenta como paso', missingSteps(false, true, training({})).length === 0);
check('Terminó y hay video nuevo: falta la capacitación', missingSteps(false, true, training({ state: 'done', newVideos: 1 })).join() === 'training');

check('Llegó: invitada hace 3 días y con bienvenida hoy', isNewArrival(person({ joinedDate: joined(3), welcomeCompletedAt: daysAgo(0) }), now));
check('No sale antes de hacer la bienvenida', !isNewArrival(person({ joinedDate: joined(3) }), now));
check('Deja de salir después de 7 días', !isNewArrival(person({ joinedDate: joined(9), welcomeCompletedAt: daysAgo(8) }), now));
check('El equipo de siempre no sale, aunque haga la bienvenida hoy', !isNewArrival(person({ joinedDate: '05 Jul 2022', welcomeCompletedAt: daysAgo(0) }), now) && !isNewArrival(person({ welcomeCompletedAt: daysAgo(0) }), now));
check('Una persona inactiva no sale', !isNewArrival(person({ status: 'Inactive', joinedDate: joined(3), welcomeCompletedAt: daysAgo(0) }), now));
check('Habilitada pero sin videos publicados: no cuenta como paso', missingSteps(false, true, training({ state: 'not_started', total: 0 })).length === 0);

if (failed) process.exit(1);
