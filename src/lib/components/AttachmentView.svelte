<script lang="ts">
  import { Download, FileText } from '@lucide/svelte';
  import { saveTextAs } from '$lib/native';
  import { store } from '$lib/workspace.svelte';
  import { formatBytes } from '$lib/utils';
  import Button from './ui/Button.svelte';

  const attachment = $derived(store.activeAttachment);
  const dataUrl = $derived(
    attachment?.binary && attachment ? `data:${attachment.mime};base64,${attachment.data}` : '',
  );

  async function download() {
    if (!attachment) return;
    if (!attachment.binary) {
      await saveTextAs(attachment.data, attachment.name);
      return;
    }
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = attachment.name;
    link.click();
  }
</script>

<div class="view">
  {#if attachment}
    <header class="view-head">
      <div class="titles">
        <span class="kind">{attachment.mime || 'arquivo'}</span>
        <h2>{attachment.name}</h2>
        <p>{formatBytes(attachment.size)} · anexo do projeto</p>
      </div>
      <Button size="sm" variant="outline" onclick={download}>
        <Download size={13} strokeWidth={1.8} /> Baixar
      </Button>
    </header>

    <div class="body">
      {#if attachment.mime.startsWith('image/')}
        <img class="preview-image" src={dataUrl} alt={attachment.name} />
      {:else if attachment.mime.startsWith('video/')}
        <video class="preview-media" src={dataUrl} controls>
          <track kind="captions" label="Legendas do arquivo" />
        </video>
      {:else if attachment.mime.startsWith('audio/')}
        <div class="audio-card">
          <FileText size={18} strokeWidth={1.5} />
          <audio src={dataUrl} controls></audio>
        </div>
      {:else if attachment.mime === 'application/pdf'}
        <div class="pdf-card">
          <p>Este anexo é um PDF. Baixe para abrir no leitor do sistema.</p>
          <Button variant="outline" size="sm" onclick={download}>Baixar PDF</Button>
        </div>
      {:else if attachment.binary}
        <div class="pdf-card">
          <p>Pré-visualização não disponível para este formato. Baixe para abrir no sistema.</p>
          <Button variant="outline" size="sm" onclick={download}>Baixar arquivo</Button>
        </div>
      {:else}
        <pre class="text-preview">{attachment.data}</pre>
      {/if}
    </div>
  {:else}
    <div class="empty"><p>Selecione um anexo na lateral.</p></div>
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
    padding: 16px 24px 14px;
    border-bottom: 1px solid var(--border);
    flex: none;
  }

  .kind {
    font-family: var(--font-mono);
    font-size: 9.5px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted-foreground);
  }

  .view-head h2 {
    margin: 2px 0 0;
    font-family: var(--font-serif);
    font-size: 20px;
    font-weight: 500;
    overflow-wrap: anywhere;
  }

  .view-head p {
    margin: 2px 0 0;
    font-size: 11.5px;
    color: var(--muted-foreground);
  }

  .body {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 20px 24px 32px;
    background: var(--background);
  }

  .preview-image,
  .preview-media {
    max-width: 100%;
    max-height: 100%;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--surface);
  }

  .preview-media {
    width: min(100%, 860px);
  }

  .audio-card,
  .pdf-card {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 18px 20px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    max-width: 620px;
  }

  .pdf-card {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }

  .pdf-card p {
    margin: 0;
    font-size: 12.5px;
    color: var(--muted-foreground);
  }

  .text-preview {
    margin: 0;
    padding: 18px 20px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    font-family: var(--font-mono);
    font-size: 12px;
    line-height: 1.65;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    color: var(--foreground);
  }

  .empty {
    flex: 1;
    display: grid;
    place-items: center;
    color: var(--muted-foreground);
    font-size: 12.5px;
  }
</style>
