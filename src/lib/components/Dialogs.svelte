<script lang="ts">
  import { modals } from '$lib/modals.svelte';
  import { store } from '$lib/workspace.svelte';
  import Button from './ui/Button.svelte';
  import Dialog from './ui/Dialog.svelte';

  let projectName = $state('');
  let promptName = $state('');
  let renameValue = $state('');

  $effect(() => {
    if (modals.createProject) projectName = '';
  });

  $effect(() => {
    if (modals.createPrompt) promptName = '';
  });

  $effect(() => {
    if (modals.rename) renameValue = modals.rename.value.replace(/\.md$/i, '');
  });

  function createProject() {
    store.createProject(projectName);
    modals.createProject = false;
  }

  function createPrompt() {
    store.createPrompt(promptName || 'Novo prompt');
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
  description="Um projeto reúne prompts, anexos, tarefas e notas de um mesmo assunto."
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
  title="Novo prompt"
  description="O arquivo é criado em Markdown e já abre no editor."
>
  {#snippet children()}
    <label class="label" for="prompt-name">Nome do arquivo</label>
    <input
      id="prompt-name"
      class="field"
      bind:value={promptName}
      placeholder="ex.: Analisar currículo.md"
      onkeydown={(event) => event.key === 'Enter' && createPrompt()}
    />
  {/snippet}
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (modals.createPrompt = false)}>Cancelar</Button>
    <Button variant="primary" onclick={createPrompt}>Criar prompt</Button>
  {/snippet}
</Dialog>

<Dialog
  open={Boolean(modals.rename)}
  onclose={() => (modals.rename = null)}
  title={modals.rename?.kind === 'project' ? 'Renomear projeto' : 'Renomear prompt'}
  description="O nome aparece na lateral e no arquivo exportado."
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

  .confirm-note {
    margin: 0;
    font-size: 12px;
    color: var(--muted-foreground);
  }
</style>
