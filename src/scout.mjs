import boards from '../config/boards.mjs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const UNKNOWN = 'Unknown — check employer posting';
const PRIORITIES = [
  ['controls assurance', /controls? assurance|internal controls?|sox|risk and controls?|control testing|operational risk/i],
  ['AML / compliance', /\baml\b|anti.money laundering|financial crime|\bcompliance\b|\bkyc\b|sanctions/i],
  ['audit', /\baudit\b|assurance/i],
  ['forensics', /forensic|fraud|investigation/i],
  ['business analytics', /business analy|data analy|insights? analy|credit analy/i],
  ['business support', /business operations|business support|operations analy|finance associate|trade support/i]
];
const EARLY = /\b(?:graduate|new grad|entry.level|junior|associate|analyst|trainee|intern)\b/i;
const SENIOR = /\bsenior\b|\bsr\.?\b|\blead\b|\bhead\b|\bdirector\b|\bmanager\b|\bprincipal\b|\bstaff\b|\bvp\b|vice president/i;
const IRELAND = /\bdublin\b|\bcork\b|\bgalway\b|\blimerick\b|\bwaterford\b|\bkilkenny\b|\bireland\b|\bmaynooth\b/i;
const EXCLUDED = /northern ireland|\bbelfast\b|\bderry\b/i;

export function endpoint(source) {
  const board = encodeURIComponent(source.board);
  if (source.api === 'ashby') return `https://api.ashbyhq.com/posting-api/job-board/${board}`;
  if (source.api === 'greenhouse') return `https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`;
  if (source.api === 'lever') return `https://api.lever.co/v0/postings/${board}?mode=json`;
  throw new Error(`Unsupported API: ${source.api}`);
}

