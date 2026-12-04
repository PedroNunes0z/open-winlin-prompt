<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    open = $bindable(false),
    title,
    children,
  }: { open?: boolean; title: string; children?: Snippet } = $props();
</script>

{#if open}
  <div class="sheet-layer">
    <button
      type="button"
      class="sheet-scrim"
      aria-label="Fechar painel"
      onclick={() => (open = false)}
    ></button>
    <div class="sheet" role="dialog" aria-modal="true" aria-label={title} tabindex="-1">
      <header class="sheet-head">
        <h2>{title}</h2>
        <button type="button" class="tool-btn h-7 w-7 justify-center p-0" aria-label="Fechar" onclick={() => (open = false)}>
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
          </svg>
        </button>
      </header>
      <div class="sheet-body">
        {@render children?.()}
      </div>
    </div>
  </div>
{/if}

<style>
  .sheet-layer {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: flex;
    justify-content: flex-end;
  }

  .sheet-scrim {
    position: absolute;
    inset: 0;
    background: rgb(12 16 13 / 0.36);
    border: 0;
    animation: fade-in 160ms ease-out;
  }

  .sheet {
    position: relative;
    width: min(420px, 100vw);
    height: 100%;
    background: var(--surface);
    border-left: 1px solid var(--border);
    box-shadow: var(--shadow-panel);
    display: flex;
    flex-direction: column;
    animation: sheet-in 200ms cubic-bezier(0.2, 0.8, 0.3, 1);
  }

  .sheet-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 12px 14px 20px;
    border-bottom: 1px solid var(--border);
  }

  .sheet-head h2 {
    font-family: var(--font-serif);
    font-size: 19px;
    font-weight: 500;
    margin: 0;
  }

  .sheet-body {
    flex: 1;
    overflow-y: auto;
    padding: 18px 20px 28px;
  }

  @keyframes fade-in {
    from {
      opacity: 0;
    }
  }

  @keyframes sheet-in {
    from {
      transform: translateX(24px);
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .sheet,
    .sheet-scrim {
      animation: none;
    }
  }
</style>
