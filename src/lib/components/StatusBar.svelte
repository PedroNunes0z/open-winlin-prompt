<script lang="ts">
  import { ai } from '$lib/ai-state.svelte';
  import { fileKind } from '$lib/formats';
  import { store } from '$lib/workspace.svelte';
  import { countWords } from '$lib/utils';
  import FileKindBadge from './FileKindBadge.svelte';

  const content = $derived(store.prompt?.content ?? '');
  const kind = $derived(store.prompt ? fileKind(store.prompt.name) : null);
  const words = $derived(countWords(content));
  const chars = $derived(content.length);

  const aiLabel = $derived(
    !store.data.ai.enabled
      ? 'IA local desligada'
      : ai.busy
        ? 'IA local escrevendo…'
        : ai.available
          ? `IA local · ${store.data.ai.model}`
          : 'IA local sem conexão',
  );

  const saveLabel = $derived(
    store.saveState === 'saving' ? 'Salvando…' : store.saveState === 'error' ? 'Falha ao salvar' : 'Salvo',
  );
</script>

<footer class="statusbar app-chrome">
  <span class="status-item status-item--strong">{store.project.name}</span>
  <span class="sep">/</span>
  <span class="status-item">{store.prompt?.name ?? 'nenhum arquivo'}</span>
  {#if kind}
    <FileKindBadge {kind} />
  {/if}
  <span class="spacer"></span>
  <span class="status-item">{words} {words === 1 ? 'palavra' : 'palavras'}</span>
  <span class="sep">·</span>
  <span class="status-item">{chars} caracteres</span>
  <span class="spacer"></span>
  <span class="status-item" data-tone={ai.available && store.data.ai.enabled ? 'ok' : 'muted'}>{aiLabel}</span>
  <span class="sep">·</span>
  <span class="status-item" data-tone={store.saveState === 'error' ? 'error' : 'muted'}>{saveLabel}</span>
</footer>

<style>
  .statusbar {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 12px;
    background: var(--surface);
    border-top: 1px solid var(--border);
    font-family: var(--font-mono);
    font-size: 10.5px;
    color: var(--muted-foreground);
    flex: none;
    overflow: hidden;
    white-space: nowrap;
  }

  .status-item {
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 40vw;
  }

  .status-item--strong {
    color: var(--foreground);
  }

  .status-item[data-tone='ok'] {
    color: var(--accent);
  }

  .status-item[data-tone='error'] {
    color: var(--danger);
  }

  .sep {
    opacity: 0.5;
  }

  .spacer {
    flex: 1;
  }
</style>
