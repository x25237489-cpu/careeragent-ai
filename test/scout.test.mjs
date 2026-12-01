import test from 'node:test';
import assert from 'node:assert/strict';
import { assess, deduplicate, discover, endpoint, normalize } from '../src/scout.mjs';

const source = { company: 'Example', api: 'ashby', board: 'example' };
const raw = { id: '1', title: 'Graduate Controls Assurance Analyst', location: 'Dublin, Ireland', jobUrl: 'https://jobs.ashbyhq.com/example/1', descriptionPlain: 'Start September 2027.', publishedAt: '2026-12-01' };

test('public endpoints use documented ATS hosts', () => {
  assert.equal(endpoint(source), 'https://api.ashbyhq.com/posting-api/job-board/example');
  assert.match(endpoint({ api: 'greenhouse', board: 'abc' }), /^https:\/\/boards-api\.greenhouse\.io/);
  assert.match(endpoint({ api: 'lever', board: 'abc' }), /^https:\/\/api\.lever\.co/);
  assert.match(endpoint({ api: 'smartrecruiters', board: 'SWGroup' }), /^https:\/\/api\.smartrecruiters\.com/);
});

test('normalizes and ranks explicit September 2027 controls assurance first', () => {
  const result = assess(normalize(source, raw));
  assert.equal(result.category, 'controls assurance');
  assert.equal(result.startDate, 'September 2027 — stated');
  assert.equal('sponsorship' in result, false);
  assert.match(result.eligibility, /^Unknown/);
});

test('unknowns remain explicit and other start years are excluded', () => {
  const unknown = assess(normalize(source, { ...raw, descriptionPlain: 'Interesting work in risk and controls.' }));
  assert.match(unknown.startDate, /^Unknown/);
  assert.match(unknown.eligibility, /^Unknown/);
  assert.equal(assess(normalize(source, { ...raw, descriptionPlain: 'Start September 2026.' })), null);
});

test('excludes Northern Ireland, senior roles, and unrelated roles', () => {
  const job = normalize(source, raw);
  assert.equal(assess({ ...job, location: 'Belfast, Northern Ireland' }), null);
  assert.equal(assess({ ...job, title: 'Senior Controls Assurance Analyst' }), null);
  assert.equal(assess({ ...job, title: 'Graduate Fire Engineer' }), null);
  assert.equal(assess({ ...job, title: 'International Payroll Operations' }), null);
});

test('deduplicates across sources and sorts live shaped responses', async () => {
  const fake = async () => ({ ok: true, json: async () => ({ jobs: [raw, { ...raw, id: '2' }] }) });
  const result = await discover({ sources: [source], fetcher: fake });
  assert.equal(result.jobs.length, 1);
  assert.equal(result.diagnostics[0].fetched, 2);
  assert.equal(deduplicate([result.jobs[0], result.jobs[0]]).length, 1);
});

test('reports source errors without masking healthy sources', async () => {
  const fake = async url => {
    if (url.includes('/bad')) throw new Error('offline');
    return { ok: true, json: async () => ({ jobs: [raw] }) };
  };
  const result = await discover({ sources: [{ ...source, board: 'bad' }, source], fetcher: fake });
  assert.equal(result.diagnostics[0].status, 'error');
  assert.equal(result.jobs.length, 1);
});

test('covers accounting, forensics, AML, compliance, audit, and analytics', () => {
  const cases = [
    ['Junior Forensic Accountant', 'forensic accounting'],
    ['AML Analyst', 'AML & financial crime'],
    ['Compliance Associate', 'compliance & KYC'],
    ['Graduate Internal Auditor', 'audit & assurance'],
    ['Assistant Accountant', 'accounting & finance'],
    ['Business Analytics Analyst', 'business analytics'],
    ['Credit Intern', 'business analytics']
  ];
  for (const [title, category] of cases) assert.equal(assess({ ...normalize(source, raw), title }).category, category, title);
});

test('SmartRecruiters listing exposes a confirmed 2027 Irish graduate lead', async () => {
  const smart = { company: 'S&W', api: 'smartrecruiters', board: 'SWGroup' };
  const listing = { id: '123', name: 'Graduate Programme, Audit - Dublin (Sept 2027)', location: { fullLocation: 'Dublin, Ireland' }, releasedDate: '2026-12-01' };
  const fetched = async url => ({ ok: true, json: async () => url.includes('?limit=') ? { content: [listing] } : { ...listing, postingUrl: 'https://jobs.smartrecruiters.com/SWGroup/123', jobAd: { sections: { jobDescription: { text: 'Audit and controls graduate programme.' } } } } });
  const result = await discover({ sources: [smart], fetcher: fetched });
  assert.equal(result.jobs.length, 1);
  assert.equal(result.jobs[0].startDate, 'September 2027 — stated');
  assert.equal(result.jobs[0].category, 'audit & assurance');
});

test('confirmed 2027 starts rank above unknown starts', async () => {
  const sourceJobs = [raw, { ...raw, id: '2', title: 'AML Analyst', jobUrl: 'https://jobs.ashbyhq.com/example/2', descriptionPlain: 'Financial crime work.' }];
  const result = await discover({ sources: [source], fetcher: async () => ({ ok: true, json: async () => ({ jobs: sourceJobs }) }) });
  assert.equal(result.jobs[0].startDate, 'September 2027 — stated');
});

