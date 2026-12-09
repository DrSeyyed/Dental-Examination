import { redirect, error } from '@sveltejs/kit';
export const load = ({ locals }: any) => {
  if (!locals.user) redirect(303, '/login');
  if (locals.user.role !== 'admin') error(403, 'دسترسی مجاز نیست.');
  return {};
};
