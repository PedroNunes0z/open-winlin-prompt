<script module lang="ts">
  /* Miniaturas lidas do disco ficam em memória enquanto o app está aberto. */
  const thumbCache = new Map<string, string>();
</script>

<script lang="ts">
  import {
    AudioLines,
    BookOpen,
    FileArchive,
    FileImage,
    FileSpreadsheet,
    FileText,
    Film,
    type LucideIcon,
  } from '@lucide/svelte';
  import type { Attachment } from '$lib/types';
  import { store } from '$lib/workspace.svelte';
  import { mimeFromName, attachmentDataUrl } from '$lib/utils';

  let { attachment, size = 28 }: { attachment: Attachment; size?: number } = $props();

  let lazyData = $state('');

  const extension = $derived(attachment.name.split('.').pop()?.toLowerCase() ?? '');

  /* O MIME gravado pode ser genérico; a extensão do nome é a segunda opinião. */
  const mime = $derived.by(() => {
    const stored = attachment.mime?.trim().toLowerCase() ?? '';
    if (stored && stored !== 'application/octet-stream') return stored;
    return mimeFromName(attachment.name) || stored || 'application/octet-stream';
  });

  const isImage = $derived(
    attachment.binary && (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'svg', 'ico'].includes(extension)),
  );

  const imageData = $derived(attachment.data || lazyData);

  $effect(() => {
    if (!isImage || attachment.data || !attachment.file) return;
    const cached = thumbCache.get(attachment.id);
    if (cached) {
      lazyData = cached;
      return;
    }
    let cancelled = false;
    void store
      .attachmentData(attachment)
      .then((data) => {
        if (!data) return;
        thumbCache.set(attachment.id, data);
        if (!cancelled) lazyData = data;
      })
      .catch((error) => console.error('Miniatura do anexo:', error));
    return () => {
      cancelled = true;
    };
  });

  const imageSrc = $derived(
    isImage && imageData
      ? attachmentDataUrl(
          mime.startsWith('image/') ? mime : mimeFromName(attachment.name) || 'image/png',
          imageData,
        )
      : '',
  );

  const kind = $derived.by(() => {
    if (isImage) return 'image';
    if (mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'].includes(extension)) return 'audio';
    if (mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv'].includes(extension)) return 'video';
    if (extension === 'pdf') return 'pdf';
    if (extension === 'docx' || extension === 'doc') return 'doc';
    if (extension === 'xlsx' || extension === 'xls') return 'sheet';
    if (extension === 'epub') return 'book';
    if (extension === 'zip') return 'archive';
    return 'file';
  });

  const Icon = $derived.by<LucideIcon>(() => {
    if (kind === 'image') return FileImage;
    if (kind === 'audio') return AudioLines;
    if (kind === 'video') return Film;
    if (kind === 'sheet') return FileSpreadsheet;
    if (kind === 'book') return BookOpen;
    if (kind === 'archive') return FileArchive;
    return FileText;
  });

  const label = $derived((extension || 'arquivo').toUpperCase().slice(0, 4));
</script>

<span
  class="thumb"
  data-kind={kind}
  data-image={isImage}
  style:width="{size}px"
  style:height="{size}px"
  title={attachment.name}
>
  {#if isImage}
    <img src={imageSrc} alt="" loading="lazy" decoding="async" />
  {:else}
    <Icon size={Math.max(12, Math.round(size * 0.47))} strokeWidth={1.6} />
    <span class="thumb-ext" aria-hidden="true">{label}</span>
  {/if}
</span>

<style>
  .thumb {
    flex: none;
    position: relative;
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: 5px;
    background: var(--surface-2);
    color: var(--muted-foreground);
  }

  .thumb[data-image='true'] {
    background: var(--surface);
  }

  .thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .thumb[data-kind='pdf'] {
    color: #b4483f;
  }

  .thumb[data-kind='doc'] {
    color: #3f62b4;
  }

  .thumb[data-kind='sheet'] {
    color: #2f7a4d;
  }

  .thumb[data-kind='book'] {
    color: #7a4a9c;
  }

  .thumb[data-kind='archive'] {
    color: #9a7326;
  }

  .thumb-ext {
    font-family: var(--font-mono);
    font-size: 6.5px;
    line-height: 1;
    letter-spacing: 0.02em;
    opacity: 0.9;
  }
</style>
