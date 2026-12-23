import test from 'node:test';
import assert from 'node:assert/strict';
import { proposalAuthors, acceptanceLabel } from '../apps/studio/src/proposal-credit.js';

test('credit is scoped to the reviewed interval, paginated and deduplicated by actor', async () => {
    const page = async cursor => cursor === 6 ? {
        items: [{revision:6,actorId:'c',displayName:'Depois'}, {revision:5,actorId:'a',displayName:'Ana'}],
        nextCursor:5
    } : {
        items: [{revision:4,actorId:'b',displayName:'Bia'}, {revision:3,actorId:'a',displayName:'Ana'}, {revision:2,actorId:'c',displayName:'Antes'}],
        nextCursor:null
    };
    const names = await proposalAuthors(2,5,page);
    assert.deepEqual(names,['Ana','Bia']);
    assert.equal(acceptanceLabel(names),'Aceitou proposta de Ana e Bia');
});
test('credit stays within the protocol limit, including undo, and rejects incomplete history', async () => {
    const label = acceptanceLabel(Array(20).fill('Nome muito comprido '.repeat(4)));
    assert.ok(label.length < 165);
    assert.match(label,/mais/);
    await assert.rejects(proposalAuthors(0,1,async()=>({items:[],nextCursor:null})));
});
