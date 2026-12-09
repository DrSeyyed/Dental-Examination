<script lang="ts">
  import { statusLabels } from '#lib/client';
  export let data;
</script>

<div class="page-heading">
  <div>
    <div class="eyebrow">فضای کار بالینی</div>
    <h1>داشبورد معاینات</h1>
    <p class="muted">پرونده‌های شما، از اولین یادداشت تا آخرین بررسی.</p>
  </div>
  <a class="btn btn-primary" href="/examinations/new">
    <span>＋</span> معاینه جدید
  </a>
</div>
<section class="welcome-banner">
  <div>
    <span class="eyebrow">سلام، {data.user.first_name}</span>
    <h2>برای یک معاینه دقیق آماده‌اید؟</h2>
    <p>اطلاعات را ثبت کنید، طرح درمان را بررسی کنید و فرم نهایی را چاپ کنید.</p>
    <a href="/examinations/new" class="btn btn-light">شروع معاینه</a>
  </div>
  <div class="banner-visual" aria-hidden="true">
    <svg viewBox="0 0 160 160">
      <path
        d="M43 24C18 24 14 51 26 75c8 17 7 61 23 61 12 0 11-43 30-43s18 43 30 43c16 0 15-44 23-61 12-24 8-51-17-51-18 0-22 9-36 9S61 24 43 24Z"
        fill="none"
        stroke="currentColor"
        stroke-width="3"
      /><path d="M80 49v25m-12-12h24" stroke="currentColor" stroke-width="3" />
    </svg><span class="visual-label">CARE, CLEARLY DOCUMENTED</span>
  </div>
</section>
<div class="stats-grid">
  <div class="stat-card">
    <div>
      <span>بیماران</span><strong>
        {data.patients.toLocaleString('fa-IR')}
      </strong>
    </div>
    <span class="stat-icon">◉</span><small>بیماران ثبت‌شده در حساب شما</small>
  </div>
  <div class="stat-card">
    <div>
      <span>کل معاینات</span><strong>
        {Object.values(data.counts)
          .reduce((a: any, b: any) => a + b, 0)
          .toLocaleString('fa-IR')}
      </strong>
    </div>
    <span class="stat-icon">▤</span><small>
      {data.counts.draft || 0} پیش‌نویس · {data.counts.pending_review || 0} نیاز به
      بررسی
    </small>
  </div>
  <div class="stat-card">
    <div>
      <span>معاینات نهایی</span><strong>
        {(data.counts.finalised || 0).toLocaleString('fa-IR')}
      </strong>
    </div>
    <span class="stat-icon">✓</span><small>بررسی و تأیید شده توسط شما</small>
  </div>
</div>
<section class="panel records-panel">
  <div class="section-heading">
    <div>
      <h2>پرونده‌های معاینه</h2>
      <p class="muted">{data.total} معاینه در این فهرست</p>
    </div>
    <form action="/dashboard" class="search-form">
      <input
        class="input input-bordered"
        name="q"
        value={data.q}
        aria-label="جستجوی بیمار"
        placeholder="نام، شماره پرونده، کد ملی یا تاریخ…"
      /><button class="btn btn-ghost">جستجو</button>
    </form>
  </div>
  {#if data.rows.length}<div class="table-wrap">
      <table class="records-table">
        <thead>
          <tr>
            <th>بیمار</th><th>شماره پرونده</th><th>تاریخ معاینه</th><th>
              وضعیت
            </th><th>عملیات</th>
          </tr>
        </thead><tbody>
          {#each data.rows as row (row.id)}<tr>
              <td>
                <div class="patient-name">
                  <span class="patient-avatar">
                    {row.first_name?.slice(0, 1) || '؟'}
                  </span>
                  <div>
                    {row.first_name || 'نام ثبت نشده'}
                    {row.last_name}<small>معاینه جامع</small>
                  </div>
                </div>
              </td><td dir="ltr">{row.patient_file_number}</td><td>
                {new Intl.DateTimeFormat('fa-IR').format(
                  new Date(row.examination_date + 'T12:00:00'),
                )}
              </td><td>
                <span class="status-pill {row.status}">
                  {statusLabels[row.status]}
                </span>
              </td><td>
                <a class="text-link" href={'/examinations/' + row.id}>
                  {row.status === 'finalised' ? 'مشاهده' : 'ادامه معاینه'}
                </a><a
                  class="text-link secondary-link"
                  href={'/examinations/' + row.id + '/print'}
                >
                  چاپ / PDF
                </a>
              </td>
            </tr>{/each}
        </tbody>
      </table>
    </div>{:else}<div class="empty-state">
      <span>▤</span>
      <h3>{data.q ? 'پرونده‌ای پیدا نشد' : 'اولین معاینه را ثبت کنید'}</h3>
      <p>هر پرونده از یک معاینه دقیق شروع می‌شود.</p>
      <a href="/examinations/new" class="btn btn-outline">ایجاد معاینه</a>
    </div>{/if}
  <div class="pagination">
    <span>صفحه {data.page} از {Math.max(1, Math.ceil(data.total / 15))}</span>
    <div>
      {#if data.page > 1}<a
          class="btn btn-sm"
          href={'?q=' + encodeURIComponent(data.q) + '&page=' + (data.page - 1)}
        >
          قبلی
        </a>{/if}{#if data.page * 15 < data.total}<a
          class="btn btn-sm"
          href={'?q=' + encodeURIComponent(data.q) + '&page=' + (data.page + 1)}
        >
          بعدی
        </a>{/if}
    </div>
  </div>
</section>
