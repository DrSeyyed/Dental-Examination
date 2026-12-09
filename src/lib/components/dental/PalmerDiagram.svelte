<script lang="ts">
  import { palmerPoints } from '#lib/utils/dental-numbering';
  export let teeth: number[] = [];
</script>

<svg
  class="palmer-diagram"
  viewBox="0 0 300 90"
  role="img"
  aria-label={'Palmer diagram, FDI teeth: ' + teeth.join(', ')}
  direction="ltr"
>
  <line
    x1="12"
    y1="45"
    x2="288"
    y2="45"
    stroke="currentColor"
    stroke-width="1.2"
  /><line
    x1="150"
    y1="3"
    x2="150"
    y2="87"
    stroke="currentColor"
    stroke-width="1.2"
  />{#each palmerPoints(teeth) as point (point.tooth)}<text
      x={point.x}
      y={point.y + 5}
      text-anchor="middle"
      font-size="16"
      fill="currentColor"
    >
      {point.label}
    </text>{/each}
</svg>
