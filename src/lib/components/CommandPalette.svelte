<script lang="ts">
  import { ArrowRight, FileText, KeyRound, Paperclip, Search } from '@lucide/svelte';
  import { saveBackup } from '$lib/backup';
  import { fileKind, fileKindInfo, stripFileExtension } from '$lib/formats';
  import { modals } from '$lib/modals.svelte';
  import { openExternal } from '$lib/native';
  import { store } from '$lib/workspace.svelte';

  interface PaletteItem {
    id: string;
    label: string;
    hint: string;
    group: 'Ações' | 'Arquivos' | 'Anexos' | 'Biblioteca';
    action: () => void;
  }

  let query = $state('');
  let active = $state(0);
  let input = $state<HTMLInputElement | null>(null);

  const items = $derived.by<PaletteItem[]>(() => {
    const project = store.project;
    const all: PaletteItem[] = [
      {
        id: 'action-prompt',
        label: 'Novo arquivo',
        hint: 'Ctrl N',
        group: 'Ações',
        action: () => {
          modals.createPrompt = true;
          store.paletteOpen = false;
        },
      },
      {
        id: 'action-project',
        label: 'Novo projeto',
        hint: 'Ctrl Shift N',
        group: 'Ações',
        action: () => {
          modals.createProject = true;
          store.paletteOpen = false;
        },
      },
      {
        id: 'action-board',
        label: 'Abrir quadro de tarefas',
        hint: `${project.tasks.length} tarefas`,
        group: 'Ações',
        action: () => {
          store.view = 'board';
          store.paletteOpen = false;
        },
      },
      {
        id: 'action-notes',
        label: 'Abrir notas e lembretes',
        hint: `${project.notes.length} notas`,
        group: 'Ações',
        action: () => {
          store.view = 'notes';
          store.paletteOpen = false;
        },
      },
      {
        id: 'action-project-search',
        label: 'Buscar em todos os arquivos',
        hint: 'Ctrl Shift F',
        group: 'Ações',
        action: () => {
          modals.projectSearch = true;
          store.paletteOpen = false;
        },
      },
      {
        id: 'action-settings',
        label: 'Configurações e aparência',
        hint: 'tema, IA, backup',
        group: 'Ações',
        action: () => {
          store.settingsOpen = true;
          store.paletteOpen = false;
        },
      },
      {
        id: 'action-export',
        label: 'Salvar backup do workspace',
        hint: '.json',
        group: 'Ações',
        action: () => {
          store.paletteOpen = false;
          void saveBackup();
        },
      },
      ...project.prompts.map((prompt) => ({
        id: `prompt-${prompt.id}`,
        label: stripFileExtension(prompt.name) || prompt.name,
        hint: fileKindInfo(fileKind(prompt.name)).short,
        group: 'Arquivos' as const,
        action: () => {
          store.openPrompt(prompt.id);
          store.paletteOpen = false;
        },
      })),
      ...project.attachments.map((attachment) => ({
        id: `attachment-${attachment.id}`,
        label: attachment.name,
        hint: 'anexo',
        group: 'Anexos' as const,
        action: () => {
          store.openAttachment(attachment.id);
          store.paletteOpen = false;
        },
      })),
      ...project.apis.map((api) => ({
        id: `api-${api.id}`,
        label: api.provider,
        hint: api.modelIds || 'API',
        group: 'Biblioteca' as const,
        action: () => {
          store.paletteOpen = false;
          void openExternal(api.siteUrl || api.baseUrl);
        },
      })),
      ...project.ides.map((ide) => ({
        id: `ide-${ide.id}`,
        label: ide.name,
        hint: 'IDE',
        group: 'Biblioteca' as const,
        action: () => {
          store.paletteOpen = false;
          void openExternal(ide.siteUrl);
        },
      })),
      ...project.websites.map((site) => ({
        id: `site-${site.id}`,
        label: site.name,
        hint: 'site',
        group: 'Biblioteca' as const,
        action: () => {
          store.paletteOpen = false;
          void openExternal(site.siteUrl);
        },
      })),
    ];
    const term = query.trim().toLowerCase();
    if (!term) return all.slice(0, 9);
    return all.filter((item) => item.label.toLowerCase().includes(term) || item.hint.toLowerCase().includes(term)).slice(0, 12);
  });

  const icons = {
    Ações: ArrowRight,
    Arquivos: FileText,
    Anexos: Paperclip,
    Biblioteca: KeyRound,
  };

  $effect(() => {
    if (!store.paletteOpen) return;
    query = '';
    active = 0;
    const timer = setTimeout(() => input?.focus(), 40);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    if (active > items.length - 1) active = Math.max(0, items.length - 1);
  });

  function run(item: PaletteItem | undefined) {
    item?.action();
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      store.paletteOpen = false;
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      active = items.length ? (active + 1) % items.length : 0;
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      active = items.length ? (active - 1 + items.length) % items.length : 0;
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      run(items[active]);
    }
  }
