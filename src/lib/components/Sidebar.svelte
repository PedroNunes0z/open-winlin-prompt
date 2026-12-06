<script lang="ts">
  import {
    ExternalLink,
    FileText,
    FolderOpen,
    FolderPlus,
    Globe,
    KeyRound,
    LayoutGrid,
    Paperclip,
    Pencil,
    Plus,
    RefreshCw,
    RotateCcw,
    StickyNote,
    Terminal,
    Trash2,
    X,
  } from '@lucide/svelte';
  import { clickOutside } from '$lib/actions';
  import { fileKind, stripFileExtension } from '$lib/formats';
  import { modals, type LibraryKind } from '$lib/modals.svelte';
  import { isTauri, openExternal, pickFolderPath, revealPath, revealProjectFolder } from '$lib/native';
  import { store } from '$lib/workspace.svelte';
  import { formatBytes } from '$lib/utils';
  import FileKindBadge from './FileKindBadge.svelte';

  let fileInput = $state<HTMLInputElement | null>(null);
  let libraryMenuOpen = $state(false);

  const project = $derived(store.project);
  const libraryKinds: { id: LibraryKind; label: string; icon: typeof KeyRound }[] = [
    { id: 'api', label: 'API', icon: KeyRound },
    { id: 'ide', label: 'IDE', icon: Terminal },
    { id: 'website', label: 'Site', icon: Globe },
  ];
  const storagePercent = $derived(Math.min(100, (store.storageBytes / (5 * 1024 * 1024)) * 100));

  async function handleFiles(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    if (files.length) await store.addAttachments(files);
    input.value = '';
  }

  const folderName = $derived(
    project.folder.split(/[\\/]/).filter(Boolean).pop() || project.folder,
  );

  async function pickFolder() {
    const folder = await pickFolderPath();
    if (folder) await store.setFolder(folder);
  }
</script>

