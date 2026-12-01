import test from 'node:test';
import assert from 'node:assert/strict';
import { extractRequirements, reviewJob, draftCoverLetter, draftCv } from '../src/review.mjs';

const profile = {
  name: 'Sample Candidate', contact: 'Private contact', summary: 'Verified accounting background.',
  education: ['Verified degree'], qualifications: ['Verified qualification'], skills: ['Verified skill'],
  roles: [{ title: 'Analyst', employer: 'Example', dates: '2025', bullets: [
    { fact: 'Reviewed approval controls.', tags: ['controls'] },
    { fact: 'Prepared audit files.', tags: ['audit'] }
  ] }],
  evidence: [{ fact: 'Reviewed approval controls.', source: 'CV', tags: ['controls'] }]
};
const job = { company: 'Employer', title: 'Graduate Controls Analyst', description: 'Test controls. Minimum 3 years of experience. Fluent in German. Cover letter requested.', location: 'Dublin', category: 'controls assurance', startDate: 'Unknown', url: 'https://example.com/job' };

test('reads stated requirements and flags unverified claims', () => {
  const requirements = extractRequirements(job.description, job.title);
  assert.equal(requirements.minimumYears, 3);
  assert.match(requirements.language, /German/);
  assert.equal(requirements.coverLetterMentioned, true);
  const review = reviewJob(job, profile);
  assert.equal(review.assessment, 'Needs human review');
  assert.match(review.checks.join(' '), /3\+ years/);
  assert.match(review.checks.join(' '), /German/);
  assert.equal(review.applicationStatus, 'Draft only — approval required');
});

test('will not assess a missing description as eligible', () => {
  assert.throws(() => reviewJob({ ...job, description: '' }, profile), /Full job description unavailable/);
});

test('drafts contain only verified profile facts and are not submitted', () => {
  const review = reviewJob(job, profile);
  const letter = draftCoverLetter(job, profile, review);
  const cv = draftCv(job, profile);
  assert.match(letter, /Reviewed approval controls/);
  assert.match(cv, /Prepared audit files/);
  assert.doesNotMatch(letter + cv, /German/);
});

