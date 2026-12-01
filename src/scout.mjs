import boards from '../config/boards.mjs';
import { extractRequirements } from './review.mjs';

const UNKNOWN = 'Unknown — check employer posting';
const PRIORITIES = [
  ['controls assurance', /controls? assurance|internal controls?|sox|risk and controls?|control testing|operational risk/i],
  ['forensic accounting', /forensic|fraud investigat|financial investigat/i],
  ['AML & financial crime', /\baml\b|anti.money laundering|financial crime|transaction monitor|\bsanctions\b|fraud analy/i],
  ['compliance & KYC', /\bcompliance\b|\bkyc\b|customer due diligence|\bcdd\b|regulatory affairs|privacy operations?/i],
  ['audit & assurance', /\baudit\b|\bauditor\b|\bassurance\b/i],
  ['accounting & finance', /accountan|\baccounting\b|accounts payable|accounts receivable|financial reporting|finance analy|tax analy|reconcil|bookkeep|financial control/i],
  ['business analytics', /business analy|data analy|insights? analy|credit analy|credit intern|business intelligence|reporting analy/i],
  ['risk & governance', /risk analy|risk associate|credit risk|governance|risk operations/i],
  ['business operations', /business operations|business support|operations analy|finance associate|trade support|finance operations/i]
];
const SENIOR = /\bsenior\b|\bsr\.?\b|\blead\b|\bhead\b|\bdirector\b|\bmanager\b|\bprincipal\b|\bstaff\b|\bvp\b|vice president/i;
const IRELAND = /\bdublin\b|\bcork\b|\bgalway\b|\blimerick\b|\bwaterford\b|\bkilkenny\b|\bireland\b|\bmaynooth\b/i;
const EXCLUDED = /northern ireland|\bbelfast\b|\bderry\b/i;
const MONTHS = { jan: 'January', feb: 'February', mar: 'March', apr: 'April', may: 'May', jun: 'June', jul: 'July', aug: 'August', sep: 'September', oct: 'October', nov: 'November', dec: 'December' };

function statedStarts(title, description) {
  const month = '(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)';
  const date = new RegExp(`\\b${month}\\.?\\s+(20\\d{2})\\b`, 'gi');
  const starts = [];
  for (const [value, inTitle] of [[title, true], [description, false]]) {
    for (const match of value.matchAll(date)) {
      const before = value.slice(Math.max(0, match.index - 45), match.index);
      if (!inTitle && !/\b(?:start(?:ing)?|commenc(?:e|ing)|intake|join(?:ing)?|begin(?:ning)?|programme|program)\b/i.test(before)) continue;
      const number = Object.keys(MONTHS).indexOf(match[1].slice(0, 3).toLowerCase()) + 1;
      starts.push({ key: `${match[2]}-${String(number).padStart(2, '0')}`, label: `${MONTHS[match[1].slice(0, 3).toLowerCase()]} ${match[2]} — stated` });
    }
  }
  return starts;
}

export function endpoint(source) {
  const board = encodeURIComponent(source.board);
  if (source.api === 'ashby') return `https://api.ashbyhq.com/posting-api/job-board/${board}`;
  if (source.api === 'greenhouse') return `https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`;
  if (source.api === 'lever') return `https://api.lever.co/v0/postings/${board}?mode=json`;
  if (source.api === 'smartrecruiters') return `https://api.smartrecruiters.com/v1/companies/${board}/postings?limit=100`;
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
  } else if (source.api === 'smartrecruiters') {
    title = raw.name;
    id = raw.id;
    location = raw.location?.fullLocation || [raw.location?.city, raw.location?.country].filter(Boolean).join(', ');
    description = plain(Object.values(raw.jobAd?.sections || {}).map(section => section.text || '').join(' '));
    url = raw.postingUrl || `https://jobs.smartrecruiters.com/${encodeURIComponent(source.board)}/${encodeURIComponent(id)}`;
    published = raw.releasedDate;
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

export function assess(job, target = '2027-09') {
  const { title, location, description } = job;
  if (!IRELAND.test(location) || EXCLUDED.test(location)) return null;
  if (SENIOR.test(title)) return null;
  const category = PRIORITIES.find(([, re]) => re.test(title));
  if (!category) return null;
  const starts = statedStarts(title, description);
  const selectedStart = starts.find(start => start.key === target) || starts[0];
  const startDate = selectedStart?.label || UNKNOWN;
  const targetStart = starts.some(start => start.key === target);
  const requirements = extractRequirements(description, title);
  const careerStage = /graduate|new grad|trainee/i.test(title) ? 'Graduate / trainee'
    : /entry[ -]?level|junior|assistant|intern/i.test(title) ? 'Entry level'
      : 'Level unclear — verify';
  if (requirements.minimumYears !== null && requirements.minimumYears >= 3) return null;
  const eligibility = requirements.minimumYears !== null
    ? `Requires ${requirements.minimumYears} years experience — verify fit`
    : /(?:not|ineligible) (?:for )?(?:graduates|students)/i.test(description)
      ? 'Posting excludes graduates — verify fit'
    : /(?:open to|eligible for) (?:all )?graduates|recent graduates (?:are )?(?:welcome|eligible)/i.test(description)
      ? 'Yes — posting welcomes graduates' : UNKNOWN;
  const stageScore = careerStage === 'Graduate / trainee' ? 2000 : careerStage === 'Entry level' ? 1000 : 0;
  const score = stageScore + (targetStart ? 250 : 0) + (PRIORITIES.length - PRIORITIES.findIndex(([name]) => name === category[0])) * 100;
  return { company: job.company, title, location, category: category[0], careerStage, score, startDate, targetStart, eligibility, requirements, url: job.url, source: job.source, sourceId: job.sourceId, published: job.published };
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

export async function discover({ sources = boards, fetcher = fetch, target = '2027-09', includeDescriptions = false } = {}) {
  const found = [], diagnostics = [];
  for (const source of sources) {
    try {
      const response = await fetcher(endpoint(source), { headers: { Accept: 'application/json', 'User-Agent': 'CareerAgentAI-JobScout/0.1' }, signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = await response.json();
      const records = source.api === 'lever' ? body : source.api === 'smartrecruiters' ? body.content : body.jobs;
      if (!Array.isArray(records)) throw new Error('Unexpected API response');
      diagnostics.push({ company: source.company, fetched: records.length, status: 'ok' });
      for (const raw of records) {
        let job = normalize(source, raw);
        if (job) {
          let match = assess(job, target);
          if (match && source.api === 'smartrecruiters') {
            try {
              const detailUrl = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(source.board)}/postings/${encodeURIComponent(raw.id)}`;
              const detailResponse = await fetcher(detailUrl, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
              if (detailResponse.ok) {
                job = normalize(source, await detailResponse.json());
                match = job ? assess(job, target) : null;
              }
            } catch { /* List data still provides an employer posting and explicit title start. */ }
          }
          if (match) found.push(includeDescriptions ? { ...match, description: job.description } : match);
        }
      }
    } catch (error) {
      diagnostics.push({ company: source.company, status: 'error', error: String(error.message || error) });
    }
  }
  return { generatedAt: new Date().toISOString(), target, diagnostics, jobs: deduplicate(found).sort((a, b) => b.score - a.score || a.company.localeCompare(b.company) || a.title.localeCompare(b.title)) };
}


