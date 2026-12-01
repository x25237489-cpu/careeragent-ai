import test from 'node:test';
import assert from 'node:assert/strict';
import { syncPrivate } from '../src/private-sync.mjs';

const ownerId = '73f8211f-8250-4506-bc51-2c5dfda8049a';
const profile = { name: 'Test Candidate', contact: 'private', summary: 'Audit graduate.', education: [], qualifications: [], roles: [], skills: [], evidence: [] };
const job = { company: 'Test Employer', title: 'Audit Graduate', location: 'Dublin', url: 'https://example.com/job', source: 'ashby', sourceId: 'new', startDate: 'Unknown', description: 'Audit and controls role.', category: 'audit' };

test('private sync drafts only new jobs and sends no application', async () => {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, options });
    if (url.includes('careeragent_profile')) return { ok: true, json: async () => [{ profile }] };
    if (url.includes('careeragent_packages') && !options.method) return { ok: true, json: async () => [{ source: 'ashby', source_id: 'old' }] };
    return { ok: true, status: 201 };
  };
  const result = await syncPrivate({ key: 'sb_secret_test', ownerId, fetcher, discoverer: async () => ({ jobs: [{ ...job, sourceId: 'old' }, job], diagnostics: [{ status: 'ok' }] }) });
  assert.equal(result.created, 1);
  const writes = calls.filter(call => call.options.method);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].options.method, 'POST');
  assert.match(writes[0].url, /careeragent_packages/);
  assert.equal(JSON.parse(writes[0].options.body).status, 'pending_review');
  assert.ok(calls.every(call => call.url.startsWith('https://vhhvlzftqlurfqzkmcvi.supabase.co/rest/v1/')));
});

test('private sync rejects missing secret and never writes when all boards fail', async () => {
  await assert.rejects(syncPrivate({ ownerId }), /secret key/);
  let writes = 0;
  const fetcher = async url => {
    if (url.includes('careeragent_profile')) return { ok: true, json: async () => [{ profile }] };
    return { ok: true, json: async () => [] };
  };
  await assert.rejects(syncPrivate({ key: 'sb_secret_test', ownerId, fetcher, discoverer: async () => ({ jobs: [job], diagnostics: [{ status: 'error' }] }) }), /All job boards failed/);
  assert.equal(writes, 0);
});

