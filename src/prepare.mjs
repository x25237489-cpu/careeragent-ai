import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discover } from './scout.mjs';
import { reviewJob, draftCoverLetter, draftCv, draftReview } from './review.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const privateRoot = resolve(root, '.private');
const profilePath = join(privateRoot, 'profile.json');
const outputRoot = join(privateRoot, 'packages');
const limitArg = process.argv.find(arg => arg.startsWith('--limit='));
const limit = limitArg ? Number(limitArg.slice(8)) : 10;
if (process.argv.slice(2).some(arg => !/^--limit=\d+$/.test(arg)) || !Number.isInteger(limit) || limit < 1 || limit > 50) {
  console.error('Usage: npm run prepare -- --limit=10 (limit 1–50)');
  process.exitCode = 2;
} else {
  let profile;
  try { profile = JSON.parse(await readFile(profilePath, 'utf8')); }
  catch { throw new Error('Private profile missing. Place your verified profile at .private/profile.json; never commit it.'); }
  const report = await discover({ includeDescriptions: true });
  if (report.diagnostics.every(d => d.status === 'error')) throw new Error('All public boards failed; no packages created.');
  await mkdir(outputRoot, { recursive: true });
  await writeFile(join(outputRoot, 'latest-report.json'), JSON.stringify(report, null, 2) + '\n');
  let prepared = 0, skipped = 0;
  const current = [];
  for (const job of report.jobs.slice(0, limit)) {
    try {
      const review = reviewJob(job, profile);
      const slug = `${job.company}-${job.sourceId}`.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 90);
      const directory = join(outputRoot, slug);
      await mkdir(directory, { recursive: true });
      await Promise.all([
        writeFile(join(directory, 'review.md'), draftReview(job, review), { flag: 'w' }),
        writeFile(join(directory, 'tailored-cv-draft.md'), draftCv(job, profile), { flag: 'w' }),
        writeFile(join(directory, 'cover-letter-draft.md'), draftCoverLetter(job, profile, review), { flag: 'w' }),
        writeFile(join(directory, 'assessment.json'), JSON.stringify(review, null, 2) + '\n', { flag: 'w' })
      ]);
      current.push({ slug, company: job.company, title: job.title, url: job.url });
      prepared++;
    } catch (error) {
      skipped++;
      console.warn(`${job.company} — ${job.title}: ${error.message}`);
    }
  }
  const index = ['# Latest private draft run', '', `Generated: ${new Date().toISOString()}`, '', `Current packages: ${prepared}. Skipped: ${skipped}.`, 'Older folders may remain; use only the packages listed below.', '', ...current.map(item => `- [${item.company} — ${item.title}](./${item.slug}/review.md) — [employer posting](${item.url})`), '', 'Every package is a draft. No application has been submitted.', ''];
  await writeFile(join(outputRoot, 'latest-run.md'), index.join('\n'));
  console.log(`Prepared ${prepared} private draft packages; skipped ${skipped}. No applications submitted.`);
  console.log(`Review ${join(outputRoot, 'latest-run.md')}`);
}

