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
    throw new Error(result.error?.message || 'درخواست انجام نشد.');
  return result;
}
export const statusLabels: Record<string, string> = {
  draft: 'پیش‌نویس',
  processing: 'در حال پردازش',
  pending_review: 'نیاز به بررسی',
  finalised: 'نهایی‌شده',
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
