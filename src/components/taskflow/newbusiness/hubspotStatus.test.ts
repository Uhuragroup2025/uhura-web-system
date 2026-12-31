import assert from 'node:assert/strict';
import { clientAskedChanges, statusFromStages as s } from './hubspotStatus';
import { isOpportunityInMyDay } from './opportunityMyDay';
import { scopeTimeLeft } from './scopeDeadline';

const make = 'Elaboración de propuesta y cotización';
const sent = 'Presentación de propuesta y envío a cliente';
const adjust = 'Ajustes cotización o propuesta';
const sign = 'Contrato o acuerdo enviado para firma';
const won = 'Cierre ganado';
const lost = 'Cierre perdido';

assert.equal(s('quoted', [make]), 'quoted', 'cotizado sin enviar');
assert.equal(s('quoted', [sent]), 'proposal_sent', 'enviado');
assert.equal(s('proposal_sent', [sign]), 'proposal_sent', 'contrato por firmar: sigue con el cliente');
assert.equal(s('proposal_sent', [adjust]), 'quoted', 'el cliente pidió ajustes');
assert.equal(s('quoted', [sent, make]), 'quoted', 'falta enviar un servicio');
assert.equal(s('quoted', [sent, undefined]), 'quoted', 'un servicio sin negocio en HubSpot');
assert.equal(s('quoted', [sent, lost]), 'proposal_sent', 'lo perdido no cuenta');
assert.equal(s('proposal_sent', [won, sent]), 'won', 'un servicio ganado');
assert.equal(s('proposal_sent', [lost, lost]), 'lost', 'todos perdidos');
assert.equal(s('lost', [adjust]), 'quoted', 'reactivado en ajustes');
assert.equal(s('lost', [sent]), 'proposal_sent', 'reactivado en presentación');
assert.equal(s('won', [sent]), 'proposal_sent', 'ganado que se devuelve');
assert.equal(s('won', [sent], { converted: true }), 'won', 'ya es proyecto: no cambia');
assert.equal(s('quoting', [sent], { changed: true }), 'quoting', 'alcance abierto: sigue en alcance');
assert.equal(s('internal_review', [sent]), 'internal_review', 'ajustado y sin volver a enviar');
assert.equal(s('internal_review', [sent], { changed: true }), 'proposal_sent', 'ajustado y enviado otra vez');
assert.equal(s('quoted', []), 'quoted', 'sin servicios');

const ana = { id: 'u-1', name: 'Ana María Giraldo', accessLevel: 'executive' };
const inDay = (stage: string) => isOpportunityInMyDay({ status: s('quoted', [stage]), commercialOwner: ana.name }, ana);
assert.equal(inDay(make), true, 'sin enviar, le sale a Ana');
assert.equal(inDay(sent), false, 'enviada, no le sale');
assert.equal(inDay(adjust), true, 'con ajustes, vuelve');
assert.equal(inDay(lost), false, 'perdida, no le sale');

assert.equal(clientAskedChanges([sent, adjust]), true);
assert.equal(clientAskedChanges([sent]), false);
assert.equal(scopeTimeLeft({ status: 'proposal_sent', handoffHours: 36, handoffDeadline: '2026-01-01' }).tone, 'done', 'el plazo del alcance no se vence con la propuesta enviada');
console.log('hubspotStatus: todo bien');
