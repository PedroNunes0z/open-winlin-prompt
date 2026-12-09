/**
 * Ponte única entre a interface e o sistema.
 * O aplicativo é só para desktop (Windows e Linux) e quem responde é o Rust.
 * A interface Vite não tem mais versão para navegador; quando a ponte não está
 * disponível (`npm run dev` fora do Tauri) as funções falham de forma silenciosa.
 */

import { isTextFileName } from './utils';
import type { LocalSkill, NodeStatus, RemoteSkill } from './types';

type Invoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

let invokePromise: Promise<Invoke> | null = null;

/** A ponte só existe dentro do aplicativo; no navegador não há o que chamar. */
export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

function loadInvoke(): Promise<Invoke> {
  invokePromise ??= import('@tauri-apps/api/core').then((module) => module.invoke as Invoke);
  return invokePromise;
}

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri) throw new Error('Este recurso só existe no aplicativo de desktop.');
  const call = await loadInvoke();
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

/* ---------------- chaves de API (fora do workspace) ---------------- */

export async function loadSecretsRaw(): Promise<string | null> {
  if (!isTauri) return null;
  return invoke<string | null>('load_secrets');
}

export async function saveSecretsRaw(contents: string): Promise<void> {
  if (!isTauri) return;
  await invoke('save_secrets', { contents });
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

/** Lê um arquivo do disco em base64. */
export async function readFileBase64(path: string): Promise<string> {
  return invoke<string>('read_file_base64', { path });
}

/**
 * Grava os bytes de um anexo em `anexos/` do projeto e devolve o caminho
 * relativo, que é o que fica guardado no workspace.
 */
export async function writeAttachmentFile(
  projectDir: string,
  id: string,
  name: string,
  data: string,
): Promise<string> {
  return invoke<string>('write_attachment_file', { projectDir, id, name, data });
}

export async function deleteAttachmentFile(projectDir: string, relative: string): Promise<void> {
  if (!projectDir || !relative) return;
  await invoke('delete_attachment_file', { projectDir, relative });
}

export async function saveTextAs(contents: string, defaultName: string): Promise<string | null> {
  if (!isTauri) return null;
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
  await invoke('reveal_in_explorer', { path });
}

/** Escolhe uma pasta no disco para o projeto acompanhar. */
export async function pickFolderPath(title = 'Escolher pasta de referência para @'): Promise<string | null> {
  if (!isTauri) return null;
  const { open } = await import('@tauri-apps/plugin-dialog');
  const selected = await open({ directory: true, multiple: false, title });
  return typeof selected === 'string' ? selected : null;
}

/** Escolhe um arquivo (ou pasta) qualquer e devolve o caminho. */
export async function pickPath(options: {
  directory?: boolean;
  title?: string;
  extensions?: string[];
}): Promise<string | null> {
  if (!isTauri) return null;
  const { open } = await import('@tauri-apps/plugin-dialog');
  const selected = await open({
    multiple: false,
    directory: options.directory ?? false,
    title: options.title,
    filters: options.extensions ? [{ name: 'Arquivo', extensions: options.extensions }] : undefined,
  });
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
  await invoke('reveal_in_explorer', { path });
}

/** Abre um arquivo no aplicativo padrão do sistema. */
export async function openPath(path: string): Promise<void> {
  if (!isTauri || !path) return;
  await invoke('open_with_system', { path });
}

/**
 * O endereço salvo na biblioteca pode vir sem esquema (`exemplo.com`) ou sem
 * `www`; o sistema precisa de uma URL completa para abrir no navegador.
 */
export function normalizeExternalUrl(raw: string): string {
  const value = raw.trim();
  if (!value) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return value;
  /* Endereços digitados sem esquema são tratados como site. */
  return `https://${value.replace(/^\/+/, '')}`;
}

export async function openExternal(url: string): Promise<void> {
  const target = normalizeExternalUrl(url);
  if (!target || !isTauri) return;
  const { openUrl } = await import('@tauri-apps/plugin-opener');
  await openUrl(target);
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
  if (!isTauri) return { running: false, models: [], detail: 'A IA local só existe no aplicativo.' };
  try {
    const models = await invoke<string[]>('ai_status');
    return { running: true, models };
  } catch (error) {
    return { running: false, models: [], detail: String(error) };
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
  return invoke<string>('ai_generate', {
    model: options.model,
    prompt: options.prompt,
    system: options.system ?? '',
    maxTokens: options.maxTokens ?? 180,
    temperature: options.temperature ?? 0.5,
  });
}

export interface StreamHandlers {
  onChunk: (chunk: string) => void;
  onDone?: () => void;
  onCancelled?: () => void;
  onError?: (error: string) => void;
}

/**
 * Acompanha uma geração em pedaços. Os eventos vêm do Rust (`ai:chunk`,
 * `ai:done`, `ai:cancelled`, `ai:error`) e são filtrados pelo id do pedido.
 * Devolve a função que encerra a escuta.
 */
export async function listenAiStream(id: string, handlers: StreamHandlers): Promise<() => void> {
  if (!isTauri) return () => {};
  const { listen } = await import('@tauri-apps/api/event');
  type Payload = { id: string; chunk?: string; error?: string };
  const stops = await Promise.all([
    listen<Payload>('ai:chunk', (event) => {
      if (event.payload.id === id && event.payload.chunk) handlers.onChunk(event.payload.chunk);
    }),
    listen<Payload>('ai:done', (event) => {
      if (event.payload.id === id) handlers.onDone?.();
    }),
    listen<Payload>('ai:cancelled', (event) => {
      if (event.payload.id === id) handlers.onCancelled?.();
    }),
    listen<Payload>('ai:error', (event) => {
      if (event.payload.id === id) handlers.onError?.(event.payload.error ?? '');
    }),
  ]);
  return () => stops.forEach((stop) => stop());
}

/** Pede a geração em pedaços; o texto chega por `listenAiStream`. */
export async function aiGenerateStream(id: string, options: GenerateOptions): Promise<void> {
  await invoke('ai_generate_stream', {
    id,
    model: options.model,
    prompt: options.prompt,
    system: options.system ?? '',
    maxTokens: options.maxTokens ?? 180,
    temperature: options.temperature ?? 0.5,
  });
}

export async function aiCancel(id: string): Promise<void> {
  if (!isTauri) return;
  await invoke('ai_cancel', { id });
}

/* ---------------- skills (.agents) ---------------- */

export async function skillsRoot(): Promise<string> {
  return invoke<string>('skills_root');
}

export async function listSkills(): Promise<LocalSkill[]> {
  return invoke<LocalSkill[]>('list_skills');
}

export async function readSkill(name: string): Promise<string> {
  return invoke<string>('read_skill', { name });
}

export async function deleteSkill(name: string): Promise<void> {
  await invoke('delete_skill', { name });
}

/** Importa um `.md` ou uma pasta com SKILL.md e devolve os nomes criados. */
export async function importSkill(path: string): Promise<string[]> {
  return invoke<string[]>('import_skill', { path });
}

export interface SkillFile {
  path: string;
  /** Conteúdo em base64. */
  data: string;
}

export async function writeSkillFiles(name: string, files: SkillFile[]): Promise<string> {
  return invoke<string>('write_skill_files', { name, files });
}

export async function searchRemoteSkills(query: string): Promise<RemoteSkill[]> {
  return invoke<RemoteSkill[]>('search_remote_skills', { query });
}

export async function popularRemoteSkills(): Promise<RemoteSkill[]> {
  return invoke<RemoteSkill[]>('popular_remote_skills');
}

export async function nodeStatus(): Promise<NodeStatus> {
  return invoke<NodeStatus>('node_status');
}

/** Instala o Node.js LTS pelo winget (Windows). */
export async function installNode(): Promise<string> {
  return invoke<string>('install_node');
}

/** `npx skills add <ref> -g -y` */
export async function installSkill(reference: string): Promise<string> {
  return invoke<string>('install_skill', { reference });
}

/** `npx skills use <ref>` */
export async function previewSkill(reference: string): Promise<string> {
  return invoke<string>('preview_skill', { reference });
}

