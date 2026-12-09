import { redirect, error } from '@sveltejs/kit';
import { getExam, readExam } from '#lib/server/examinations';
import { ApiError } from '#lib/server/security';
export const load = ({ locals, params }: any) => {
  if (!locals.user) redirect(303, '/login');
  try {
    const row = getExam(locals.user, params.id);
    return { exam: readExam(row), readOnly: row.student_id !== locals.user.id };
  } catch (e) {
    if (e instanceof ApiError) error(e.status, e.message);
    throw e;
  }
};
