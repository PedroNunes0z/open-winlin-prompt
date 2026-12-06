<script lang="ts">
  import { onDestroy } from 'svelte';
  import { AlertTriangle, Check, Code, Copy, Eye, ListTree, Table2 } from '@lucide/svelte';
  import {
    fileKind,
    fileKindInfo,
    parseJson,
    parseXml,
    parseYaml,
    stripFileExtension,
    validateFile,
    type FileKind,
  } from '$lib/formats';
  import { renderMarkdown } from '$lib/markdown';
  import { store } from '$lib/workspace.svelte';
  import FileKindBadge from './FileKindBadge.svelte';
  import CodeView from './preview/CodeView.svelte';
  import CsvTable from './preview/CsvTable.svelte';
  import JsonTree from './preview/JsonTree.svelte';
  import XmlTree from './preview/XmlTree.svelte';

  type ViewMode = 'visual' | 'code';

  interface ParsedDocument {
    value?: unknown;
    document?: Document;
    error?: string;
  }

  let mode = $state<ViewMode>('visual');
  let copied = $state(false);
  let lastPromptId = $state('');
  let timer: ReturnType<typeof setTimeout> | null = null;

  const prompt = $derived(store.prompt);
  const content = $derived(store.prompt?.content ?? '');
  const kind = $derived<FileKind>(store.prompt ? fileKind(store.prompt.name) : 'txt');
  const info = $derived(fileKindInfo(kind));
  const title = $derived(store.prompt ? stripFileExtension(store.prompt.name) || store.prompt.name : '');

  const refs = $derived([
    ...store.project.prompts.map((item) => item.name),
    ...store.project.attachments.map((item) => item.name),
    ...store.project.files,
  ]);

  const validation = $derived(info.structured ? validateFile(kind, content) : { ok: true, issues: [] });
  const issues = $derived(validation.issues);
  const html = $derived(kind === 'md' ? renderMarkdown(content, refs) : '');

  const parsed = $derived.by<ParsedDocument>(() => {
    if (!info.structured || !validation.ok) return {};
    try {
      if (kind === 'json') return { value: parseJson(content) };
      if (kind === 'yaml') return { value: parseYaml(content) };
      if (kind === 'xml') {
        const document = parseXml(content);
        return document ? { document } : { error: 'O XML não pôde ser lido.' };
      }
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Não foi possível ler o arquivo.' };
    }
    return {};
  });

  $effect(() => {
    const id = prompt?.id ?? '';
    if (id !== lastPromptId) {
      lastPromptId = id;
      mode = 'visual';
      copied = false;
    }
  });

  onDestroy(() => {
    if (timer) clearTimeout(timer);
  });

  const handleClick = (event: Event) => void onClick(event as MouseEvent);

  function copyCodes(node: HTMLElement) {
    node.addEventListener('click', handleClick);
    return {
      destroy() {
        node.removeEventListener('click', handleClick);
      },
    };
  }

  function flashCopied(): void {
    copied = true;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => (copied = false), 1600);
  }

  async function copyContent(): Promise<void> {
    if (!prompt) return;
    const value = kind === 'md' || kind === 'txt' ? store.resolveMentions(prompt.content) : prompt.content;
    try {
      await navigator.clipboard.writeText(value);
      flashCopied();
    } catch {
      store.notify('O navegador não liberou a área de transferência.', 'error');
    }
  }

  async function onClick(event: MouseEvent) {
    const trigger = (event.target as HTMLElement).closest('[data-copy-code]');
    if (!trigger) return;
    const code = trigger.closest('.code-block')?.querySelector('code')?.textContent ?? '';
    try {
      await navigator.clipboard.writeText(code);
      trigger.textContent = 'Copiado';
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        trigger.textContent = 'Copiar';
      }, 1600);
    } catch {
      store.notify('O navegador não liberou a área de transferência.', 'error');
    }
  }

  const visualLabel = $derived(kind === 'csv' ? 'Tabela' : 'Árvore');
  const issueSummary = $derived(
    `${issues.length} ${issues.length === 1 ? 'erro de sintaxe' : 'erros de sintaxe'}`,
  );
</script>

