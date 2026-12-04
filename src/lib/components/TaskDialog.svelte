<script lang="ts">
  import { modals } from '$lib/modals.svelte';
  import { store } from '$lib/workspace.svelte';
  import type { StickyColor } from '$lib/types';
  import Button from './ui/Button.svelte';
  import Dialog from './ui/Dialog.svelte';

  const colors: { value: StickyColor; label: string; swatch: string }[] = [
    { value: 'yellow', label: 'Amarelo', swatch: '#f6e7a2' },
    { value: 'pink', label: 'Rosa', swatch: '#f6d6e0' },
    { value: 'mint', label: 'Verde', swatch: '#d8ecd7' },
    { value: 'sky', label: 'Azul', swatch: '#d6e6f3' },
    { value: 'lilac', label: 'Lilás', swatch: '#e4dcf2' },
    { value: 'peach', label: 'Pêssego', swatch: '#f8ddc5' },
  ];

  let title = $state('');
  let detail = $state('');
  let color = $state<StickyColor>('yellow');
  let columnId = $state('');

  const task = $derived(modals.task?.task);

  $effect(() => {
    const state = modals.task;
    if (!state) return;
    title = state.task?.title ?? '';
    detail = state.task?.detail ?? '';
    color = state.task?.color ?? 'yellow';
    columnId = state.columnId;
  });

  function save() {
    const editing = modals.task?.task;
    if (editing) {
      store.updateTask(editing.id, { title: title.trim() || 'Tarefa', detail, color, columnId });
    } else {
      store.addTask({ title, detail, color, columnId });
    }
    modals.task = null;
  }

  function remove() {
    const editing = modals.task?.task;
    if (!editing) return;
    modals.task = null;
    modals.ask({
      title: 'Excluir tarefa?',
      message: `"${editing.title}" sai do quadro.`,
      confirmLabel: 'Excluir tarefa',
      action: () => store.deleteTask(editing.id),
    });
  }
</script>

<Dialog
  open={Boolean(modals.task)}
  onclose={() => (modals.task = null)}
  title={task ? 'Editar tarefa' : 'Nova tarefa'}
  description="Escolha a coluna e a cor do post-it."
>
  {#snippet children()}
    <div class="form">
      <div>
        <label class="label" for="task-title">Tarefa</label>
        <input id="task-title" class="field" bind:value={title} placeholder="ex.: Revisar o prompt do cliente" />
      </div>
      <div>
        <label class="label" for="task-detail">Detalhes</label>
        <textarea id="task-detail" class="field field-area" rows="3" bind:value={detail}></textarea>
      </div>
      <div class="row">
        <div>
          <span class="label">Cor</span>
          <div class="swatches">
            {#each colors as option (option.value)}
              <button
                type="button"
                class="swatch"
                style:--swatch={option.swatch}
                data-active={color === option.value}
                aria-label={option.label}
                title={option.label}
                onclick={() => (color = option.value)}
              ></button>
            {/each}
          </div>
        </div>
        <div class="column-select">
          <label class="label" for="task-column">Coluna</label>
          <select id="task-column" class="field" bind:value={columnId}>
            {#each store.project.board.columns as column (column.id)}
              <option value={column.id}>{column.name}</option>
            {/each}
          </select>
        </div>
      </div>
    </div>
  {/snippet}
  {#snippet footer()}
    {#if task}
      <Button variant="danger" class="mr-auto" onclick={remove}>Excluir</Button>
    {/if}
    <Button variant="ghost" onclick={() => (modals.task = null)}>Cancelar</Button>
    <Button variant="primary" onclick={save}>{task ? 'Salvar tarefa' : 'Adicionar ao quadro'}</Button>
  {/snippet}
</Dialog>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .label {
    display: block;
    margin-bottom: 5px;
    font-size: 11.5px;
    color: var(--muted-foreground);
  }

  .row {
    display: flex;
    gap: 20px;
    align-items: flex-end;
  }

  .swatches {
    display: flex;
    gap: 6px;
    height: 32px;
    align-items: center;
  }

  .swatch {
    width: 20px;
    height: 20px;
    border-radius: 5px;
    background: var(--swatch);
    border: 1px solid rgb(0 0 0 / 0.12);
  }

  .swatch[data-active='true'] {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .column-select {
    flex: 1;
    min-width: 140px;
  }
</style>
