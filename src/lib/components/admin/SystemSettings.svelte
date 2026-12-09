<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '#lib/client';
  import {
    priceFields,
    type SystemSettings,
  } from '#lib/schemas/system-settings';
  let settings: SystemSettings | null = null,
    apiKey = '',
    configured = false,
    clearApiKey = false,
    saving = false,
    error = '',
    notice = '';
  function receive(result: any) {
    const { apiKeyConfigured, ...value } = result;
    settings = value;
    configured = apiKeyConfigured;
    apiKey = '';
    clearApiKey = false;
  }
  onMount(() => {
    api('admin/settings')
      .then(receive)
      .catch((e) => (error = e.message));
  });
  async function save(event: SubmitEvent) {
    event.preventDefault();
    saving = true;
    error = '';
    notice = '';
    try {
      receive(
        await api('admin/settings', 'PATCH', {
          ...settings,
          ...(apiKey.trim() ? { openaiApiKey: apiKey.trim() } : {}),
          clearApiKey,
        }),
      );
      notice = 'تنظیمات ذخیره شد و برای درخواست‌های جدید فعال است.';
    } catch (e: any) {
      error = e.message;
    } finally {
      saving = false;
    }
  }
  const limits = [
    ['maxAudioUploadMB', 'حداکثر حجم فایل صوتی (مگابایت)', 1, 250],
    ['maxRecordingDurationSeconds', 'حداکثر مدت ضبط (ثانیه)', 1, 7200],
    ['audioRetentionDays', 'نگهداری فایل صوتی (روز)', 1, 3650],
    ['aiRequestsPerDay', 'سقف درخواست روزانه هر کاربر', 1, 100000],
    ['sessionDays', 'اعتبار نشست‌های جدید (روز)', 1, 90],
  ] as const;
</script>

{#if error}<div class="alert alert-error" role="alert">{error}</div>{/if}
{#if notice}<div class="notice" role="status">{notice}</div>{/if}
{#if settings}<form onsubmit={save} class="system-settings">
    <fieldset disabled={saving}>
      <section class="panel">
        <div class="section-heading">
          <h2>تنظیمات هوش مصنوعی</h2>
          <span class="status-pill" class:finalised={configured}>
            {configured ? 'کلید API تنظیم شده' : 'کلید API تنظیم نشده'}
          </span>
        </div>
        <p class="muted">
          کلید در سرور به‌صورت رمزگذاری‌شده ذخیره می‌شود. مقدار ذخیره‌شده دوباره
          در مرورگر نمایش داده نمی‌شود.
        </p>
        <label class="field">
          کلید OpenAI API<input
            class="input input-bordered"
            name="openaiApiKey"
            type="password"
            dir="ltr"
            autocomplete="new-password"
            maxlength="512"
            placeholder={configured
              ? 'برای حفظ کلید فعلی خالی بگذارید'
              : 'کلید API را وارد کنید'}
            bind:value={apiKey}
            oninput={() => (clearApiKey = false)}
          />
        </label>
        {#if configured}<label class="review-confirm">
            <input
              type="checkbox"
              class="checkbox"
              bind:checked={clearApiKey}
              disabled={!!apiKey.trim()}
            />کلید ذخیره‌شده حذف شود
          </label>{/if}
        <div class="form-grid">
          <label class="field">
            مدل تبدیل صوت<input
              class="input input-bordered"
              dir="ltr"
              required
              maxlength="120"
              bind:value={settings.transcriptionModel}
            />
          </label><label class="field">
            مدل استخراج بالینی<input
              class="input input-bordered"
              dir="ltr"
              required
              maxlength="120"
              bind:value={settings.extractionModel}
            />
          </label>
        </div>
      </section>
      <section class="panel">
        <h2>ثبت‌نام و نشست‌ها</h2>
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
        </label>
      </section>
      <section class="panel">
        <h2>محدودیت‌ها و نگهداری داده</h2>
        <div class="form-grid">
          {#each limits as [key, label, min, max] (key)}<label class="field">
              {label}<input
                class="input input-bordered"
                type="number"
                required
                {min}
                {max}
                step="1"
                bind:value={settings[key]}
              />
            </label>{/each}
        </div>
        <p class="muted">
          سیاست نگهداری صوت در اجرای بعدی پاک‌سازی اعمال می‌شود. نشست‌های موجود
          تا زمان انقضای فعلی معتبر می‌مانند.
        </p>
        <label class="review-confirm">
          <input
            type="checkbox"
            class="checkbox"
            bind:checked={settings.realPatientAIEnabled}
          />ارسال داده بیمار واقعی با تأیید الزامات حریم خصوصی و رضایت توسط
          مؤسسه فعال شود
        </label>
        <p class="muted">
          تا پیش از این تأیید، فقط داده ساختگی برای پردازش پذیرفته می‌شود.
        </p>
      </section>
      <section class="panel">
        <h2>قیمت‌گذاری تخمینی (دلار آمریکا)</h2>
        <p class="muted">
          قیمت‌ها را مطابق قرارداد سرویس وارد کنید. مقدار خالی یعنی هزینه
          نامشخص؛ صفر یعنی نرخ صفر.
        </p>
        <div class="form-grid">
          {#each priceFields as [key, label] (key)}<label class="field">
              {label}<input
                class="input input-bordered"
                type="number"
                min="0"
                max="1000000"
                step="any"
                value={settings[key] ?? ''}
                onchange={(e) => {
                  if (settings)
                    settings[key] =
                      e.currentTarget.value === ''
                        ? null
                        : Number(e.currentTarget.value);
                }}
              />
            </label>{/each}
        </div>
      </section>
      <div class="sticky-actions">
        <span class="muted">
          تغییرات تنظیمات در رویدادهای ممیزی ثبت می‌شود.
        </span><button class="btn btn-primary" type="submit">
          {saving ? 'در حال ذخیره…' : 'ذخیره تنظیمات سامانه'}
        </button>
      </div>
    </fieldset>
  </form>{/if}

<style>
  .system-settings :global(.checkbox) {
    border: 1px solid #9cafb9;
    background-color: white;
  }
</style>
