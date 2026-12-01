import { discover } from './scout.mjs';
import { reviewJob, draftCoverLetter, draftCv, draftReview } from './review.mjs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const PROJECT = 'https://vhhvlzftqlurfqzkmcvi.supabase.co';

export function makePackage(job, profile, ownerId) {
  const review = reviewJob(job, profile);
  return {
    owner_id: ownerId,
    source: job.source,
    source_id: job.sourceId,
    company: job.company,
    title: job.title,
    location: job.location,
    job_url: job.url,
    start_date: job.startDate,
    job_description: job.description,
    review_text: draftReview(job, review),
    cv_draft: draftCv(job, profile),
    cover_letter: draftCoverLetter(job, profile, review),
    status: 'pending_review'
  };
}

export async function syncPrivate({ key, ownerId, fetcher = fetch, discoverer = discover } = {}) {
  if (!key || !/^(sb_secret_|eyJ)/.test(key)) throw new Error('A server-only Supabase secret key is required.');
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(ownerId || '')) throw new Error('A valid owner ID is required.');
  const request = async (path, options = {}) => {
    const response = await fetcher(`${PROJECT}/rest/v1/${path}`, {
      ...options,
      headers: { apikey: key, Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers }
    });
    if (!response.ok) throw new Error(`Private queue request failed (${response.status}).`);
    return options.method === 'POST' || response.status === 204 ? null : response.json();
  };
  const [profileRow] = await request(`careeragent_profile?owner_id=eq.${ownerId}&select=profile`);
  if (!profileRow?.profile) throw new Error('Private verified profile is missing.');
  const existing = await request(`careeragent_packages?owner_id=eq.${ownerId}&select=source,source_id`);
  const seen = new Set(existing.map(row => `${row.source}:${row.source_id}`));
  const report = await discoverer({ includeDescriptions: true });
  if (!report.diagnostics.some(row => row.status === 'ok')) throw new Error('All job boards failed; private queue unchanged.');
  let created = 0, skipped = 0;
  for (const job of report.jobs) {
    if (seen.has(`${job.source}:${job.sourceId}`)) continue;
    try {
      const body = makePackage(job, profileRow.profile, ownerId);
      await request('careeragent_packages?on_conflict=owner_id,source,source_id', {
        method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify(body)
      });
      created++;
    } catch (error) {
      // Bad or incomplete descriptions remain discovery leads, never approval packages.
      if (error.message.includes('Full job description unavailable')) { skipped++; continue; }
      throw error;
    }
  }
  return { boardsReached: report.diagnostics.filter(row => row.status === 'ok').length, matches: report.jobs.length, created, skipped };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await syncPrivate({ key: process.env.SUPABASE_SECRET_KEY, ownerId: process.env.CAREERAGENT_OWNER_ID });
  console.log(`Private review queue: ${result.created} new packages from ${result.matches} matches; ${result.boardsReached} boards reached.`);
}

