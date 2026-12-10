<script lang="ts">
  import '../app.css';
  import { api } from '#lib/client';
  import { goto, invalidateAll } from '$app/navigation';
  export let data;
  let navOpen = false;
  $: englishForm = data.englishForm;
  async function logout() {
    await api('auth/logout', 'POST', {});
    await invalidateAll();
    await goto('/login');
  }
</script>

<svelte:head>
  <title>DentalNote | Examination and Treatment Planning</title><meta
    name="description"
    content="Comprehensive dental examination and treatment planning"
  />
</svelte:head>
{#if data.user}
  <div class="app-shell">
    <aside class:open={navOpen} class="sidebar no-print" dir="ltr" lang="en">
      <a href="/dashboard" class="brand">
        <span class="brand-mark">✦</span><span>
          DentalNote<small>CLINICAL WORKSPACE</small>
        </span>
      </a>
      <div class="nav-caption">Clinical Workspace</div>
      <nav>
        <a href="/dashboard" onclick={() => (navOpen = false)}>
          <span>▦</span> Dashboard and Records
        </a><a href="/examinations/new" onclick={() => (navOpen = false)}>
          <span>＋</span> New Examination
        </a><a href="/profile" onclick={() => (navOpen = false)}>
          <span>◉</span> Profile and Access
        </a>{#if data.user.role === 'admin'}<a
            href="/admin"
            onclick={() => (navOpen = false)}
          >
            <span>⚙</span> Administration
          </a>{/if}
      </nav>
      <div class="sidebar-bottom">
        <div class="privacy-note">
          Clinical data with controlled access<small>
            Record accurately. Review carefully.
          </small>
        </div>
        <div class="account">
          <span class="avatar">{data.user.english_first_name.slice(0, 1)}</span>
          <div>
            {data.user.english_first_name}
            {data.user.english_last_name}<small>
              Student · Semester {data.user.semester}
            </small>
          </div>
        </div>
        <button class="logout" onclick={logout}>Log out</button>
      </div>
    </aside>
    <div class="workspace">
      <header class="topbar no-print" dir="ltr" lang="en">
        <button
          class="btn btn-ghost mobile-menu"
          onclick={() => (navOpen = !navOpen)}
          aria-label="Menu"
        >
          ☰
        </button><span>Comprehensive Dental Examination</span>
        <div class="topbar-meta">
          <span class="online-dot"></span> Private Workspace
          <span class="divider-dot">·</span>
          {new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' }).format(
            new Date(),
          )}
        </div>
      </header>
      <main
        class:english-form={englishForm}
        dir={englishForm ? 'ltr' : 'rtl'}
        lang={englishForm ? 'en' : 'fa'}
      >
        <slot />
      </main>
    </div>
  </div>
{:else}<slot />{/if}
