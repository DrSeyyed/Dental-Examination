<script lang="ts">
  import { onMount } from 'svelte';
  let ready = false;
  onMount(() => {
    ready = true;
  });
  import { api } from '#lib/client';
  import { goto, invalidateAll } from '$app/navigation';
  let email = '',
    password = '',
    error = '',
    busy = false;
  async function submit(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = '';
    try {
      await api('auth/login', 'POST', { email, password });
      await invalidateAll();
      await goto('/dashboard');
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
</script>

<div class="auth-layout">
  <section class="auth-story">
    <a class="brand" href="/login">
      <span class="brand-mark">✦</span><span>
        دنتال‌نوت<small>DENTALNOTE</small>
      </span>
    </a>
    <div>
      <span class="eyebrow">از معاینه تا طرح درمان</span>
      <h1>تمرکز شما روی بیمار.<br />نظم پرونده با ما.</h1>
      <p>
        ثبت معاینه، یادداشت صوتی و طرح درمان در یک فضای کار یکپارچه برای
        دانشجویان دندان‌پزشکی.
      </p>
      <div class="auth-feature">۰۱ <span>معاینه کامل و قابل ویرایش</span></div>
      <div class="auth-feature">
        ۰۲ <span>نمودار پالمر با جهت‌گیری دقیق</span>
      </div>
      <div class="auth-feature">۰۳ <span>فرم انگلیسی آماده چاپ</span></div>
    </div>
    <small>Department of Oral and Maxillofacial Medicine</small>
  </section>
  <section class="auth-form">
    <div class="auth-card">
      <span class="eyebrow">خوش آمدید</span>
      <h2>ورود به فضای کار</h2>
      <p class="muted">برای ادامه، اطلاعات حساب دانشجویی خود را وارد کنید.</p>
      <form onsubmit={submit}>
        <fieldset disabled={!ready || busy}>
          <label class="field">
            ایمیل<input
              class="input input-bordered"
              type="email"
              required
              dir="ltr"
              autocomplete="username"
              bind:value={email}
              placeholder="student@university.ac.ir"
            />
          </label><label class="field">
            رمز عبور<input
              class="input input-bordered"
              type="password"
              required
              dir="ltr"
              autocomplete="current-password"
              bind:value={password}
            />
          </label>{#if error}<div class="alert alert-error" role="alert">
              {error}
            </div>{/if}<button class="btn btn-primary full" disabled={busy}>
            {busy ? 'در حال ورود…' : 'ورود به حساب'}
          </button>
        </fieldset>
      </form>
      <p class="auth-link">
        حساب دانشجویی ندارید؟ <a href="/register">ایجاد حساب جدید</a>
      </p>
    </div>
  </section>
</div>
