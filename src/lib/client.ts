export async function api(path: string, method = 'GET', data?: unknown) {
  const response = await fetch('/api/' + path, {
    method,
    headers:
      data instanceof FormData ? {} : { 'Content-Type': 'application/json' },
    body:
      data === undefined
        ? undefined
        : data instanceof FormData
          ? data
          : JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(
      result.error?.message || 'The request could not be completed.',
    );
  return result;
}
export const statusLabels: Record<string, string> = {
  draft: 'Draft',
  processing: 'Processing',
  pending_review: 'Pending review',
  finalised: 'Finalised',
};
export const profileFields = [
  ['firstName', 'نام'],
  ['lastName', 'نام خانوادگی'],
  ['englishFirstName', 'نام انگلیسی'],
  ['englishLastName', 'نام خانوادگی انگلیسی'],
  ['studentId', 'شماره دانشجویی'],
  ['semester', 'نیم‌سال'],
  ['university', 'دانشگاه'],
  ['email', 'ایمیل'],
  ['mobileNumber', 'شماره همراه'],
] as const;
