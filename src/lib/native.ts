/**
 * Ponte única entre a interface e o sistema.
 * No desktop (Tauri v2) quem responde é o Rust; no navegador as mesmas
 * funções caem para APIs web, para o site continuar funcionando.
 */

import { isTextFileName } from './utils';

export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

const OLLAMA = 'http://127.0.0.1:11434';

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke: call } = await import('@tauri-apps/api/core');
  return call<T>(cmd, args);
}

/* ---------------- workspace ---------------- */

export async function loadWorkspaceRaw(): Promise<string | null> {
  if (!isTauri) return null;
  return invoke<string | null>('load_workspace');
}

export async function saveWorkspaceRaw(contents: string): Promise<void> {
  if (!isTauri) return;
  await invoke('save_workspace', { contents });
}

/* ---------------- palavras frequentes ---------------- */

export async function loadWordbookRaw(): Promise<string | null> {
  if (!isTauri) return null;
  return invoke<string | null>('load_wordbook');
}

export async function saveWordbookRaw(contents: string): Promise<void> {
  if (!isTauri) return;
  await invoke('save_wordbook', { contents });
}

/* -------- pastas reais dos projetos (desktop) -------- */

export interface ProjectSyncPrompt {
  id: string;
  name: string;
  content: string;
  updatedAt: string;
}

export interface ProjectSyncNote {
  id: string;
  text: string;
  updatedAt: string;
}

export interface ProjectSyncPayload {
  id: string;
  name: string;
  createdAt: string;
  storagePath: string;
  prompts: ProjectSyncPrompt[];
  notes: ProjectSyncNote[];
  meta: Record<string, unknown>;
}

export interface ProjectSyncResult {
  id: string;
  path: string;
}

/** Espelha o projeto em arquivos Markdown, com histórico de versões. */
export async function syncProjects(projects: ProjectSyncPayload[]): Promise<ProjectSyncResult[]> {
  if (!isTauri) return [];
  return invoke<ProjectSyncResult[]>('sync_projects', { projects });
}

export async function deleteProjectFolder(path: string): Promise<void> {
  if (!isTauri || !path) return;
  await invoke('delete_project_folder', { path });
}

/* ---------------- arquivos ---------------- */

