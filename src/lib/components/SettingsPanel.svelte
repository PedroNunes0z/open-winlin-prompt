<script lang="ts">
  import { Download, ExternalLink, RefreshCw, Upload } from '@lucide/svelte';
  import { ai } from '$lib/ai-state.svelte';
  import { isTauri, openExternal, openTextFile, saveTextAs } from '$lib/native';
  import { updates } from '$lib/updates.svelte';
  import { store } from '$lib/workspace.svelte';
  import { formatDateTime } from '$lib/utils';
  import Button from './ui/Button.svelte';
  import Segmented from './ui/Segmented.svelte';
  import Sheet from './ui/Sheet.svelte';
  import Switch from './ui/Switch.svelte';

  let backupInput = $state<HTMLInputElement | null>(null);

  const accents: { value: typeof store.data.accent; label: string; color: string }[] = [
    { value: 'verde', label: 'Verde', color: '#1f6449' },
    { value: 'azul', label: 'Azul', color: '#2a5a8f' },
    { value: 'roxo', label: 'Roxo', color: '#5b4b8a' },
    { value: 'turquesa', label: 'Turquesa', color: '#1c6a68' },
    { value: 'ambar', label: 'Âmbar', color: '#8a5a12' },
    { value: 'rosa', label: 'Rosa', color: '#8c3f63' },
  ];

  const modelsLabel = $derived(
    ai.checking
      ? 'Procurando o Ollama…'
      : ai.available
        ? `Ollama ativo · ${ai.status?.models.length ?? 0} modelos instalados`
        : 'Ollama não encontrado em 127.0.0.1:11434',
  );

  async function exportBackup() {
    const path = await saveTextAs(store.exportJson(), 'open-winlin-prompt-backup.json');
    if (!path) return;
    store.data.backup = { lastAt: new Date().toISOString(), fileName: 'open-winlin-prompt-backup.json' };
    store.save();
    store.notify(`Backup salvo em ${path}.`);
  }

  async function pickBackup() {
    if (isTauri) {
      const file = await openTextFile();
      if (file) await store.importJson(file.contents);
      return;
    }
    backupInput?.click();
  }

  async function onBackupFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    await store.importJson(await file.text());
  }

  async function setAiEnabled(value: boolean) {
    store.data.ai.enabled = value;
    store.save();
    if (value) {
      await ai.refresh();
      if (!ai.available) store.notify('Instale o Ollama para usar as sugestões locais.', 'error');
    }
  }

  async function checkUpdates() {
    await updates.check();
    if (updates.error) store.notify('Não foi possível verificar atualizações.', 'error');
    else if (!updates.available) store.notify('Você já está na versão mais recente.');
  }

  async function installUpdate() {
    if (await updates.install()) return;
    if (updates.error) store.notify('Não foi possível instalar a atualização.', 'error');
  }
</script>

