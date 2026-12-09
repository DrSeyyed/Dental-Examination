import { redirect } from '@sveltejs/kit';
export const load = ({ locals }: any) => {
  if (!locals.user) redirect(303, '/login');
  return {};
};