</script>

{#if store.paletteOpen}
  <div class="overlay" role="presentation">
    <button type="button" class="scrim" aria-label="Fechar busca" onclick={() => (store.paletteOpen = false)}></button>
    <div class="palette" role="dialog" aria-modal="true" aria-label="Buscar no workspace">
      <div class="search-row">
        <Search size={15} strokeWidth={1.8} />
        <input
          bind:this={input}
          bind:value={query}
          placeholder="Buscar arquivos, anexos, biblioteca ou uma ação…"
          aria-label="Busca"
          onkeydown={onKeydown}
        />
        <kbd>Esc</kbd>
      </div>

      <ul class="results" role="listbox">
        {#each items as item, index (item.id)}
          {@const Icon = icons[item.group]}
          <li>
            <button
              type="button"
              class="result"
              role="option"
              aria-selected={index === active}
              data-active={index === active}
              onmouseenter={() => (active = index)}
              onclick={() => run(item)}
            >
              <Icon size={14} strokeWidth={1.7} />
              <span class="result-label">{item.label}</span>
              <span class="result-hint">{item.hint}</span>
              <span class="result-group">{item.group}</span>
            </button>
          </li>
        {/each}
        {#if items.length === 0}
          <li class="no-results">Nada encontrado para “{query}”.</li>
        {/if}
      </ul>
    </div>
  </div>
{/if}

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 70;
    display: flex;
    justify-content: center;
    padding-top: 11vh;
  }

  .scrim {
    position: absolute;
    inset: 0;
    background: rgb(12 16 13 / 0.34);
    border: 0;
  }

  .palette {
    position: relative;
    width: min(580px, calc(100vw - 40px));
    height: fit-content;
    max-height: 62vh;
    display: flex;
    flex-direction: column;
    background: var(--surface);
    border: 1px solid var(--border-strong);
    border-radius: 12px;
    box-shadow: var(--shadow-panel);
    overflow: hidden;
    animation: palette-in 150ms cubic-bezier(0.2, 0.8, 0.3, 1);
  }

  .search-row {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 11px 14px;
    border-bottom: 1px solid var(--border);
    color: var(--muted-foreground);
  }

  .search-row input {
    flex: 1;
    border: 0;
    outline: none;
    background: transparent;
    color: var(--foreground);
    font-size: 13.5px;
  }

  .results {
    list-style: none;
    margin: 0;
    padding: 6px;
    overflow-y: auto;
  }

  .result {
    display: flex;
    align-items: center;
    gap: 9px;
    width: 100%;
    padding: 7px 9px;
    border-radius: 6px;
    color: var(--muted-foreground);
    text-align: left;
  }

  .result[data-active='true'] {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .result-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12.5px;
    color: var(--foreground);
  }

  .result[data-active='true'] .result-label {
    color: var(--accent);
  }

  .result-hint {
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--muted-foreground);
    white-space: nowrap;
  }

  .result-group {
    font-family: var(--font-mono);
    font-size: 9px;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    opacity: 0.65;
    width: 68px;
    text-align: right;
  }

  .no-results {
    padding: 18px 12px;
    font-size: 12px;
    color: var(--muted-foreground);
  }

  @keyframes palette-in {
    from {
      opacity: 0;
      transform: translateY(-6px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .palette {
      animation: none;
    }
  }
</style>
