<script lang="ts">
  import { onMount } from 'svelte';
  import ProfileFields from '#lib/components/ProfileFields.svelte';
  import { api } from '#lib/client';
  import { invalidateAll } from '$app/navigation';
  export let data;
  let value: Record<string, string> = {
      firstName: data.user.first_name,
      lastName: data.user.last_name,
      englishFirstName: data.user.english_first_name,
      englishLastName: data.user.english_last_name,
      studentId: data.user.student_id,
      semester: data.user.semester,
      university: data.user.university,
      email: data.user.email,
      mobileNumber: data.user.mobile_number,
    },
    currentPassword = '',
    newPassword = '',
    error = '',
    notice = '',
    admins: any[] = [],
    grants: any[] = [],
    adminId = '',
    reason = '',
    days = 7;
  async function refresh() {
    const r = await api('access-grants');
    admins = r.admins;
    grants = r.grants;
  }
  onMount(() => {
    refresh().catch((e) => (error = e.message));
  });
  async function save(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    try {
      await api('profile', 'PATCH', value);
      notice =
        'پروفایل ذخیره شد. فرم‌های قبلی اطلاعات دانشجوی زمان ایجاد را حفظ می‌کنند.';
      await invalidateAll();
    } catch (e: any) {
      error = e.message;
    }
  }
  async function password(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    try {
      await api('profile/password', 'POST', { currentPassword, newPassword });
      currentPassword = '';
      newPassword = '';
      notice = 'رمز تغییر کرد و نشست‌های قبلی بسته شدند.';
    } catch (e: any) {
      error = e.message;
    }
  }
  async function grant(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    try {
      await api('access-grants', 'POST', { adminId, reason, days });
      reason = '';
      await refresh();
      notice = 'مجوز مشاهده ثبت شد.';
    } catch (e: any) {
      error = e.message;
    }
  }
  async function revoke(id: string) {
    try {
      await api('access-grants/' + id, 'DELETE', {});
      await refresh();
    } catch (e: any) {
      error = e.message;
    }
  }
</script>

<div class="page-heading">
  <div>
    <span class="eyebrow">حساب من</span>
    <h1>پروفایل و دسترسی‌ها</h1>
    <p class="muted">اطلاعات دانشجویی، امنیت حساب و مجوز مشاهده پرونده‌ها.</p>
  </div>
</div>
{#if error}<div class="alert alert-error" role="alert">
    {error}
  </div>{/if}{#if notice}<div class="notice">{notice}</div>{/if}
<section class="panel">
  <h2>اطلاعات دانشجو</h2>
  <form onsubmit={save}>
    <div class="form-grid"><ProfileFields bind:value /></div>
    <button class="btn btn-primary">ذخیره پروفایل</button>
  </form>
</section>
<section class="panel">
  <h2>تغییر رمز عبور</h2>
  <form onsubmit={password}>
    <div class="form-grid">
      <label class="field">
        رمز فعلی<input
          class="input input-bordered"
          type="password"
          required
          autocomplete="current-password"
          bind:value={currentPassword}
        />
      </label><label class="field">
        رمز جدید (حداقل ۱۲ نویسه)<input
          class="input input-bordered"
          type="password"
          required
          minlength="12"
          maxlength="72"
          autocomplete="new-password"
          bind:value={newPassword}
        />
      </label>
    </div>
    <button class="btn btn-outline">تغییر رمز</button>
  </form>
</section>
<section class="panel">
  <h2>مجوز مشاهده بالینی برای مدیر</h2>
  <p class="muted">
    مدیر فقط با مجوز صریح شما به پرونده‌های حساب شما دسترسی خواندن دارد. هر
    مشاهده ثبت می‌شود. مجوز را هر زمان می‌توانید لغو کنید.
  </p>
  <form onsubmit={grant}>
    <div class="form-grid">
      <label class="field">
        مدیر<select
          class="select select-bordered"
          required
          bind:value={adminId}
        >
          <option value="">انتخاب مدیر</option>{#each admins as a (a.id)}<option
              value={a.id}
            >
              {a.english_first_name}
              {a.english_last_name} · {a.email}
            </option>{/each}
        </select>
      </label><label class="field">
        اعتبار مجوز (روز)<input
          class="input input-bordered"
          type="number"
          required
          min="1"
          max="30"
          bind:value={days}
        />
      </label><label class="field wide">
        دلیل دسترسی<input
          class="input input-bordered"
          required
          minlength="5"
          maxlength="500"
          bind:value={reason}
        />
      </label>
    </div>
    <button class="btn btn-outline">اعطای مجوز مشاهده پرونده‌ها</button>
  </form>
  {#each grants as g (g.id)}<div class="grant-row">
      <span>
        {g.email} · تا {new Date(g.expires_at).toLocaleDateString('fa-IR')}
      </span><button
        class="btn btn-sm btn-ghost danger"
        onclick={() => revoke(g.id)}
      >
        لغو مجوز
      </button>
    </div>{/each}
</section>
