<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '$lib/utils';

  let {
    open = $bindable(false),
    title,
    description,
    children,
    footer,
    class: klass = '',
    onclose,
  }: {
    open?: boolean;
    title: string;
    description?: string;
    children?: Snippet;
    footer?: Snippet;
    class?: string;
    onclose?: () => void;
  } = $props();

  let element = $state<HTMLDialogElement | null>(null);

  function dismiss() {
    open = false;
    onclose?.();
  }

  $effect(() => {
    const dialog = element;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });
</script>

<dialog
  bind:this={element}
  class={cn('dialog-surface', klass)}
  onclose={() => {
    open = false;
    onclose?.();
  }}
  onclick={(event) => {
    if (event.target === element) dismiss();
  }}
>
  <div class="dialog-card">
    <header class="dialog-head">
      <div>
        <h2 class="dialog-title">{title}</h2>
        {#if description}<p class="dialog-desc">{description}</p>{/if}
      </div>
      <button
        type="button"
        class="tool-btn h-7 w-7 justify-center p-0"
        aria-label="Fechar"
        onclick={dismiss}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
        </svg>
      </button>
    </header>
    <div class="dialog-body">
      {@render children?.()}
    </div>
    {#if footer}
      <footer class="dialog-foot">
        {@render footer()}
      </footer>
    {/if}
  </div>
</dialog>

<style>
  .dialog-surface {
    margin: auto;
    padding: 0;
    border: 0;
    background: transparent;
    max-width: min(560px, calc(100vw - 48px));
    width: 100%;
    color: var(--foreground);
  }

  .dialog-surface::backdrop {
    background: rgb(12 16 13 / 0.42);
  }

  .dialog-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    box-shadow: var(--shadow-panel);
    overflow: hidden;
    animation: dialog-in 160ms cubic-bezier(0.2, 0.8, 0.3, 1);
  }

  .dialog-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    padding: 16px 16px 10px 20px;
  }

  .dialog-title {
    font-family: var(--font-serif);
    font-size: 20px;
    font-weight: 500;
    line-height: 1.2;
    margin: 0;
    letter-spacing: -0.01em;
  }

  .dialog-desc {
    margin: 4px 0 0;
    font-size: 12.5px;
    color: var(--muted-foreground);
    max-width: 44ch;
    line-height: 1.5;
  }

  .dialog-body {
    padding: 6px 20px 18px;
  }

  :global(.dialog-foot) {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    padding: 12px 20px;
    border-top: 1px solid var(--border);
    background: var(--surface-2);
  }

  @keyframes dialog-in {
    from {
      opacity: 0;
      transform: translateY(6px) scale(0.99);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .dialog-card {
      animation: none;
    }
  }
</style>
