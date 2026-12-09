import { redirect } from '@sveltejs/kit';
import { listExams } from '#lib/server/examinations';
import { db } from '#lib/server/db';
export const load = ({ locals, url }: any) => {
  if (!locals.user) redirect(303, '/login');
  const user = locals.user;
  const q = (url.searchParams.get('q') || '').slice(0, 200);
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
  const counts = db
    .prepare(
      'SELECT status,count(*) n FROM examinations WHERE student_id=? GROUP BY status',
    )
    .all(user.id) as { status: string; n: number }[];
  return {
    q,
    ...listExams(user, q, page),
    counts: Object.fromEntries(counts.map((c) => [c.status, c.n])),
    patients: (
      db
        .prepare('SELECT count(*) n FROM patients WHERE owner_user_id=?')
        .get(user.id) as { n: number }
    ).n,
  };
};
