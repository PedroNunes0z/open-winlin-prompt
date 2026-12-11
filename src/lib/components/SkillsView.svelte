<script lang="ts">
  import {
    ArrowDownToLine,
    BookOpen,
    Download,
    Eye,
    FolderOpen,
    Globe,
    Loader2,
    Plus,
    RefreshCw,
    Search,
    Sparkles,
    Trash2,
  } from '@lucide/svelte';
  import { modals } from '$lib/modals.svelte';
  import { renderMarkdown } from '$lib/markdown';
  import { pickPath, revealPath } from '$lib/native';
  import { skills } from '$lib/skills.svelte';
  import type { RemoteSkill } from '$lib/types';
  import { store } from '$lib/workspace.svelte';
  import Button from './ui/Button.svelte';
  import Dialog from './ui/Dialog.svelte';

  let tab = $state<'installed' | 'discover'>('installed');
  let filter = $state('');
  let addOpen = $state(false);
  let previewOpen = $state(false);
  let previewTitle = $state('');
  let previewText = $state('');

  const installs = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

  const allRemote = $derived(skills.results.length ? skills.results : skills.trending);

  const filteredRemote = $derived.by(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return allRemote;
    return allRemote.filter(
      (skill) =>
        skill.name.toLowerCase().includes(needle) || skill.source.toLowerCase().includes(needle),
    );
  });

  const trending = $derived(skills.trending.slice(0, 6));

  /* O SKILL.md é Markdown: usa a mesma renderização (já sanitizada) do app. */
  const renderedPreview = $derived(previewText ? renderMarkdown(previewText) : '');

  $effect(() => {
    if (tab === 'discover') void skills.loadTrending();
  });

  $effect(() => {
    if (!skills.root) void skills.refreshRoot();
    if (!skills.loaded) void skills.refreshInstalled();
    if (!skills.node) void skills.refreshNode();
  });

  async function addSkill(kind: 'md' | 'folder' | 'zip') {
    addOpen = false;
    const path = await pickPath(
      kind === 'folder'
        ? { directory: true, title: 'Escolher a pasta da skill' }
        : {
            title: kind === 'zip' ? 'Escolher o .zip da skill' : 'Escolher o SKILL.md',
            extensions: [kind],
          },
    );
    if (!path) return;
    const names = kind === 'zip' ? [await skills.importZip(path)] : await skills.importPath(path);
    const created = names.filter(Boolean);
    if (created.length) {
      store.notify(created.length === 1 ? 'Skill adicionada.' : `${created.length} skills adicionadas.`);
      tab = 'installed';
    }
  }

  async function openLocal(name: string) {
    previewTitle = name;
    previewText = await skills.read(name);
    previewOpen = true;
  }

  async function openRemote(skill: RemoteSkill) {
    previewTitle = skill.name;
    previewText = await skills.preview(skill);
    if (previewText) previewOpen = true;
  }

  function removeSkill(name: string) {
    modals.ask({
      title: 'Remover skill?',
      message: `"${name}" sai de ~/.agents/skills. A pasta é apagada do disco.`,
      confirmLabel: 'Remover skill',
      action: () => void skills.remove(name),
    });
  }

  function askInstallNode() {
    modals.ask({
      title: 'Instalar o Node.js?',
      message:
        'O Node.js não foi encontrado. Ele é necessário para instalar skills do índice. O app vai rodar "winget install OpenJS.NodeJS.LTS".',
      confirmLabel: 'Instalar Node.js',
      action: () => void skills.installNode(),
    });
  }
</script>

