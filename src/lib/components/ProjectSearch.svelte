<script lang="ts">
  import { Search } from '@lucide/svelte';
  import { tick } from 'svelte';
  import { editor } from '$lib/editor.svelte';
  import { modals } from '$lib/modals.svelte';
  import { store } from '$lib/workspace.svelte';
  import Button from './ui/Button.svelte';
  import Dialog from './ui/Dialog.svelte';

  interface Match {
    index: number;
    line: number;
    text: string;
  }

  interface Group {
    id: string;
    name: string;
    matches: Match[];
  }

  let query = $state('');
  let replacement = $state('');
  let matchCase = $state(false);
  let input = $state<HTMLInputElement | null>(null);

  const escaped = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  /** Todas as ocorrências no projeto, agrupadas por arquivo. */
  const groups = $derived.by<Group[]>(() => {
    const needle = query.trim();
    if (!needle) return [];
    const pattern = new RegExp(escaped(needle), matchCase ? 'g' : 'gi');
    const found: Group[] = [];
    for (const prompt of store.project.prompts) {
      const content = prompt.content;
      const matches: Match[] = [];
      for (const match of content.matchAll(pattern)) {
        const index = match.index ?? 0;
        const lineStart = content.lastIndexOf('\n', index - 1) + 1;
        let lineEnd = content.indexOf('\n', index);
        if (lineEnd === -1) lineEnd = content.length;
        matches.push({
          index,
          line: content.slice(0, index).split('\n').length,
          text: content.slice(lineStart, lineEnd).trim().slice(0, 160),
        });
      }
      if (matches.length) found.push({ id: prompt.id, name: prompt.name, matches });
    }
    return found;
  });

  const total = $derived(groups.reduce((sum, group) => sum + group.matches.length, 0));

  /** Abre o arquivo na linha da ocorrência. */
  function open(match: Match): void {
    const group = groups.find((item) => item.matches.includes(match));
    if (!group) return;
    store.openPrompt(group.id);
    modals.projectSearch = false;
    void tick().then(() => {
      editor.select(match.index, match.index + query.trim().length);
    });
  }

  /** Troca todas as ocorrências de uma vez, mantendo os arquivos abertos em dia. */
  function replaceAll(): void {
    const needle = query.trim();
    if (!needle || !total) return;
    const pattern = new RegExp(escaped(needle), matchCase ? 'g' : 'gi');
    const activeId = store.data.activePromptId;
    let changed = 0;
    for (const prompt of store.project.prompts) {
      const next = prompt.content.replace(pattern, replacement);
      if (next === prompt.content) continue;
      changed += 1;
      prompt.content = next;
      prompt.updatedAt = new Date().toISOString();
      if (prompt.id === activeId) editor.setValue(next);
    }
    if (!changed) return;
    store.save();
    store.notify(
      total === 1 ? '1 ocorrência substituída.' : `${total} ocorrências substituídas em ${changed} arquivo(s).`,
    );
  }

  $effect(() => {
    if (!modals.projectSearch) return;
    void tick().then(() => input?.focus());
  });
</script>

<Dialog
  bind:open={modals.projectSearch}
  title="Buscar no projeto"
  description="Localiza e substitui em todos os arquivos do projeto aberto."
>
  {#snippet children()}
    <div class="fields">
      <div class="row">
        <Search size={13} strokeWidth={1.8} />
        <input
          bind:this={input}
          class="field"
          type="text"
          placeholder="Localizar"
          aria-label="Localizar no projeto"
          bind:value={query}
        />
        <button
          type="button"
          class="case"
          class:active={matchCase}
          aria-pressed={matchCase}
          title="Diferenciar maiúsculas e minúsculas"
          onclick={() => (matchCase = !matchCase)}
        >
          Aa
        </button>
      </div>
      <input
        class="field field--replace"
        type="text"
        placeholder="Substituir por"
        aria-label="Substituir no projeto"
        bind:value={replacement}
      />
    </div>

    <div class="results" aria-live="polite">
      {#if !query.trim()}
        <p class="hint">Digite um trecho para procurar em todos os arquivos.</p>
      {:else if total === 0}
        <p class="hint">Nenhuma ocorrência.</p>
      {:else}
        <p class="count">
          {total} {total === 1 ? 'ocorrência' : 'ocorrências'} em {groups.length} {groups.length === 1 ? 'arquivo' : 'arquivos'}
        </p>
        {#each groups as group (group.id)}
          <section class="group">
            <h3>{group.name}</h3>
            <ul>
              {#each group.matches.slice(0, 40) as match (match.index)}
                <li>
                  <button type="button" onclick={() => open(match)}>
                    <span class="line">linha {match.line}</span>
                    <span class="snippet">{match.text}</span>
                  </button>
                </li>
              {/each}
              {#if group.matches.length > 40}
                <li class="more">+{group.matches.length - 40} neste arquivo</li>
              {/if}
            </ul>
          </section>
        {/each}
      {/if}
    </div>
  {/snippet}
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (modals.projectSearch = false)}>Fechar</Button>
    <Button variant="primary" onclick={replaceAll} disabled={!total}>
      Substituir tudo{total ? ` (${total})` : ''}
    </Button>
  {/snippet}
</Dialog>

<style>
  .fields {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--muted-foreground);
  }

  .row .field {
    flex: 1;
  }

  .case {
    flex: none;
    width: 30px;
    height: 26px;
    border-radius: 5px;
    border: 1px solid var(--border);
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--muted-foreground);
  }

  .case.active {
    background: var(--accent-soft);
    border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
    color: var(--accent);
  }

  .field--replace {
    width: 100%;
  }

  .results {
    margin-top: 12px;
    max-height: 46vh;
    overflow-y: auto;
  }

  .hint,
  .count {
    margin: 0 0 8px;
    font-size: 11.5px;
    color: var(--muted-foreground);
  }

  .count {
    font-family: var(--font-mono);
    font-size: 10.5px;
  }

  .group {
    margin-bottom: 8px;
  }

  .group h3 {
    margin: 0 0 2px;
    font-family: var(--font-mono);
    font-size: 10px;
    font-weight: 500;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--muted-foreground);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .group ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .group button {
    display: flex;
    align-items: baseline;
    gap: 8px;
    width: 100%;
    padding: 4px 6px;
    border-radius: 5px;
    text-align: left;
    font-size: 12px;
    color: var(--foreground);
  }

  .group button:hover {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .line {
    flex: none;
    font-family: var(--font-mono);
    font-size: 9.5px;
    color: var(--muted-foreground);
  }

  .snippet {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .more {
    padding: 3px 6px;
    font-size: 10.5px;
    color: var(--muted-foreground);
  }
</style>

