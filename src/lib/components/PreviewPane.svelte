<script lang="ts">
  import { Eye } from '@lucide/svelte';
  import { renderMarkdown } from '$lib/markdown';
  import { store } from '$lib/workspace.svelte';

  let copied = $state(false);
  let timer: ReturnType<typeof setTimeout> | null = null;

  const refs = $derived([
    ...store.project.prompts.map((prompt) => prompt.name),
    ...store.project.attachments.map((attachment) => attachment.name),
    ...store.project.files,
  ]);

  const html = $derived(renderMarkdown(store.prompt?.content ?? '', refs));

  const handleClick = (event: Event) => void onClick(event as MouseEvent);

  function copyCodes(node: HTMLElement) {
    node.addEventListener('click', handleClick);
    return {
      destroy() {
        node.removeEventListener('click', handleClick);
      },
    };
  }

  async function onClick(event: MouseEvent) {
    const trigger = (event.target as HTMLElement).closest('[data-copy-code]');
    if (!trigger) return;
    const code = trigger.closest('.code-block')?.querySelector('code')?.textContent ?? '';
    try {
      await navigator.clipboard.writeText(code);
      copied = true;
      trigger.textContent = 'Copiado';
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        copied = false;
        trigger.textContent = 'Copiar';
      }, 1600);
    } catch {
      store.notify('O navegador não liberou a área de transferência.', 'error');
    }
  }
</script>

<section class="pane">
  <header class="pane-head">
    <span class="pane-title">
      <Eye size={13} strokeWidth={1.7} />
      Prova
    </span>
    {#if copied}<span class="pane-meta">código copiado</span>{/if}
  </header>

  {#if store.prompt}
    <div class="scroll" use:copyCodes>
      <div class="doc">
        {@html html}
      </div>
    </div>
  {:else}
    <div class="empty">
      <p>A prova aparece aqui assim que houver um prompt aberto.</p>
    </div>
  {/if}
</section>

<style>
  .pane {
    display: flex;
    flex-direction: column;
    flex: 1;
    height: 100%;
    min-width: 0;
    min-height: 0;
    background: var(--surface);
  }

  .pane-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    height: 32px;
    padding: 0 12px;
    border-bottom: 1px solid var(--border);
    background: var(--surface-2);
    flex: none;
  }

  .pane-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 11.5px;
    font-weight: 500;
  }

  .pane-meta {
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--muted-foreground);
  }

  .scroll {
    flex: 1;
    overflow-y: auto;
    padding: 26px 30px 56px;
  }

  .empty {
    flex: 1;
    display: grid;
    place-items: center;
    color: var(--muted-foreground);
    font-size: 12.5px;
    padding: 30px;
    text-align: center;
  }
</style>
