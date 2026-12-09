<script lang="ts">
  import { quadrantRows, toPalmer } from '#lib/utils/dental-numbering';
  export let teeth: number[] = [];
  let dentition = 'permanent';
  function toggle(n: number) {
    teeth = teeth.includes(n) ? teeth.filter((t) => t !== n) : [...teeth, n];
  }
</script>

<div class="dental-chart" dir="ltr">
  <div class="chart-toolbar">
    <span>Patient right ← · → Patient left</span><select
      aria-label="Dentition"
      class="select select-sm"
      bind:value={dentition}
    >
      <option value="permanent">Permanent</option><option value="primary">
        Primary
      </option><option value="mixed">Mixed</option>
    </select><button
      type="button"
      class="btn btn-sm btn-ghost"
      onclick={() => (teeth = [])}
    >
      Clear
    </button>
  </div>
  {#each dentition === 'mixed' ? [false, true] : [dentition === 'primary'] as primary (primary)}<div
      class="tooth-grid"
    >
      {#each quadrantRows(primary) as row, i (i)}<div
          class="tooth-quadrant"
          class:upper={i < 2}
          class:left={i % 2 === 0}
        >
          {#each row as n (n)}<button
              type="button"
              class="tooth"
              class:selected={teeth.includes(n)}
              aria-label={'FDI ' + n}
              aria-pressed={teeth.includes(n)}
              title={'FDI ' + n}
              onclick={() => toggle(n)}
            >
              {toPalmer(n).label}<small>{n}</small>
            </button>{/each}
        </div>{/each}
    </div>{/each}
</div>
