import { json } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { getUser } from '#lib/server/auth';
import { ApiError } from '#lib/server/security';
import { config } from '#lib/server/config';
export const handle: Handle = async ({ event, resolve }) => {
  event.locals.user = getUser(event.cookies.get('session'));
  if (
    event.url.pathname.startsWith('/api/') &&
    !['GET', 'HEAD', 'OPTIONS'].includes(event.request.method)
  ) {
    const origin = event.request.headers.get('origin');
    if (origin !== event.url.origin)
      return json(
        { error: { code: 'CSRF', message: 'Invalid request origin.' } },
        { status: 403 },
      );
  }
  let response: Response;
  try {
    response = await resolve(event);
  } catch (e) {
    if (e instanceof ApiError)
      response = json(
        { error: { code: e.code, message: e.message } },
        { status: e.status },
      );
    else throw e;
  }
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'same-origin');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set(
    'Permissions-Policy',
    'camera=(), geolocation=(), microphone=(self), screen-wake-lock=(self)',
  );
  response.headers.set('Cache-Control', 'no-store');
  if (config.production)
    response.headers.set(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains',
    );
  return response;
};
export const handleError = () => ({
  message: 'An internal error occurred. Try again.',
});
