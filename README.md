# CareerAgent AI — Job Scout

**[Open the live Job Scout](https://x25237489-cpu.github.io/careeragent-ai/).** The page checks public employer boards in your browser and displays ranked leads, filters, source health, and explicit unknowns. It does not collect personal details or save results.

Read-only scout for public employer job boards. It checks verified Irish employers through the [Greenhouse Job Board API](https://docs.greenhouse.io/job-board.html), [Lever Postings API](https://github.com/Lever/postings-api), and [Ashby public job posting API](https://developers.ashbyhq.com/docs/public-job-posting-api). It does not scrape LinkedIn, access Gmail, or submit applications.

## Run

Requires Node.js 20 or newer. No packages, account, API key, or `.env` file are needed.

```sh
npm test
npm run dry-run
npm run scout -- --json
```

The dry run fetches current public listings and prints candidate leads. It writes nothing. `--json` emits the same report as JSON. Each board failure appears in diagnostics; if all boards fail, the command exits unsuccessfully. GitHub Actions runs unit tests on pushes and pull requests; the live dry run is available through the manual workflow trigger.

## Matching rules

- Location must explicitly mention a Republic of Ireland city or Ireland; Belfast and Northern Ireland are excluded.
- Title must indicate an early career role and one of the requested areas. Senior, lead, head, manager, director, principal, staff, and VP titles are excluded. Generic analyst and associate posts with 3+ years explicitly required are excluded.
- Priority order: controls assurance, AML/compliance, audit, forensics, business analytics, business support. An explicit September 2027 start gets a ranking boost. An explicit different September start year is excluded.
- Unstated start date, graduate eligibility, and visa sponsorship are shown as **Unknown — check employer posting**. Unknown start dates are discovery leads, **not confirmed September 2027 openings**. The scorer never invents an eligibility or sponsorship decision.
- Duplicate employer/title/location combinations collapse into one lead. Results link to the original employer posting.

This is a narrow scout, not a complete Irish graduate jobs index. Many large graduate employers use other ATS systems, and a posting can change after a run. Verify details on the employer page before acting. A 2027 intake may not yet be advertised.

## Sources and safety

The initial allowlist in `config/boards.mjs` contains employer-hosted boards verified on 1 December 2026: [Wayflyer](https://jobs.ashbyhq.com/wayflyer), [Protex AI](https://jobs.ashbyhq.com/Protex%20AI), [OpenAI](https://jobs.ashbyhq.com/openai), [Geneva Trading](https://job-boards.greenhouse.io/genevatrading), [Monzo](https://job-boards.greenhouse.io/monzo), and [Penta Group](https://jobs.lever.co/pentagrp). Add a board only after confirming the employer owns it and that its API is public and documented. API calls are GET only and time out after 12 seconds.

No CV, name, email, personal information, database keys, or credentials belong in this public repository. `.gitignore` excludes local environment files and common CV formats. Public discovered job data is printed to the terminal only. Do not commit generated output.

## CareerTrack AI integration

The existing Supabase project `vhhvlzftqlurfqzkmcvi` has `public.applications` and `public.application_history` with RLS enabled. This scout does not connect to it yet. The applications table represents an individual's saved/applied work and contains `owner_id`; importing public leads into it without a user-bound session and verified RLS would conflate discovery with personal tracking. A later integration should use an authenticated user's session, reviewed RLS policies, and a separate private save action. Never commit a service-role key or personal data, and never submit an application without explicit approval.

