<script lang="ts">
  import { tick } from 'svelte';
  import { modals } from '$lib/modals.svelte';
  import Button from './ui/Button.svelte';
  import Dialog from './ui/Dialog.svelte';

  let value = $state('');
  let input = $state<HTMLInputElement | null>(null);

  const request = $derived(modals.password);

  $effect(() => {
    if (!request) return;
    value = '';
    void tick().then(() => input?.focus());
  });

  function confirm() {
    modals.answerPassword(value);
  }
</script>

<Dialog
  open={Boolean(request)}
  title={request?.title ?? 'Senha'}
  description={request?.description}
  onclose={() => modals.answerPassword(null)}
>
  {#snippet children()}
    <input
      bind:this={input}
      class="field"
      type="password"
      placeholder="Senha do backup"
      aria-label="Senha do backup"
      autocomplete="new-password"
      bind:value={value}
      onkeydown={(event) => {
        if (event.key === 'Enter') confirm();
      }}
    />
  {/snippet}
  {#snippet footer()}
    <Button variant="ghost" onclick={() => modals.answerPassword(null)}>Cancelar</Button>
    <Button variant="primary" onclick={confirm} disabled={!value.trim()}>
      {request?.confirmLabel ?? 'Confirmar'}
    </Button>
  {/snippet}
</Dialog>
