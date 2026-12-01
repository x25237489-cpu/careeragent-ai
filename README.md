# CareerAgent AI — Job Scout

## Private approval queue

The private scheduler in the existing CareerTrack Supabase project runs every three hours. It reads a verified profile stored there, reviews each full job description, and creates CV and cover-letter drafts as `pending_review` in the signed-in CareerTrack AI approval centre. Existing packages are left intact, including approvals and rejections. It never submits an application.

The private scheduler invokes a token-protected Edge Function. Its token is stored in Supabase Vault; only its SHA-256 hash appears in this repository. The public GitHub Actions scout also runs every three hours but contains no private profile, CV, database key, or queue output. `npm run sync-private` is an optional server-side fallback that requires `SUPABASE_SECRET_KEY` and `CAREERAGENT_OWNER_ID` in the process environment; never put those values in a public file or workflow output.

The current approval centre stores the exact package you approve and an audit event. It does not yet execute employer application forms: the official employer submission APIs require employer credentials, and each candidate-facing form requires its own safe submission adapter. Approval alone therefore never claims that an application was sent.

**[Open the live Job Scout](https://x25237489-cpu.github.io/careeragent-ai/).** The page checks public employer boards in your browser and displays ranked leads, filters, source health, and explicit unknowns. It does not collect personal details or save results.

Read-only scout for public employer job boards. It checks verified Irish employers through the [Greenhouse Job Board API](https://docs.greenhouse.io/job-board.html), [Lever Postings API](https://github.com/Lever/postings-api), [Ashby public job posting API](https://developers.ashbyhq.com/docs/public-job-posting-api), and [SmartRecruiters Posting API](https://developers.smartrecruiters.com/docs/posting-api). It does not scrape LinkedIn, access Gmail, or submit applications.

## Run

Requires Node.js 20 or newer. No packages, account, API key, or `.env` file are needed.

```sh
npm test
npm run dry-run
npm run scout -- --json
```

The dry run fetches current public listings and prints candidate leads. It writes nothing. `--json` emits the same report as JSON. Each board failure appears in diagnostics; if all boards fail, the command exits unsuccessfully. GitHub Actions runs unit tests on pushes and pull requests. A separate scheduled workflow scans every three hours at minute 17 UTC, and can also be started manually. Its JSON result is retained as a GitHub Actions artifact for seven days. The webpage fetches fresh listings when opened or refreshed; scheduled scans do not send notifications or submit applications. GitHub may delay scheduled runs during high load.

## Private description review and drafts

The optional local `npm run prepare` command reads each discovered job's full public description, extracts stated experience, language, work-rights and graduation-timing requirements, and compares role keywords with verified CV evidence. It prepares a review sheet, a reordered CV draft, a cover-letter draft and a structured assessment for each lead. Unknowns remain questions for a person; this is not a definitive eligibility decision. The drafts are starting points and may need editing before use.

Create `.private/profile.json` locally from your verified CV. That folder is ignored by Git and must never be copied into GitHub. Then run:

```sh
npm run prepare -- --limit=10
```

Drafts appear in `.private/packages/`. This command runs on your own computer, not GitHub Actions, and it does not send documents, request approval, fill forms or submit applications. The public website and scheduled scan never receive the private profile. Open the employer posting and review each package before taking any action. Later approval and application execution require a private authenticated service and an explicit approval record.

## Matching rules

- Location must explicitly mention a Republic of Ireland city or Ireland; Belfast and Northern Ireland are excluded.
- Title must indicate a related area. Senior, lead, head, manager, director, principal, staff, and VP titles are excluded to keep results focused. Descriptions stating 3 or more years of experience are excluded; lower stated requirements are labeled for review. Language requirements are flagged. The public scout uses no CV to infer eligibility.
- Graduate and trainee titles rank first, followed by entry level titles. Other related titles are labeled **Level unclear — verify**. Within each group, the priority order is controls assurance, forensic accounting, AML and financial crime, compliance and KYC, audit and assurance, accounting and finance, business analytics, risk and governance, business operations. A confirmed September 2027 start gets a boost; other stated start dates and unknown dates remain visible.
- Unstated start date and graduate eligibility are shown as **Unknown — check employer posting**. A role with an unknown start date is a discovery lead, not a confirmed September 2027 opening. Sponsorship is not assessed or shown in this phase.
- Duplicate employer/title/location combinations collapse into one lead. Results link to the original employer posting.

This is a narrow scout, not a complete Irish graduate jobs index. Many large graduate employers use other ATS systems, and a posting can change after a run. Verify details on the employer page before acting. A 2027 intake may not yet be advertised.

## Sources and safety

The allowlist in `config/boards.mjs` contains employer-hosted boards checked on 1 December 2026: [Wayflyer](https://jobs.ashbyhq.com/wayflyer), [Protex AI](https://jobs.ashbyhq.com/Protex%20AI), [OpenAI](https://jobs.ashbyhq.com/openai), [LemFi](https://jobs.ashbyhq.com/lemfi), [Kota](https://jobs.ashbyhq.com/Kota), [Geneva Trading](https://job-boards.greenhouse.io/genevatrading), [Monzo](https://job-boards.greenhouse.io/monzo), [Mercury](https://job-boards.greenhouse.io/mercury), [Verve](https://job-boards.greenhouse.io/verve), [S&W](https://jobs.smartrecruiters.com/SWGroup), and [Penta Group](https://jobs.lever.co/pentagrp). Add a board only after confirming the employer owns it and that its API is public and documented. API calls are GET only and time out after 12 seconds.

LinkedIn's documented job APIs are approved recruiting-partner integrations for posting jobs, rather than a general candidate job-search feed. This scout does not automate LinkedIn. Adzuna's search API may be useful for wider Irish coverage later, but it requires a private API credential and a review of its usage terms before integration. No credential belongs in this repository or browser code.

No CV, name, email, personal information, database keys, or credentials belong in this public repository. `.gitignore` excludes local environment files and common CV formats. Public discovered job data is printed to the terminal only. Do not commit generated output.

## CareerTrack AI integration

The existing Supabase project `vhhvlzftqlurfqzkmcvi` has `public.applications` and `public.application_history` with RLS enabled. This scout does not connect to it yet. The applications table represents an individual's saved/applied work and contains `owner_id`; importing public leads into it without a user-bound session and verified RLS would conflate discovery with personal tracking. A later integration should use an authenticated user's session, reviewed RLS policies, and a separate private save action. Never commit a service-role key or personal data, and never submit an application without explicit approval.

