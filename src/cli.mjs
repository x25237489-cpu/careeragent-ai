import { discover } from './scout.mjs';

const allowed = new Set(['--dry-run', '--json']);
const invalid = process.argv.slice(2).filter(x => !allowed.has(x));
if (invalid.length) {
  console.error(`Unknown option: ${invalid.join(', ')}`);
  process.exitCode = 2;
} else {
  const result = await discover();
  if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
  else {
    console.log(`Job Scout dry run • target September 2027 • ${result.jobs.length} leads`);
    for (const d of result.diagnostics) console.log(`${d.company}: ${d.status === 'ok' ? `${d.fetched} public postings` : d.error}`);
    for (const j of result.jobs) console.log(`\n${j.score} ${j.company} — ${j.title}\n${j.location} | ${j.category}\nStart: ${j.startDate}; eligibility: ${j.eligibility}; sponsorship: ${j.sponsorship}\n${j.url}`);
  }
  if (result.diagnostics.every(d => d.status === 'error')) process.exitCode = 1;
}

