<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '#lib/client';
  let users: any[] = [],
    usage: any[] = [],
    errors: any[] = [],
    audit: any[] = [],
    settings: any = null,
    error = '',
    notice = '';
  async function refresh() {
    const [u, s, a] = await Promise.all([
      api('admin/users'),
      api('admin/settings'),
      api('admin/usage'),
    ]);
    users = u.users;
    settings = s;
    usage = a.usage;
    errors = a.errors;
    audit = a.audit;
  }
  onMount(() => {
    refresh().catch((e) => (error = e.message));
  });
  async function active(user: any) {
    try {
      await api('admin/users/' + user.id, 'PATCH', {
        isActive: !user.is_active,
      });
      await refresh();
    } catch (e: any) {
      error = e.message;
    }
  }
  async function save() {
    try {
      await api('admin/settings', 'PATCH', {
        registrationOpen: settings.registrationOpen,
        requiresActivation: settings.requiresActivation,
      });
      notice = 'تنظیمات ذخیره شد.';
    } catch (e: any) {
      error = e.message;
    }
  }
</script>

<div class="page-heading">
  <div>
    <span class="eyebrow">مدیریت</span>
    <h1>مدیریت سامانه</h1>
    <p class="muted">
      مدیریت حساب‌ها و پایش پردازش؛ مشاهده اطلاعات بالینی به مجوز مستقل دانشجو
      نیاز دارد.
    </p>
  </div>
</div>
{#if error}<div class="alert alert-error" role="alert">
    {error}
  </div>{/if}{#if notice}<div class="notice">
    {notice}
  </div>{/if}{#if settings}<section class="panel">
    <h2>تنظیمات ثبت‌نام</h2>
    <label class="review-confirm">
      <input
        class="checkbox"
        type="checkbox"
        bind:checked={settings.registrationOpen}
      />ثبت‌نام باز باشد
    </label><label class="review-confirm">
      <input
        class="checkbox"
        type="checkbox"
        bind:checked={settings.requiresActivation}
      />حساب‌های جدید به فعال‌سازی مدیر نیاز داشته باشند
    </label><button class="btn btn-primary" onclick={save}>ذخیره</button>
    <p class="muted">
      مدل‌ها، قیمت‌گذاری، سقف مصرف، نگهداری صوت و مجوز داده واقعی از متغیرهای
      محیطی سرور تنظیم می‌شوند.
    </p>
    <div dir="ltr" class="config-summary">
      Transcription: {settings.transcriptionModel}<br />Extraction: {settings.extractionModel}<br
      />Real patient AI: {settings.realPatientAIEnabled
        ? 'enabled'
        : 'disabled'}
    </div>
  </section>{/if}
<section class="panel">
  <h2>حساب‌های دانشجویی</h2>
  <div class="table-wrap">
    <table class="records-table">
      <thead>
        <tr>
          <th>نام</th><th>شماره دانشجویی</th><th>ایمیل</th><th>
            نقش / وضعیت
          </th><th>عملیات</th>
        </tr>
      </thead><tbody>
        {#each users as u (u.id)}<tr>
            <td>{u.first_name} {u.last_name}</td><td>{u.student_id}</td><td>
              {u.email}
            </td><td>{u.role} · {u.is_active ? 'فعال' : 'غیرفعال'}</td><td>
              {#if u.role === 'student'}<button
                  class="btn btn-sm"
                  onclick={() => active(u)}
                >
                  {u.is_active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
                </button>{/if}
            </td>
          </tr>{/each}
      </tbody>
    </table>
  </div>
</section>
<section class="panel">
  <h2>مصرف هوش مصنوعی</h2>
  <div class="table-wrap">
    <table class="records-table">
      <thead>
        <tr>
          <th>مدل / مرحله</th><th>وضعیت</th><th>درخواست</th><th>
            توکن ورودی / خروجی
          </th><th>ثانیه صوت</th><th>هزینه تخمینی USD</th>
        </tr>
      </thead><tbody>
        {#each usage as u (u.model + u.processing_type + u.status)}<tr>
            <td>{u.model}<small>{u.processing_type}</small></td><td>
              {u.status}
            </td><td>{u.requests}</td><td>
              {u.input_tokens ?? '—'} / {u.output_tokens ?? '—'}
            </td><td>{u.audio_duration ?? '—'}</td><td>
              {u.estimated_cost === null
                ? 'قیمت تنظیم نشده'
                : u.estimated_cost.toFixed(4)}
            </td>
          </tr>{/each}
      </tbody>
    </table>
  </div>
</section>
<section class="panel">
  <h2>خطاهای پردازش</h2>
  {#each errors as e (e.id)}<p dir="ltr">
      {e.created_at} · {e.model} · {e.error_code}
    </p>{/each}{#if !errors.length}<p class="muted">خطایی ثبت نشده است.</p>{/if}
</section>
<section class="panel">
  <h2>رویدادهای ممیزی اخیر</h2>
  <div class="audit-list" dir="ltr">
    {#each audit as a (a.id)}<p>
        {a.created_at} · {a.action} · {a.resource_type}
      </p>{/each}
  </div>
</section>
