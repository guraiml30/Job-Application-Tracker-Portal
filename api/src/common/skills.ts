/**
 * Local keyword extraction + heuristics. Used as a fallback when the optional
 * NLP microservice is not reachable, and by quick-add / CSV import.
 * Keep the dictionary in sync with apps/nlp/skills.py.
 */
export const SKILLS: Record<string, string[]> = {
  python: ['python'],
  java: ['java'],
  javascript: ['javascript', 'js', 'es6'],
  typescript: ['typescript'],
  'c++': ['c\\+\\+', 'cpp'],
  go: ['golang'],
  sql: ['sql', 'mysql', 'postgres', 'postgresql'],
  nosql: ['nosql', 'mongodb', 'dynamodb', 'cassandra'],
  react: ['react', 'react\\.js', 'reactjs'],
  'next.js': ['next\\.js', 'nextjs'],
  node: ['node', 'node\\.js', 'nodejs'],
  express: ['express\\.js', 'expressjs'],
  django: ['django'],
  flask: ['flask'],
  fastapi: ['fastapi'],
  spring: ['spring', 'spring boot'],
  docker: ['docker'],
  kubernetes: ['kubernetes', 'k8s'],
  aws: ['aws', 'amazon web services'],
  gcp: ['gcp', 'google cloud'],
  azure: ['azure'],
  'machine learning': ['ml', 'machine learning'],
  'deep learning': ['deep learning', 'pytorch', 'tensorflow'],
  'data structures': ['data structures', 'datastructures', 'dsa'],
  algorithms: ['algorithms'],
  git: ['git', 'github', 'gitlab'],
  rest: ['restful', 'rest apis?'],
  graphql: ['graphql'],
  linux: ['linux', 'unix'],
  'ci/cd': ['ci/cd', 'ci', 'jenkins', 'github actions'],
  redis: ['redis'],
  kafka: ['kafka'],
  tailwind: ['tailwind', 'tailwindcss'],
  html: ['html', 'html5'],
  css: ['css', 'css3'],
  testing: ['jest', 'pytest', 'unit testing', 'playwright', 'cypress'],
  'system design': ['system design', 'distributed systems'],
};

const PATTERNS = Object.entries(SKILLS).map(
  ([name, aliases]) => [name, new RegExp(`(?<![\\w+#])(?:${aliases.join('|')})(?![\\w+#])`, 'i')] as const,
);

export function extractSkills(text: string): string[] {
  if (!text) return [];
  return PATTERNS.filter(([, re]) => re.test(text)).map(([name]) => name).sort();
}

export function matchScore(jdSkills: string[], resumeText: string) {
  const have = new Set(extractSkills(resumeText));
  const matched = jdSkills.filter((s) => have.has(s));
  const missing = jdSkills.filter((s) => !have.has(s));
  const score = jdSkills.length ? Math.round((matched.length / jdSkills.length) * 100) : 0;
  return { score, matched, missing };
}

/** Pull role title + company name out of pasted JD text (no server-side scraping). */
export function parseJobText(text: string, url?: string): { roleTitle?: string; companyName?: string } {
  const lines = (text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const grab = (re: RegExp) => {
    for (const l of lines) {
      const m = l.match(re);
      if (m?.[1]) return m[1].trim().replace(/[.,;|]+$/, '');
    }
    return undefined;
  };
  let roleTitle = grab(/^(?:job\s*title|title|position|role)\s*[:\-–]\s*(.{2,90})$/i);
  let companyName = grab(/^(?:company(?:\s*name)?|employer|organi[sz]ation)\s*[:\-–]\s*(.{2,60})$/i);

  if (!companyName) {
    const at = text.match(/\b(?:[Aa]t|[Jj]oin)\s+([A-Z][A-Za-z0-9&.\-]+(?:\s+[A-Z][A-Za-z0-9&.\-]+){0,3})/);
    if (at) companyName = at[1].replace(/[.,]+$/, '');
  }
  if (!companyName) {
    const about = grab(/^about\s+([A-Z][\w&.\- ]{1,40})$/);
    if (about && !/^(the|us|you|this)\b/i.test(about)) companyName = about;
  }
  if (!companyName && url) {
    try {
      const host = new URL(url).hostname.replace(/^www\./, '');
      const gh = url.match(/(?:greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com)\/([\w-]+)/i);
      const part = gh?.[1] ?? (/(linkedin|indeed|naukri|glassdoor|wellfound)\./.test(host) ? undefined : host.split('.')[0]);
      if (part) companyName = part.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    } catch {
      /* ignore bad URL */
    }
  }
  if (!roleTitle) {
    roleTitle = lines.find(
      (l) => l.length <= 80 && /(engineer|developer|intern|analyst|scientist|designer|manager|sde|architect|consultant)/i.test(l),
    );
  }
  return { roleTitle, companyName };
}
