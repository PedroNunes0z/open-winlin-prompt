<script lang="ts" generics="T extends string">
  import { cn } from '$lib/utils';

  let {
    value = $bindable(),
    options,
    label,
    class: klass = '',
    onchange,
  }: {
    value?: T;
    options: { value: T; label: string }[];
    label?: string;
    class?: string;
    onchange?: (value: T) => void;
  } = $props();
</script>

<div class={cn('segmented', klass)} role="group" aria-label={label}>
  {#each options as option (option.value)}
    <button
      type="button"
      class="segmented__item"
      data-active={value === option.value}
      aria-pressed={value === option.value}
      onclick={() => {
        value = option.value;
        onchange?.(option.value);
      }}
    >
      {option.label}
    </button>
  {/each}
</div>

<style>
  .segmented {
    display: inline-flex;
    padding: 2px;
    gap: 2px;
    border-radius: 7px;
    background: var(--muted);
    border: 1px solid var(--border);
  }

  .segmented__item {
    height: 24px;
    padding: 0 9px;
    border-radius: 5px;
    font-size: 11.5px;
    color: var(--muted-foreground);
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .segmented__item:hover {
    color: var(--foreground);
  }

  .segmented__item[data-active='true'] {
    background: var(--surface);
    color: var(--foreground);
    box-shadow: 0 1px 2px rgb(20 24 20 / 0.12);
  }
</style>
