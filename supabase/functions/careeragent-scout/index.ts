import { discover } from '../../../src/scout.mjs';
import { reviewJob, draftCoverLetter, draftCv, draftReview } from '../../../src/review.mjs';

const TOKEN_HASH = 'e1acd7b5abb53e3599d9e9166f19ae602517671cc0cf8c5a152984f961540e33';

async function digest(value: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(hash)].map(x => x.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async request => {
  if (request.method !== 'POST' || await digest(request.headers.get('x-careeragent-token') || '') !== TOKEN_HASH) {
    return new Response('Unauthorized', { status: 401 });
  }
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return new Response('Server configuration missing', { status: 500 });
  const db = async (path: string, options: RequestInit = {}) => {
    const response = await fetch(`${url}/rest/v1/${path}`, {
      ...options,
      headers: { apikey: key, Authorization: `Bearer ${key}`, ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers }
    });
    if (!response.ok) throw new Error(`Private queue request failed (${response.status}).`);
    return options.method === 'POST' ? null : response.json();
  };
  try {
    const report = await discover({ includeDescriptions: true });
    if (!report.diagnostics.some(row => row.status === 'ok')) throw new Error('All boards failed.');
    const profiles = await db('careeragent_profile?select=owner_id,profile');
    let created = 0;
    for (const { owner_id, profile } of profiles) {
      const existing = await db(`careeragent_packages?owner_id=eq.${owner_id}&select=source,source_id`);
      const seen = new Set(existing.map(row => `${row.source}:${row.source_id}`));
      for (const job of report.jobs) {
        if (seen.has(`${job.source}:${job.sourceId}`) || !job.description?.trim()) continue;
        const review = reviewJob(job, profile);
        await db('careeragent_packages?on_conflict=owner_id,source,source_id', {
          method: 'POST',
          headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
          body: JSON.stringify({
            owner_id, source: job.source, source_id: job.sourceId, company: job.company,
            title: job.title, location: job.location, job_url: job.url,
            start_date: job.startDate, job_description: job.description,
            review_text: draftReview(job, review), cv_draft: draftCv(job, profile),
            cover_letter: draftCoverLetter(job, profile, review), status: 'pending_review'
          })
        });
        created++;
      }
    }
    return Response.json({ boardsReached: report.diagnostics.filter(row => row.status === 'ok').length, matches: report.jobs.length, created });
  } catch (error) {
    console.error('CareerAgent private scout failed:', error instanceof Error ? error.message : 'unknown error');
    return new Response('Private scout failed', { status: 500 });
  }
});

