<script lang="ts">
  import { Download, ExternalLink, FileText } from '@lucide/svelte';
  import { openPath, saveTextAs } from '$lib/native';
  import { store } from '$lib/workspace.svelte';
  import { base64ToArrayBuffer, attachmentDataUrl, formatBytes, mimeFromName } from '$lib/utils';
  import Button from './ui/Button.svelte';
  import DocxPreview from './preview/DocxPreview.svelte';
  import EpubPreview from './preview/EpubPreview.svelte';
  import PdfPreview from './preview/PdfPreview.svelte';
  import XlsxPreview from './preview/XlsxPreview.svelte';
  import ZipPreview from './preview/ZipPreview.svelte';

  const attachment = $derived(store.activeAttachment);

  const extension = $derived(attachment?.name.split('.').pop()?.toLowerCase() ?? '');

  // O MIME guardado pode ser genérico (anexos antigos ou vindos do disco),
  // então a extensão do nome é usada como segunda opinião.
  const mime = $derived.by(() => {
    const item = attachment;
    if (!item) return '';
    const stored = item.mime?.trim().toLowerCase() ?? '';
    if (stored && stored !== 'application/octet-stream') return stored;
    return mimeFromName(item.name) || stored || (item.binary ? 'application/octet-stream' : 'text/plain');
  });

  const office = $derived.by(() => {
    if (extension === 'docx') return 'docx';
    if (extension === 'xlsx' || extension === 'xls') return 'xlsx';
    if (extension === 'epub') return 'epub';
    if (extension === 'zip') return 'zip';
    return '';
  });

  // O cabeçalho mostra o tipo em português, não o MIME cru.
  const kindLabel = $derived.by(() => {
    if (office === 'docx') return 'Documento do Word';
    if (office === 'xlsx') return 'Planilha do Excel';
    if (office === 'epub') return 'Livro digital (EPUB)';
    if (office === 'zip') return 'Arquivo compactado (ZIP)';
    if (mime === 'application/pdf') return 'Documento PDF';
    if (mime.startsWith('image/')) return `Imagem ${extension.toUpperCase() || ''}`.trim();
    if (mime.startsWith('video/')) return `Vídeo ${extension.toUpperCase() || ''}`.trim();
    if (mime.startsWith('audio/')) return `Áudio ${extension.toUpperCase() || ''}`.trim();
    return `Arquivo ${extension.toUpperCase() || ''}`.trim();
  });

  let dropActive = $state(false);

  function onDragOver(event: DragEvent) {
    if (!Array.from(event.dataTransfer?.types ?? []).includes('Files')) return;
    event.preventDefault();
    dropActive = true;
  }

  function onDragLeave() {
    dropActive = false;
  }

  async function onDrop(event: DragEvent) {
    event.preventDefault();
    dropActive = false;
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (!files.length) return;
    await store.addAttachments(files);
    const latest = store.project.attachments[0];
    if (latest) store.openAttachment(latest.id);
  }

  /*
   * Anexos guardados em arquivo chegam sem os bytes: eles são lidos do disco
   * só quando o anexo é aberto, em vez de carregar tudo na memória.
   */
  let loadedData = $state('');
  let loadError = $state('');

  const content = $derived(attachment?.data || loadedData);

  $effect(() => {
    const item = attachment;
    loadedData = '';
    loadError = '';
    if (!item || item.data || !item.file) return;
    let cancelled = false;
    void store
      .attachmentData(item)
      .then((data) => {
        if (!cancelled) loadedData = data;
      })
      .catch((error) => {
        console.error(error);
        if (!cancelled) loadError = 'Não foi possível ler o arquivo deste anexo no disco.';
      });
    return () => {
      cancelled = true;
    };
  });

  const dataUrl = $derived(
    attachment?.binary && attachment ? attachmentDataUrl(mime, content) : '',
  );

  /*
   * Aviso do rodapé quando nada pode ser desenhado. Quando o tipo era para
   * funcionar (imagem, áudio, vídeo), o problema é o arquivo, não o formato —
   * a mensagem precisa dizer isso em vez de culpar o formato.
   */
  const fallbackMessage = $derived.by(() => {
    if (loadError) return loadError;
    if (mime.startsWith('image/')) return 'Não foi possível desenhar esta imagem. Baixe para abrir no sistema.';
    if (mime.startsWith('video/')) return 'Não foi possível reproduzir este vídeo. Baixe para abrir no sistema.';
    if (mime.startsWith('audio/')) return 'Não foi possível reproduzir este áudio. Baixe para abrir no sistema.';
    return 'Pré-visualização não disponível para este formato. Baixe para abrir no sistema.';
  });

  let objectUrl = $state('');

  /*
   * Blob em vez de data URL: o visualizador de PDF do Chromium e os controles
   * de mídia funcionam melhor com um endereço de objeto. O base64 pode chegar
   * com prefixo de data URL ou quebrado em linhas (anexos antigos e os que vêm
   * do disco); `base64ToArrayBuffer` limpa antes de decodificar.
   */
  $effect(() => {
    const item = attachment;
    const type = mime;
    const bytes = content;

    // SVG antigo pode ter sido guardado como texto; ainda dá para desenhar.
    const svgText = !item?.binary && type === 'image/svg+xml';

    if (!bytes || !item || (!item.binary && !svgText)) {
      objectUrl = '';
      return;
    }

    const blob = item.binary
      ? new Blob([base64ToArrayBuffer(bytes)], { type: type || 'application/octet-stream' })
      : new Blob([bytes], { type });

    const url = URL.createObjectURL(blob);
    objectUrl = url;

    return () => {
      URL.revokeObjectURL(url);
      if (objectUrl === url) objectUrl = '';
    };
  });


  async function download() {
    if (!attachment) return;
    if (!attachment.binary) {
      await saveTextAs(content, attachment.name);
      return;
    }
    const link = document.createElement('a');
    link.href = objectUrl || dataUrl;
    link.download = attachment.name;
    link.click();
  }

  async function openInSystem() {
    if (!attachment?.path) return;
    try {
      await openPath(attachment.path);
    } catch (error) {
      console.error(error);
      store.notify(
        typeof error === 'string' ? error : 'Não foi possível abrir o arquivo no sistema.',
        'error',
      );
    }
  }
