<script lang="ts">
  import { fileKindInfo, type FileKind } from '$lib/formats';

  let { kind }: { kind: FileKind } = $props();

  const info = $derived(fileKindInfo(kind));
</script>

<span class="file-kind-badge" data-kind={kind} title={info.label}>
  {info.short}
</span>
