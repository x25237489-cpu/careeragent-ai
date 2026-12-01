const EXPERIENCE = /\b(?:at least\s+|minimum(?: of)?\s+|requires?\s+|have\s+|with\s+)?(\d+)\+?\s+years?\s+(?:of\s+)?(?:relevant\s+|professional\s+)?experience\b/i;
const LANGUAGE = /\b(?:German|French|Spanish|Dutch|Italian|Portuguese|Polish|Arabic|Mandarin)\s*[- ]?speaking\b|\b(?:fluent|proficient)\s+in\s+(?:German|French|Spanish|Dutch|Italian|Portuguese|Polish|Arabic|Mandarin)\b/i;
const WORK_RIGHTS = /\b(?:right to work|work authori[sz]ation|unrestricted work|visa sponsorship|work permit)\b/i;
const GRADUATE_WINDOW = /\b(?:graduat(?:ed|ing|ion)\s+(?:in|between|after|before)|recent graduate|graduat(?:ed|ing)\s+within)\b/i;
const LETTER = /\bcover letter\b|\bmotivation(?:al)? letter\b/i;

export function extractRequirements(description = '', title = '') {
  const text = `${title}. ${description}`;
  const years = text.match(EXPERIENCE);
  const language = text.match(LANGUAGE);
  return {
    minimumYears: years ? Number(years[1]) : null,
    language: language?.[0] || null,
    workRightsMentioned: WORK_RIGHTS.test(text),
    graduateWindowMentioned: GRADUATE_WINDOW.test(text),
    coverLetterMentioned: LETTER.test(text)
  };
}

function relevantEvidence(job, profile) {
  const text = `${job.title} ${job.description || ''}`.toLowerCase();
  return (profile.evidence || []).map(item => ({
    ...item,
    relevance: (item.tags || []).reduce((n, tag) => n + (text.includes(tag.toLowerCase()) ? 1 : 0), 0)
  })).sort((a, b) => b.relevance - a.relevance).filter(item => item.relevance > 0);
}

export function reviewJob(job, profile) {
  if (!job.description?.trim()) throw new Error('Full job description unavailable; review employer posting manually.');
  const requirements = extractRequirements(job.description, job.title);
  const evidence = relevantEvidence(job, profile);
  const checks = [];
  if (requirements.minimumYears !== null) checks.push(`${requirements.minimumYears}+ years of experience stated — compare dates and relevance manually.`);
  if (requirements.language) checks.push(`Language requirement mentioned: ${requirements.language}. Proficiency is not verified.`);
  if (requirements.workRightsMentioned) checks.push('Work rights mentioned — answer from current documents at application or interview; no assumption made.');
  if (requirements.graduateWindowMentioned) checks.push('Graduation timing mentioned — check the exact cohort rule on the employer posting.');
  if (!evidence.length) checks.push('No direct CV evidence matched the description keywords; inspect the full posting.');
  return {
    job: { company: job.company, title: job.title, url: job.url, location: job.location, category: job.category, startDate: job.startDate },
    assessment: checks.length ? 'Needs human review' : 'Evidence found — eligibility still unconfirmed',
    requirements,
    matchedEvidence: evidence.slice(0, 5).map(({ fact, source, tags }) => ({ fact, source, tags })),
    checks,
    applicationStatus: 'Draft only — approval required'
  };
}

export function draftCoverLetter(job, profile, review) {
  const facts = review.matchedEvidence.slice(0, 2).map(item => item.fact);
  const body = facts.length ? facts.join(' ') : 'I would welcome the chance to discuss how my background relates to this role.';
  return `Dear Hiring Team,\n\nI am interested in the ${job.title} role at ${job.company}. ${profile.summary}\n\n${body}\n\nI would value the opportunity to discuss how I could contribute to ${job.company}. Please find my CV enclosed.\n\nKind regards,\n${profile.name}\n`;
}

export function draftCv(job, profile) {
  const keywords = `${job.title} ${job.description || ''}`.toLowerCase();
  const ordered = bullets => [...bullets].sort((a, b) => {
    const score = item => (item.tags || []).reduce((n, tag) => n + (keywords.includes(tag.toLowerCase()) ? 1 : 0), 0);
    return score(b) - score(a);
  });
  const lines = [`# ${profile.name}`, profile.contact, '', `## Profile`, profile.summary, '', '## Education', ...profile.education.map(x => `- ${x}`), '', '## Qualifications', ...profile.qualifications.map(x => `- ${x}`), '', '## Experience'];
  for (const role of profile.roles) {
    lines.push(`### ${role.title} | ${role.employer} | ${role.dates}`);
    lines.push(...ordered(role.bullets).map(x => `- ${x.fact}`), '');
  }
  lines.push('## Skills', ...profile.skills.map(x => `- ${x}`), '');
  return lines.join('\n');
}

export function draftReview(job, review) {
  const facts = review.matchedEvidence.map(item => `- ${item.fact} (${item.source})`).join('\n') || '- None identified automatically.';
  const checks = review.checks.map(item => `- ${item}`).join('\n') || '- Check all eligibility and application questions on the employer posting.';
  return `# Review before applying\n\n${job.company} — ${job.title}\n${job.url}\n\nStatus: ${review.applicationStatus}\nAssessment: ${review.assessment}\nStart: ${job.startDate}\n\n## CV evidence\n${facts}\n\n## Questions to verify\n${checks}\n\n## Final review\n- Check the live posting is open and the location is suitable.\n- Check every CV and letter statement against the master CV.\n- Decide whether a cover letter is requested or useful.\n- Approve, request changes, or reject this package.\n- No application has been submitted.\n`;
}

