<script lang="ts">
  import { onMount } from 'svelte';
  import { ChevronDown, CircleArrowUp, Download, Minus, Plus, RefreshCw, Search, Settings, Square, Upload, X } from '@lucide/svelte';
  import { clickOutside } from '$lib/actions';
  import { appWindow, isTauri } from '$lib/native';
  import { modals } from '$lib/modals.svelte';
  import { updates } from '$lib/updates.svelte';
  import { store } from '$lib/workspace.svelte';
  import { formatBytes } from '$lib/utils';

  let { onExport, onImport }: { onExport: () => void; onImport: () => void } = $props();
  let menuOpen = $state(false);
  let maximized = $state(false);

  onMount(() => {
    let unlisten: (() => void) | undefined;
    void appWindow.isMaximized().then((value) => (maximized = value));
    void appWindow
      .onResize(async () => {
        maximized = await appWindow.isMaximized();
      })
      .then((stop) => (unlisten = stop));
    return () => unlisten?.();
  });

  async function installUpdate() {
    if (await updates.install()) return;
    if (updates.error) store.notify('Não foi possível instalar a atualização.', 'error');
  }
</script>

<header class="titlebar">
  <div class="drag-layer" data-tauri-drag-region></div>

  <div class="brand">
    <svg class="mark" viewBox="0 0 28 28" aria-hidden="true">
      <rect x="1" y="1" width="26" height="26" rx="7" fill="var(--accent)" />
      <path
        d="M7 9.5h9M7 14h11M7 18.5h6"
        stroke="var(--accent-foreground)"
        stroke-width="1.9"
        stroke-linecap="round"
        opacity="0.92"
      />
      <rect x="16" y="17" width="4.6" height="3.4" rx="1" fill="var(--marker)" />
    </svg>
    <span class="wordmark">Open Winlin <em>Prompt</em></span>
  </div>

  <div class="center">
    <div class="project-anchor">
      <button
        type="button"
        class="project-trigger"
        aria-haspopup="listbox"
        aria-expanded={menuOpen}
        onclick={() => (menuOpen = !menuOpen)}
      >
        <span class="project-name">{store.project.name}</span>
        <ChevronDown size={13} strokeWidth={1.8} />
      </button>
      {#if menuOpen}
        <div
          class="project-menu"
          role="listbox"
          use:clickOutside={() => (menuOpen = false)}
        >
          {#each store.data.projects as project (project.id)}
            <button
              type="button"
              class="menu-row"
              role="option"
              aria-selected={project.id === store.data.activeProjectId}
              onclick={() => {
                store.selectProject(project.id);
                menuOpen = false;
              }}
            >
              <span class="menu-row__name">{project.name}</span>
              <span class="menu-row__meta">
                {project.prompts.length} {project.prompts.length === 1 ? 'arquivo' : 'arquivos'}
              </span>
              {#if project.id === store.data.activeProjectId}
                <span class="menu-dot" aria-hidden="true"></span>
              {/if}
            </button>
          {/each}
          <div class="menu-sep"></div>
          <button
            type="button"
            class="menu-row menu-row--action"
            onclick={() => {
              modals.createProject = true;
              menuOpen = false;
            }}
          >
            <Plus size={13} strokeWidth={2} /> Novo projeto
          </button>
        </div>
      {/if}
    </div>

    <button
      type="button"
      class="search-trigger"
      aria-label="Buscar arquivos, anexos e biblioteca"
      onclick={() => (store.paletteOpen = true)}
    >
      <Search size={13} strokeWidth={1.8} />
      <span>Buscar arquivos, anexos e biblioteca</span>
      <kbd>Ctrl K</kbd>
    </button>
  </div>

  <div class="actions">
    <button type="button" class="icon-action" title="Importar backup (.json)" onclick={onImport}>
      <Upload size={15} strokeWidth={1.7} />
    </button>
    <button type="button" class="icon-action" title="Exportar backup (.json)" onclick={onExport}>
      <Download size={15} strokeWidth={1.7} />
    </button>
    {#if updates.available}
      <button
        type="button"
        class="icon-action icon-action--update"
        title={updates.installing ? 'Baixando atualização…' : `Atualizar para ${updates.version}`}
        aria-label={updates.installing ? 'Baixando atualização' : `Atualizar para ${updates.version}`}
        onclick={installUpdate}
        disabled={updates.installing}
      >
        {#if updates.installing}
          <span class="update-spin"><RefreshCw size={15} strokeWidth={1.8} /></span>
        {:else}
          <CircleArrowUp size={15} strokeWidth={1.8} />
        {/if}
      </button>
    {/if}
    <button
      type="button"
      class="icon-action"
      title="Configurações"
      onclick={() => (store.settingsOpen = true)}
    >
      <Settings size={15} strokeWidth={1.7} />
    </button>
    <span class="size-hint no-select" title="Tamanho do workspace">{formatBytes(store.storageBytes)}</span>

    {#if isTauri}
      <div class="window-controls">
        <button type="button" class="window-btn" aria-label="Minimizar" onclick={() => appWindow.minimize()}>
          <Minus size={14} strokeWidth={1.6} />
        </button>
        <button
          type="button"
          class="window-btn"
          aria-label={maximized ? 'Restaurar' : 'Maximizar'}
          onclick={async () => {
            await appWindow.toggleMaximize();
            maximized = await appWindow.isMaximized();
          }}
        >
          <Square size={11} strokeWidth={1.8} />
        </button>
        <button type="button" class="window-btn window-btn--close" aria-label="Fechar" onclick={() => appWindow.close()}>
          <X size={14} strokeWidth={1.8} />
        </button>
      </div>
    {/if}
  </div>
</header>

<style>
  .titlebar {
    position: relative;
    display: grid;
    grid-template-columns: minmax(190px, 1fr) auto minmax(190px, 1fr);
    align-items: center;
    height: 44px;
    padding: 0 0 0 12px;
    background: var(--surface);
    border-bottom: 1px solid var(--border);
    flex: none;
    z-index: 30;
  }

  .drag-layer {
    position: absolute;
    inset: 0;
    z-index: 0;
  }

  .titlebar > :not(.drag-layer) {
    position: relative;
    z-index: 1;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 9px;
    pointer-events: none;
    min-width: 0;
  }

  .mark {
    width: 22px;
    height: 22px;
    flex: none;
  }

  .wordmark {
    font-family: var(--font-serif);
    font-size: 15.5px;
    letter-spacing: -0.015em;
    color: var(--foreground);
    white-space: nowrap;
  }

  .wordmark em {
    font-style: italic;
    color: var(--muted-foreground);
  }

  .center {
    display: flex;
    align-items: center;
    gap: 10px;
    justify-content: center;
    min-width: 0;
  }

  .project-anchor {
    position: relative;
  }

  .project-trigger {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 27px;
    padding: 0 8px;
    border-radius: 6px;
    color: var(--foreground);
    max-width: 230px;
    transition: background-color 120ms ease;
  }

  .project-trigger:hover {
    background: var(--muted);
  }

  .project-name {
    font-size: 12.5px;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .project-menu {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    width: 292px;
    padding: 6px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 9px;
    box-shadow: var(--shadow-panel);
    z-index: 40;
    animation: pop-in 120ms ease-out;
  }


  .menu-row {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 7px 8px;
    border-radius: 5px;
    text-align: left;
    font-size: 12.5px;
    color: var(--foreground);
  }

  .menu-row:hover {
    background: var(--muted);
  }

  .menu-row__name {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .menu-row__meta {
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--muted-foreground);
  }

  .menu-dot {
    width: 6px;
    height: 6px;
    border-radius: 999px;
    background: var(--accent);
    flex: none;
  }

  .menu-sep {
    height: 1px;
    margin: 5px 4px;
    background: var(--border);
  }

  .menu-row--action {
    color: var(--accent);
    font-weight: 500;
  }

  .search-trigger {
    display: flex;
    align-items: center;
    gap: 7px;
    height: 27px;
    width: min(330px, 30vw);
    padding: 0 8px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--surface-2);
    color: var(--muted-foreground);
    font-size: 12px;
    transition:
      border-color 120ms ease,
      background-color 120ms ease;
  }

  .search-trigger:hover {
    border-color: var(--border-strong);
    background: var(--surface);
  }

  .search-trigger span {
    flex: 1;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 2px;
    height: 100%;
    padding-right: 4px;
  }

  .icon-action {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 5px;
    color: var(--muted-foreground);
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .icon-action:hover {
    background: var(--muted);
    color: var(--foreground);
  }

  .icon-action:disabled {
    opacity: 0.55;
  }

  .icon-action--update,
  .icon-action--update:hover {
    color: var(--accent);
  }

  .icon-action--update:hover {
    background: var(--accent-soft);
  }

  .update-spin {
    display: grid;
    animation: spin 1s linear infinite;
  }

  .size-hint {
    margin: 0 6px;
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--muted-foreground);
  }

  .window-controls {
    display: flex;
    align-items: stretch;
    height: 100%;
    margin-left: 4px;
  }

  .window-btn {
    display: grid;
    place-items: center;
    width: 44px;
    height: 100%;
    color: var(--muted-foreground);
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .window-btn:hover {
    background: var(--muted);
    color: var(--foreground);
  }

  .window-btn--close:hover {
    background: #c0392b;
    color: #fff;
  }

  /* Janelas estreitas: a marca encolhe e a busca vira só o ícone. */
  @media (max-width: 980px) {
    .titlebar {
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: 8px;
      padding-left: 10px;
    }

    .search-trigger {
      width: min(250px, 32vw);
    }
  }

  @media (max-width: 800px) {
    .wordmark,
    .size-hint {
      display: none;
    }

    .center {
      gap: 6px;
      justify-content: flex-start;
    }

    .project-trigger {
      max-width: 160px;
    }

    .search-trigger {
      width: 28px;
      padding: 0;
      margin-left: auto;
      justify-content: center;
      flex: none;
    }

    .search-trigger span,
    .search-trigger kbd {
      display: none;
    }
  }

  @keyframes pop-in {
    from {
      opacity: 0;
      transform: translateY(-3px);
    }
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
