import { redirect } from '@sveltejs/kit';
export const load = ({ locals }: any) => {
  redirect(303, locals.user ? '/dashboard' : '/login');
};
