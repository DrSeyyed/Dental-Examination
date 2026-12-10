export const load = ({ locals, url }: any) => ({
  user: locals.user,
  englishForm:
    url.pathname.startsWith('/examinations') || url.pathname === '/sample',
});
