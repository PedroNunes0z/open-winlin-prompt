<script lang="ts">
  import {
    Bold,
    ChevronDown,
    Code,
    Copy,
    Download,
    Eye,
    EyeOff,
    FilePlus2,
    FileText,
    Heading,
    History,
    Italic,
    Link,
    List,
    PanelLeft,
    PanelLeftClose,
    Paperclip,
    Plus,
    Quote,
    Sparkles,
    X,
  } from '@lucide/svelte';
  import { clickOutside } from '$lib/actions';
  import { editor, type FormatKind } from '$lib/editor.svelte';
  import { fileKind, fileKindInfo, stripFileExtension, type FileKind } from '$lib/formats';
  import { modals } from '$lib/modals.svelte';
  import { isTauri, saveTextAs } from '$lib/native';
  import { store } from '$lib/workspace.svelte';
  import { slugFileName } from '$lib/utils';
  import AttachmentView from './AttachmentView.svelte';
  import BoardView from './BoardView.svelte';
  import EditorPane from './EditorPane.svelte';
  import FileKindBadge from './FileKindBadge.svelte';
  import NotesView from './NotesView.svelte';
  import PreviewPane from './PreviewPane.svelte';

  let fileInput = $state<HTMLInputElement | null>(null);
  let splitEl = $state<HTMLDivElement | null>(null);
  let dragging = $state(false);
  let recentOpen = $state(false);
  let headingOpen = $state(false);

  const recentPrompts = $derived(store.recentPrompts.slice(0, 6));
  const prompt = $derived(store.prompt);
  const kind = $derived<FileKind>(prompt ? fileKind(prompt.name) : 'txt');
  const info = $derived(fileKindInfo(kind));
  const markdownTools = $derived(kind === 'md');
  const textTools = $derived(kind === 'md' || kind === 'txt');
  const headingLevels = [1, 2, 3];

  const formatButtons: { kind: FormatKind; label: string; icon: typeof Bold }[] = [
    { kind: 'bold', label: 'Negrito (Ctrl+B)', icon: Bold },
    { kind: 'italic', label: 'Itálico (Ctrl+I)', icon: Italic },
    { kind: 'code', label: 'Código', icon: Code },
    { kind: 'link', label: 'Link', icon: Link },
    { kind: 'list', label: 'Lista', icon: List },
    { kind: 'quote', label: 'Citação', icon: Quote },
  ];
  /* O título entra entre itálico e código, mas abre o seletor de níveis. */
  const leadingFormats = formatButtons.slice(0, 2);
  const trailingFormats = formatButtons.slice(2);

  function tidy() {
    if (!textTools) {
      store.notify('Organizar espaços vale para arquivos Markdown e de texto simples.', 'error');
      return;
    }
    const current = store.prompt?.content ?? '';
    if (!current.trim()) return;
    const next = current
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((line) => line.replace(/[ \t]+$/g, ''))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/^\n+/, '')
      .trimEnd() + '\n';
    if (next === current) {
      store.notify('O arquivo já está organizado.');
      return;
    }
    editor.setValue(next);
    store.setContent(next);
    store.notify('Espaços, quebras e linhas finais organizados.');
  }

  async function copyContent() {
    const content = store.prompt?.content ?? '';
    const value = textTools ? store.resolveMentions(content) : content;
    try {
      await navigator.clipboard.writeText(value);
      store.notify('Conteúdo copiado.');
    } catch {
      store.notify('Não foi possível copiar.', 'error');
    }
  }

  async function download() {
    const current = store.prompt;
    if (!current) return;
    const saved = await saveTextAs(current.content, slugFileName(current.name));
    if (saved) store.notify(`Arquivo salvo em ${saved}.`);
  }

  /** "agora", "12 min", "3 h" ou a data, em pt-BR. */
  function recentLabel(iso: string): string {
    const then = new Date(iso).getTime();
    if (Number.isNaN(then)) return '';
    const minutes = Math.max(0, Math.round((Date.now() - then) / 60000));
    if (minutes < 1) return 'agora';
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} h`;
    const days = Math.round(hours / 24);
    if (days < 7) return `${days} d`;
    return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
  }

  async function handleFiles(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) return;
    await store.addAttachments(files);
    for (const file of files) editor.insert(`@${file.name}`);
    store.notify(
      files.length === 1 ? 'Anexo referenciado no arquivo.' : 'Anexos referenciados no arquivo.',
    );
  }

  /** No app, escolhe no disco; no navegador, cai no input de arquivos. */
  async function attachFiles() {
    if (!isTauri) {
      fileInput?.click();
      return;
    }
    const added = await store.addAttachmentsFromDisk();
    for (const name of added) editor.insert(`@${name}`);
  }

  function startDrag(event: PointerEvent) {
    event.preventDefault();
    dragging = true;
    const move = (moveEvent: PointerEvent) => {
      if (!splitEl) return;
      const rect = splitEl.getBoundingClientRect();
      const percent = ((moveEvent.clientX - rect.left) / rect.width) * 100;
      store.split = Math.min(76, Math.max(24, percent));
    };
    const stop = () => {
      dragging = false;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
  }
</script>

<section class="workspace">
  <div class="tabstrip">
    <button
      type="button"
      class="rail-toggle"
      title={store.sidebarOpen ? 'Recolher barra lateral' : 'Expandir barra lateral'}
      aria-label={store.sidebarOpen ? 'Recolher barra lateral' : 'Expandir barra lateral'}
      onclick={() => (store.sidebarOpen = !store.sidebarOpen)}
    >
      {#if store.sidebarOpen}
        <PanelLeftClose size={14} strokeWidth={1.7} />
      {:else}
        <PanelLeft size={14} strokeWidth={1.7} />
      {/if}
    </button>
    <div class="tabs" role="tablist" aria-label="Arquivos abertos">
      {#each store.tabs as tab (tab.id)}
        {@const tabKind = fileKind(tab.name)}
        <div class="tab" data-active={tab.id === store.data.activePromptId}>
          <button
            type="button"
            class="tab-main"
            role="tab"
            aria-selected={tab.id === store.data.activePromptId}
            onclick={() => store.openPrompt(tab.id)}
            title={tab.name}
          >
            <span class="tab-name">{stripFileExtension(tab.name) || tab.name}</span>
            <FileKindBadge kind={tabKind} />
          </button>
          <button
            type="button"
            class="tab-close"
            aria-label={`Fechar ${tab.name}`}
            onclick={() => store.closeTab(tab.id)}
          >
            <X size={11} strokeWidth={2} />
          </button>
        </div>
      {/each}
      <button
        type="button"
        class="new-tab"
        title="Novo arquivo (Ctrl+N)"
        aria-label="Novo arquivo"
        onclick={() => (modals.createPrompt = true)}
      >
        <Plus size={14} strokeWidth={1.9} />
      </button>
    </div>
  </div>

  {#if store.view === 'editor' && store.prompt}
  <div class="toolbar app-chrome">
    <div class="group">
      {#if markdownTools}
        {#each leadingFormats as button (button.kind)}
          <button
            type="button"
            class="format-btn"
            title={button.label}
            aria-label={button.label}
            aria-pressed={editor.active[button.kind]}
            data-active={editor.active[button.kind]}
            onclick={() => editor.format(button.kind)}
          >
            <button.icon size={15} strokeWidth={1.8} />
          </button>
        {/each}
        <div class="heading-anchor">
          <button
            type="button"
            class="format-btn"
            title="Níveis de título"
            aria-label="Níveis de título"
            aria-haspopup="menu"
            aria-expanded={headingOpen}
            data-active={editor.active.heading}
            onclick={() => (headingOpen = !headingOpen)}
          >
            <Heading size={15} strokeWidth={1.8} />
          </button>
          {#if headingOpen}
            <div class="heading-menu" role="menu" use:clickOutside={() => (headingOpen = false)}>
              {#each headingLevels as level (level)}
                <button
                  type="button"
                  class="heading-row"
                  role="menuitem"
                  onclick={() => {
                    editor.heading(level);
                    headingOpen = false;
                  }}
                >
                  <span class="heading-tag">H{level}</span>
                  <span>Título {level}</span>
                </button>
              {/each}
            </div>
          {/if}
        </div>
        {#each trailingFormats as button (button.kind)}
          <button
            type="button"
            class="format-btn"
            title={button.label}
            aria-label={button.label}
            aria-pressed={editor.active[button.kind]}
            data-active={editor.active[button.kind]}
            onclick={() => editor.format(button.kind)}
          >
            <button.icon size={15} strokeWidth={1.8} />
          </button>
        {/each}
      {/if}

      {#if textTools}
        <span class="divider"></span>
        <button type="button" class="tool-btn" onclick={tidy} title="Organizar espaços e quebras de linha">
          <Sparkles size={14} strokeWidth={1.7} />
          <span class="tool-label">Melhorar</span>
        </button>
      {:else}
        <span class="format-note">{info.short} · validação de sintaxe ativa</span>
      {/if}
    </div>

    <div class="group group--right">
      {#if textTools}
        <button
          type="button"
          class="tool-btn"
          title="Anexar arquivos e referenciar"
          onclick={() => void attachFiles()}
        >
          <Paperclip size={14} strokeWidth={1.7} />
          <span class="tool-label">Anexar</span>
        </button>
      {/if}
      <button type="button" class="tool-btn" title="Copiar conteúdo (Ctrl+Shift+C)" onclick={copyContent}>
        <Copy size={14} strokeWidth={1.7} />
        <span class="tool-label">Copiar</span>
      </button>
      <button type="button" class="tool-btn" title={`Salvar como .${info.extension}`} onclick={download}>
        <Download size={14} strokeWidth={1.7} />
        <span class="tool-label">Baixar</span>
      </button>
      <span class="divider"></span>
      <button
        type="button"
        class="format-btn"
        data-active={store.previewVisible}
        title={store.previewVisible ? 'Ocultar prova' : 'Mostrar prova'}
        aria-label={store.previewVisible ? 'Ocultar prova' : 'Mostrar prova'}
        onclick={() => (store.previewVisible = !store.previewVisible)}
      >
        {#if store.previewVisible}
          <Eye size={15} strokeWidth={1.7} />
        {:else}
          <EyeOff size={15} strokeWidth={1.7} />
        {/if}
      </button>
      <input bind:this={fileInput} type="file" multiple hidden onchange={handleFiles} />
    </div>
  </div>
  {/if}

  {#if store.view === 'editor' && !store.prompt}
    <div class="empty-workspace">
      <div class="empty-card">
        <span class="empty-mark"><FilePlus2 size={22} strokeWidth={1.5} /></span>
        <h2>Nenhuma aba aberta</h2>
        <p>Comece um arquivo novo ou retome um dos arquivos recentes deste projeto.</p>

        <div class="empty-actions">
          <button type="button" class="shortcut" data-tone="primary" onclick={() => (modals.createPrompt = true)}>
            <span class="shortcut-mark"><Plus size={15} strokeWidth={2.1} /></span>
            <span class="shortcut-text">
              <span class="shortcut-title">Novo arquivo</span>
              <span class="shortcut-hint">Um arquivo de texto, do zero</span>
            </span>
            <kbd>Ctrl N</kbd>
          </button>

          <button
            type="button"
            class="shortcut"
            data-active={recentOpen}
            aria-expanded={recentOpen}
            onclick={() => (recentOpen = !recentOpen)}
          >
            <span class="shortcut-mark"><History size={15} strokeWidth={1.8} /></span>
            <span class="shortcut-text">
              <span class="shortcut-title">Recentes</span>
              <span class="shortcut-hint">
                {recentPrompts.length === 0
                  ? 'Nada editado ainda'
                  : `${recentPrompts.length} ${recentPrompts.length === 1 ? 'arquivo' : 'arquivos'} para retomar`}
              </span>
            </span>
            <span class="shortcut-chevron"><ChevronDown size={14} strokeWidth={1.8} /></span>
          </button>
        </div>

        {#if recentOpen}
          <ul class="recent-list" aria-label="Arquivos recentes">
            {#each recentPrompts as recent (recent.id)}
              {@const recentKind = fileKind(recent.name)}
              <li>
                <button type="button" class="recent-row" onclick={() => store.openPrompt(recent.id)}>
                  <FileText size={13} strokeWidth={1.7} />
                  <span class="recent-name">{stripFileExtension(recent.name) || recent.name}</span>
                  <FileKindBadge kind={recentKind} />
                  <span class="recent-time">{recentLabel(recent.updatedAt)}</span>
                </button>
              </li>
            {:else}
              <li class="recent-empty">Crie o primeiro arquivo deste projeto para vê-lo aqui.</li>
            {/each}
          </ul>
        {/if}
      </div>
    </div>
  {:else if store.view === 'board'}
    <BoardView />
  {:else if store.view === 'notes'}
    <NotesView />
  {:else if store.view === 'attachment'}
    <AttachmentView />
  {:else}
    <div class="split" bind:this={splitEl}>
      <div
        class="pane-shell"
        style:width={store.previewVisible ? `${store.split}%` : '100%'}
      >
        <EditorPane />
      </div>
      {#if store.previewVisible}
        <div
          class="split-divider"
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar colunas"
          data-dragging={dragging}
          onpointerdown={startDrag}
        >
          <span></span>
        </div>
        <div class="pane-shell pane-shell--rest">
          <PreviewPane />
        </div>
      {/if}
    </div>
  {/if}
</section>

<style>
  .workspace {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
    background: var(--surface);
  }

  .tabstrip {
    display: flex;
    align-items: stretch;
    height: 35px;
    flex: none;
    border-bottom: 1px solid var(--border);
    background: var(--surface-2);
    padding-right: 6px;
  }

  .rail-toggle {
    display: grid;
    place-items: center;
    width: 34px;
    flex: none;
    color: var(--muted-foreground);
    border-right: 1px solid var(--border);
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .rail-toggle:hover {
    background: var(--muted);
    color: var(--foreground);
  }

  .tabs {
    display: flex;
    align-items: stretch;
    overflow-x: auto;
    scrollbar-width: none;
    flex: 1;
    min-width: 0;
  }

  .tabs::-webkit-scrollbar {
    display: none;
  }

  .tab {
    position: relative;
    display: flex;
    align-items: center;
    max-width: 216px;
    min-width: 0;
    border-right: 1px solid var(--border);
    background: transparent;
  }

  .tab[data-active='true'] {
    background: var(--surface);
  }

  .tab[data-active='true']::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    height: 2px;
    background: var(--marker);
  }

  .tab-main {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 4px 0 12px;
    height: 100%;
    min-width: 0;
    font-size: 12px;
    color: var(--muted-foreground);
  }

  .tab-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 154px;
  }

  .tab-main :global(.file-kind-badge) {
    flex: none;
  }

  .tab[data-active='true'] .tab-main {
    color: var(--foreground);
  }

  .tab-close {
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    margin-right: 6px;
    border-radius: 4px;
    color: var(--muted-foreground);
    opacity: 0;
  }

  .tab:hover .tab-close,
  .tab[data-active='true'] .tab-close {
    opacity: 1;
  }

  .tab-close:hover {
    background: var(--muted);
    color: var(--foreground);
  }

  .new-tab {
    display: grid;
    place-items: center;
    width: 28px;
    flex: none;
    color: var(--muted-foreground);
  }

  .new-tab:hover {
    color: var(--accent);
  }

  .toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px 12px;
    flex-wrap: wrap;
    min-height: 38px;
    flex: none;
    padding: 4px 8px;
    border-bottom: 1px solid var(--border);
    background: var(--surface);
  }

  .group {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 1px;
    min-width: 0;
  }

  .group--right {
    gap: 2px;
    margin-left: auto;
  }

  .format-note {
    padding: 0 6px;
    font-family: var(--font-mono);
    font-size: 10px;
    letter-spacing: 0.02em;
    color: var(--muted-foreground);
    white-space: nowrap;
  }

  .heading-anchor {
    position: relative;
    display: flex;
  }

  .heading-menu {
    position: absolute;
    top: calc(100% + 5px);
    left: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
    width: 168px;
    padding: 5px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 9px;
    box-shadow: var(--shadow-panel);
    z-index: 45;
    animation: pop-in 120ms ease-out;
  }

  .heading-row {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 6px 8px;
    border-radius: 5px;
    color: var(--foreground);
    font-size: 12.5px;
    text-align: left;
  }

  .heading-row:hover {
    background: var(--muted);
  }

  .heading-tag {
    min-width: 20px;
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--muted-foreground);
  }

  /* Janelas estreitas: só ícones, e as duas pontas quebram para outra linha. */
  @media (max-width: 900px) {
    .tool-label {
      display: none;
    }

    .tool-btn {
      padding: 0 7px;
    }
  }

  .format-btn {
    display: grid;
    place-items: center;
    width: 27px;
    height: 26px;
    border-radius: 5px;
    color: var(--muted-foreground);
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .format-btn:hover {
    background: var(--muted);
    color: var(--foreground);
  }

  .format-btn[data-active='true'] {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .divider {
    width: 1px;
    height: 16px;
    margin: 0 6px;
    background: var(--border);
    flex: none;
  }

  .empty-workspace {
    flex: 1;
    display: grid;
    place-items: center;
    padding: 40px;
    background: var(--surface);
  }

  .empty-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 5px;
    max-width: 380px;
  }

  .empty-mark {
    display: grid;
    place-items: center;
    width: 50px;
    height: 50px;
    margin-bottom: 6px;
    border-radius: 13px;
    background: var(--accent-soft);
    color: var(--accent);
  }

  .empty-card h2 {
    margin: 0;
    font-family: var(--font-serif);
    font-size: 21px;
    font-weight: 500;
    letter-spacing: -0.015em;
  }

  .empty-card p {
    margin: 0 0 12px;
    max-width: 34ch;
    font-size: 12.5px;
    color: var(--muted-foreground);
  }

  .empty-actions {
    display: flex;
    flex-direction: column;
    gap: 7px;
    width: 100%;
    margin-top: 13px;
  }

  .shortcut {
    display: flex;
    align-items: center;
    gap: 11px;
    width: 100%;
    padding: 8px 11px 8px 9px;
    border: 1px solid var(--border);
    border-radius: 9px;
    background: var(--surface);
    text-align: left;
    transition:
      border-color 130ms ease,
      background-color 130ms ease,
      box-shadow 130ms ease;
  }

  .shortcut:hover {
    border-color: var(--border-strong);
    background: var(--surface-2);
    box-shadow: 0 10px 24px -22px rgb(20 24 20 / 0.65);
  }

  .shortcut:hover .shortcut-mark {
    color: var(--foreground);
  }

  .shortcut[data-tone='primary'] {
    border-color: color-mix(in srgb, var(--accent) 34%, var(--border));
    background: var(--accent-soft);
  }

  .shortcut[data-tone='primary']:hover {
    background: color-mix(in srgb, var(--accent-soft) 82%, var(--accent));
  }

  .shortcut[data-tone='primary'] .shortcut-mark {
    background: var(--accent);
    color: var(--accent-foreground);
  }

  .shortcut[data-active='true'] {
    border-color: color-mix(in srgb, var(--accent) 38%, var(--border));
    background: var(--accent-soft);
  }

  .shortcut-mark {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    flex: none;
    border-radius: 7px;
    background: var(--surface-2);
    color: var(--muted-foreground);
    transition:
      background-color 130ms ease,
      color 130ms ease;
  }

  .shortcut[data-active='true'] .shortcut-mark {
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    color: var(--accent);
  }

  .shortcut-text {
    display: flex;
    flex-direction: column;
    gap: 1px;
    flex: 1;
    min-width: 0;
  }

  .shortcut-title {
    font-size: 12.5px;
    font-weight: 500;
    color: var(--foreground);
  }

  .shortcut-hint {
    font-size: 11px;
    color: var(--muted-foreground);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .shortcut kbd {
    flex: none;
  }

  .shortcut-chevron {
    display: grid;
    place-items: center;
    flex: none;
    color: var(--muted-foreground);
    transition: transform 160ms ease;
  }

  .shortcut[data-active='true'] .shortcut-chevron {
    transform: rotate(180deg);
  }

  .recent-list {
    display: flex;
    flex-direction: column;
    gap: 1px;
    width: 100%;
    max-height: 224px;
    margin: 8px 0 0;
    padding: 5px;
    list-style: none;
    overflow-y: auto;
    text-align: left;
    border: 1px solid var(--border);
    border-radius: 9px;
    background: var(--surface-2);
    animation: recent-in 150ms ease-out;
  }

  .recent-row {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 6px 8px;
    border-radius: 6px;
    color: var(--muted-foreground);
    font-size: 12px;
    text-align: left;
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .recent-row:hover {
    background: var(--muted);
    color: var(--accent);
  }

  .recent-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--foreground);
  }

  .recent-row:hover .recent-name {
    color: var(--accent);
  }

  .recent-time {
    flex: none;
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--muted-foreground);
  }

  .recent-empty {
    padding: 10px 8px;
    font-size: 11.5px;
    color: var(--muted-foreground);
    text-align: left;
  }

  @keyframes recent-in {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .recent-list,
    .shortcut-chevron {
      animation: none;
      transition: none;
    }
  }

  .split {
    display: flex;
    flex: 1;
    min-height: 0;
  }

  .pane-shell {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  .pane-shell--rest {
    flex: 1;
  }

  .split-divider {
    width: 5px;
    flex: none;
    cursor: col-resize;
    display: grid;
    place-items: center;
    background: var(--background);
    border-left: 1px solid var(--border);
    border-right: 1px solid var(--border);
    touch-action: none;
  }

  .split-divider span {
    width: 1px;
    height: 26px;
    border-radius: 1px;
    background: var(--border-strong);
    transition: background-color 120ms ease;
  }

  .split-divider:hover span,
  .split-divider[data-dragging='true'] span {
    background: var(--accent);
  }
</style>
