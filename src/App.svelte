<script lang="ts">
  import { onMount } from 'svelte';
  import { X } from '@lucide/svelte';
  import { ai } from '$lib/ai-state.svelte';
  import { importBackup as restoreBackup, saveBackup } from '$lib/backup';
  import { editor } from '$lib/editor.svelte';
  import { fileKind } from '$lib/formats';
  import { modals } from '$lib/modals.svelte';
  import { openTextFile } from '$lib/native';
  import { secrets } from '$lib/secrets.svelte';
  import { skills } from '$lib/skills.svelte';
  import { store } from '$lib/workspace.svelte';
  import { updates } from '$lib/updates.svelte';
  import CommandPalette from '$lib/components/CommandPalette.svelte';
  import Dialogs from '$lib/components/Dialogs.svelte';
  import LibraryDialog from '$lib/components/LibraryDialog.svelte';
  import PasswordDialog from '$lib/components/PasswordDialog.svelte';
  import ProjectSearch from '$lib/components/ProjectSearch.svelte';
  import SettingsPanel from '$lib/components/SettingsPanel.svelte';
  import Sidebar from '$lib/components/Sidebar.svelte';
  import StatusBar from '$lib/components/StatusBar.svelte';
  import TaskDialog from '$lib/components/TaskDialog.svelte';
  import TitleBar from '$lib/components/TitleBar.svelte';
  import Workspace from '$lib/components/Workspace.svelte';

  $effect(() => {
    document.documentElement.dataset.theme = store.data.theme;
  });

  $effect(() => {
    document.documentElement.dataset.accent = store.data.accent;
  });

  $effect(() => {
    ai.model = store.data.ai.model;
  });

  async function exportBackup() {
    await saveBackup();
  }

  async function importBackup() {
    const file = await openTextFile();
    if (file) await restoreBackup(file.contents);
  }

  async function copyContent() {
    const prompt = store.prompt;
    if (!prompt) return;
    const kind = fileKind(prompt.name);
    const value = kind === 'md' || kind === 'txt' ? store.resolveMentions(prompt.content) : prompt.content;
    try {
      await navigator.clipboard.writeText(value);
      store.notify('Conteúdo copiado.');
    } catch {
      store.notify('Não foi possível copiar.', 'error');
    }
  }

  /** Carrega o workspace e as chaves, migra as chaves antigas e solta a IA. */
  async function boot() {
    await store.init();
    await secrets.init();
    /* Backups antigos guardavam a chave dentro do workspace: agora ela sai. */
    if (secrets.migrate(store.data.projects)) await store.saveNow();
    void skills.init();
    void ai.refresh();
    void updates.check().then(() => {
      if (updates.available) store.notify(`Atualização ${updates.version} disponível. Use a seta no topo para instalar.`);
    });
  }

  onMount(() => {
    void boot();
    const onKeydown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (mod && key === 'k') {
        event.preventDefault();
        store.paletteOpen = true;
        return;
      }
      if (mod && event.shiftKey && key === 'f') {
        event.preventDefault();
        modals.projectSearch = true;
        return;
      }
      if (mod && key === 's') {
        event.preventDefault();
        void store.saveNow();
        store.notify('Workspace salvo.');
        return;
      }
      if (mod && event.shiftKey && key === 'n') {
        event.preventDefault();
        modals.createProject = true;
        return;
      }
      if (mod && key === 'n') {
        event.preventDefault();
        modals.createPrompt = true;
        return;
      }
      if (mod && event.shiftKey && key === 'c') {
        event.preventDefault();
        void copyContent();
        return;
      }
      const formatable = store.prompt ? fileKind(store.prompt.name) === 'md' : false;
      if (mod && key === 'b' && formatable) {
        event.preventDefault();
        editor.format('bold');
        return;
      }
      if (mod && key === 'i' && formatable) {
        event.preventDefault();
        editor.format('italic');
        return;
      }
      if (event.key === 'Escape' && !store.paletteOpen) {
        if (store.settingsOpen) store.settingsOpen = false;
      }
    };

    window.addEventListener('keydown', onKeydown);

    return () => {
      window.removeEventListener('keydown', onKeydown);
    };
  });
</script>

<div class="app app-chrome" class:app--ready={store.loaded}>
  <TitleBar onExport={exportBackup} onImport={importBackup} />
  <main class="main">
    {#if store.sidebarOpen}
      <Sidebar />
    {/if}
    <Workspace />
  </main>
  <StatusBar />
</div>

<SettingsPanel />
<CommandPalette />
<Dialogs />
<LibraryDialog />
<ProjectSearch />
<TaskDialog />
<PasswordDialog />

<div class="toasts" aria-live="polite">
  {#each store.toasts as toast (toast.id)}
    <div class="toast" data-tone={toast.tone}>
      <span>{toast.message}</span>
      <button
        type="button"
        class="toast-close"
        aria-label="Dispensar aviso"
        onclick={() => (store.toasts = store.toasts.filter((item) => item.id !== toast.id))}
      >
        <X size={12} strokeWidth={2} />
      </button>
    </div>
  {/each}
</div>

<style>
  .app {
    display: flex;
    flex-direction: column;
    height: 100vh;
    height: 100dvh;
    min-height: 0;
    overflow: hidden;
    background: var(--background);
    opacity: 0;
  }

  .app--ready {
    opacity: 1;
    transition: opacity 160ms ease-out;
  }

  .main {
    display: flex;
    flex: 1;
    min-height: 0;
    min-width: 0;
  }

  .toasts {
    position: fixed;
    right: 14px;
    bottom: 36px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    z-index: 90;
    pointer-events: none;
  }

  .toast {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 220px;
    max-width: 360px;
    padding: 8px 8px 8px 12px;
    border-radius: 7px;
    border: 1px solid var(--border-strong);
    background: var(--surface);
    box-shadow: 0 14px 40px -24px rgb(16 20 16 / 0.6);
    font-size: 12px;
    color: var(--foreground);
    pointer-events: auto;
    animation: toast-in 160ms ease-out;
  }

  .toast[data-tone='error'] {
    border-color: color-mix(in srgb, var(--danger) 45%, var(--border));
    color: var(--danger);
  }

  .toast span {
    flex: 1;
  }

  .toast-close {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border-radius: 4px;
    color: inherit;
    opacity: 0.7;
  }

  .toast-close:hover {
    background: var(--muted);
    opacity: 1;
  }

  @keyframes toast-in {
    from {
      opacity: 0;
      transform: translateY(4px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .app--ready,
    .toast {
      transition: none;
      animation: none;
    }
  }
</style>
