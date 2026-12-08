import { extractSkills, matchScore, parseJobText } from '../src/common/skills';
import { computeKpis } from '../src/reports/reports.module';

describe('extractSkills', () => {
  it('finds skills with word boundaries and aliases', () => {
    const s = extractSkills('We use React.js, Node.js, PostgreSQL and k8s. JavaScript a plus. C++ nice.');
    expect(s).toEqual(expect.arrayContaining(['react', 'node', 'sql', 'kubernetes', 'javascript', 'c++']));
    expect(s).not.toContain('java'); // "JavaScript" must not count as Java
  });
  it('ignores ordinary words', () => {
    expect(extractSkills('Take the rest of the day off and express yourself')).toEqual([]);
  });
});

describe('matchScore', () => {
  it('computes coverage and missing skills', () => {
    const r = matchScore(['python', 'sql', 'docker', 'aws'], 'Python developer with SQL and Docker');
    expect(r.score).toBe(75);
    expect(r.missing).toEqual(['aws']);
  });
});

describe('parseJobText', () => {
  it('reads labelled fields', () => {
    expect(parseJobText('Job Title: Backend Intern\nCompany: Acme Labs\nWe need Go.')).toEqual({
      roleTitle: 'Backend Intern',
      companyName: 'Acme Labs',
    });
  });
  it('falls back to "at Company" and ATS URLs', () => {
    expect(parseJobText('Software Engineer\nJoin Postman and build APIs').companyName).toBe('Postman');
    expect(parseJobText('Data Analyst', 'https://boards.greenhouse.io/acme-corp/jobs/1').companyName).toBe('Acme Corp');
  });
});

describe('computeKpis', () => {
  const d = (n: number) => new Date(2026, 0, n);
  it('builds a cumulative funnel and response metrics', () => {
    const k = computeKpis([
      { stage: 'TECH', source: 'LinkedIn', appliedAt: d(1), createdAt: d(1), history: [{ to: 'APPLIED', at: d(1) }, { to: 'OA', at: d(5) }, { to: 'TECH', at: d(9) }] },
      { stage: 'REJECT', source: 'Referral', appliedAt: d(1), createdAt: d(1), history: [{ to: 'APPLIED', at: d(1) }, { to: 'REJECT', at: d(3) }] },
      { stage: 'APPLIED', source: null, appliedAt: d(2), createdAt: d(2), history: [{ to: 'APPLIED', at: d(2) }] },
      { stage: 'SAVED', source: null, appliedAt: null, createdAt: d(2), history: [{ to: 'SAVED', at: d(2) }] },
    ]);
    expect(k.applied).toBe(3);
    expect(k.funnel.find((f) => f.stage === 'OA')?.count).toBe(1);
    expect(k.responseRate).toBe(66.7);
    expect(k.avgDaysToResponse).toBe(3);
  });
});
