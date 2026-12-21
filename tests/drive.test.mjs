import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signIn, syncNow } from '../js/drive.js';

const file = { format: 'libro-canti-db', version: 1,
  baseSongs: [{ id: 'a', title: 'A' }], entries: [] };

test('senza accesso Google non parte nessuna richiesta a Drive', async () => {
  globalThis.fetch = async () => assert.fail('richiesta inattesa');
  await assert.rejects(syncNow({ fileId: 'f', baseSongs: [], entries: [],
    outbox: [] }), /accesso Google/);
});

test('i canti importati solo sul telefono sopravvivono e non si caricano', async () => {
  globalThis.google = { accounts: { oauth2: { initTokenClient: () => ({
    requestAccessToken() { this.callback({ access_token: 'x' }); },
  }) } } };
  globalThis.fetch = async (url, options) => {
    assert.equal(options.method, undefined, 'non deve scrivere');
    return { ok: true, status: 200, json: async () => structuredClone(file) };
  };
  await signIn();
  const r = await syncNow({ fileId: 'f', entries: [], outbox: [],
    baseSongs: [{ id: 'mio', title: 'Mio' }] });
  assert.deepEqual(r.baseSongs.map((s) => s.id), ['a', 'mio']);
});
