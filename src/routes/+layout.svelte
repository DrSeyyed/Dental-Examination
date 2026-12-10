<script lang="ts">
  import '../app.css';
  import { api } from '#lib/client';
  import { goto, invalidateAll } from '$app/navigation';
  export let data;
  let navOpen = false;
  async function logout() {
    await api('auth/logout', 'POST', {});
    await invalidateAll();
    await goto('/login');
  }
</script>

<svelte:head>
  <title>دنتال‌نوت | معاینه و طرح درمان</title><meta
    name="description"
    content="سامانه دانشجویی معاینه جامع دندان‌پزشکی و طرح درمان"
  />
</svelte:head>
{#if data.user}
  <div class="app-shell">
    <aside class:open={navOpen} class="sidebar no-print">
      <a href="/dashboard" class="brand">
        <span class="brand-mark">✦</span><span>
          دنتال‌نوت<small>DENTALNOTE</small>
        </span>
      </a>
      <div class="nav-caption">فضای کار بالینی</div>
      <nav>
        <a href="/dashboard" onclick={() => (navOpen = false)}>
          <span>▦</span> داشبورد و پرونده‌ها
        </a><a href="/examinations/new" onclick={() => (navOpen = false)}>
          <span>＋</span> معاینه جدید
        </a><a href="/profile" onclick={() => (navOpen = false)}>
          <span>◉</span> پروفایل و دسترسی‌ها
        </a>{#if data.user.role === 'admin'}<a
            href="/admin"
            onclick={() => (navOpen = false)}
          >
            <span>⚙</span> مدیریت سامانه
          </a>{/if}
      </nav>
      <div class="sidebar-bottom">
        <div class="privacy-note">
          اطلاعات بالینی، با دسترسی کنترل‌شده<small>
            ثبت دقیق. بررسی آگاهانه.
          </small>
        </div>
        <div class="account">
          <span class="avatar">{data.user.first_name.slice(0, 1)}</span>
          <div>
            {data.user.first_name}
            {data.user.last_name}<small>
              دانشجو · نیم‌سال {data.user.semester}
            </small>
          </div>
        </div>
        <button class="logout" onclick={logout}>خروج از حساب</button>
      </div>
    </aside>
    <div class="workspace">
      <header class="topbar no-print">
        <button
          class="btn btn-ghost mobile-menu"
          onclick={() => (navOpen = !navOpen)}
          aria-label="فهرست"
        >
          ☰
        </button><span>سامانه معاینه جامع دندان‌پزشکی</span>
        <div class="topbar-meta">
          <span class="online-dot"></span> فضای کار خصوصی
          <span class="divider-dot">·</span>
          {new Intl.DateTimeFormat('fa-IR', { dateStyle: 'long' }).format(
            new Date(),
          )}
        </div>
      </header>
      <main><slot /></main>
    </div>
  </div>
{:else}<slot />{/if}
