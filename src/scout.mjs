import boards from '../config/boards.mjs';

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
  const explicitStarts = [...description.matchAll(/\b(?:start(?:ing)?|commenc(?:e|ing)|intake|join(?:ing)?)\s*(?:date|in|on|from|:)?\s*(?:september|sept|sep)\s+(20\d{2})\b/gi)].map(m => `${m[1]}-09`);
  const titleStart = title.match(/\b(?:september|sept|sep)\s+(20\d{2})\b/i);
  if (titleStart) explicitStarts.push(`${titleStart[1]}-09`);
  if (explicitStarts.length && !explicitStarts.includes(target)) return null;
  const startDate = explicitStarts.includes(target) ? `September ${target.slice(0, 4)} — stated` : UNKNOWN;
  const years = description.match(/(?:must have|at least|minimum of|requires?)\s+(\d+\+?) years? (?:of )?(?:relevant |professional )?experience/i);
  const eligibility = years
    ? `Requires ${years[1]} years experience — verify fit`
    : /(?:not|ineligible) (?:for )?(?:graduates|students)/i.test(description)
      ? 'Posting excludes graduates — verify fit'
    : /(?:open to|eligible for) (?:all )?graduates|recent graduates (?:are )?(?:welcome|eligible)/i.test(description)
      ? 'Yes — posting welcomes graduates' : UNKNOWN;
  const score = (startDate !== UNKNOWN ? 1000 : 0) + (PRIORITIES.length - PRIORITIES.findIndex(([name]) => name === category[0])) * 100 + (/graduate|new grad|entry.level|trainee/i.test(title) ? 20 : 0) + 10;
  return { company: job.company, title, location, category: category[0], score, startDate, eligibility, url: job.url, source: job.source, sourceId: job.sourceId, published: job.published };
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
          if (match) found.push(match);
        }
      }
    } catch (error) {
      diagnostics.push({ company: source.company, status: 'error', error: String(error.message || error) });
    }
  }
  return { generatedAt: new Date().toISOString(), target, diagnostics, jobs: deduplicate(found).sort((a, b) => b.score - a.score || a.company.localeCompare(b.company) || a.title.localeCompare(b.title)) };
}


