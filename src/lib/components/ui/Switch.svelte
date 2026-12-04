<script lang="ts">
  import { cn } from '$lib/utils';

  let {
    checked = $bindable(false),
    label,
    disabled = false,
    onchange,
  }: {
    checked?: boolean;
    label: string;
    disabled?: boolean;
    onchange?: (checked: boolean) => void;
  } = $props();
</script>

<button
  type="button"
  role="switch"
  aria-checked={checked}
  aria-label={label}
  {disabled}
  class={cn(
    'relative h-[22px] w-[38px] shrink-0 rounded-full border transition-colors',
    checked ? 'border-accent bg-accent' : 'border-border-strong bg-muted',
  )}
  onclick={() => {
    checked = !checked;
    onchange?.(checked);
  }}
>
  <span
    class={cn(
      'absolute top-[2px] h-4 w-4 rounded-full transition-all',
      checked ? 'left-[19px] bg-accent-foreground' : 'left-[2px] bg-surface',
    )}
  ></span>
</button>
