const { PrismaClient } = require(require.resolve('@prisma/client', { paths: [process.cwd()] }));
const p = new PrismaClient();
(async () => {
  const w = { deleted_at: null };
  const projects = await p.project.findMany({ where: w, select: { id: true, name: true, edition: true, reported_progress: true, verified_progress: true } });
  const committees = await p.committee.findMany({ where: w, orderBy: { sort_order: 'asc' }, select: { id: true, project_id: true, name: true, owner_name: true } });
  const tasks = await p.task.findMany({ where: w, orderBy: { code: 'asc' }, select: { committee_id: true, code: true, title: true, status: true, due_date: true, reported_progress: true, verified_progress: true, owner: { select: { name: true } },
    subtasks: { where: w, orderBy: { created_at: 'asc' }, select: { title: true, status: true, reported_progress: true, verified_progress: true, owner: { select: { name: true } } } } } });
  const out = {
    at: new Date().toISOString(),
    pj: projects.map(x => [x.id, x.name, x.edition]),
    cm: committees.map(x => [x.id, x.project_id, x.name, x.owner_name]),
    tk: tasks.map(t => [t.committee_id, t.code, t.title, t.status, t.due_date.toISOString().slice(0, 10), t.reported_progress, t.verified_progress, t.owner ? t.owner.name : '',
      t.subtasks.map(s => [s.title, s.owner ? s.owner.name : '', s.status, s.reported_progress, s.verified_progress])]),
  };
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e.message); process.exit(1); }).finally(() => p.$disconnect());