<section class="pane">
  <header class="pane-head">
    <span class="pane-title">
      <Eye size={13} strokeWidth={1.7} />
      Prévia
    </span>
    {#if prompt}
      <span class="pane-file" title={prompt.name}>
        <span class="pane-name">{title}</span>
        <FileKindBadge kind={kind} />
      </span>

      <div class="pane-actions">
        {#if info.structured}
          <div class="mode-switch" role="group" aria-label="Modo de visualização">
            <button
              type="button"
              aria-pressed={mode === 'visual'}
              data-active={mode === 'visual'}
              title={`Ver ${visualLabel.toLowerCase()}`}
              onclick={() => (mode = 'visual')}
            >
              {#if kind === 'csv'}
                <Table2 size={12} strokeWidth={1.9} />
              {:else}
                <ListTree size={12} strokeWidth={1.9} />
              {/if}
              <span>{visualLabel}</span>
            </button>
            <button
              type="button"
              aria-pressed={mode === 'code'}
              data-active={mode === 'code'}
              title="Ver o código-fonte"
              onclick={() => (mode = 'code')}
            >
              <Code size={12} strokeWidth={1.9} />
              <span>Código</span>
            </button>
          </div>
        {/if}

        <button
          type="button"
          class="copy-all"
          title={copied ? 'Conteúdo copiado' : 'Copiar conteúdo'}
          aria-label={copied ? 'Conteúdo copiado' : 'Copiar conteúdo'}
          onclick={() => void copyContent()}
        >
          {#if copied}
            <Check size={13} strokeWidth={2} />
          {:else}
            <Copy size={13} strokeWidth={1.8} />
          {/if}
        </button>
      </div>
    {/if}
  </header>

  {#if prompt}
    <div class="preview-body">
      {#if info.structured && !validation.ok}
        <div class="validation-strip" role="status" aria-live="polite">
          <div class="validation-head">
            <AlertTriangle size={13} strokeWidth={1.9} />
            <strong>{issueSummary}</strong>
          </div>
          <ul class="validation-list">
            {#each issues.slice(0, 2) as issue, index (index)}
              <li>
                <span class="issue-place">
                  linha {issue.line}{issue.column > 0 ? `:${issue.column}` : ''}
                </span>
                <span>{issue.message}</span>
              </li>
            {/each}
            {#if issues.length > 2}
              <li class="more-issues">+{issues.length - 2} erros no editor</li>
            {/if}
          </ul>
        </div>
      {/if}

      {#if kind === 'md'}
        <div class="reading" use:copyCodes>
          <div class="doc">
            {@html html}
          </div>
        </div>
      {:else if kind === 'txt'}
        <div class="reading reading--plain">
          {#if content}
            <pre class="plain-text">{content}</pre>
          {:else}
            <div class="empty-inline">
              <p>O arquivo está vazio. Escreva à esquerda para ver o texto aqui.</p>
            </div>
          {/if}
        </div>
      {:else if mode === 'code'}
        <div class="code-scroll">
          <CodeView code={content} language={info.language} />
        </div>
      {:else if kind === 'csv'}
        <CsvTable text={content} />
      {:else if kind === 'json' || kind === 'yaml'}
        {#if validation.ok}
          {#if kind === 'yaml' && parsed.value === undefined && !content.trim()}
            <div class="empty-inline">
              <p>O YAML está vazio. Crie chaves no editor para ver a árvore.</p>
            </div>
          {:else}
            <div class="tree-scroll">
              <JsonTree value={parsed.value} />
            </div>
          {/if}
        {:else}
          <div class="invalid-state">
            <AlertTriangle size={22} strokeWidth={1.5} />
            <h3>Corrija a sintaxe para montar a árvore</h3>
            <p>O código continua disponível na visão em código.</p>
            <button type="button" class="link-button" onclick={() => (mode = 'code')}>
              Ver o código
            </button>
          </div>
        {/if}
      {:else if kind === 'xml'}
        {#if parsed.document}
          <div class="tree-scroll">
            <XmlTree document={parsed.document} />
          </div>
        {:else}
          <div class="invalid-state">
            <AlertTriangle size={22} strokeWidth={1.5} />
            <h3>Não foi possível montar a árvore de tags</h3>
            <p>{parsed.error ?? 'Confira a sintaxe no editor e tente novamente.'}</p>
            <button type="button" class="link-button" onclick={() => (mode = 'code')}>
              Ver o código
            </button>
          </div>
        {/if}
      {/if}
    </div>
  {:else}
    <div class="empty">
      <p>A prévia aparece aqui assim que houver um arquivo aberto.</p>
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
    gap: 9px;
    height: 32px;
    padding: 0 6px 0 12px;
    border-bottom: 1px solid var(--border);
    background: var(--surface-2);
    flex: none;
    min-width: 0;
  }

  .pane-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: none;
    font-size: 11.5px;
    font-weight: 500;
  }

  .pane-file {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    color: var(--muted-foreground);
    font-size: 11px;
  }

  .pane-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 18ch;
  }

  .pane-actions {
    display: flex;
    align-items: center;
    gap: 5px;
    margin-left: auto;
    flex: none;
  }

  .mode-switch {
    display: flex;
    gap: 1px;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--surface);
  }

  .mode-switch button {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 21px;
    padding: 0 6px;
    border-radius: 4px;
    color: var(--muted-foreground);
    font-size: 10.5px;
  }

  .mode-switch button:hover {
    background: var(--muted);
    color: var(--foreground);
  }

  .mode-switch button[data-active='true'] {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .copy-all {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 4px;
    color: var(--muted-foreground);
  }

  .copy-all:hover {
    background: var(--muted);
    color: var(--foreground);
  }

  .preview-body {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .reading {
    flex: 1;
    overflow-y: auto;
    padding: 26px 30px 56px;
  }

  .reading--plain {
    background: var(--surface);
  }

  .plain-text {
    margin: 0;
    max-width: 92ch;
    font-family: var(--font-mono);
    font-size: 12.5px;
    line-height: 1.72;
    white-space: pre-wrap;
    overflow-wrap: break-word;
    color: var(--foreground);
    tab-size: 2;
  }

  .code-scroll,
  .tree-scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }

  .code-scroll {
    background: var(--code-bg, #161a17);
  }

  .validation-strip {
    flex: none;
    padding: 7px 12px 8px;
    border-bottom: 1px solid color-mix(in srgb, var(--danger) 30%, var(--border));
    background: var(--danger-soft);
    color: var(--danger);
    font-size: 11px;
  }

  .validation-head {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .validation-head strong {
    font-weight: 600;
  }

  .validation-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
    color: color-mix(in srgb, var(--danger) 82%, var(--foreground));
    font-size: 10.5px;
    line-height: 1.4;
  }

  .validation-list li {
    display: flex;
    gap: 7px;
    min-width: 0;
  }

  .validation-list li span:last-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .issue-place {
    flex: none;
    font-family: var(--font-mono);
    font-size: 9.5px;
    opacity: 0.8;
  }

  .more-issues {
    font-style: italic;
    opacity: 0.75;
  }

  .empty,
  .empty-inline {
    flex: 1;
    display: grid;
    place-items: center;
    padding: 30px;
    color: var(--muted-foreground);
    font-size: 12.5px;
    text-align: center;
  }

  .empty p,
  .empty-inline p {
    margin: 0;
    max-width: 38ch;
  }

  .invalid-state {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 30px;
    text-align: center;
    color: var(--muted-foreground);
  }

  .invalid-state > :global(svg) {
    color: var(--danger);
  }

  .invalid-state h3 {
    margin: 3px 0 0;
    font-family: var(--font-serif);
    font-size: 17px;
    font-weight: 500;
    color: var(--foreground);
  }

  .invalid-state p {
    margin: 0;
    max-width: 38ch;
    font-size: 12px;
  }

  .link-button {
    margin-top: 5px;
    padding: 4px 9px;
    border-radius: 5px;
    color: var(--accent);
    font-size: 11.5px;
    font-weight: 500;
  }

  .link-button:hover {
    background: var(--accent-soft);
  }

  @media (max-width: 900px) {
    .pane-file {
      display: none;
    }

    .mode-switch button span {
      display: none;
    }

    .mode-switch button {
      padding: 0 6px;
    }
  }
</style>
