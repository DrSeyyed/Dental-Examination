import { redirect } from '@sveltejs/kit';
import { blankExamination } from '#lib/schemas/examination';
import { snapshot } from '#lib/server/examinations';
export const load = ({ locals }: any) => {
  if (!locals.user) redirect(303, '/login');
  return { exam: blankExamination(snapshot(locals.user)) };
};