<aside class="sidebar app-chrome">
  <div class="project-head">
    <div class="project-text">
      <h1>{project.name}</h1>
    </div>
    <div class="head-actions">
      <button
        type="button"
        class="icon-btn"
        title="Renomear projeto"
        aria-label="Renomear projeto"
        onclick={() => (modals.rename = { kind: 'project', id: project.id, value: project.name })}
      >
        <Pencil size={13} strokeWidth={1.7} />
      </button>
    </div>
  </div>

  {#if project.folder || isTauri}
    <div class="folder-line">
      {#if project.folder}
      <button
        type="button"
        class="folder-chip"
        title={project.folder}
        onclick={() => void revealPath(project.folder)}
      >
        <FolderOpen size={11} strokeWidth={1.8} />
        <span class="folder-label">{folderName}</span>
      </button>
      <button
        type="button"
        class="icon-btn"
        title="Atualizar os arquivos da pasta"
        aria-label="Atualizar os arquivos da pasta"
        onclick={() => void store.refreshFolder()}
      >
        <RefreshCw size={11} strokeWidth={1.8} />
      </button>
      <button
        type="button"
        class="icon-btn"
        title="Esquecer a pasta"
        aria-label="Esquecer a pasta"
        onclick={() => void store.setFolder('')}
      >
        <X size={11} strokeWidth={1.8} />
      </button>
      {:else}
        <button
          type="button"
          class="folder-chip folder-chip--empty"
          title="Apontar a pasta do projeto para referenciar os arquivos dela com @"
          onclick={() => void pickFolder()}
        >
          <FolderPlus size={11} strokeWidth={1.8} />
          <span class="folder-label">Pasta de referência</span>
        </button>
      {/if}
    </div>
  {/if}

  <nav class="quick-nav" aria-label="Organização">
    <button
      type="button"
      class="nav-row"
      data-active={store.view === 'board'}
      onclick={() => (store.view = 'board')}
    >
      <LayoutGrid size={14} strokeWidth={1.7} />
      <span>Quadro de tarefas</span>
      <span class="nav-count">{project.tasks.length}</span>
    </button>
    <button
      type="button"
      class="nav-row"
      data-active={store.view === 'notes'}
      onclick={() => (store.view = 'notes')}
    >
      <StickyNote size={14} strokeWidth={1.7} />
      <span>Notas e lembretes</span>
      <span class="nav-count">{project.notes.length}</span>
    </button>
  </nav>

  <div class="scroll">
    <section class="group">
      <div class="group-head">
        <span class="group-label">Arquivos</span>
        <button
          type="button"
          class="icon-btn"
          title="Novo arquivo"
          onclick={() => (modals.createPrompt = true)}
        >
          <Plus size={13} strokeWidth={2} />
        </button>
      </div>
      {#if project.prompts.length === 0}
        <p class="empty-hint">Nenhum arquivo ainda. Crie o primeiro para começar.</p>
      {/if}
      <ul class="list">
        {#each project.prompts as prompt (prompt.id)}
          {@const promptKind = fileKind(prompt.name)}
          <li class="row" data-active={store.data.activePromptId === prompt.id}>
            <button
              type="button"
              class="row-main"
              onclick={() => store.openPrompt(prompt.id)}
              title={prompt.name}
            >
              <span class="row-icon"><FileText size={13} strokeWidth={1.7} /></span>
              <span class="row-name">{stripFileExtension(prompt.name) || prompt.name}</span>
              <FileKindBadge kind={promptKind} />
            </button>
            <div class="row-actions">
              <button
                type="button"
                class="icon-btn"
                title="Renomear"
                onclick={() =>
                  (modals.rename = { kind: 'prompt', id: prompt.id, value: prompt.name })}
              >
                <Pencil size={12} strokeWidth={1.7} />
              </button>
              <button
                type="button"
                class="icon-btn"
                title="Excluir"
                onclick={() =>
                  modals.askDeletePrompt(prompt.name, () => store.deletePrompt(prompt.id))}
              >
                <Trash2 size={12} strokeWidth={1.7} />
              </button>
            </div>
          </li>
        {/each}
      </ul>
    </section>

    <section class="group">
      <div class="group-head">
        <span class="group-label">Anexos</span>
        <button
          type="button"
          class="icon-btn"
          title="Anexar arquivos"
          onclick={() => (isTauri ? void store.addAttachmentsFromDisk() : fileInput?.click())}
        >
          <Plus size={13} strokeWidth={2} />
        </button>
        <input
          bind:this={fileInput}
          type="file"
          multiple
          hidden
          onchange={handleFiles}
          accept="text/*,image/*,audio/*,video/*,.pdf,.json,.md,.csv,.txt,.xml,.yaml,.yml"
        />
      </div>
      {#if project.attachments.length === 0}
        <p class="empty-hint">Solte um arquivo aqui pelo botão +. Ele fica guardado no projeto.</p>
      {/if}
      <ul class="list">
        {#each project.attachments as attachment (attachment.id)}
          <li class="row" data-active={store.activeAttachmentId === attachment.id && store.view === 'attachment'}>
            <button
              type="button"
              class="row-main"
              onclick={() => store.openAttachment(attachment.id)}
              title={`${attachment.name} · ${formatBytes(attachment.size)}`}
            >
              <span class="row-icon"><Paperclip size={13} strokeWidth={1.7} /></span>
              <span class="row-name">{attachment.name}</span>
            </button>
            <div class="row-actions">
              <button
                type="button"
                class="icon-btn"
                title="Remover"
                onclick={() =>
                  modals.askDeleteAttachment(attachment.name, () => store.deleteAttachment(attachment.id))}
              >
                <Trash2 size={12} strokeWidth={1.7} />
              </button>
            </div>
          </li>
        {/each}
      </ul>
    </section>

    <section class="group">
      <div class="group-head">
        <span class="group-label">Biblioteca</span>
        <div class="library-anchor">
          <button
            type="button"
            class="icon-btn"
            title="Adicionar item à biblioteca"
            aria-label="Adicionar item à biblioteca"
            aria-haspopup="menu"
            aria-expanded={libraryMenuOpen}
            onclick={() => (libraryMenuOpen = !libraryMenuOpen)}
          >
            <Plus size={13} strokeWidth={2} />
          </button>
          {#if libraryMenuOpen}
            <div class="library-menu" role="menu" use:clickOutside={() => (libraryMenuOpen = false)}>
              {#each libraryKinds as kind (kind.id)}
                <button
                  type="button"
                  class="library-menu-row"
                  role="menuitem"
                  onclick={() => {
                    modals.library = { kind: kind.id };
                    libraryMenuOpen = false;
                  }}
                >
                  <kind.icon size={13} strokeWidth={1.8} />
                  <span>{kind.label}</span>
                </button>
              {/each}
            </div>
          {/if}
        </div>
      </div>

      <div class="library-head">
        <KeyRound size={12} strokeWidth={1.7} />
        <span>APIs</span>
        <button type="button" class="mini-add" onclick={() => (modals.library = { kind: 'api' })}>+</button>
      </div>
      <ul class="list list--tight">
        {#each project.apis as api (api.id)}
          <li class="row">
            <button
              type="button"
              class="row-main"
              title={api.baseUrl || api.provider}
              onclick={() => openExternal(api.siteUrl || api.baseUrl)}
            >
              <span class="row-name">{api.provider}</span>
              <span class="row-out"><ExternalLink size={11} strokeWidth={1.6} /></span>
            </button>
            <div class="row-actions">
              <button
                type="button"
                class="icon-btn"
                title="Remover"
                onclick={() => store.removeLibraryItem('api', api.id)}
              >
                <Trash2 size={12} strokeWidth={1.7} />
              </button>
            </div>
          </li>
        {/each}
      </ul>

      <div class="library-head">
        <Terminal size={12} strokeWidth={1.7} />
        <span>IDEs</span>
        <button type="button" class="mini-add" onclick={() => (modals.library = { kind: 'ide' })}>+</button>
      </div>
      <ul class="list list--tight">
        {#each project.ides as ide (ide.id)}
          <li class="row">
            <button type="button" class="row-main" title={ide.siteUrl} onclick={() => openExternal(ide.siteUrl)}>
              <span class="row-name">{ide.name}</span>
              <span class="row-out"><ExternalLink size={11} strokeWidth={1.6} /></span>
            </button>
            <div class="row-actions">
              <button
                type="button"
                class="icon-btn"
                title="Remover"
                onclick={() => store.removeLibraryItem('ide', ide.id)}
              >
                <Trash2 size={12} strokeWidth={1.7} />
              </button>
            </div>
          </li>
        {/each}
      </ul>

      <div class="library-head">
        <Globe size={12} strokeWidth={1.7} />
        <span>WebSites</span>
        <button type="button" class="mini-add" onclick={() => (modals.library = { kind: 'website' })}>+</button>
      </div>
      <ul class="list list--tight">
        {#each project.websites as site (site.id)}
          <li class="row">
            <button type="button" class="row-main" title={site.siteUrl} onclick={() => openExternal(site.siteUrl)}>
              <span class="row-name">{site.name}</span>
              <span class="row-out"><ExternalLink size={11} strokeWidth={1.6} /></span>
            </button>
            <div class="row-actions">
              <button
                type="button"
                class="icon-btn"
                title="Remover"
                onclick={() => store.removeLibraryItem('website', site.id)}
              >
                <Trash2 size={12} strokeWidth={1.7} />
              </button>
            </div>
          </li>
        {/each}
      </ul>
    </section>
  </div>

  <div class="foot">
    <div class="storage-head">
      <span>Armazenamento</span>
      <span class="mono">{formatBytes(store.storageBytes)}</span>
    </div>
    <div class="storage-track" aria-hidden="true">
      <div class="storage-fill" style:width={`${Math.max(1.5, storagePercent)}%`}></div>
    </div>
    <div class="foot-actions">
      {#if isTauri}
        {#if project.storagePath}
          <button
            type="button"
            class="link-btn"
            title={project.storagePath}
            onclick={() => void store.revealProjectStorage()}
          >
            <FolderOpen size={12} strokeWidth={1.7} /> Pasta do projeto
          </button>
        {/if}
        <button type="button" class="link-btn" onclick={() => revealProjectFolder()}>
          <FolderOpen size={12} strokeWidth={1.7} /> Pasta de dados
        </button>
      {:else}
        <span class="foot-note">Versão web · dados no navegador</span>
      {/if}
      <button
        type="button"
        class="link-btn"
        onclick={() =>
          modals.ask({
            title: 'Restaurar o exemplo?',
            message: 'O workspace atual será substituído pelo projeto de demonstração.',
            confirmLabel: 'Restaurar exemplo',
            action: () => store.reset(),
          })}
      >
        <RotateCcw size={12} strokeWidth={1.7} /> Restaurar exemplo
      </button>
    </div>
  </div>
</aside>

<style>
  .sidebar {
    display: flex;
    flex-direction: column;
    width: 252px;
    flex: none;
    min-height: 0;
    background: var(--surface);
    border-right: 1px solid var(--border);
  }

  @media (max-width: 900px) {
    .sidebar {
      width: 216px;
    }
  }

  .project-head {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 14px 10px 10px 14px;
  }

  .project-text {
    flex: 1;
    min-width: 0;
  }

  .head-actions {
    display: flex;
    align-items: center;
    gap: 1px;
    flex: none;
  }

  .project-head h1 {
    margin: 0;
    font-family: var(--font-serif);
    font-size: 17px;
    font-weight: 500;
    letter-spacing: -0.015em;
    line-height: 1.2;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }


  /* Pasta apontada: um chip discreto logo abaixo do nome do projeto. */
  .folder-line {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 0 8px 8px 12px;
  }

  .folder-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    height: 22px;
    padding: 0 8px;
    border-radius: 5px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--muted-foreground);
    font-family: var(--font-mono);
    font-size: 10.5px;
    transition:
      background-color 120ms ease,
      border-color 120ms ease,
      color 120ms ease;
  }

  .folder-chip:hover {
    background: var(--accent-soft);
    border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
    color: var(--accent);
  }

  .folder-chip--empty {
    border-style: dashed;
    background: transparent;
  }

  .folder-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .icon-btn {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: 4px;
    color: var(--muted-foreground);
    flex: none;
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .icon-btn:hover {
    background: var(--muted);
    color: var(--foreground);
  }

  .quick-nav {
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: 0 8px 8px;
    border-bottom: 1px solid var(--border);
  }

  .nav-row {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 29px;
    padding: 0 8px;
    border-radius: 5px;
    font-size: 12.5px;
    color: var(--muted-foreground);
    text-align: left;
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .nav-row:hover {
    background: var(--surface-2);
    color: var(--foreground);
  }

  .nav-row[data-active='true'] {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .nav-row span:first-of-type {
    flex: 1;
  }

  .nav-count {
    font-family: var(--font-mono);
    font-size: 10px;
    opacity: 0.8;
  }

  .scroll {
    flex: 1;
    overflow-y: auto;
    padding: 4px 8px 16px;
  }

  .group {
    padding-top: 10px;
  }

  .group-head {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 24px;
    padding: 0 6px;
  }

  .group-label {
    flex: 1;
    font-family: var(--font-mono);
    font-size: 10px;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--muted-foreground);
  }

  .list {
    list-style: none;
    margin: 2px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .list--tight {
    margin-bottom: 6px;
  }

  .row {
    display: flex;
    align-items: center;
    border-radius: 5px;
    padding-right: 2px;
    transition: background-color 120ms ease;
  }

  .row:hover {
    background: var(--surface-2);
  }

  .row[data-active='true'] {
    background: var(--accent-soft);
  }

  .row[data-active='true'] .row-name {
    color: var(--accent);
    font-weight: 500;
  }

  .row-main {
    display: flex;
    align-items: center;
    gap: 7px;
    flex: 1;
    min-width: 0;
    height: 27px;
    padding: 0 6px;
    color: var(--foreground);
    text-align: left;
  }

  .row-icon {
    display: grid;
    place-items: center;
    color: var(--muted-foreground);
    flex: none;
  }

  .row[data-active='true'] .row-icon {
    color: var(--accent);
  }

  .row-name {
    flex: 1;
    font-size: 12.5px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .row-main :global(.file-kind-badge) {
    flex: none;
    margin-right: 2px;
  }

  .row-out {
    display: grid;
    place-items: center;
    color: var(--muted-foreground);
    opacity: 0;
    transition: opacity 120ms ease;
  }

  .row:hover .row-out {
    opacity: 1;
  }

  .row-actions {
    display: none;
    align-items: center;
    gap: 1px;
  }

  .row:hover .row-actions,
  .row:focus-within .row-actions {
    display: flex;
  }

  .empty-hint {
    margin: 4px 6px 8px;
    font-size: 11.5px;
    line-height: 1.45;
    color: var(--muted-foreground);
  }

  .library-head {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 8px 6px 2px;
    font-size: 11px;
    color: var(--muted-foreground);
  }

  .library-head span {
    flex: 1;
  }

  .mini-add {
    width: 16px;
    height: 16px;
    border-radius: 4px;
    color: var(--muted-foreground);
    font-size: 13px;
    line-height: 1;
    display: grid;
    place-items: center;
  }

  .mini-add:hover {
    background: var(--muted);
    color: var(--foreground);
  }

  /* O + da Biblioteca pergunta o tipo antes de abrir o formulário. */
  .library-anchor {
    position: relative;
    display: flex;
  }

  .library-menu {
    position: absolute;
    top: calc(100% + 4px);
    right: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
    width: 184px;
    padding: 5px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 9px;
    box-shadow: var(--shadow-panel);
    z-index: 45;
    animation: pop-in 120ms ease-out;
  }

  .library-menu-row {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 7px 8px;
    border-radius: 5px;
    color: var(--foreground);
    font-size: 12.5px;
    text-align: left;
  }

  .library-menu-row:hover {
    background: var(--muted);
  }


  @keyframes pop-in {
    from {
      opacity: 0;
      transform: translateY(-3px);
    }
  }

  .foot {
    flex: none;
    padding: 10px 12px 12px;
    border-top: 1px solid var(--border);
    background: var(--surface-2);
  }

  .storage-head {
    display: flex;
    justify-content: space-between;
    font-size: 10.5px;
    color: var(--muted-foreground);
    margin-bottom: 5px;
  }

  .mono {
    font-family: var(--font-mono);
  }

  .storage-track {
    height: 3px;
    border-radius: 2px;
    background: var(--border);
    overflow: hidden;
  }

  .storage-fill {
    height: 100%;
    background: var(--accent);
    border-radius: 2px;
  }

  .foot-actions {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 3px;
    margin-top: 9px;
  }

  .link-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    color: var(--muted-foreground);
    padding: 2px 0;
  }

  .link-btn:hover {
    color: var(--accent);
  }

  .foot-note {
    font-size: 10.5px;
    color: var(--muted-foreground);
  }
</style>
