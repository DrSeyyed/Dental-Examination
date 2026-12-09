<script lang="ts">
  import { profileFields } from '#lib/client';
  export let value: Record<string, string>;
</script>

{#each profileFields as [key, label] (key)}<label class="field">
    {label}<input
      class="input input-bordered"
      required
      maxlength={key === 'email' ? 200 : 100}
      dir={key.startsWith('english') || key === 'email' ? 'ltr' : undefined}
      type={key === 'email' ? 'email' : 'text'}
      autocomplete={key === 'email' ? 'email' : 'off'}
      bind:value={value[key]}
    />
  </label>{/each}