export async function saveTextAs(contents: string, defaultName: string): Promise<string | null> {
  if (!isTauri) {
    const blob = new Blob([contents], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = defaultName;
    link.click();
    URL.revokeObjectURL(url);
    return defaultName;
  }
  const { save } = await import('@tauri-apps/plugin-dialog');
  const extension = defaultName.split('.').pop() || 'txt';
  const path = await save({
    defaultPath: defaultName,
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
  });
  if (!path) return null;
  await invoke('write_text_file', { path, contents });
  return path;
}

export async function openTextFile(): Promise<{ path: string; contents: string } | null> {
  if (!isTauri) return null;
  const { open } = await import('@tauri-apps/plugin-dialog');
  const selected = await open({
    multiple: false,
    directory: false,
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (!selected || typeof selected !== 'string') return null;
  const contents = await invoke<string>('read_text_file', { path: selected });
  return { path: selected, contents };
}

export async function revealProjectFolder(): Promise<void> {
  if (!isTauri) return;
  const path = await invoke<string>('storage_dir');
  const { revealItemInDir } = await import('@tauri-apps/plugin-opener');
  await revealItemInDir(path);
}

/** Escolhe uma pasta no disco para o projeto acompanhar. */
export async function pickFolderPath(title = 'Escolher pasta de referência para @'): Promise<string | null> {
  if (!isTauri) return null;
  const { open } = await import('@tauri-apps/plugin-dialog');
  const selected = await open({ directory: true, multiple: false, title });
  return typeof selected === 'string' ? selected : null;
}

/** Arquivos da pasta do projeto, em caminhos relativos com barras normais. */
export async function listFolderFiles(dir: string): Promise<string[]> {
  if (!isTauri) return [];
  return invoke<string[]>('list_folder_files', { dir });
}

export interface DiskFile {
  path: string;
  name: string;
  size: number;
  binary: boolean;
  data: string;
}

/** Abre arquivos direto do disco e guarda o caminho, para @referências. */
export async function pickFilesFromDisk(): Promise<DiskFile[]> {
  if (!isTauri) return [];
  const { open } = await import('@tauri-apps/plugin-dialog');
  const selected = await open({ multiple: true, directory: false, title: 'Anexar arquivos' });
  const paths = Array.isArray(selected) ? selected : selected ? [selected] : [];
  const files: DiskFile[] = [];
  for (const path of paths) {
    try {
      const name = path.split(/[\\/]/).pop() || path;
      if (isTextFileName(name)) {
        const data = await invoke<string>('read_text_file', { path });
        files.push({ path, name, size: new Blob([data]).size, binary: false, data });
      } else {
        const data = await invoke<string>('read_file_base64', { path });
        files.push({ path, name, size: Math.round((data.length * 3) / 4), binary: true, data });
      }
    } catch (error) {
      console.error(error);
    }
  }
  return files;
}

/** Mostra um caminho qualquer no explorador de arquivos. */
export async function revealPath(path: string): Promise<void> {
  if (!isTauri || !path) return;
  const { revealItemInDir } = await import('@tauri-apps/plugin-opener');
  await revealItemInDir(path);
}

/** Abre um arquivo no aplicativo padrão do sistema. */
export async function openPath(path: string): Promise<void> {
  if (!isTauri || !path) return;
  const { openPath: openWithSystem } = await import('@tauri-apps/plugin-opener');
  await openWithSystem(path);
}

export async function openExternal(url: string): Promise<void> {
  if (!url) return;
  if (!isTauri) {
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }
  const { openUrl } = await import('@tauri-apps/plugin-opener');
  await openUrl(url);
}

/* ---------------- janela (barra de título própria) ---------------- */

export const appWindow = {
  async minimize() {
    if (!isTauri) return;
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().minimize();
  },
  async toggleMaximize() {
    if (!isTauri) return;
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().toggleMaximize();
  },
  async close() {
    if (!isTauri) return;
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().close();
  },
  async isMaximized(): Promise<boolean> {
    if (!isTauri) return false;
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    return getCurrentWindow().isMaximized();
  },
  async onResize(handler: () => void): Promise<() => void> {
    if (!isTauri) return () => {};
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    return getCurrentWindow().onResized(handler);
  },
};

/* ---------------- IA local (Ollama) ---------------- */

export interface AiStatus {
  running: boolean;
  models: string[];
  detail?: string;
}

export async function aiStatus(): Promise<AiStatus> {
  if (isTauri) {
    try {
      const models = await invoke<string[]>('ai_status');
      return { running: true, models };
    } catch (error) {
      return { running: false, models: [], detail: String(error) };
    }
  }
  try {
    const response = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(2500) });
    if (!response.ok) return { running: false, models: [] };
    const payload = (await response.json()) as { models?: { name: string }[] };
    return { running: true, models: (payload.models ?? []).map((model) => model.name) };
  } catch {
    return { running: false, models: [] };
  }
}

export interface GenerateOptions {
  model: string;
  prompt: string;
  system?: string;
  maxTokens?: number;
  temperature?: number;
}

export async function aiGenerate(options: GenerateOptions): Promise<string> {
  if (isTauri) {
    return invoke<string>('ai_generate', {
      model: options.model,
      prompt: options.prompt,
      system: options.system ?? '',
      maxTokens: options.maxTokens ?? 180,
      temperature: options.temperature ?? 0.5,
    });
  }
  const response = await fetch(`${OLLAMA}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: options.model,
      prompt: options.prompt,
      system: options.system ?? '',
      stream: false,
      options: {
        num_predict: options.maxTokens ?? 180,
        temperature: options.temperature ?? 0.5,
      },
    }),
  });
  if (!response.ok) throw new Error(`O Ollama respondeu ${response.status}`);
  const payload = (await response.json()) as { response?: string };
  return (payload.response ?? '').trim();
}
