import { redirect, error } from '@sveltejs/kit';
import { getExam, readExam } from '#lib/server/examinations';
import { ApiError } from '#lib/server/security';
import { audit } from '#lib/server/db';
export const load = ({ locals, params }: any) => {
  if (!locals.user) redirect(303, '/login');
  try {
    const exam = readExam(getExam(locals.user, params.id));
    audit(locals.user.id, 'print_preview', 'examination', params.id);
    return { exam };
  } catch (e) {
    if (e instanceof ApiError) error(e.status, e.message);
    throw e;
  }
};
