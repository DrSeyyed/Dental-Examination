<script lang="ts">
  import { onMount } from 'svelte';
  let ready = false;
  onMount(() => {
    ready = true;
  });
  import ProfileFields from '#lib/components/ProfileFields.svelte';
  import { api, profileFields } from '#lib/client';
  import { goto, invalidateAll } from '$app/navigation';
  let value: Record<string, string> = Object.fromEntries(
      profileFields.map(([key]) => [key, '']),
    ),
    password = '',
    error = '',
    notice = '',
    busy = false;
  async function submit(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = '';
    try {
      const result = await api('auth/register', 'POST', { ...value, password });
      if (result.activationRequired)
        notice = 'حساب ساخته شد. پس از تأیید مدیر می‌توانید وارد شوید.';
      else {
        await invalidateAll();
        await goto('/dashboard');
      }
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
</script>

<div class="register-page">
  <a class="brand" href="/login"><span class="brand-mark">✦</span> دنتال‌نوت</a>
  <section class="panel registration">
    <span class="eyebrow">شروع یک پرونده منظم</span>
    <h1>حساب دانشجویی جدید</h1>
    <p class="muted">
      نام انگلیسی، شماره دانشجویی و نیم‌سال در فرم معاینه درج می‌شوند.
    </p>
    <form onsubmit={submit}>
      <fieldset disabled={!ready || busy}>
        <div class="form-grid">
          <ProfileFields bind:value /><label class="field">
            رمز عبور (حداقل ۱۲ نویسه)<input
              class="input input-bordered"
              type="password"
              required
              minlength="12"
              maxlength="72"
              autocomplete="new-password"
              bind:value={password}
            />
          </label>
        </div>
        {#if error}<div class="alert alert-error" role="alert">
            {error}
          </div>{/if}{#if notice}<div class="alert alert-success">
            {notice}
          </div>{/if}<button
          class="btn btn-primary"
          disabled={busy || !!notice}
        >
          {busy ? 'در حال ثبت‌نام…' : 'ایجاد حساب'}
        </button> <a class="btn btn-ghost" href="/login">بازگشت به ورود</a>
      </fieldset>
    </form>
  </section>
</div>
