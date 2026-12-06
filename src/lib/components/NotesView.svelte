<script lang="ts">
  import {
    Bell,
    Bold,
    Eye,
    Heading2,
    Italic,
    List,
    ListChecks,
    Pencil,
    Plus,
    StickyNote,
    Trash2,
  } from '@lucide/svelte';
  import { renderMarkdown } from '$lib/markdown';
  import { modals } from '$lib/modals.svelte';
  import { store } from '$lib/workspace.svelte';
  import type { PaperColor } from '$lib/types';
  import { formatDateTime } from '$lib/utils';
  import Button from './ui/Button.svelte';

  const papers: { value: PaperColor; label: string; swatch: string }[] = [
    { value: 'cream', label: 'Papel', swatch: '#f3ecd8' },
    { value: 'rose', label: 'Rosa', swatch: '#f2e0e2' },
    { value: 'mint', label: 'Verde', swatch: '#dfeee1' },
    { value: 'sky', label: 'Azul', swatch: '#dfe9f2' },
    { value: 'lilac', label: 'Lilás', swatch: '#e8e2f1' },
    { value: 'sand', label: 'Areia', swatch: '#eee2cd' },
  ];

  const project = $derived(store.project);
  const note = $derived(store.activeNote);

  let area = $state<HTMLTextAreaElement | null>(null);
  let mode = $state<'write' | 'read'>('write');

  const html = $derived(note ? renderMarkdown(note.text) : '');

  const titleOf = (text: string, index: number) => {
    const first = text.split('\n').find((line) => line.trim());
    const clean = first
      ?.trim()
      .replace(/^#+\s*/, '')
      .replace(/^[-*+]\s*(\[[ xX]\]\s*)?/, '')
      .replace(/\*\*|__|`/g, '');
    return clean || `Nota ${index + 1}`;
  };

  /** Primeira linha de corpo, sem marcação, para dar contexto na lista. */
  const snippetOf = (text: string) => {
    const lines = text.split('\n').filter((line) => line.trim());
    if (lines.length < 2) return '';
    return lines
      .slice(1)
      .map((line) =>
        line
          .replace(/^#{1,6}\s+/, '')
          .replace(/^\s*(?:[-+*]|\d{1,9}[.)])\s+/, ''),
      )
      .join(' ')
      .replace(/[*_`>#~\[\]]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 90);
  };

  const isOverdue = (iso: string) => {
    if (!iso) return false;
    const time = new Date(iso).getTime();
    return Number.isFinite(time) && time < Date.now();
  };

  function grow() {
    const el = area;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }

  $effect(() => {
    const current = note;
    if (!current || mode !== 'write') return;
    void current.text;
    requestAnimationFrame(grow);
  });

  function apply(next: string, selectionStart: number, selectionEnd: number) {
    const current = note;
    if (!current) return;
    current.text = next;
    store.updateNote(current.id, {});
    requestAnimationFrame(() => {
      const el = area;
      grow();
      if (!el) return;
      el.focus();
      el.setSelectionRange(selectionStart, selectionEnd);
    });
  }

  function surround(before: string, after = before) {
    const el = area;
    const current = note;
    if (!el || !current) return;
    const { selectionStart: start, selectionEnd: end, value } = el;
    const selected = value.slice(start, end) || 'texto';
    const next = `${value.slice(0, start)}${before}${selected}${after}${value.slice(end)}`;
    apply(next, start + before.length, start + before.length + selected.length);
  }

  function prefix(mark: string) {
    const el = area;
    const current = note;
    if (!el || !current) return;
    const { selectionStart: start, selectionEnd: end, value } = el;
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const block = value.slice(lineStart, end) || '';
    const lines = block.split('\n');
    const next = `${value.slice(0, lineStart)}${lines.map((line) => `${mark}${line}`).join('\n')}${value.slice(end)}`;
    apply(next, start + mark.length, end + mark.length * lines.length);
  }

  const formatters = [
    { label: 'Negrito', icon: Bold, run: () => surround('**') },
    { label: 'Itálico', icon: Italic, run: () => surround('*') },
    { label: 'Título', icon: Heading2, run: () => prefix('## ') },
    { label: 'Marcadores', icon: List, run: () => prefix('- ') },
    { label: 'Tarefa', icon: ListChecks, run: () => prefix('- [ ] ') },
  ];
</script>

<div class="view">
  <header class="view-head">
    <div>
      <h2>Notas e lembretes</h2>
      <p>{project.notes.length} {project.notes.length === 1 ? 'nota' : 'notas'} neste projeto</p>
    </div>
    <Button variant="primary" size="sm" onclick={() => store.addNote()}>
      <Plus size={14} strokeWidth={2} /> Nova nota
    </Button>
  </header>

  {#if project.notes.length === 0}
    <div class="empty">
      <div class="empty-mark"><StickyNote size={22} strokeWidth={1.4} /></div>
      <h3>Sem notas por aqui</h3>
      <p>Guarde uma ideia solta, um lembrete ou um rascunho que ainda não virou arquivo.</p>
      <Button variant="primary" onclick={() => store.addNote()}>Criar a primeira nota</Button>
    </div>
  {:else}
    <div class="layout">
      <aside class="list" aria-label="Notas">
        {#each project.notes as item, index (item.id)}
          <button
            type="button"
            class="list-row"
            data-active={note?.id === item.id}
            onclick={() => {
              mode = 'write';
              store.selectNote(item.id);
            }}
          >
            <span class="list-title">{titleOf(item.text, index)}</span>
            {#if snippetOf(item.text)}
              <span class="list-snippet">{snippetOf(item.text)}</span>
            {/if}
            {#if item.remindAt}
              <span class="list-remind" data-overdue={isOverdue(item.remindAt)}>
                <Bell size={10} strokeWidth={1.8} />
                {formatDateTime(item.remindAt)}
              </span>
            {:else}
              <span class="list-meta">{new Date(item.updatedAt).toLocaleDateString('pt-BR')}</span>
            {/if}
          </button>
        {/each}
      </aside>

      {#if note}
        <section class="sheet-wrap">
          <div class="sheet-tools">
            <div class="formats" role="toolbar" aria-label="Formatação da nota">
              {#each formatters as formatter (formatter.label)}
                <button
                  type="button"
                  title={`${formatter.label} (Markdown)`}
                  aria-label={formatter.label}
                  onclick={formatter.run}
                  disabled={mode === 'read'}
                >
                  <formatter.icon size={13} strokeWidth={1.8} />
                </button>
              {/each}
            </div>
            <span class="tool-sep"></span>
            <div class="papers" role="group" aria-label="Cor do papel">
              {#each papers as paper (paper.value)}
                <button
                  type="button"
                  class="paper-swatch"
                  style:--swatch={paper.swatch}
                  data-active={note.paper === paper.value}
                  title={paper.label}
                  aria-label={paper.label}
                  onclick={() => store.updateNote(note.id, { paper: paper.value })}
                ></button>
              {/each}
            </div>
            <span class="tool-sep"></span>
            <label class="remind">
              <Bell size={12} strokeWidth={1.7} />
              <input
                type="datetime-local"
                value={note.remindAt}
                aria-label="Lembrete"
                onchange={(event) => {
                  const input = event.currentTarget as HTMLInputElement;
                  store.updateNote(note.id, { remindAt: input.value });
                }}
              />
            </label>
            <div class="tool-end">
              <button
                type="button"
                class="tool-toggle"
                data-active={mode === 'read'}
                title={mode === 'read' ? 'Voltar a escrever' : 'Ver como Markdown'}
                onclick={() => {
                  mode = mode === 'write' ? 'read' : 'write';
                  if (mode === 'write') requestAnimationFrame(grow);
                }}
              >
                {#if mode === 'read'}
                  <Pencil size={12} strokeWidth={1.8} /> Editar
                {:else}
                  <Eye size={12} strokeWidth={1.8} /> Ver
                {/if}
              </button>
              <button
                type="button"
                class="delete"
                title="Excluir nota"
                aria-label="Excluir nota"
                onclick={() =>
                  modals.ask({
                    title: 'Excluir nota?',
                    message: 'O texto desta nota será perdido.',
                    confirmLabel: 'Excluir nota',
                    action: () => store.deleteNote(note.id),
                  })}
              >
                <Trash2 size={13} strokeWidth={1.7} />
              </button>
            </div>
          </div>

          {#if mode === 'read'}
            <div class="paper paper--read" data-paper={note.paper}>
              <div class="paper-gutter" aria-hidden="true"></div>
              <div class="doc note-doc selectable">
                {#if note.text.trim()}
                  {@html html}
                {:else}
                  <p class="note-empty">Esta nota está vazia. Volte a editar para escrever.</p>
                {/if}
              </div>
            </div>
          {:else}
            <div class="paper" data-paper={note.paper}>
              <div class="paper-gutter" aria-hidden="true"></div>
              <textarea
                bind:this={area}
                class="note-text"
                bind:value={note.text}
                placeholder="Escreva aqui… Use **negrito**, *itálico* e listas com - ou - [ ]."
                aria-label="Conteúdo da nota"
                oninput={() => {
                  store.updateNote(note.id, {});
                  grow();
                }}
              ></textarea>
            </div>
          {/if}

          {#if note.remindAt}
            <p class="remind-note" data-overdue={isOverdue(note.remindAt)}>
              {isOverdue(note.remindAt) ? 'Venceu em' : 'Lembrete para'} {formatDateTime(note.remindAt)}
            </p>
          {/if}
        </section>
      {/if}
    </div>
  {/if}
</div>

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
    padding: 18px 24px 14px;
    border-bottom: 1px solid var(--border);
    flex: none;
  }

  .view-head h2 {
    margin: 0;
    font-family: var(--font-serif);
    font-size: 21px;
    font-weight: 500;
    letter-spacing: -0.015em;
  }

  .view-head p {
    margin: 2px 0 0;
    font-size: 11.5px;
    color: var(--muted-foreground);
  }

  .layout {
    display: flex;
    flex: 1;
    min-height: 0;
  }

  .list {
    width: 244px;
    flex: none;
    border-right: 1px solid var(--border);
    overflow-y: auto;
    padding: 8px;
    background: var(--surface-2);
  }

  .list-row {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 3px;
    width: 100%;
    padding: 9px 10px;
    border-radius: 6px;
    text-align: left;
  }

  .list-row:hover {
    background: var(--surface);
  }

  .list-row[data-active='true'] {
    background: var(--surface);
    box-shadow: inset 2px 0 0 var(--marker);
  }

  .list-title {
    font-size: 12px;
    font-weight: 500;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .list-snippet {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    font-size: 10.5px;
    line-height: 1.45;
    color: color-mix(in srgb, var(--muted-foreground) 85%, transparent);
  }

  .list-meta,
  .list-remind {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-family: var(--font-mono);
    font-size: 9.5px;
    color: var(--muted-foreground);
  }

  .list-remind[data-overdue='true'] {
    color: var(--danger);
  }

  .sheet-wrap {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 14px 24px 28px;
    overflow-y: auto;
  }

  .sheet-tools {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    max-width: 760px;
    margin-bottom: 10px;
    flex: none;
  }

  .formats {
    display: flex;
    align-items: center;
    gap: 1px;
  }

  .formats button {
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

  .formats button:hover:not(:disabled) {
    background: var(--muted);
    color: var(--foreground);
  }

  .formats button:disabled {
    opacity: 0.35;
  }

  .tool-sep {
    width: 1px;
    height: 15px;
    background: var(--border);
    flex: none;
  }

  .papers {
    display: flex;
    gap: 5px;
  }

  .paper-swatch {
    width: 16px;
    height: 16px;
    border-radius: 4px;
    background: var(--swatch);
    border: 1px solid rgb(0 0 0 / 0.12);
  }

  .paper-swatch[data-active='true'] {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .remind {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--muted-foreground);
  }

  .remind input {
    height: 24px;
    padding: 0 6px;
    border: 1px solid var(--border);
    border-radius: 5px;
    background: var(--surface);
    color: var(--foreground);
    font-family: var(--font-mono);
    font-size: 10.5px;
  }

  .tool-end {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-left: auto;
  }

  .tool-toggle {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 24px;
    padding: 0 8px;
    border-radius: 5px;
    border: 1px solid var(--border);
    color: var(--muted-foreground);
    font-size: 11px;
  }

  .tool-toggle:hover {
    background: var(--muted);
    color: var(--foreground);
  }

  .tool-toggle[data-active='true'] {
    background: var(--accent-soft);
    border-color: transparent;
    color: var(--accent);
  }

  .delete {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 4px;
    color: var(--muted-foreground);
  }

  .delete:hover {
    background: var(--danger-soft);
    color: var(--danger);
  }

  /*
   * Papel pautado: entrelinha de 30px e a regra logo abaixo da linha de base.
   * O ritmo das regras é o mesmo das linhas de texto, então nada desalinha
   * quando a nota cresce.
   */
  .paper {
    --line: 30px;
    --pad-top: 14px;
    --rule-at: 21px;
    --rule-color: color-mix(in srgb, var(--paper-ink) 16%, transparent);
    position: relative;
    display: flex;
    width: 100%;
    max-width: 760px;
    margin-bottom: 12px;
    border-radius: 5px;
    border: 1px solid color-mix(in srgb, var(--paper-ink) 13%, transparent);
    background-color: var(--paper-bg);
    box-shadow:
      0 1px 2px rgb(20 24 20 / 0.1),
      0 24px 40px -30px rgb(20 24 20 / 0.55);
    overflow: hidden;
  }

  /* A primeira regra já cai na primeira linha; não sobra traço no topo da folha. */
  .paper::before {
    content: '';
    position: absolute;
    inset: var(--pad-top) 0 0;
    z-index: 0;
    pointer-events: none;
    background-image: repeating-linear-gradient(
      to bottom,
      transparent 0 calc(var(--rule-at) - 1px),
      var(--rule-color) calc(var(--rule-at) - 1px) var(--rule-at),
      transparent var(--rule-at) var(--line)
    );
  }

  .paper-gutter {
    position: relative;
    z-index: 1;
    flex: none;
    width: 36px;
    background: linear-gradient(
      to right,
      transparent 30px,
      rgb(190 70 60 / 0.3) 30px,
      rgb(190 70 60 / 0.3) 31px,
      transparent 31px
    );
  }

  .paper[data-paper='cream'] {
    --paper-bg: #f6f0dd;
    --paper-ink: #2b2a20;
  }

  .paper[data-paper='rose'] {
    --paper-bg: #f5e3e4;
    --paper-ink: #332527;
  }

  .paper[data-paper='mint'] {
    --paper-bg: #e3f0e5;
    --paper-ink: #1f2f25;
  }

  .paper[data-paper='sky'] {
    --paper-bg: #e3edf5;
    --paper-ink: #1e2c36;
  }

  .paper[data-paper='lilac'] {
    --paper-bg: #ebe5f3;
    --paper-ink: #292434;
  }

  .paper[data-paper='sand'] {
    --paper-bg: #f0e4cf;
    --paper-ink: #31291d;
  }

  :global([data-theme='dark']) .paper {
    --rule-color: rgb(255 255 255 / 0.09);
  }

  :global([data-theme='dark']) .paper-gutter {
    background: linear-gradient(
      to right,
      transparent 30px,
      rgb(226 120 108 / 0.35) 30px,
      rgb(226 120 108 / 0.35) 31px,
      transparent 31px
    );
  }

  .note-text {
    position: relative;
    z-index: 1;
    flex: 1;
    min-width: 0;
    min-height: 300px;
    padding: var(--pad-top) 26px 26px 16px;
    border: 0;
    background: transparent;
    resize: none;
    overflow: hidden;
    color: var(--paper-ink);
    font-family: var(--font-serif);
    font-size: 16px;
    line-height: var(--line);
    outline: none;
    caret-color: var(--accent);
  }

  .note-text::placeholder {
    color: color-mix(in srgb, var(--paper-ink) 42%, transparent);
  }

  /* A prova continua sendo a mesma folha pautada, agora legível. */
  .paper--read {
    min-height: 300px;
  }

  .note-doc {
    position: relative;
    z-index: 1;
    flex: 1;
    min-width: 0;
    padding: var(--pad-top) 28px 30px 16px;
    color: var(--paper-ink);
    font-family: var(--font-serif);
    font-size: 16px;
    line-height: var(--line);
    max-width: none;
  }

  .note-doc :global(p) {
    margin: 0 0 8px;
    line-height: var(--line);
  }

  .note-doc :global(li) {
    line-height: var(--line);
  }

  .note-doc :global(h1),
  .note-doc :global(h2),
  .note-doc :global(h3),
  .note-doc :global(h4),
  .note-doc :global(h5) {
    line-height: var(--line);
  }

  .note-doc :global(h1),
  .note-doc :global(h2),
  .note-doc :global(h3),
  .note-doc :global(h4) {
    color: var(--paper-ink);
  }

  .note-doc :global(a) {
    color: color-mix(in srgb, var(--accent) 78%, #000);
  }

  .note-doc :global(blockquote) {
    background: color-mix(in srgb, var(--paper-bg) 55%, #fff);
  }

  .note-doc :global(code) {
    background: color-mix(in srgb, var(--paper-bg) 60%, #000 8%);
    border-color: rgb(0 0 0 / 0.1);
  }

  .note-empty {
    margin: 0;
    color: color-mix(in srgb, var(--paper-ink) 55%, transparent);
    font-style: italic;
  }

  .remind-note {
    width: 100%;
    max-width: 760px;
    margin: 0;
    font-family: var(--font-mono);
    font-size: 10.5px;
    color: var(--muted-foreground);
  }

  .remind-note[data-overdue='true'] {
    color: var(--danger);
  }

  .empty {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 40px;
    text-align: center;
  }

  .empty-mark {
    display: grid;
    place-items: center;
    width: 46px;
    height: 46px;
    border-radius: 12px;
    background: var(--accent-soft);
    color: var(--accent);
  }

  .empty h3 {
    margin: 4px 0 0;
    font-family: var(--font-serif);
    font-size: 20px;
    font-weight: 500;
  }

  .empty p {
    margin: 0 0 6px;
    max-width: 40ch;
    font-size: 12.5px;
    color: var(--muted-foreground);
  }
</style>