<Sheet bind:open={store.settingsOpen} title="Configurações">
  <section class="block">
    <h3>Aparência</h3>
    <div class="line">
      <span class="line-label">Tema</span>
      <Segmented
        bind:value={store.data.theme}
        label="Tema"
        options={[
          { value: 'light', label: 'Claro' },
          { value: 'dark', label: 'Escuro' },
        ]}
        onchange={() => store.save()}
      />
    </div>
    <div class="line line--stack">
      <span class="line-label">Cor de destaque</span>
      <div class="swatches">
        {#each accents as accent (accent.value)}
          <button
            type="button"
            class="accent"
            style:--swatch={accent.color}
            data-active={store.data.accent === accent.value}
            title={accent.label}
            aria-label={accent.label}
            onclick={() => store.setAccent(accent.value)}
          ></button>
        {/each}
      </div>
    </div>
  </section>

  <section class="block">
    <h3>Sugestões com IA</h3>
    <p class="hint">
      A IA roda no seu computador pelo Ollama. Nada do que você escreve sai daqui. As palavras
      frequentes do editor são aprendidas localmente e não dependem da IA.
    </p>
    <div class="line">
      <span class="line-label">Sugestões da IA ativas</span>
      <Switch checked={store.data.ai.enabled} label="Sugestões da IA ativas" onchange={(value) => setAiEnabled(value)} />
    </div>

    <div class="status" data-ok={ai.available}>
      <span class="dot"></span>
      <span class="status-text">{modelsLabel}</span>
      <button type="button" class="refresh" title="Verificar de novo" onclick={() => ai.refresh()}>
        <span class="refresh-icon" data-busy={ai.checking}>
          <RefreshCw size={12} strokeWidth={1.8} />
        </span>
      </button>
    </div>

    <label class="field-label" for="ai-model">Modelo</label>
    <input id="ai-model" class="field" bind:value={store.data.ai.model} onchange={() => store.save()} list="ai-models" />
    <datalist id="ai-models">
      {#each [...new Set(ai.status?.models ?? [])] as model (model)}
        <option value={model}></option>
      {/each}
    </datalist>

    <div class="line line--stack">
      <span class="line-label">Quando sugerir</span>
      <select class="field" bind:value={store.data.ai.when} onchange={() => store.save()}>
        <option value="pause">Quando eu pausar digitando</option>
        <option value="typing">Enquanto eu digito</option>
        <option value="manual">Só quando eu pedir (Ctrl+Espaço)</option>
      </select>
    </div>

    <div class="line line--stack">
      <span class="line-label">Tamanho da sugestão</span>
      <select class="field" bind:value={store.data.ai.size} onchange={() => store.save()}>
        <option value="auto">Automático</option>
        <option value="short">Curta — 1 linha</option>
        <option value="medium">Média — 2 linhas</option>
        <option value="long">Longa — até 6 linhas</option>
      </select>
    </div>

    <div class="links">
      <button type="button" class="link" onclick={() => openExternal('https://ollama.com/download')}>
        <ExternalLink size={12} strokeWidth={1.7} /> Instalar o Ollama
      </button>
      <span class="hint">Depois rode <code>ollama pull {store.data.ai.model}</code> no terminal.</span>
    </div>
  </section>

  <section class="block">
    <h3>Backup</h3>
    <p class="hint">Um único arquivo com seus textos, anexos, quadro e notas.</p>
    <div class="actions">
      <Button variant="primary" size="sm" onclick={exportBackup}>
        <Download size={13} strokeWidth={1.8} /> Salvar backup
      </Button>
      <Button variant="outline" size="sm" onclick={pickBackup}>
        <Upload size={13} strokeWidth={1.8} /> Restaurar arquivo
      </Button>
      <input bind:this={backupInput} type="file" accept="application/json,.json" hidden onchange={onBackupFile} />
    </div>
    {#if store.data.backup.lastAt}
      <p class="hint">Último backup: {formatDateTime(store.data.backup.lastAt)}</p>
    {/if}
  </section>

  <section class="block">
    <h3>Atualizações</h3>
    <p class="hint">
      Versão atual: <b>{__APP_VERSION__}</b>. O app verifica o GitHub ao abrir e instala apenas
      atualizações assinadas.
    </p>
    <div class="status" data-ok={!updates.error} title={updates.error}>
      <span class="dot"></span>
      <span class="status-text">
        {#if updates.checking}
          Verificando atualizações…
        {:else if updates.installing}
          {updates.progress === null ? 'Instalando atualização…' : `Baixando atualização… ${updates.progress}%`}
        {:else if updates.available}
          Versão {updates.version} disponível.
        {:else if updates.error}
          Não foi possível verificar agora.
        {:else if updates.checked}
          Você está na versão mais recente.
        {:else if isTauri}
          Verificação automática ao abrir.
        {:else}
          Atualização automática no desktop.
        {/if}
      </span>
      {#if isTauri && !updates.installing}
        <button type="button" class="refresh" title="Verificar de novo" onclick={checkUpdates} disabled={updates.checking}>
          <span class="refresh-icon" data-busy={updates.checking}>
            <RefreshCw size={12} strokeWidth={1.8} />
          </span>
        </button>
      {/if}
    </div>
    {#if updates.error}
      <p class="hint">Sem conexão com o GitHub? Baixe a versão mais recente manualmente.</p>
    {/if}
    <div class="actions">
      {#if isTauri}
        {#if updates.available}
          <Button variant="primary" size="sm" onclick={installUpdate} disabled={updates.installing}>
            <Download size={13} strokeWidth={1.8} /> Atualizar agora
          </Button>
        {:else}
          <Button variant="outline" size="sm" onclick={checkUpdates} disabled={updates.checking || updates.installing}>
            <RefreshCw size={13} strokeWidth={1.8} /> Verificar atualizações
          </Button>
        {/if}
      {:else}
        <Button variant="outline" size="sm" onclick={() => updates.openReleases()}>
          <ExternalLink size={13} strokeWidth={1.8} /> Abrir releases
        </Button>
      {/if}
    </div>
    {#if isTauri}
      <div class="links">
        <button type="button" class="link" onclick={() => updates.openReleases()}>
          <ExternalLink size={12} strokeWidth={1.7} /> Ver releases no GitHub
        </button>
      </div>
    {/if}
  </section>

  <section class="block">
    <h3>Sobre</h3>
    <p class="hint">
      Open Winlin Prompt — interface Svelte 5 com núcleo em Rust (Tauri v2).
      A mesma interface roda como site.
    </p>
    <div class="links">
      <button type="button" class="link" onclick={() => openExternal('https://pedronunes0z.github.io/open-winlin-prompt/')}>
        Site do projeto
      </button>
      <button type="button" class="link" onclick={() => openExternal('https://pedronunes0z.github.io/open-winlin-prompt/privacidade.html')}>
        Privacidade
      </button>
      <button type="button" class="link" onclick={() => openExternal('https://pedronunes0z.github.io/open-winlin-prompt/termos.html')}>
        Termos
      </button>
    </div>
  </section>
</Sheet>

<style>
  .block {
    padding-bottom: 20px;
    margin-bottom: 20px;
    border-bottom: 1px solid var(--border);
  }

  .block:last-child {
    border-bottom: 0;
    margin-bottom: 0;
  }

  .block h3 {
    margin: 0 0 10px;
    font-family: var(--font-serif);
    font-size: 17px;
    font-weight: 500;
  }

  .hint {
    margin: 0 0 12px;
    font-size: 11.5px;
    line-height: 1.55;
    color: var(--muted-foreground);
  }

  .hint code {
    font-family: var(--font-mono);
    font-size: 10.5px;
    background: var(--muted);
    border-radius: 3px;
    padding: 1px 4px;
  }

  .line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 12px;
  }

  .line--stack {
    flex-direction: column;
    align-items: stretch;
    gap: 6px;
  }

  .line-label,
  .field-label {
    font-size: 12px;
    font-weight: 500;
  }

  .field-label {
    display: block;
    margin: 4px 0 5px;
    color: var(--muted-foreground);
    font-weight: 400;
  }

  .swatches {
    display: flex;
    gap: 7px;
  }

  .accent {
    width: 22px;
    height: 22px;
    border-radius: 6px;
    background: var(--swatch);
    border: 1px solid rgb(0 0 0 / 0.14);
  }

  .accent[data-active='true'] {
    outline: 2px solid var(--foreground);
    outline-offset: 2px;
  }

  .status {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 7px 9px;
    margin: 8px 0 12px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--surface-2);
    font-size: 11px;
    color: var(--muted-foreground);
  }

  .status .dot {
    width: 6px;
    height: 6px;
    border-radius: 999px;
    background: var(--danger);
    flex: none;
  }

  .status[data-ok='true'] .dot {
    background: var(--accent);
  }

  .status-text {
    flex: 1;
  }

  .refresh {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border-radius: 4px;
    color: var(--muted-foreground);
  }

  .refresh:hover {
    background: var(--muted);
    color: var(--foreground);
  }

  .links {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    margin-top: 6px;
  }

  .link {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11.5px;
    color: var(--accent);
  }

  .link:hover {
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .refresh-icon {
    display: grid;
    place-items: center;
  }

  .refresh-icon[data-busy='true'] {
    animation: spin 1s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
