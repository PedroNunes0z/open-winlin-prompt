<script lang="ts">
  import { onMount } from 'svelte';
  import { FileText, Sparkles } from '@lucide/svelte';
  import { ai } from '$lib/ai-state.svelte';
  import { editor } from '$lib/editor.svelte';
  import { modals } from '$lib/modals.svelte';
  import { aiGenerate } from '$lib/native';
  import { store } from '$lib/workspace.svelte';
  import { wordbook, type WordEntry } from '$lib/wordbook.svelte';
  import Button from './ui/Button.svelte';
  import Dialog from './ui/Dialog.svelte';

  let element = $state<HTMLTextAreaElement | null>(null);
  let text = $state('');
  let currentId = $state('');
  let mention = $state<{ query: string; start: number } | null>(null);
  let mentionPos = $state({ x: 20, y: 0, above: true });
  let wordPos = $state({ x: 20, y: 0, above: true });
  let wordHidden = $state(false);
  let caret = $state(0);
  let suggestion = $state<{ text: string } | null>(null);
  let suggesting = $state(false);
  let selection = $state({ start: 0, end: 0, text: '' });
  let selectionBusy = $state(false);
  let resultOpen = $state(false);
  let resultTitle = $state('Resultado');
  let resultText = $state('');
  let pendingRange = $state<{ start: number; end: number; text: string } | null>(null);
  let suggestTimer: ReturnType<typeof setTimeout> | null = null;

  const prompt = $derived(store.prompt);

  const sizeTokens = { auto: 90, short: 40, medium: 90, long: 200 } as const;

  const wordPrefix = $derived.by(() => {
    if (!text || selection.text.trim() || mention || suggestion || wordHidden) return '';
    const before = text.slice(0, caret);
    const match = /([\p{L}][\p{L}\p{M}\p{N}_'-]{1,32})$/u.exec(before);
    return match?.[1] ?? '';
  });

  const wordCandidates = $derived(wordPrefix ? wordbook.suggest(wordPrefix, 5) : []);

  $effect(() => {
    if (!wordCandidates.length || !element) return;
    const point = caretPoint(element, caret);
    wordPos = { x: point.x, y: point.y, above: point.y > 248 };
  });

  const mentions = $derived.by(() => {
    if (!mention) return [];
    const query = mention.query.toLowerCase();
    const project = store.project;
    const items = [
      ...project.prompts.map((item) => ({ kind: 'prompt' as const, name: item.name, insert: `@${item.name}` })),
      ...project.attachments.map((item) => ({ kind: 'attachment' as const, name: item.name, insert: `@${item.name}` })),
      ...(project.files ?? []).map((file) => ({ kind: 'file' as const, name: file, insert: `@${file}` })),
    ];
    /* Um anexo e um arquivo podem ter o mesmo nome: fica só a primeira referência. */
    const seen = new Set<string>();
    const unique = items.filter((item) => {
      if (seen.has(item.insert)) return false;
      seen.add(item.insert);
      return true;
    });
    return unique.filter((item) => item.name.toLowerCase().includes(query)).slice(0, 7);
  });

  $effect(() => {
    const active = prompt;
    if (active && active.id !== currentId) {
      currentId = active.id;
      text = active.content;
      editor.reset(active.content);
      suggestion = null;
      mention = null;
      selection = { start: 0, end: 0, text: '' };
      caret = 0;
      wordHidden = false;
    }
  });

  onMount(() => {
    if (!element) return;
    editor.register(element, (value) => {
      text = value;
      store.setContent(value);
      scheduleSuggestion();
    });
    return () => editor.unregister();
  });

  function syncSelection() {
    const el = element;
    if (!el) return;
    selection = {
      start: el.selectionStart,
      end: el.selectionEnd,
      text: el.value.slice(el.selectionStart, el.selectionEnd),
    };
    caret = el.selectionStart;
    if (selection.text.trim()) suggestion = null;
    if (mention) placeMention(el.selectionStart);
    editor.refresh();
  }

  const MIRROR_PROPS = [
    'fontFamily',
    'fontSize',
    'fontWeight',
    'fontStyle',
    'letterSpacing',
    'lineHeight',
    'paddingTop',
    'paddingRight',
    'paddingBottom',
    'paddingLeft',
    'textIndent',
    'textTransform',
    'borderTopWidth',
    'borderRightWidth',
    'borderBottomWidth',
    'borderLeftWidth',
  ] as const;

  /** Posição do cursor em pixels, relativa à moldura do editor. */
  function caretPoint(el: HTMLTextAreaElement, index: number): { x: number; y: number } {
    const host = el.parentElement;
    if (!host) return { x: 20, y: 0 };
    const style = getComputedStyle(el);
    const mirror = document.createElement('div');
    for (const prop of MIRROR_PROPS) mirror.style[prop] = style[prop];
    mirror.style.position = 'absolute';
    mirror.style.top = '0';
    mirror.style.left = '0';
    mirror.style.boxSizing = 'border-box';
    /* clientWidth exclui bordas e inclui o padding: é exatamente a largura útil. */
    mirror.style.width = `${el.clientWidth}px`;
    mirror.style.whiteSpace = 'pre-wrap';
    mirror.style.overflowWrap = 'break-word';
    mirror.style.wordBreak = 'normal';
    mirror.style.visibility = 'hidden';
    mirror.style.pointerEvents = 'none';
    mirror.textContent = el.value.slice(0, index);
    const marker = document.createElement('span');
    marker.textContent = '\u200b';
    mirror.appendChild(marker);
    host.appendChild(mirror);
    const hostRect = host.getBoundingClientRect();
    const rect = marker.getBoundingClientRect();
    mirror.remove();
    return {
      x: Math.min(Math.max(8, rect.left - hostRect.left), Math.max(8, host.clientWidth - 308)),
      y: rect.top - hostRect.top - el.scrollTop,
    };
  }

  function placeMention(caret: number) {
    if (!element) return;
    const point = caretPoint(element, caret);
    mentionPos = { x: point.x, y: point.y, above: point.y > 248 };
  }

  function updateMentions(value: string, caret: number) {
    const before = value.slice(0, caret);
    const match = /(?:^|\s)@([\p{L}\w.\- ]{0,28})$/u.exec(before);
    if (!match) {
      mention = null;
      return;
    }
    const at = before.lastIndexOf('@');
    mention = { query: match[1], start: at };
    placeMention(caret);
  }

  function insertMention(insert: string) {
    if (!mention) return;
    const start = mention.start;
    const end = element?.selectionStart ?? start;
    element?.focus();
    element?.setSelectionRange(start, end);
    editor.replaceSelection(`${insert} `);
    mention = null;
    wordHidden = true;
    text = editor.value();
    syncSelection();
  }

  function acceptWord(entry: WordEntry) {
    const el = element;
    if (!el) return;
    const current = el.value;
    const before = current.slice(0, el.selectionStart);
    const match = /([\p{L}][\p{L}\p{M}\p{N}_'-]{1,32})$/u.exec(before);
    if (!match) return;
    const typed = match[1];
    const tail = /^[\p{L}\p{M}\p{N}_'-]*/u.exec(current.slice(el.selectionStart))?.[0] ?? '';
    const start = el.selectionStart - typed.length;
    let replacement = entry.word;
    if (/^\p{Lu}/u.test(typed) && /^\p{Ll}/u.test(replacement)) {
      replacement = replacement.charAt(0).toUpperCase() + replacement.slice(1);
    }
    el.focus();
    el.setSelectionRange(start, el.selectionStart + tail.length);
    editor.replaceSelection(replacement);
    wordHidden = true;
    suggestion = null;
    text = editor.value();
    caret = editor.caret();
    syncSelection();
  }

  function scheduleSuggestion() {
    if (suggestTimer) clearTimeout(suggestTimer);
    if (!ai.available || store.data.ai.when === 'manual') return;
    const delay = store.data.ai.when === 'typing' ? 700 : 1200;
    suggestTimer = setTimeout(() => void requestSuggestion(), delay);
  }

  async function requestSuggestion() {
    if (suggesting || !ai.available) {
      if (!ai.available) store.notify('Ligue a IA local nas configurações e inicie o Ollama.', 'error');
      return;
    }
    const context = editor.contentTail(1400);
    if (context.trim().length < 12) return;
    suggesting = true;
    ai.busy = true;
    try {
      const response = await aiGenerate({
        model: store.data.ai.model,
        system:
          'Você continua prompts em Markdown em português do Brasil. Responda apenas com a continuação, sem repetir o texto enviado, sem cercas de código e sem explicações.',
        prompt: `Continue o texto abaixo exatamente de onde ele para:\n\n${context}`,
        maxTokens: sizeTokens[store.data.ai.size],
        temperature: 0.45,
      });
      const clean = response.replace(/^```[a-z]*\n?|```$/g, '').trim();
      if (clean && editor.value().slice(0, editor.caret()) === text.slice(0, editor.caret())) {
        suggestion = { text: clean.startsWith(context.trimStart()) ? clean.slice(context.trimStart().length).trim() : clean };
      }
    } catch (error) {
      console.error(error);
      ai.lastError = String(error);
      store.notify('A IA local não respondeu desta vez.', 'error');
    } finally {
      suggesting = false;
      ai.busy = false;
    }
  }

  function acceptSuggestion() {
    if (!suggestion) return;
    const suffix = suggestion.text.startsWith('\n') ? suggestion.text : ` ${suggestion.text}`;
    editor.insert(suffix);
    suggestion = null;
    wordHidden = true;
    text = editor.value();
    syncSelection();
  }

  async function runSelectionAction(action: 'reduce' | 'expand' | 'grammar') {
    const target = selection.text.trim();
    if (!target) return;
    const instructions = {
      reduce: 'Reescreva o texto abaixo de forma mais curta, mantendo o sentido. Responda só com o texto final.',
      expand: 'Reescreva o texto abaixo com mais detalhe e clareza, sem inventar fatos. Responda só com o texto final.',
      grammar: 'Corrija gramática, ortografia e pontuação do texto abaixo em português do Brasil, sem mudar o estilo. Responda só com o texto final.',
    } as const;
    const titles = { reduce: 'Versão reduzida', expand: 'Versão ampliada', grammar: 'Texto corrigido' } as const;
    if (!ai.available) {
      store.notify('A IA local precisa estar ligada para revisar a seleção.', 'error');
      return;
    }
    selectionBusy = true;
    ai.busy = true;
    pendingRange = { ...selection };
    try {
      const response = await aiGenerate({
        model: store.data.ai.model,
        system: 'Você é um editor de textos em português do Brasil. Responda apenas com o texto revisado.',
        prompt: `${instructions[action]}\n\n${target}`,
        maxTokens: 320,
        temperature: 0.3,
      });
      resultTitle = titles[action];
      resultText = response.trim();
      resultOpen = true;
    } catch (error) {
      console.error(error);
      store.notify('A IA local não respondeu desta vez.', 'error');
    } finally {
      selectionBusy = false;
      ai.busy = false;
    }
  }

  function applyResult() {
    if (pendingRange) {
      editor.select(pendingRange.start, pendingRange.end);
      editor.replaceSelection(resultText);
      text = editor.value();
    }
    resultOpen = false;
    pendingRange = null;
  }

  /** Depois de desfazer/refazer a lista de @precisa acompanhar o texto novo. */
  function afterHistory(target: HTMLTextAreaElement | null) {
    const el = target ?? element;
    if (!el) return;
    updateMentions(el.value, el.selectionStart);
    wordHidden = false;
    syncSelection();
  }

  function onKeydown(event: KeyboardEvent) {
    const mod = event.ctrlKey || event.metaKey;
    if (mod && !event.altKey && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) editor.redo();
      else editor.undo();
      afterHistory(event.target as HTMLTextAreaElement | null);
      return;
    }
    if (mod && !event.altKey && event.key.toLowerCase() === 'y') {
      event.preventDefault();
      editor.redo();
      afterHistory(event.target as HTMLTextAreaElement | null);
      return;
    }
    if (event.key === 'Tab' && wordCandidates.length && !mention) {
      event.preventDefault();
      acceptWord(wordCandidates[0]);
      return;
    }
    if (event.key === 'Tab' && suggestion) {
      event.preventDefault();
      acceptSuggestion();
      return;
    }
    if (event.key === 'Escape' && mention) {
      event.preventDefault();
      mention = null;
      return;
    }
    if (event.key === 'Escape' && wordCandidates.length) {
      event.preventDefault();
      wordHidden = true;
      return;
    }
    if (event.key === 'Escape' && suggestion) {
      event.preventDefault();
      suggestion = null;
      return;
    }
    if (mention && (event.key === 'Enter' || event.key === 'Tab') && mentions.length) {
      event.preventDefault();
      insertMention(mentions[0].insert);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key === ' ') {
      event.preventDefault();
      void requestSuggestion();
    }
  }
</script>

<section class="pane">
  <header class="pane-head">
    <span class="pane-title">
      <FileText size={13} strokeWidth={1.7} />
      Editor
    </span>
  </header>

  {#if prompt}
    <div class="editor-wrap">
      <textarea
        bind:this={element}
        bind:value={text}
        class="editor"
        spellcheck="false"
        autocapitalize="off"
        autocomplete="off"
        aria-label="Conteúdo do prompt em Markdown"
        placeholder="# Comece a escrever seu prompt&#10;&#10;Digite @ para referenciar um prompt ou anexo."
        oninput={(event) => {
          const el = event.currentTarget;
          caret = el.selectionStart;
          selection = {
            start: el.selectionStart,
            end: el.selectionEnd,
            text: el.value.slice(el.selectionStart, el.selectionEnd),
          };
          wordHidden = false;
          editor.record(el.value, el.selectionStart, el.selectionEnd);
          store.setContent(el.value);
          updateMentions(el.value, el.selectionStart);
          editor.refresh();
          scheduleSuggestion();
        }}
        onkeydown={onKeydown}
        onkeyup={syncSelection}
        onmouseup={syncSelection}
        onclick={syncSelection}
        onselect={syncSelection}
        onblur={() =>
          setTimeout(() => {
            mention = null;
            wordHidden = true;
          }, 150)}
      ></textarea>

      {#if mention && mentions.length}
        <div
          class="mention"
          role="listbox"
          aria-label="Referências"
          data-above={mentionPos.above}
          style:left="{mentionPos.x}px"
          style:top="{mentionPos.y}px"
        >
          <p class="mention-label">Referenciar</p>
          {#each mentions as item (item.insert)}
            <button
              type="button"
              class="mention-row"
              role="option"
              aria-selected="false"
              onclick={() => insertMention(item.insert)}
            >
              <span class="mention-kind">{item.kind === 'prompt' ? 'prompt' : item.kind === 'attachment' ? 'anexo' : 'arquivo'}</span>
              <span class="mention-name">{item.name}</span>
            </button>
          {/each}
        </div>
      {/if}

      {#if wordCandidates.length}
        <div
          class="mention word-suggest"
          role="listbox"
          aria-label="Palavras frequentes"
          data-above={wordPos.above}
          style:left="{wordPos.x}px"
          style:top="{wordPos.y}px"
        >
          <p class="mention-label">Palavras frequentes</p>
          {#each wordCandidates as entry (entry.word)}
            <button
              type="button"
              class="mention-row word-suggest-row"
              role="option"
              aria-selected="false"
              onmousedown={(event) => event.preventDefault()}
              onclick={() => acceptWord(entry)}
            >
              <span class="mention-name">{entry.word}</span>
              <span class="word-count">{entry.count}×</span>
            </button>
          {/each}
          <p class="word-suggest-hint"><kbd>Tab</kbd> completar · <kbd>Esc</kbd> fechar</p>
        </div>
      {/if}

      {#if suggestion}
        <div class="suggestion">
          <div class="suggestion-head">
            <Sparkles size={12} strokeWidth={1.8} />
            <span>Continuação sugerida</span>
            <span class="suggestion-hint"><kbd>Tab</kbd> aceitar · <kbd>Esc</kbd> ignorar</span>
          </div>
          <p class="suggestion-text">{suggestion.text}</p>
          <div class="suggestion-actions">
            <Button size="sm" variant="soft" onclick={acceptSuggestion}>Aceitar</Button>
            <Button size="sm" variant="ghost" onclick={() => (suggestion = null)}>Ignorar</Button>
          </div>
        </div>
      {:else if suggesting}
        <div class="suggestion suggestion--loading">
          <span class="spin"><Sparkles size={12} strokeWidth={1.8} /></span>
          <span>A IA local está lendo o contexto…</span>
        </div>
      {/if}

      {#if selection.text.trim() && !suggestion && !resultOpen}
        <div class="selection-tools" role="toolbar" aria-label="Revisar seleção com a IA local">
          <span class="selection-count">{selection.text.trim().split(/\s+/).length} palavras</span>
          <span class="selection-sep"></span>
          <button type="button" onclick={() => runSelectionAction('reduce')} disabled={selectionBusy}>Reduzir</button>
          <button type="button" onclick={() => runSelectionAction('expand')} disabled={selectionBusy}>Aumentar</button>
          <button type="button" onclick={() => runSelectionAction('grammar')} disabled={selectionBusy}>
            Corrigir gramática
          </button>
          {#if selectionBusy}<span class="selection-spinner">…</span>{/if}
        </div>
      {/if}
    </div>
  {:else}
    <div class="empty">
      <div class="empty-mark"><FileText size={22} strokeWidth={1.4} /></div>
      <h2>Nenhum prompt aberto</h2>
      <p>Escolha um prompt na lateral ou crie um novo para escrever.</p>
      <Button variant="primary" onclick={() => (modals.createPrompt = true)}>Criar prompt</Button>
    </div>
  {/if}
</section>

<Dialog bind:open={resultOpen} title={resultTitle} description="Revise o resultado antes de aplicar na seleção.">
  <textarea class="field field-area result" rows="9" bind:value={resultText}></textarea>
  <div class="dialog-actions">
    <Button variant="ghost" onclick={() => (resultOpen = false)}>Descartar</Button>
    <Button variant="primary" onclick={applyResult}>Substituir seleção</Button>
  </div>
</Dialog>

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
    justify-content: space-between;
    gap: 12px;
    height: 32px;
    padding: 0 12px;
    border-bottom: 1px solid var(--border);
    background: var(--surface-2);
    flex: none;
  }

  .pane-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 11.5px;
    font-weight: 500;
    color: var(--foreground);
  }


  .editor-wrap {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
  }

  .editor {
    flex: 1;
    width: 100%;
    height: 100%;
    min-height: 0;
    box-sizing: border-box;
    resize: none;
    border: 0;
    outline: none;
    padding: 22px 26px 40px;
    background: var(--surface);
    color: var(--foreground);
    font-family: var(--font-mono);
    font-size: 13px;
    line-height: 1.72;
    tab-size: 2;
    caret-color: var(--accent);
  }

  .editor::placeholder {
    color: color-mix(in srgb, var(--muted-foreground) 65%, transparent);
  }

  /* A lista abre acima do cursor, ancorada na posição medida do caret. */
  .mention {
    position: absolute;
    width: min(300px, calc(100% - 16px));
    max-height: 240px;
    overflow-y: auto;
    padding: 5px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: var(--shadow-panel);
    z-index: 5;
  }

  .mention[data-above='true'] {
    transform: translateY(calc(-100% - 10px));
  }

  .mention[data-above='false'] {
    transform: translateY(10px);
  }

  .mention-label {
    margin: 3px 7px 5px;
    font-family: var(--font-mono);
    font-size: 9.5px;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--muted-foreground);
  }

  .mention-row {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 5px 7px;
    border-radius: 5px;
    text-align: left;
  }

  .mention-row:hover {
    background: var(--accent-soft);
  }

  .mention-kind {
    font-family: var(--font-mono);
    font-size: 9px;
    color: var(--muted-foreground);
    border: 1px solid var(--border);
    border-radius: 3px;
    padding: 1px 4px;
    flex: none;
  }

  .mention-name {
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .word-suggest {
    width: min(260px, calc(100% - 16px));
  }

  .word-suggest-row {
    justify-content: space-between;
  }

  .word-count {
    flex: none;
    font-family: var(--font-mono);
    font-size: 9.5px;
    color: var(--muted-foreground);
  }

  .word-suggest-hint {
    margin: 5px 7px 2px;
    font-size: 9.5px;
    color: var(--muted-foreground);
  }

  .suggestion {
    position: absolute;
    left: 20px;
    right: 20px;
    bottom: 56px;
    padding: 10px 12px;
    border: 1px solid var(--border-strong);
    border-left: 3px solid var(--marker);
    border-radius: 8px;
    background: var(--surface-2);
    box-shadow: 0 10px 24px -16px rgb(20 24 20 / 0.5);
    z-index: 4;
  }

  .suggestion--loading {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 11.5px;
    color: var(--muted-foreground);
  }

  .suggestion-head {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 10.5px;
    color: var(--muted-foreground);
  }

  .suggestion-hint {
    margin-left: auto;
    font-size: 10px;
  }

  .suggestion-text {
    margin: 7px 0 9px;
    font-family: var(--font-mono);
    font-size: 12px;
    line-height: 1.6;
    color: var(--foreground);
    max-height: 120px;
    overflow-y: auto;
    white-space: pre-wrap;
  }

  .suggestion-actions {
    display: flex;
    gap: 6px;
  }

  .selection-tools {
    position: absolute;
    left: 50%;
    bottom: 16px;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 4px 6px;
    background: var(--surface);
    border: 1px solid var(--border-strong);
    border-radius: 8px;
    box-shadow: 0 12px 30px -18px rgb(20 24 20 / 0.55);
    max-width: calc(100% - 32px);
    z-index: 3;
  }

  .selection-tools button {
    padding: 4px 8px;
    border-radius: 4px;
    font-size: 11.5px;
    color: var(--foreground);
  }

  .selection-tools button:hover {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .selection-tools button:disabled {
    opacity: 0.45;
  }

  .selection-count {
    font-family: var(--font-mono);
    font-size: 9.5px;
    color: var(--muted-foreground);
    padding: 0 5px;
    white-space: nowrap;
  }

  .selection-sep {
    width: 1px;
    height: 14px;
    background: var(--border);
  }

  .selection-spinner {
    font-size: 11px;
    color: var(--muted-foreground);
    padding-left: 4px;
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
    margin-bottom: 4px;
  }

  .empty h2 {
    margin: 0;
    font-family: var(--font-serif);
    font-size: 20px;
    font-weight: 500;
  }

  .empty p {
    margin: 0 0 6px;
    color: var(--muted-foreground);
    font-size: 12.5px;
    max-width: 34ch;
  }

  .result {
    font-family: var(--font-mono);
    font-size: 12.5px;
    line-height: 1.6;
  }

  .dialog-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 14px;
  }

  .spin {
    display: grid;
    place-items: center;
    animation: pulse 1s ease-in-out infinite;
  }

  @keyframes pulse {
    50% {
      opacity: 0.35;
    }
  }
</style>
