<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import {
    AlertTriangle,
    Check,
    Code,
    Copy,
    Eye,
    FileDown,
    ListTree,
    Printer,
    Table2,
  } from '@lucide/svelte';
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
  import { buildMarkdownHtml, printMarkdownPdf } from '$lib/export';
  import { extractMarkdownHeadings, renderMarkdown, type MarkdownHeading } from '$lib/markdown';
  import { editor } from '$lib/editor.svelte';
  import { saveTextAs } from '$lib/native';
  import { store } from '$lib/workspace.svelte';
  import FileKindBadge from './FileKindBadge.svelte';
  import CodeView from './preview/CodeView.svelte';
  import CsvTable from './preview/CsvTable.svelte';
  import JsonTree from './preview/JsonTree.svelte';
  import StructuredTools from './preview/StructuredTools.svelte';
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

  let docEl = $state<HTMLDivElement | null>(null);
  let outlineOpen = $state(true);
  let exporting = $state(false);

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
  const headings = $derived<MarkdownHeading[]>(kind === 'md' ? extractMarkdownHeadings(content) : []);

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

  /** Edições da prévia sincronizam o editor sem puxar o foco para o textarea. */
  function applyContent(next: string): void {
    editor.setValueQuiet(next);
    store.setContent(next);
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
    const box = (event.target as HTMLElement).closest<HTMLInputElement>(
      'input[type="checkbox"][data-task-line]',
    );
    if (box) {
      onMarkdownClick(event);
      return;
    }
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
  const showOutline = $derived(kind === 'md' && headings.length > 1);
  const structuredKind = $derived(kind === 'json' || kind === 'yaml' || kind === 'xml');

  /** Mermaid troca o texto do bloco pelo SVG; roda depois de cada render. */
  async function drawMermaid(): Promise<void> {
    const element = docEl;
    if (!element) return;
    const blocks = [...element.querySelectorAll<HTMLElement>('[data-mermaid="true"]')];
    if (blocks.length === 0) return;
    try {
      const { default: mermaid } = await import('mermaid');
      const dark = document.documentElement.dataset.theme === 'dark';
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: dark ? 'dark' : 'neutral',
        fontFamily: 'IBM Plex Sans, system-ui, sans-serif',
      });
      for (const [index, block] of blocks.entries()) {
        const code = block.dataset.source ?? block.textContent ?? '';
        block.dataset.source = code;
        try {
          const { svg } = await mermaid.render(`mermaid-${Date.now()}-${index}`, code);
          block.innerHTML = svg;
          block.dataset.rendered = 'true';
        } catch (error) {
          block.dataset.error = 'true';
          block.textContent = `Diagrama inválido: ${error instanceof Error ? error.message : String(error)}`;
        }
      }
    } catch {
      // Sem Mermaid disponível, o bloco continua como texto do diagrama.
    }
  }

  /** Clicar na caixa grava [x]/[ ] na linha certa do arquivo. */
  function onMarkdownClick(event: MouseEvent): void {
    const box = (event.target as HTMLElement).closest<HTMLInputElement>('input[type="checkbox"][data-task-line]');
    if (!box) return;
    const line = Number.parseInt(box.dataset.taskLine ?? '', 10);
    if (!Number.isFinite(line)) return;
    event.preventDefault();
    const lines = content.replace(/\r\n?/g, '\n').split('\n');
    const source = lines[line];
    if (source === undefined) return;
    const next = source.replace(/^(\s*(?:[-*+]|\d{1,9}[.)])\s+\[)([ xX])(\])/, (_all, head, mark, tail) =>
      `${head}${mark.toLowerCase() === 'x' ? ' ' : 'x'}${tail}`,
    );
    if (next === source) return;
    lines[line] = next;
    applyContent(lines.join('\n'));
    void tick().then(() => drawMermaid());
  }

  function jumpToHeading(heading: MarkdownHeading): void {
    const target = docEl?.querySelector<HTMLElement>(`[id="${CSS.escape(heading.id)}"]`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function liveExport(): string {
    return docEl?.innerHTML ?? html;
  }

  async function exportHtml(): Promise<void> {
    if (!prompt) return;
    exporting = true;
    try {
      const document_ = buildMarkdownHtml({
        title,
        bodyHtml: liveExport(),
        source: prompt.content,
      });
      await saveTextAs(document_, `${title || 'documento'}.html`);
    } finally {
      exporting = false;
    }
  }

  async function exportPdf(): Promise<void> {
    if (!prompt) return;
    exporting = true;
    try {
      await printMarkdownPdf(title || 'Documento', liveExport());
    } finally {
      exporting = false;
    }
  }

  $effect(() => {
    // O HTML muda a cada edição; o Mermaid desenha depois da atualização do DOM.
    void html;
    if (kind !== 'md') return;
    void tick().then(() => drawMermaid());
  });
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

        {#if showOutline}
          <button
            type="button"
            class="copy-all"
            aria-pressed={outlineOpen}
            title={outlineOpen ? 'Ocultar sumário' : 'Mostrar sumário'}
            aria-label={outlineOpen ? 'Ocultar sumário' : 'Mostrar sumário'}
            onclick={() => (outlineOpen = !outlineOpen)}
          >
            <ListTree size={13} strokeWidth={1.8} />
          </button>
        {/if}

        {#if kind === 'md'}
          <button
            type="button"
            class="copy-all"
            title="Exportar como HTML"
            aria-label="Exportar como HTML"
            disabled={exporting}
            onclick={() => void exportHtml()}
          >
            <FileDown size={13} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            class="copy-all"
            title="Imprimir ou salvar como PDF"
            aria-label="Imprimir ou salvar como PDF"
            disabled={exporting}
            onclick={() => void exportPdf()}
          >
            <Printer size={13} strokeWidth={1.8} />
          </button>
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
    {#if structuredKind && mode === 'visual'}
      <StructuredTools text={content} {kind} onchange={applyContent} />
    {/if}

    <div class="preview-body" data-markdown={kind === 'md'}>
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
        <div class="markdown-layout" data-outline={showOutline && outlineOpen}>
          {#if showOutline && outlineOpen}
            <nav class="toc" aria-label="Sumário do documento">
              <p class="toc-label">Sumário</p>
              <ul>
                {#each headings as heading (heading.id)}
                  <li data-level={Math.min(heading.level, 4)}>
                    <button type="button" onclick={() => jumpToHeading(heading)} title={heading.text}>
                      {heading.text}
                    </button>
                  </li>
                {/each}
              </ul>
            </nav>
          {/if}
          <div class="reading" use:copyCodes>
            <div class="doc" bind:this={docEl}>
              {@html html}
            </div>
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
        <CsvTable text={content} name={prompt.name} onchange={applyContent} />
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
    container-type: inline-size;
  }

  .markdown-layout {
    flex: 1;
    min-height: 0;
    display: flex;
    overflow: hidden;
  }

  .toc {
    flex: none;
    width: 160px;
    overflow-y: auto;
    padding: 18px 6px 32px 10px;
    /* A mesma hairline das outras divisões do app (cabeçalhos, calha do
       editor, divisória editor/prévia): um traço mais forte aqui destacava
       a coluna como uma moldura fora do padrão. O fundo sólido do sumário
       já separa os dois lados. A classe se chama `toc`: o nome anterior
       colidia com uma utility do Tailwind de contorno de 1px e gerava uma
       linha clara na cor do texto ao redor da coluna. */
    border-right: 1px solid var(--border);
    background: var(--surface-2);
  }

  .toc-label {
    margin: 0 0 6px 5px;
    font-family: var(--font-mono);
    font-size: 9px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--muted-foreground);
  }

  .toc ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .toc button {
    display: block;
    width: 100%;
    padding: 3px 6px;
    border-radius: 4px;
    text-align: left;
    font-size: 11px;
    line-height: 1.35;
    color: var(--muted-foreground);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .toc button:hover {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .toc li[data-level='2'] button {
    padding-left: 14px;
    font-size: 10.5px;
  }

  .toc li[data-level='3'] button,
  .toc li[data-level='4'] button {
    padding-left: 24px;
    font-size: 10px;
    opacity: 0.85;
  }

  .markdown-layout .reading {
    flex: 1;
    min-width: 0;
  }

  .doc :global(.mermaid) {
    display: flex;
    justify-content: center;
    margin: 1em 0;
    padding: 10px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--surface-2);
    overflow-x: auto;
  }

  .doc :global(.mermaid[data-error='true']) {
    justify-content: flex-start;
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--danger);
    white-space: pre-wrap;
  }

  .doc :global(.mermaid svg) {
    max-width: 100%;
    height: auto;
  }

  .doc :global(li.task-list-item input[type='checkbox']) {
    cursor: pointer;
  }

  /* A prévia ocupa metade da janela por padrão; o sumário só sai em telas bem estreitas. */
  @container (max-width: 460px) {
    .toc {
      display: none;
    }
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
