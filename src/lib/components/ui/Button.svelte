<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import { cn } from '$lib/utils';

  type Variant = 'primary' | 'outline' | 'ghost' | 'soft' | 'danger';
  type Size = 'sm' | 'md' | 'icon';

  let {
    variant = 'outline',
    size = 'md',
    class: klass = '',
    children,
    ...rest
  }: HTMLButtonAttributes & {
    variant?: Variant;
    size?: Size;
    class?: string;
    children?: Snippet;
  } = $props();

  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-40';

  const variants: Record<Variant, string> = {
    primary: 'bg-accent text-accent-foreground hover:bg-accent/90',
    outline: 'border border-border bg-surface text-foreground hover:bg-muted',
    ghost: 'text-muted-foreground hover:bg-muted hover:text-foreground',
    soft: 'bg-accent-soft text-accent hover:bg-accent-soft/75',
    danger: 'text-danger hover:bg-danger-soft',
  };

  const sizes: Record<Size, string> = {
    sm: 'h-7 px-2.5 text-[12px]',
    md: 'h-8 px-3 text-[12.5px]',
    icon: 'h-7 w-7 p-0',
  };
</script>

<button class={cn(base, variants[variant], sizes[size], klass)} {...rest}>
  {@render children?.()}
</button>
