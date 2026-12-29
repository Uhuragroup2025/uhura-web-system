import assert from 'node:assert/strict';
import { causeFor, isClientRound, nextClientRound, reworkLabel, reworkMessage } from './rework';

const internal = { origin: 'internal' as const, rootCause: 'internal_error' as const };
const client = { origin: 'client' as const, rootCause: 'client_feedback' as const };
const scope = { origin: 'client' as const, rootCause: 'scope_change' as const };

// El caso de Pao: un error interno y después uno del cliente. Es la ronda 1 del cliente, no la 2
assert.equal(reworkLabel([internal, client], 1), 'Cliente · ronda 1');
assert.equal(nextClientRound([internal, client]), 2);
assert.equal(nextClientRound([]), 1);
assert.equal(reworkLabel([internal], 0), 'Error interno');

// El cambio de alcance no es ronda
assert.equal(reworkLabel([client, scope, client], 1), 'Cliente · cambio de alcance');
assert.equal(reworkLabel([client, scope, client], 2), 'Cliente · ronda 2');
assert.equal(isClientRound({ origin: 'client' }), true);

assert.equal(causeFor('internal', true), 'internal_error');
assert.equal(causeFor('client', false), 'client_feedback');
assert.equal(causeFor('client', true), 'scope_change');
assert.equal(reworkMessage('Error interno', 1.5, 'Falta el menú'), '🔄 Retrabajo · Error interno · 1 h 30 min\nFalta el menú');
console.log('rework ok');