<div class="view">
  <header class="view-head">
    <div class="titles">
      <span class="kind">Biblioteca local</span>
      <h2>Skills</h2>
      <p class="path" title={skills.root}>
        {skills.installed.length} instaladas em {skills.root || '~/.agents/skills'}
      </p>
    </div>
    <div class="actions">
      <Button size="sm" variant="outline" onclick={() => void revealPath(skills.root)}>
        <FolderOpen size={13} strokeWidth={1.8} /> Abrir pasta
      </Button>
      <Button size="sm" variant="outline" onclick={() => void skills.refreshInstalled()}>
        <RefreshCw size={13} strokeWidth={1.8} /> Atualizar
      </Button>
      <div class="add-anchor">
        <Button size="sm" variant="primary" onclick={() => (addOpen = !addOpen)}>
          <Plus size={13} strokeWidth={2} /> Adicionar skill
        </Button>
        {#if addOpen}
          <div class="add-menu" role="menu">
            <button type="button" role="menuitem" onclick={() => void addSkill('md')}>
              <BookOpen size={13} strokeWidth={1.8} /> Arquivo .md
            </button>
            <button type="button" role="menuitem" onclick={() => void addSkill('folder')}>
              <FolderOpen size={13} strokeWidth={1.8} /> Pasta com SKILL.md
            </button>
            <button type="button" role="menuitem" onclick={() => void addSkill('zip')}>
              <ArrowDownToLine size={13} strokeWidth={1.8} /> Arquivo .zip
            </button>
          </div>
        {/if}
      </div>
    </div>
  </header>

  <div class="tabs" role="tablist" aria-label="Skills">
    <button
      type="button"
      role="tab"
      aria-selected={tab === 'installed'}
      data-active={tab === 'installed'}
      onclick={() => (tab = 'installed')}
    >
      <Sparkles size={12} strokeWidth={1.8} /> Instaladas ({skills.installed.length})
    </button>
    <button
      type="button"
      role="tab"
      aria-selected={tab === 'discover'}
      data-active={tab === 'discover'}
      onclick={() => (tab = 'discover')}
    >
      <Globe size={12} strokeWidth={1.8} /> Descobrir
      {#if skills.loadingRemote}
        <span class="spin-icon spin-icon--inline" aria-hidden="true"><Loader2 size={12} strokeWidth={2} /></span>
      {/if}
    </button>
  </div>

  <div class="body">
    {#if tab === 'installed'}
      {#if skills.loadingInstalled && !skills.installed.length}
        <p class="hint">Lendo ~/.agents/skills…</p>
      {:else if !skills.installed.length}
        <div class="empty">
          <span class="empty-glyph" aria-hidden="true"><Sparkles size={18} strokeWidth={1.6} /></span>
          <p class="empty-title">Nenhuma skill instalada</p>
          <p class="hint">
            Traga um arquivo .md, uma pasta com SKILL.md ou um .zip — ou comece pelo índice.
          </p>
          <div class="empty-cta">
            <Button size="sm" variant="outline" onclick={() => (tab = 'discover')}>
              <Globe size={13} strokeWidth={1.8} /> Ver o índice
            </Button>
          </div>
        </div>
      {:else}
        <ul class="skill-list">
          {#each skills.installed as skill (skill.name)}
            <li class="skill">
              <div class="skill-text">
                <div class="skill-title">
                  {skill.title}
                  {#if skill.source}<span class="source">{skill.source}</span>{/if}
                </div>
                {#if skill.description}<p>{skill.description}</p>{/if}
                <span class="meta">
                  {skill.files} {skill.files === 1 ? 'arquivo' : 'arquivos'}
                  {#if skill.updatedAt}Â· atualizada em {new Date(skill.updatedAt).toLocaleDateString('pt-BR')}{/if}
                </span>
              </div>
              <div class="skill-actions">
                <button type="button" class="icon-btn" title="Ver SKILL.md" onclick={() => void openLocal(skill.name)}>
                  <Eye size={13} strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  class="icon-btn"
                  title="Abrir a pasta da skill"
                  onclick={() => void revealPath(`${skills.root}\\${skill.name}`)}
                >
                  <FolderOpen size={13} strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  class="icon-btn icon-btn--danger"
                  title="Remover"
                  onclick={() => removeSkill(skill.name)}
                >
                  <Trash2 size={13} strokeWidth={1.8} />
                </button>
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    {:else}
      <div class="discover">
        {#if skills.node && !skills.hasNode}
          <div class="node-card">
            <div>
              <strong>O Node.js não está instalado.</strong>
              <p class="hint">Ele é necessário para instalar skills do índice (o CLI roda pelo npx).</p>
            </div>
            <Button size="sm" variant="primary" onclick={askInstallNode}>Instalar o Node.js</Button>
          </div>
        {:else if skills.node}
          <p class="hint node-ok">Node.js {skills.node.version} encontrado.</p>
        {/if}

        <div class="search-row">
          <Search size={13} strokeWidth={1.8} />
          <input
            class="field"
            type="search"
            placeholder="Pesquisar skill no índice (ex.: react, design)"
            aria-label="Pesquisar skill"
            bind:value={skills.query}
            onkeydown={(event) => {
              if (event.key === 'Enter') void skills.search(skills.query);
            }}
          />
          <Button size="md" variant="outline" onclick={() => void skills.search(skills.query)}>
            Pesquisar
          </Button>
        </div>

        {#if skills.error}
          <p class="error">{skills.error}</p>
        {/if}
        {#if skills.busy}
          <p class="loading-inline" role="status">
            <span class="spin-icon" aria-hidden="true"><Loader2 size={13} strokeWidth={2} /></span>
            <span>{skills.busy}</span>
          </p>
        {/if}

        {#if trending.length && !skills.results.length}
          <section class="section">
            <h3>Em alta</h3>
            <ul class="trend-strip">
              {#each trending as skill (skill.id)}
                <li class="trend-card">
                  <span class="remote-name" title={skill.name}>{skill.name}</span>
                  <span class="remote-source" title={skill.source}>{skill.source}</span>
                  <span class="trend-foot">
                    <span class="installs">{installs.format(skill.installs)}</span>
                    <span class="remote-actions">
                      <button type="button" class="icon-btn" title="Ver o prompt" onclick={() => void openRemote(skill)}>
                        <Eye size={13} strokeWidth={1.8} />
                      </button>
                      <button
                        type="button"
                        class="icon-btn"
                        title="Instalar"
                        disabled={!skills.hasNode || Boolean(skills.busy)}
                        onclick={() => void skills.install(skill)}
                      >
                        <Download size={13} strokeWidth={1.8} />
                      </button>
                    </span>
                  </span>
                </li>
              {/each}
            </ul>
          </section>
        {/if}

        <section class="section">
          <div class="section-head">
            <h3>{skills.results.length ? `Resultados para "${skills.query}"` : 'Todas as skills'}</h3>
            <input
              class="field field--filter"
              type="search"
              placeholder="Filtrar a lista"
              aria-label="Filtrar a lista de skills"
              bind:value={filter}
            />
          </div>
          {#if skills.loadingRemote && allRemote.length}
            <p class="loading-inline" role="status">
              <span class="spin-icon" aria-hidden="true"><Loader2 size={13} strokeWidth={2} /></span>
              <span>Atualizando a lista…</span>
            </p>
          {/if}
          {#if skills.loadingRemote && !allRemote.length}
            <div class="discover-loading" role="status" aria-live="polite">
              <p class="loading-head">
                <span class="spin-icon" aria-hidden="true"><Loader2 size={15} strokeWidth={2} /></span>
                <span>Carregando skills do índice…</span>
              </p>
              <ul class="skeleton-list" aria-hidden="true">
                {#each [0, 1, 2, 3, 4] as row (row)}
                  <li class="skeleton-row">
                    <span class="skeleton-bar skeleton-bar--name"></span>
                    <span class="skeleton-bar skeleton-bar--source"></span>
                  </li>
                {/each}
              </ul>
            </div>
          {:else if !filteredRemote.length}
            <p class="hint">{allRemote.length ? 'Nada com esse filtro.' : 'Nenhuma skill carregada ainda.'}</p>
          {:else}
            <ul class="remote-list">
              {#each filteredRemote as skill (skill.id)}
                <li class="remote">
                  <div class="remote-text">
                    <span class="remote-name">{skill.name}</span>
                    <span class="remote-source">{skill.source}</span>
                  </div>
                  <span class="installs">{installs.format(skill.installs)}</span>
                  <div class="remote-actions">
                    <button type="button" class="icon-btn" title="Ver o prompt" onclick={() => void openRemote(skill)}>
                      <Eye size={13} strokeWidth={1.8} />
                    </button>
                    <button
                      type="button"
                      class="icon-btn"
                      title={skills.hasNode ? 'Instalar' : 'Precisa do Node.js'}
                      disabled={!skills.hasNode || Boolean(skills.busy)}
                      onclick={() => void skills.install(skill)}
                    >
                      <Download size={13} strokeWidth={1.8} />
                    </button>
                  </div>
                </li>
              {/each}
            </ul>
          {/if}
        </section>
      </div>
    {/if}
  </div>
</div>

<Dialog bind:open={previewOpen} title={previewTitle} description="Conteúdo do SKILL.md" class="preview-dialog">
  <div class="doc preview">{@html renderedPreview}</div>
</Dialog>

<style>
  .view {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    background: var(--surface);
  }

  .view-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
    padding: 16px 24px 14px;
    border-bottom: 1px solid var(--border);
    flex: none;
    flex-wrap: wrap;
  }

  .kind {
    font-family: var(--font-mono);
    font-size: 9.5px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted-foreground);
  }

  .view-head h2 {
    margin: 2px 0 0;
    font-family: var(--font-serif);
    font-size: 20px;
    font-weight: 500;
  }

  .path {
    margin: 2px 0 0;
    font-family: var(--font-mono);
    font-size: 10.5px;
    color: var(--muted-foreground);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 52ch;
  }

  .actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: none;
  }

  .add-anchor {
    position: relative;
    display: flex;
  }

  .add-menu {
    position: absolute;
    top: calc(100% + 4px);
    right: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
    width: 200px;
    padding: 5px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 9px;
    box-shadow: var(--shadow-panel);
    z-index: 45;
  }

  .add-menu button {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 7px 8px;
    border-radius: 5px;
    font-size: 12.5px;
    text-align: left;
    color: var(--foreground);
  }

  .add-menu button:hover {
    background: var(--muted);
  }

  .tabs {
    display: flex;
    gap: 2px;
    padding: 0 24px;
    border-bottom: 1px solid var(--border);
    flex: none;
  }

  .tabs button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 34px;
    padding: 0 10px;
    margin-bottom: -1px;
    border-bottom: 2px solid transparent;
    font-size: 12.5px;
    color: var(--muted-foreground);
  }

  .tabs button[data-active='true'] {
    color: var(--foreground);
    border-bottom-color: var(--accent);
  }

  .body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 18px 24px 32px;
    background: var(--background);
  }

  .hint {
    margin: 0;
    font-size: 11.5px;
    color: var(--muted-foreground);
  }

  .hint.node-ok {
    color: var(--accent);
  }

  .error {
    margin: 0;
    padding: 8px 10px;
    border: 1px solid color-mix(in srgb, var(--danger) 40%, var(--border));
    border-radius: 7px;
    background: color-mix(in srgb, var(--danger) 8%, transparent);
    font-size: 11.5px;
    color: var(--danger);
    white-space: pre-wrap;
    max-height: 120px;
    overflow-y: auto;
  }

  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 56px 24px 64px;
    text-align: center;
    color: var(--muted-foreground);
    font-size: 12.5px;
  }

  .empty p {
    margin: 0;
  }

  .empty-glyph {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    margin-bottom: 4px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--muted-foreground);
  }

  .empty-title {
    font-size: 13.5px;
    font-weight: 500;
    color: var(--foreground);
  }

  .empty .hint {
    max-width: 46ch;
  }

  .empty-cta {
    margin-top: 6px;
  }

  .skill-list,
  .remote-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .skill {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 10px 12px;
    border: 1px solid var(--border);
    border-radius: 9px;
    background: var(--surface);
  }

  .skill-text {
    flex: 1;
    min-width: 0;
  }

  .skill-title {
    display: flex;
    align-items: baseline;
    gap: 8px;
    font-size: 13px;
    font-weight: 500;
    color: var(--foreground);
  }

  .source {
    font-family: var(--font-mono);
    font-size: 9.5px;
    font-weight: 400;
    color: var(--muted-foreground);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .skill-text p {
    margin: 3px 0 0;
    font-size: 11.5px;
    line-height: 1.5;
    color: var(--muted-foreground);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .meta {
    display: block;
    margin-top: 4px;
    font-family: var(--font-mono);
    font-size: 9.5px;
    color: var(--muted-foreground);
  }

  .skill-actions,
  .remote-actions {
    display: flex;
    align-items: center;
    gap: 1px;
    flex: none;
  }

  .icon-btn {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 4px;
    color: var(--muted-foreground);
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .icon-btn:hover:not(:disabled) {
    background: var(--muted);
    color: var(--foreground);
  }

  .icon-btn--danger:hover:not(:disabled) {
    background: var(--danger-soft);
    color: var(--danger);
  }

  .icon-btn:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .discover {
    display: flex;
    flex-direction: column;
    gap: 22px;
  }

  .node-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 12px 14px;
    border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--border));
    border-radius: 9px;
    background: var(--accent-soft);
  }

  .node-card strong {
    font-size: 12.5px;
  }

  .node-card .hint {
    margin: 2px 0 0;
  }

  .search-row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    color: var(--muted-foreground);
  }

  .search-row > :global(svg) {
    flex: none;
    margin-right: -2px;
  }

  .search-row .field {
    flex: 1;
    min-width: 180px;
  }

  .section {
    margin: 0;
  }

  .section h3 {
    margin: 0 0 8px;
    font-family: var(--font-mono);
    font-size: 10px;
    font-weight: 500;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted-foreground);
  }

  .section-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 10px;
  }

  .section-head h3 {
    margin: 0;
  }

  /* O filtro é da lista, não do cabeçalho: fica encostado nela e menor que a busca. */
  .field--filter {
    width: min(220px, 42vw);
    height: 28px;
    font-size: 12px;
  }

  .remote {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border: 1px solid var(--border);
    border-radius: 7px;
    background: var(--surface);
  }

  .remote:hover {
    border-color: var(--border-strong);
  }

  .remote-text {
    display: flex;
    flex-direction: column;
    gap: 1px;
    flex: 1;
    min-width: 0;
  }

  .remote-name {
    font-size: 12.5px;
    color: var(--foreground);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .remote-source {
    font-family: var(--font-mono);
    font-size: 9.5px;
    color: var(--muted-foreground);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .installs {
    flex: none;
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--muted-foreground);
  }

  /* Em alta: uma faixa horizontal, para não repetir a lista logo abaixo. */
  .trend-strip {
    list-style: none;
    display: flex;
    gap: 8px;
    margin: 0;
    padding: 0 0 6px;
    overflow-x: auto;
    scroll-snap-type: x proximity;
  }

  .trend-card {
    display: flex;
    flex-direction: column;
    gap: 1px;
    flex: 0 0 208px;
    min-width: 0;
    padding: 10px 11px 9px;
    border: 1px solid color-mix(in srgb, var(--accent) 24%, var(--border));
    border-radius: 8px;
    background: var(--surface);
    scroll-snap-align: start;
  }

  .trend-card .remote-name {
    font-weight: 500;
  }

  .trend-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: 10px;
  }

  /* Carregamento do índice: spinner girando e cartões-fantasma pulsando. */
  .spin-icon {
    display: inline-grid;
    place-items: center;
    flex: none;
    color: var(--accent);
    animation: discover-spin 0.9s linear infinite;
  }

  .spin-icon--inline {
    margin-left: 2px;
  }

  @keyframes discover-spin {
    to {
      transform: rotate(360deg);
    }
  }

  .loading-inline {
    display: flex;
    align-items: center;
    gap: 7px;
    margin: 0;
    font-size: 11.5px;
    color: var(--muted-foreground);
  }

  .discover-loading {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 4px 0 2px;
  }

  .loading-head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    font-size: 12.5px;
    color: var(--muted-foreground);
  }

  .skeleton-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .skeleton-row {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 10px 12px;
    border: 1px solid var(--border);
    border-radius: 7px;
    background: var(--surface);
  }

  .skeleton-bar {
    height: 10px;
    border-radius: 5px;
    background: var(--muted);
    animation: skeleton-pulse 1.2s ease-in-out infinite;
  }

  .skeleton-bar--name {
    width: 38%;
  }

  .skeleton-bar--source {
    width: 22%;
    animation-delay: 150ms;
  }

  @keyframes skeleton-pulse {
    0%,
    100% {
      opacity: 0.45;
    }
    50% {
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .spin-icon,
    .skeleton-bar {
      animation: none;
    }
  }

  .preview {
    max-height: 56vh;
    overflow: auto;
    padding: 14px 18px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--surface);
  }

  /* O diálogo da prévia aproveita a largura para ler Markdown. */
  :global(.preview-dialog) {
    max-width: min(780px, calc(100vw - 48px));
  }
</style>