function plain(value = '') {
  return String(value).replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

export function normalize(source, raw) {
  let title, location, description, url, id, published;
  if (source.api === 'ashby') {
    ({ title, id } = raw);
    location = [raw.location, ...(raw.secondaryLocations || []).map(x => x.location || x.name || '')].filter(Boolean).join('; ');
    description = raw.descriptionPlain || plain(raw.descriptionHtml);
    url = raw.jobUrl;
    published = raw.publishedAt;
  } else if (source.api === 'greenhouse') {
    ({ title, id } = raw);
    location = raw.location?.name || '';
    description = plain(raw.content);
    url = raw.absolute_url;
    published = raw.first_published;
  } else {
    title = raw.text;
    id = raw.id;
    location = raw.categories?.location || [raw.categories?.allLocations, raw.country].flat().filter(Boolean).join('; ');
    description = [raw.descriptionPlain, raw.descriptionBodyPlain, raw.additionalPlain, raw.openingPlain].filter(Boolean).join(' ');
    url = raw.hostedUrl;
    published = raw.createdAt ? new Date(raw.createdAt).toISOString() : null;
  }
  if (!title || !url || !id) return null;
  return { company: source.company, title: plain(title), location: plain(location), description: plain(description), url, source: source.api, sourceId: String(id), published: published || null };
}

function evidence(text, yes, no) {
  if (no.test(text)) return 'No — posting states a restriction';
  if (yes.test(text)) return 'Yes — posting states support';
  return UNKNOWN;
}

export function assess(job, target = '2027-09') {
  const { title, location, description } = job;
  if (!IRELAND.test(location) || EXCLUDED.test(location)) return null;
  if (!EARLY.test(title) || SENIOR.test(title)) return null;
  const category = PRIORITIES.find(([, re]) => re.test(title));
  if (!category) return null;
  if (!/\b(?:graduate|new grad|entry.level|junior|trainee|intern)\b/i.test(title) && /\b(?:[3-9]|1\d)\+? years? (?:of )?(?:relevant |professional )?experience\b/i.test(description)) return null;
  const explicitStarts = [...description.matchAll(/\b(?:start(?:ing)?|commenc(?:e|ing)|intake|join(?:ing)?)\s*(?:date|in|on|from|:)?\s*(?:september|sept|sep)\s+(20\d{2})\b/gi)].map(m => `${m[1]}-09`);
  const titleStart = title.match(/\b(?:september|sept|sep)\s+(20\d{2})\b/i);
  if (titleStart) explicitStarts.push(`${titleStart[1]}-09`);
  if (explicitStarts.length && !explicitStarts.includes(target)) return null;
  const startDate = explicitStarts.includes(target) ? `September ${target.slice(0, 4)} — stated` : UNKNOWN;
  const sponsorship = evidence(description, /visa sponsorship (?:is )?(?:available|provided)|sponsor visas|work permit sponsorship (?:is )?(?:available|provided)/i, /(?:no|cannot|unable to provide) (?:visa |work permit )?sponsorship|not sponsor visas/i);
  const eligibility = evidence(description, /(?:open to|eligible for) (?:all )?graduates|recent graduates (?:are )?(?:welcome|eligible)/i, /must have \d+\+? years? (?:of )?(?:relevant )?experience|(?:not|ineligible) (?:for )?(?:graduates|students)/i);
  const score = (PRIORITIES.length - PRIORITIES.findIndex(([name]) => name === category[0])) * 100 + (startDate !== UNKNOWN ? 50 : 0) + (/graduate|new grad|entry.level|trainee/i.test(title) ? 20 : 0) + (category[1].test(title) ? 10 : 0);
  return { company: job.company, title, location, category: category[0], score, startDate, eligibility, sponsorship, url: job.url, source: job.source, sourceId: job.sourceId, published: job.published };
}

export function deduplicate(jobs) {
  const seen = new Set();
  return jobs.filter(job => {
    const key = `${job.company}|${job.title}|${job.location}`.toLowerCase().replace(/[^a-z0-9|]/g, '');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function discover({ sources = boards, fetcher = fetch, target = '2027-09' } = {}) {
  const found = [], diagnostics = [];
  for (const source of sources) {
    try {
      const response = await fetcher(endpoint(source), { headers: { Accept: 'application/json', 'User-Agent': 'CareerAgentAI-JobScout/0.1' }, signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = await response.json();
      const records = source.api === 'lever' ? body : body.jobs;
      if (!Array.isArray(records)) throw new Error('Unexpected API response');
      diagnostics.push({ company: source.company, fetched: records.length, status: 'ok' });
      for (const raw of records) {
        const job = normalize(source, raw);
        if (job) {
          const match = assess(job, target);
          if (match) found.push(match);
        }
      }
    } catch (error) {
      diagnostics.push({ company: source.company, status: 'error', error: String(error.message || error) });
    }
  }
  return { generatedAt: new Date().toISOString(), target, diagnostics, jobs: deduplicate(found).sort((a, b) => b.score - a.score || a.company.localeCompare(b.company) || a.title.localeCompare(b.title)) };
}

if (typeof process !== 'undefined' && process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const allowed = new Set(['--dry-run', '--json']);
  const invalid = process.argv.slice(2).filter(x => !allowed.has(x));
  if (invalid.length) { console.error(`Unknown option: ${invalid.join(', ')}`); process.exitCode = 2; }
  else {
    const result = await discover();
    if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
    else {
      console.log(`Job Scout dry run • target September 2027 • ${result.jobs.length} leads`);
      for (const d of result.diagnostics) console.log(`${d.company}: ${d.status === 'ok' ? `${d.fetched} public postings` : d.error}`);
      for (const j of result.jobs) console.log(`\n${j.score} ${j.company} — ${j.title}\n${j.location} | ${j.category}\nStart: ${j.startDate}; eligibility: ${j.eligibility}; sponsorship: ${j.sponsorship}\n${j.url}`);
    }
    if (result.diagnostics.every(d => d.status === 'error')) process.exitCode = 1;
  }
}