</script>

<div class="view">
  {#if attachment}
    <header class="view-head">
      <div class="titles">
        <span class="kind">{kindLabel}</span>
        <h2>{attachment.name}</h2>
        <p>{formatBytes(attachment.size)} · anexo do projeto</p>
      </div>
      <div class="actions">
        {#if attachment.binary && attachment.path}
          <Button size="sm" variant="outline" onclick={openInSystem}>
            <ExternalLink size={13} strokeWidth={1.8} /> Abrir no sistema
          </Button>
        {/if}
        <Button size="sm" variant="outline" onclick={download}>
          <Download size={13} strokeWidth={1.8} /> Baixar
        </Button>
      </div>
    </header>

    <div
      class="body"
      role="region"
      aria-label="Prévia do anexo"
      data-drop={dropActive}
      ondragover={onDragOver}
      ondragleave={onDragLeave}
      ondrop={onDrop}
    >
      {#if dropActive}
        <div class="drop-overlay" aria-hidden="true">Solte para anexar ao projeto</div>
      {/if}
      {#if office === 'docx' && attachment.binary}
        <DocxPreview data={attachment.data} name={attachment.name} />
      {:else if office === 'xlsx' && attachment.binary}
        <XlsxPreview data={attachment.data} name={attachment.name} />
      {:else if office === 'epub' && attachment.binary}
        <EpubPreview data={attachment.data} name={attachment.name} />
      {:else if office === 'zip' && attachment.binary}
        <ZipPreview data={attachment.data} name={attachment.name} />
      {:else if mime.startsWith('image/') && objectUrl}
        <img class="preview-image" src={objectUrl} alt={attachment.name} />
      {:else if attachment.binary && mime.startsWith('video/') && objectUrl}
        <video class="preview-media" src={objectUrl} controls>
          <track kind="captions" label="Legendas do arquivo" />
        </video>
      {:else if attachment.binary && mime.startsWith('audio/') && objectUrl}
        <div class="audio-card">
          <FileText size={18} strokeWidth={1.5} />
          <audio src={objectUrl} controls></audio>
        </div>
      {:else if attachment.binary && mime === 'application/pdf'}
        <PdfPreview data={attachment.data} name={attachment.name} />
      {:else if attachment.binary}
        <div class="pdf-card">
          <p>{fallbackMessage}</p>
          <div class="pdf-actions">
            <Button variant="outline" size="sm" onclick={download}>Baixar arquivo</Button>
            {#if attachment.path}
              <Button variant="outline" size="sm" onclick={openInSystem}>Abrir no sistema</Button>
            {/if}
          </div>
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

  .actions {
    display: flex;
    align-items: center;
    gap: 8px;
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
    position: relative;
  }

  .body[data-drop='true'] {
    outline: 2px dashed var(--accent);
    outline-offset: -10px;
  }

  .drop-overlay {
    position: absolute;
    inset: 10px;
    display: grid;
    place-items: center;
    border-radius: 8px;
    background: color-mix(in srgb, var(--background) 82%, transparent);
    color: var(--accent);
    font-family: var(--font-mono);
    font-size: 12px;
    letter-spacing: 0.02em;
    pointer-events: none;
    z-index: 6;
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

  .audio-card audio {
    flex: 1;
    min-width: 220px;
  }

  .pdf-card {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }

  .pdf-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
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
