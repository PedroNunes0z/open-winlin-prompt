<script lang="ts">
  import {
    FILE_KINDS,
    fileKind,
    fileKindInfo,
    hasSupportedExtension,
    stripFileExtension,
    type FileKind,
  } from '$lib/formats';
  import { modals } from '$lib/modals.svelte';
  import { store } from '$lib/workspace.svelte';
  import FileKindBadge from './FileKindBadge.svelte';
  import Button from './ui/Button.svelte';
  import Dialog from './ui/Dialog.svelte';

  let projectName = $state('');
  let promptName = $state('');
  let promptKind = $state<FileKind>('md');
  let renameValue = $state('');

  const pickedInfo = $derived(fileKindInfo(promptKind));

  $effect(() => {
    if (modals.createProject) projectName = '';
  });

  $effect(() => {
    if (modals.createPrompt) {
      promptName = '';
      promptKind = 'md';
    }
  });

  $effect(() => {
    if (modals.rename) renameValue = stripFileExtension(modals.rename.value);
  });

  function createProject() {
    store.createProject(projectName);
    modals.createProject = false;
  }

  function trackName() {
    if (hasSupportedExtension(promptName)) promptKind = fileKind(promptName);
  }

  /** Ao trocar o tipo, acompanha a extensão já digitada no nome. */
  function chooseKind(kind: FileKind) {
    promptKind = kind;
    const base = stripFileExtension(promptName).trim();
    if (base) promptName = `${base}.${fileKindInfo(kind).extension}`;
  }

  function createPrompt() {
    store.createPrompt(promptName, promptKind);
    modals.createPrompt = false;
  }

  function confirmRename() {
    const rename = modals.rename;
    if (!rename) return;
    if (rename.kind === 'project') store.renameProject(rename.id, renameValue);
    else store.renamePrompt(rename.id, renameValue);
    modals.rename = null;
  }
</script>

<Dialog
  bind:open={modals.createProject}
  title="Novo projeto"
  description="Um projeto reúne arquivos, anexos, tarefas e notas de um mesmo assunto."
>
  {#snippet children()}
    <label class="label" for="project-name">Nome do projeto</label>
    <input
      id="project-name"
      class="field"
      bind:value={projectName}
      placeholder="ex.: Cliente Aurora"
      onkeydown={(event) => event.key === 'Enter' && createProject()}
    />
  {/snippet}
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (modals.createProject = false)}>Cancelar</Button>
    <Button variant="primary" onclick={createProject}>Criar projeto</Button>
  {/snippet}
</Dialog>

<Dialog
  bind:open={modals.createPrompt}
  title="Novo arquivo"
  description="Escolha o tipo, dê um nome e comece a escrever no editor."
>
  {#snippet children()}
    <span class="label" id="prompt-kind-label">Tipo do arquivo</span>
    <div class="kind-grid" role="radiogroup" aria-labelledby="prompt-kind-label">
      {#each FILE_KINDS as entry (entry.kind)}
        <button
          type="button"
          class="kind-option"
          role="radio"
          aria-checked={promptKind === entry.kind}
          data-active={promptKind === entry.kind}
          title={entry.description}
          onclick={() => chooseKind(entry.kind)}
        >
          <FileKindBadge kind={entry.kind} />
          <span class="kind-label">{entry.label}</span>
          <span class="kind-ext">.{entry.extension}</span>
        </button>
      {/each}
    </div>
    <p class="kind-hint">{pickedInfo.description}</p>

    <label class="label" for="prompt-name">Nome do arquivo</label>
    <input
      id="prompt-name"
      class="field"
      bind:value={promptName}
      placeholder={`ex.: anotações.${pickedInfo.extension}`}
      oninput={trackName}
      onkeydown={(event) => event.key === 'Enter' && createPrompt()}
    />
  {/snippet}
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (modals.createPrompt = false)}>Cancelar</Button>
    <Button variant="primary" onclick={createPrompt}>Criar arquivo</Button>
  {/snippet}
</Dialog>

<Dialog
  open={Boolean(modals.rename)}
  onclose={() => (modals.rename = null)}
  title={modals.rename?.kind === 'project' ? 'Renomear projeto' : 'Renomear arquivo'}
  description="O nome aparece na lateral e no arquivo exportado. Troque a extensão para mudar o tipo."
>
  {#snippet children()}
    <label class="label" for="rename-value">Nome</label>
    <input
      id="rename-value"
      class="field"
      bind:value={renameValue}
      onkeydown={(event) => event.key === 'Enter' && confirmRename()}
    />
  {/snippet}
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (modals.rename = null)}>Cancelar</Button>
    <Button variant="primary" onclick={confirmRename}>Salvar nome</Button>
  {/snippet}
</Dialog>

<Dialog
  open={Boolean(modals.confirm)}
  onclose={() => (modals.confirm = null)}
  title={modals.confirm?.title ?? ''}
  description={modals.confirm?.message}
>
  {#snippet children()}
    <p class="confirm-note">Esta ação não pode ser desfeita.</p>
  {/snippet}
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (modals.confirm = null)}>Cancelar</Button>
    <Button
      variant="danger"
      class="border border-border"
      onclick={() => {
        const action = modals.confirm?.action;
        modals.confirm = null;
        action?.();
      }}
    >
      {modals.confirm?.confirmLabel ?? 'Confirmar'}
    </Button>
  {/snippet}
</Dialog>

<style>
  .label {
    display: block;
    margin-bottom: 6px;
    font-size: 11.5px;
    font-weight: 500;
    color: var(--muted-foreground);
  }

  .kind-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }

  .kind-option {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    padding: 7px 8px;
    border: 1px solid var(--border);
    border-radius: 7px;
    background: var(--surface);
    color: var(--foreground);
    text-align: left;
    transition:
      border-color 120ms ease,
      background-color 120ms ease;
  }

  .kind-option:hover {
    border-color: var(--border-strong);
    background: var(--surface-2);
  }

  .kind-option[data-active='true'] {
    border-color: color-mix(in srgb, var(--accent) 46%, var(--border));
    background: var(--accent-soft);
    color: var(--accent);
  }

  .kind-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
  }

  .kind-ext {
    margin-left: auto;
    flex: none;
    font-family: var(--font-mono);
    font-size: 9.5px;
    color: var(--muted-foreground);
  }

  .kind-option[data-active='true'] .kind-ext {
    color: inherit;
    opacity: 0.8;
  }

  .kind-hint {
    margin: 7px 0 13px;
    font-size: 11px;
    line-height: 1.45;
    color: var(--muted-foreground);
  }

  @media (max-width: 520px) {
    .kind-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .confirm-note {
    margin: 0;
    font-size: 12px;
    color: var(--muted-foreground);
  }
</style>
