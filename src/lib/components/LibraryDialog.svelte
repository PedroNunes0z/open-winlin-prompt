<script lang="ts">
  import { Eye, EyeOff } from '@lucide/svelte';
  import { modals } from '$lib/modals.svelte';
  import { secrets } from '$lib/secrets.svelte';
  import { store } from '$lib/workspace.svelte';
  import Button from './ui/Button.svelte';
  import Dialog from './ui/Dialog.svelte';

  let provider = $state('');
  let siteUrl = $state('');
  let baseUrl = $state('');
  let apiKey = $state('');
  let modelIds = $state('');
  let name = $state('');
  let description = $state('');
  let keyVisible = $state(false);

  const kind = $derived(modals.library?.kind ?? 'api');

  const copy = $derived(
    kind === 'api'
      ? {
          title: 'Nova API',
          description: 'Guarde provedor, URL e modelos. A chave fica no seu computador e nunca entra no arquivo.',
        }
      : kind === 'ide'
        ? { title: 'Nova IDE', description: 'Um atalho para a ferramenta onde você escreve e testa textos.' }
        : { title: 'Novo site', description: 'Documentação, catálogo de modelos ou qualquer página que você consulta.' },
  );

  $effect(() => {
    if (!modals.library) return;
    provider = '';
    siteUrl = '';
    baseUrl = '';
    apiKey = '';
    modelIds = '';
    name = '';
    description = '';
    keyVisible = false;
  });

  function save() {
    if (kind === 'api') {
      const api = store.addApi({
        provider: provider || 'API sem nome',
        siteUrl,
        baseUrl,
        apiKey: '',
        modelIds,
      });
      /* A chave não entra no workspace: fica no arquivo de segredos. */
      if (apiKey.trim()) secrets.set(api.id, apiKey);
    } else if (kind === 'ide') {
      store.addIde({ name: name || 'IDE sem nome', siteUrl, description });
    } else {
      store.addWebsite({ name: name || 'Site sem nome', siteUrl, description });
    }
    modals.library = null;
  }
</script>

<Dialog
  open={Boolean(modals.library)}
  onclose={() => (modals.library = null)}
  title={copy.title}
  description={copy.description}
>
  {#snippet children()}
    <div class="form">
      {#if kind === 'api'}
        <div>
          <label class="label" for="lib-provider">Provedor</label>
          <input id="lib-provider" class="field" bind:value={provider} placeholder="ex.: OpenAI" />
        </div>
        <div>
          <label class="label" for="lib-site">Site</label>
          <input id="lib-site" class="field" bind:value={siteUrl} placeholder="https://…" />
        </div>
        <div>
          <label class="label" for="lib-base">URL da API</label>
          <input id="lib-base" class="field" bind:value={baseUrl} placeholder="https://api…/v1" />
        </div>
        <div>
          <label class="label" for="lib-key">Chave (opcional, fica local)</label>
          <div class="secret">
            <input
              id="lib-key"
              class="field field--secret"
              type={keyVisible ? 'text' : 'password'}
              bind:value={apiKey}
              placeholder="sk-…"
              autocomplete="new-password"
              autocapitalize="off"
              spellcheck="false"
            />
            <button
              type="button"
              class="secret-toggle"
              aria-controls="lib-key"
              aria-pressed={keyVisible}
              aria-label={keyVisible ? 'Ocultar a chave' : 'Mostrar a chave'}
              title={keyVisible ? 'Ocultar a chave' : 'Mostrar a chave'}
              onclick={() => (keyVisible = !keyVisible)}
            >
              {#if keyVisible}
                <EyeOff size={14} strokeWidth={1.8} />
              {:else}
                <Eye size={14} strokeWidth={1.8} />
              {/if}
            </button>
          </div>
          <p class="hint">Mascarada por padrão.</p>
        </div>
        <div class="span-2">
          <label class="label" for="lib-models">Modelos</label>
          <input id="lib-models" class="field" bind:value={modelIds} placeholder="gpt-4o-mini, o3-mini" />
        </div>
      {:else}
        <div>
          <label class="label" for="lib-name">Nome</label>
          <input id="lib-name" class="field" bind:value={name} placeholder={kind === 'ide' ? 'ex.: VS Code' : 'ex.: Docs da OpenAI'} />
        </div>
        <div>
          <label class="label" for="lib-url">Endereço</label>
          <input id="lib-url" class="field" bind:value={siteUrl} placeholder="https://…" />
        </div>
        <div class="span-2">
          <label class="label" for="lib-desc">Descrição</label>
          <input id="lib-desc" class="field" bind:value={description} placeholder="Para que você usa este item" />
        </div>
      {/if}
    </div>
  {/snippet}
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (modals.library = null)}>Cancelar</Button>
    <Button variant="primary" onclick={save}>Salvar na biblioteca</Button>
  {/snippet}
</Dialog>

<style>
  .form {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }

  .span-2 {
    grid-column: span 2;
  }

  .label {
    display: block;
    margin-bottom: 5px;
    font-size: 11.5px;
    color: var(--muted-foreground);
  }

  .secret {
    position: relative;
  }

  .field--secret {
    padding-right: 34px;
  }

  .secret-toggle {
    position: absolute;
    top: 50%;
    right: 3px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    border-radius: 4px;
    color: var(--muted-foreground);
    transform: translateY(-50%);
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .secret-toggle:hover {
    background: var(--muted);
    color: var(--foreground);
  }

  .secret-toggle:focus-visible {
    outline: none;
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 45%, transparent);
  }

  .secret-toggle[aria-pressed='true'] {
    color: var(--accent);
  }

  .hint {
    margin-top: 4px;
    font-size: 11px;
    color: var(--muted-foreground);
  }
</style>
