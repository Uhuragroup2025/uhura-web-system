import { isOpportunityInMyDay } from './opportunityMyDay';

let failed = 0;
const check = (name: string, got: boolean, want: boolean) => {
  if (got !== want) failed++;
  console.log(`${got === want ? '✓' : '✗'} ${name}`);
};
const deal = (status: string, o = {}) => ({ status, commercialOwner: 'Catalina Tejada', leadUserId: 'u-2', ...o });
const ana = { id: 'u-1', name: 'Ana María Giraldo', accessLevel: 'executive' };
const catalina = { id: 'u-8', name: 'Catalina Tejada', accessLevel: 'commercial' };
const paola = { id: 'u-2', name: 'Paola Monsalve', accessLevel: 'leader' };

check('Dirección: alcance a tiempo de otros, no', isOpportunityInMyDay(deal('discovery'), ana), false);
check('Dirección: alcance vencido, sí', isOpportunityInMyDay(deal('discovery'), ana, true), true);
check('Dirección: listo por cotizar, sí', isOpportunityInMyDay(deal('internal_review'), ana), true);
check('Dirección: propuesta sin enviar, sí', isOpportunityInMyDay(deal('quoted'), ana), true);
check('Dirección: propuesta enviada, no', isOpportunityInMyDay(deal('proposal_sent'), ana, true), false);
check('Dirección: si es la responsable, también el que va a tiempo', isOpportunityInMyDay(deal('discovery', { commercialOwner: 'Ana María Giraldo' }), ana), true);
check('Dirección: ganado, no', isOpportunityInMyDay(deal('won'), ana), false);
check('Comercial: el suyo, sí', isOpportunityInMyDay(deal('discovery'), catalina), true);
check('Quien arma el alcance: solo mientras está abierto', isOpportunityInMyDay(deal('internal_review'), paola), false);

if (failed) { console.error(`${failed} fallas`); process.exit(1); }
console.log('opportunityMyDay: todo bien');
