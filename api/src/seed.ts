/** Idempotent demo data: demo@jobtracker.dev / demo1234 */
import { PrismaClient, Stage } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { extractSkills } from './common/skills';

const prisma = new PrismaClient();
const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);

const DEMO: {
  company: string;
  role: string;
  location: string;
  source: string;
  path: Stage[];
  startedDaysAgo: number;
  jd: string;
}[] = [
  { company: 'Razorpay', role: 'SDE Intern', location: 'Bengaluru', source: 'LinkedIn', path: ['APPLIED', 'OA', 'SCREEN', 'TECH'], startedDaysAgo: 30, jd: 'Backend intern. Node.js, TypeScript, PostgreSQL, Redis, Docker, REST APIs, data structures and algorithms.' },
  { company: 'Atlassian', role: 'Software Engineer Intern', location: 'Remote', source: 'Careers page', path: ['APPLIED', 'OA', 'REJECT'], startedDaysAgo: 40, jd: 'Java, Spring Boot, AWS, Kubernetes, Git, system design fundamentals.' },
  { company: 'Zomato', role: 'Frontend Developer Intern', location: 'Gurugram', source: 'Referral', path: ['APPLIED', 'SCREEN', 'TECH', 'HM', 'OFFER'], startedDaysAgo: 25, jd: 'React, Next.js, TypeScript, Tailwind, HTML, CSS, Jest testing.' },
  { company: 'Flipkart', role: 'SDE-1', location: 'Bengaluru', source: 'Campus', path: ['APPLIED', 'OA'], startedDaysAgo: 12, jd: 'Java, data structures, algorithms, SQL, distributed systems, Kafka.' },
  { company: 'Postman', role: 'Developer Relations Intern', location: 'Bengaluru', source: 'Wellfound', path: ['APPLIED'], startedDaysAgo: 6, jd: 'JavaScript, REST APIs, GraphQL, Node.js, technical writing.' },
  { company: 'Swiggy', role: 'Data Analyst Intern', location: 'Bengaluru', source: 'LinkedIn', path: ['APPLIED', 'WITHDRAWN'], startedDaysAgo: 20, jd: 'Python, SQL, machine learning basics, dashboards.' },
  { company: 'Freshworks', role: 'Full Stack Intern', location: 'Chennai', source: 'Naukri', path: ['SAVED'], startedDaysAgo: 2, jd: 'React, Node.js, Express.js, MongoDB, Docker, CI/CD with GitHub Actions.' },
  { company: 'CRED', role: 'Backend Engineer Intern', location: 'Bengaluru', source: 'Referral', path: ['APPLIED', 'SCREEN'], startedDaysAgo: 9, jd: 'Go, Kubernetes, gRPC, PostgreSQL, Redis, Linux.' },
];

async function main() {
  const email = 'demo@jobtracker.dev';
  const user = await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, name: 'Demo Student', password: await bcrypt.hash('demo1234', 10) },
  });
  if (await prisma.application.count({ where: { userId: user.id } })) {
    console.log('[seed] demo data already present');
    return;
  }

  for (const d of DEMO) {
    const company = await prisma.company.upsert({ where: { name: d.company }, update: {}, create: { name: d.company } });
    const step = Math.max(1, Math.floor(d.startedDaysAgo / (d.path.length + 1)));
    const history = d.path.map((to, i) => ({
      from: i === 0 ? null : d.path[i - 1],
      to,
      at: daysAgo(d.startedDaysAgo - i * step),
    }));
    const app = await prisma.application.create({
      data: {
        userId: user.id,
        companyId: company.id,
        roleTitle: d.role,
        location: d.location,
        source: d.source,
        stage: d.path[d.path.length - 1],
        jdText: d.jd,
        skills: extractSkills(d.jd),
        tags: d.source === 'Referral' ? ['referral'] : [],
        appliedAt: d.path[0] === 'APPLIED' ? daysAgo(d.startedDaysAgo) : null,
        createdAt: daysAgo(d.startedDaysAgo),
        history: { create: history },
      },
    });
    if (!['REJECT', 'WITHDRAWN', 'OFFER'].includes(app.stage)) {
      await prisma.task.create({
        data: { applicationId: app.id, title: app.stage === 'SAVED' ? 'Tailor resume & apply' : 'Follow up with recruiter', dueAt: new Date(Date.now() + (2 + Math.random() * 5) * DAY) },
      });
    }
    await prisma.note.create({ data: { applicationId: app.id, content: `Found via ${d.source}.` } });
  }
  const rp = await prisma.company.findUnique({ where: { name: 'Razorpay' } });
  await prisma.contact.create({
    data: { userId: user.id, companyId: rp?.id, name: 'Ananya Rao', title: 'Technical Recruiter', email: 'ananya.rao@example.com' },
  });
  console.log(`[seed] created ${DEMO.length} demo applications for ${email} / demo1234`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
