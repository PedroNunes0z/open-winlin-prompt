import {
  ensureFileName,
  extensionOf,
  fileKind,
  hasSupportedExtension,
  starterFor,
  stripFileExtension,
  type FileKind,
} from './formats';
import { normalizeWorkspace } from './normalize';
import { createSeedWorkspace } from './seed';
import type {
  ApiItem,
  Attachment,
  IdeItem,
  Note,
  Project,
  Prompt,
  SiteItem,
  StickyColor,
  Task,
  Workspace,
  WorkspaceView,
} from './types';
import { isTextFileName, joinPath, mimeFromName, nowIso, sha256Hex, uid } from './utils';
import * as native from './native';
import { secrets } from './secrets.svelte';
import { wordbook } from './wordbook.svelte';

export type SaveState = 'saved' | 'saving' | 'error';
export interface Toast {
  id: number;
  message: string;
  tone: 'info' | 'error';
}

function isTextLike(file: File): boolean {
  if (
    file.type.startsWith('image/') ||
    file.type.startsWith('audio/') ||
    file.type.startsWith('video/')
  ) {
    return false;
  }
  if (file.type.startsWith('text/')) return true;
  if (/json|javascript|xml|csv|markdown|yaml|x-sh/.test(file.type)) return true;
  return isTextFileName(file.name);
}

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('Falha ao ler o arquivo'));
    reader.onload = () => {
      const result = String(reader.result ?? '');
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.readAsDataURL(file);
  });
}

class WorkspaceStore {
  data = $state<Workspace>(createSeedWorkspace());
  loaded = $state(false);
  saveState = $state<SaveState>('saved');

  view = $state<WorkspaceView>('editor');
  activeAttachmentId = $state<string | null>(null);
  settingsOpen = $state(false);
  paletteOpen = $state(false);
  sidebarOpen = $state(true);
  previewVisible = $state(true);
  split = $state(52);
  toasts = $state<Toast[]>([]);

  #saveTimer: ReturnType<typeof setTimeout> | null = null;
  #toastId = 0;
  #syncPromise: Promise<void> | null = null;
  #syncQueued: Promise<void> | null = null;
  #projectSyncError = false;

  /* ---------------- leitura ---------------- */

  get project(): Project {
    return (
      this.data.projects.find((project) => project.id === this.data.activeProjectId) ??
      this.data.projects[0]
    );
  }

  get prompt(): Prompt | undefined {
    return this.project.prompts.find((prompt) => prompt.id === this.data.activePromptId);
  }

  get tabs(): Prompt[] {
    const lookup = new Map(this.project.prompts.map((prompt) => [prompt.id, prompt]));
    return this.data.openTabs
      .map((id) => lookup.get(id))
      .filter((prompt): prompt is Prompt => Boolean(prompt));
  }

  get activeAttachment(): Attachment | undefined {
    return this.project.attachments.find((attachment) => attachment.id === this.activeAttachmentId);
  }

  get activeNote(): Note | undefined {
    return (
      this.project.notes.find((note) => note.id === this.project.activeNoteId) ?? this.project.notes[0]
    );
  }

  get hasPrompt(): boolean {
    return Boolean(this.prompt);
  }

  /** Prompts do projeto, do editado mais recentemente para o mais antigo. */
  get recentPrompts(): Prompt[] {
    return [...this.project.prompts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  /**
   * Tamanho do workspace em bytes.
   *
   * É calculado quando o workspace é gravado (e não a cada leitura): o getter
   * antigo fazia `JSON.stringify` do workspace inteiro toda vez que a barra
   * lateral lia o valor, o que pesava em workspace grande.
   */
  get storageBytes(): number {
    return this.#storageBytes;
  }

  #storageBytes = $state(0);

  #measureStorage(json: string): void {
    try {
      this.#storageBytes = new Blob([json]).size;
    } catch {
      this.#storageBytes = 0;
    }
  }

  /* ---------------- ciclo de vida ---------------- */

  async init(): Promise<void> {
    try {
      const raw = await native.loadWorkspaceRaw();
      this.data = raw ? normalizeWorkspace(JSON.parse(raw)) : createSeedWorkspace();
      if (!raw) await native.saveWorkspaceRaw(JSON.stringify(this.data));
      this.#measureStorage(raw ?? JSON.stringify(this.data));
    } catch (error) {
      console.error('Não foi possível carregar o workspace:', error);
      this.notify('O workspace salvo não pôde ser lido. Começamos com um exemplo.', 'error');
      this.data = createSeedWorkspace();
    } finally {
      await wordbook.init(this.data.projects);
      this.loaded = true;
      await this.syncProjectFiles();
      await this.#migrateAttachments();
      if (this.project.folder) void this.refreshFolder();
    }
  }

  /**
   * Anexos antigos guardavam os bytes no workspace: nesta primeira execução
   * eles passam para arquivo do projeto, como os novos.
   */
  async #migrateAttachments(): Promise<void> {
    let changed = false;
    for (const project of this.data.projects) {
      for (const attachment of project.attachments) {
        if (!attachment.binary || !attachment.data || attachment.file) continue;
        await this.#storeAttachment(attachment, project);
        if (attachment.file) changed = true;
      }
    }
    if (changed) await this.saveNow();
  }

  save(): void {
    if (!this.loaded) return;
    this.saveState = 'saving';
    if (this.#saveTimer) clearTimeout(this.#saveTimer);
    this.#saveTimer = setTimeout(() => void this.saveNow(), 400);
  }

  async saveNow(): Promise<void> {
    if (this.#saveTimer) clearTimeout(this.#saveTimer);
    try {
      const json = this.#serialize();
      await native.saveWorkspaceRaw(json);
      this.#measureStorage(json);
      this.saveState = 'saved';
      wordbook.refresh(this.data.projects);
      void this.syncProjectFiles();
    } catch (error) {
      console.error('Falha ao salvar:', error);
      this.saveState = 'error';
      this.notify('Não foi possível salvar o workspace.', 'error');
    }
  }

  /**
   * JSON do workspace sem os bytes dos anexos que já estão no disco.
   *
   * O conteúdo sai da memória só durante a serialização e volta logo depois:
   * sem isso o `workspace.json` voltaria a carregar dezenas de MB em base64 a
   * cada gravação, que é justamente o que guardar os anexos em arquivo evita.
   */
  #serialize(): string {
    const detached: { attachment: Attachment; data: string }[] = [];
    for (const project of this.data.projects) {
      for (const attachment of project.attachments) {
        if (attachment.file && attachment.data) {
          detached.push({ attachment, data: attachment.data });
          attachment.data = '';
        }
      }
    }
    try {
      return JSON.stringify(this.data);
    } finally {
      for (const item of detached) item.attachment.data = item.data;
    }
  }

  notify(message: string, tone: 'info' | 'error' = 'info'): void {
    const toast: Toast = { id: ++this.#toastId, message, tone };
    this.toasts = [...this.toasts, toast];
    setTimeout(() => {
      this.toasts = this.toasts.filter((item) => item.id !== toast.id);
    }, 4200);
  }

  /* ---------------- projetos ---------------- */

  createProject(name: string): void {
    const project: Project = {
      id: uid('proj'),
      name: name.trim() || 'Projeto sem nome',
      createdAt: nowIso(),
      folder: '',
      storagePath: '',
      files: [],
      prompts: [],
      attachments: [],
      apis: [],
      ides: [],
      websites: [],
      board: { columns: createSeedWorkspace().projects[0].board.columns },
      tasks: [],
      notes: [],
      activeNoteId: null,
    };
    this.data.projects.push(project);
    this.selectProject(project.id);
    this.save();
  }

  selectProject(id: string): void {
    const project = this.data.projects.find((item) => item.id === id);
    if (!project) return;
    this.data.activeProjectId = id;
    this.data.activePromptId = project.prompts[0]?.id ?? '';
    this.data.openTabs = project.prompts.map((prompt) => prompt.id).slice(0, 4);
    this.view = 'editor';
    this.activeAttachmentId = null;
    this.save();
    if (project.folder) void this.refreshFolder();
  }

  renameProject(id: string, name: string): void {
    const project = this.data.projects.find((item) => item.id === id);
    if (!project) return;
    project.name = name.trim() || project.name;
    this.save();
  }

  deleteProject(id: string): void {
    if (this.data.projects.length <= 1) {
      this.notify('É preciso manter ao menos um projeto.', 'error');
      return;
    }
    const removed = this.data.projects.find((project) => project.id === id);
    const storagePath = removed?.storagePath ?? '';
    this.data.projects = this.data.projects.filter((project) => project.id !== id);
    if (this.data.activeProjectId === id) this.selectProject(this.data.projects[0].id);
    this.save();
    if (storagePath) {
      void native.deleteProjectFolder(storagePath).catch((error) => {
        console.error(error);
        this.notify('A pasta do projeto não pôde ser apagada.', 'error');
      });
    }
  }

  /* ---------------- pasta do projeto ---------------- */

  /** Aponta o projeto para uma pasta do disco (ou esquece a atual). */
  async setFolder(folder: string): Promise<void> {
    this.project.folder = folder.trim();
    this.project.files = [];
    if (this.project.folder) await this.refreshFolder();
    this.save();
  }

  async refreshFolder(): Promise<void> {
    const folder = this.project.folder;
    if (!folder) return;
    try {
      this.project.files = await native.listFolderFiles(folder);
      this.save();
    } catch (error) {
      console.error(error);
      this.notify('Não foi possível ler a pasta do projeto.', 'error');
    }
  }

  /**
   * Cria/atualiza a pasta real do projeto: prompts, notas e histórico.
   *
   * A promessa resolve quando a gravação termina, para quem precisa do
   * `storagePath` logo em seguida (anexos, por exemplo) poder esperar. Se já
   * roda uma gravação, a chamada entra na fila e resolve depois dela.
   */
  syncProjectFiles(): Promise<void> {
    if (this.#syncPromise) {
      this.#syncQueued ??= this.#syncPromise.then(() => {
        this.#syncQueued = null;
        return this.syncProjectFiles();
      });
      return this.#syncQueued;
    }
    const run = this.#runProjectSync();
    this.#syncPromise = run;
    void run.finally(() => {
      if (this.#syncPromise === run) this.#syncPromise = null;
    });
    return run;
  }

  async #runProjectSync(): Promise<void> {
    try {
      const results = await native.syncProjects(
        this.data.projects.map((project) => ({
          id: project.id,
          name: project.name,
          createdAt: project.createdAt,
          storagePath: project.storagePath,
          prompts: project.prompts.map((prompt) => ({
            id: prompt.id,
            name: prompt.name,
            content: prompt.content,
            updatedAt: prompt.updatedAt,
          })),
          notes: project.notes.map((note) => ({
            id: note.id,
            text: note.text,
            updatedAt: note.updatedAt,
          })),
          meta: {
            folder: project.folder,
            files: project.files,
            board: project.board,
            tasks: project.tasks,
            apis: project.apis.map((api) => ({ ...api, apiKey: '' })),
            ides: project.ides,
            websites: project.websites,
            activeNoteId: project.activeNoteId,
            attachments: project.attachments.map((attachment) => ({
              id: attachment.id,
              name: attachment.name,
              mime: attachment.mime,
              size: attachment.size,
              path: attachment.path,
              file: attachment.file,
              hash: attachment.hash,
              createdAt: attachment.createdAt,
            })),
          },
        })),
      );
      let changed = false;
      for (const result of results) {
        const project = this.data.projects.find((item) => item.id === result.id);
        if (project && project.storagePath !== result.path) {
          project.storagePath = result.path;
          changed = true;
        }
      }
      this.#projectSyncError = false;
      if (changed) this.save();
    } catch (error) {
      console.error('Não foi possível gravar os arquivos do projeto:', error);
      if (!this.#projectSyncError) {
        this.#projectSyncError = true;
        this.notify('Os arquivos do projeto não puderam ser gravados no disco.', 'error');
      }
    }
  }

  async revealProjectStorage(): Promise<void> {
    if (!this.project.storagePath) await this.syncProjectFiles();
    const path = this.project.storagePath;
    if (path) await native.revealPath(path);
  }

  /** Troca @referências pelos caminhos completos no disco, para colar fora do app. */
  resolveMentions(text: string): string {
    const project = this.project;
    const lookup = new Map<string, string>();
    for (const file of project.files) lookup.set(file.toLowerCase(), joinPath(project.folder, file));
    for (const attachment of project.attachments) {
      if (attachment.path) lookup.set(attachment.name.toLowerCase(), attachment.path);
    }
    if (lookup.size === 0) return text;
    return text.replace(/@([\p{L}\w][\p{L}\w./-]*)/gu, (match, raw: string) => {
      const name = raw.replace(/[.,;:!?]+$/, '');
      const path = lookup.get(name.toLowerCase());
      return path ? path + raw.slice(name.length) : match;
    });
  }

  /* ---------------- prompts ---------------- */

  createPrompt(name = '', kind: FileKind = 'md'): void {
    const fileName = ensureFileName(name, kind);
    const prompt: Prompt = {
      id: uid('doc'),
      name: fileName,
      content: starterFor(fileKind(fileName)),
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    this.project.prompts.unshift(prompt);
    this.openPrompt(prompt.id);
    this.save();
    this.notify(`"${fileName}" criado.`);
  }

  openPrompt(id: string): void {
    const prompt = this.project.prompts.find((item) => item.id === id);
    if (!prompt) return;
    if (!this.data.openTabs.includes(id)) this.data.openTabs.push(id);
    this.data.activePromptId = id;
    this.view = 'editor';
    this.activeAttachmentId = null;
    this.save();
  }

  closeTab(id: string): void {
    const index = this.data.openTabs.indexOf(id);
    this.data.openTabs = this.data.openTabs.filter((tabId) => tabId !== id);
    if (this.data.activePromptId === id) {
      const next = this.data.openTabs[Math.min(index, this.data.openTabs.length - 1)];
      // Sem abas abertas o editor fica livre: a tela de atalhos assume.
      this.data.activePromptId = next ?? '';
      this.view = 'editor';
    }
    this.save();
  }

  renamePrompt(id: string, name: string): void {
    const prompt = this.project.prompts.find((item) => item.id === id);
    if (!prompt) return;
    const base = name.trim();
    if (!base) return;
    const extension = extensionOf(prompt.name) || 'md';
    const next = hasSupportedExtension(base)
      ? base
      : `${stripFileExtension(base)}.${extension}`;
    prompt.name = ensureFileName(next, fileKind(next));
    prompt.updatedAt = nowIso();
    this.save();
  }

  deletePrompt(id: string): void {
    this.project.prompts = this.project.prompts.filter((prompt) => prompt.id !== id);
    this.data.openTabs = this.data.openTabs.filter((tabId) => tabId !== id);
    if (this.data.activePromptId === id) {
      this.data.activePromptId = this.data.openTabs[0] ?? '';
    }
    this.save();
  }

  setContent(content: string): void {
    const prompt = this.prompt;
    if (!prompt || prompt.content === content) return;
    prompt.content = content;
    prompt.updatedAt = nowIso();
    this.save();
  }

  /* ---------------- anexos ---------------- */

  /**
   * Pasta do projeto no disco, criando-a se preciso. É onde ficam os arquivos
   * de anexo, então quem grava ou lê espera por ela.
   */
  async #projectStorage(project: Project): Promise<string> {
    if (!project.storagePath) await this.syncProjectFiles();
    return project.storagePath;
  }

  /**
   * Tira os bytes do anexo de dentro do workspace gravado: escreve em
   * `anexos/` do projeto e deixa caminho + metadados. Na memória o conteúdo
   * continua durante a sessão (prévia e miniatura funcionam na hora); o que
   * vai para o `workspace.json` vai sem os bytes.
   */
  async #storeAttachment(attachment: Attachment, project: Project = this.project): Promise<void> {
    if (!attachment.data || !attachment.binary) return;
    const dir = await this.#projectStorage(project);
    if (!dir) return;
    try {
      attachment.hash = attachment.hash || (await sha256Hex(attachment.data));
      attachment.file = await native.writeAttachmentFile(
        dir,
        attachment.id,
        attachment.name,
        attachment.data,
      );
    } catch (error) {
      console.error('Não foi possível guardar o anexo no disco:', error);
      this.notify(`"${attachment.name}" ficou só na memória: o arquivo não pôde ser gravado.`, 'error');
    }
  }

  /**
   * Bytes do anexo: os que estão no workspace ou, quando o conteúdo já foi
   * para o disco, os lidos do arquivo do projeto.
   */
  async attachmentData(attachment: Attachment): Promise<string> {
    if (attachment.data) return attachment.data;
    if (!attachment.file || !this.project.storagePath) return '';
    return native.readFileBase64(joinPath(this.project.storagePath, attachment.file));
  }

  async addAttachments(files: File[]): Promise<void> {
    for (const file of files) {
      if (file.size > 50 * 1024 * 1024) {
        this.notify(`"${file.name}" passa de 50 MB e ficou de fora.`, 'error');
        continue;
      }
      try {
        const binary = !isTextLike(file);
        const attachment: Attachment = {
          id: uid('att'),
          name: file.name,
          mime:
            file.type ||
            mimeFromName(file.name) ||
            (binary ? 'application/octet-stream' : 'text/plain'),
          size: file.size,
          binary,
          data: binary ? await readAsBase64(file) : await file.text(),
          createdAt: nowIso(),
        };
        this.project.attachments.unshift(attachment);
        await this.#storeAttachment(attachment);
        this.notify(`"${file.name}" anexado.`);
      } catch (error) {
        console.error(error);
        this.notify(`Não foi possível ler "${file.name}".`, 'error');
      }
    }
    this.save();
  }

  /** Anexa arquivos escolhidos no disco, guardando o caminho original. Devolve os nomes anexados. */
  async addAttachmentsFromDisk(): Promise<string[]> {
    const added: string[] = [];
    const files = await native.pickFilesFromDisk();
    for (const file of files) {
      if (file.size > 50 * 1024 * 1024) {
        this.notify(`"${file.name}" passa de 50 MB e ficou de fora.`, 'error');
        continue;
      }
      const attachment: Attachment = {
        id: uid('att'),
        name: file.name,
        mime: file.binary
          ? mimeFromName(file.name) || 'application/octet-stream'
          : 'text/plain',
        size: file.size,
        binary: file.binary,
        data: file.data,
        path: file.path,
        createdAt: nowIso(),
      };
      this.project.attachments.unshift(attachment);
      await this.#storeAttachment(attachment);
      added.push(file.name);
      this.notify(`"${file.name}" anexado.`);
    }
    if (added.length) this.save();
    return added;
  }

  openAttachment(id: string): void {
    this.activeAttachmentId = id;
    this.view = 'attachment';
  }

  deleteAttachment(id: string): void {
    const removed = this.project.attachments.find((item) => item.id === id);
    this.project.attachments = this.project.attachments.filter((item) => item.id !== id);
    if (this.activeAttachmentId === id) {
      this.activeAttachmentId = null;
      this.view = 'editor';
    }
    if (removed?.file && this.project.storagePath) {
      void native
        .deleteAttachmentFile(this.project.storagePath, removed.file)
        .catch((error) => console.error('Não foi possível apagar o arquivo do anexo:', error));
    }
    this.save();
  }

  /* ---------------- biblioteca ---------------- */

  addApi(item: Omit<ApiItem, 'id' | 'createdAt'>): ApiItem {
    const api: ApiItem = { ...item, id: uid('api'), createdAt: nowIso() };
    this.project.apis.push(api);
    this.save();
    return api;
  }

  addIde(item: Omit<IdeItem, 'id' | 'createdAt'>): void {
    this.project.ides.push({ ...item, id: uid('ide'), createdAt: nowIso() });
    this.save();
  }

  addWebsite(item: Omit<SiteItem, 'id' | 'createdAt'>): void {
    this.project.websites.push({ ...item, id: uid('web'), createdAt: nowIso() });
    this.save();
  }

  removeLibraryItem(kind: 'api' | 'ide' | 'website', id: string): void {
    if (kind === 'api') this.project.apis = this.project.apis.filter((item) => item.id !== id);
    if (kind === 'ide') this.project.ides = this.project.ides.filter((item) => item.id !== id);
    if (kind === 'website') this.project.websites = this.project.websites.filter((item) => item.id !== id);
    /* A chave da API sai junto do item. */
    if (kind === 'api') secrets.remove(id);
    this.save();
  }

  /* ---------------- quadro de tarefas ---------------- */

  addTask(input: { title: string; detail: string; color: StickyColor; columnId: string }): void {
    const task: Task = {
      id: uid('task'),
      title: input.title.trim() || 'Tarefa',
      detail: input.detail,
      color: input.color,
      columnId: input.columnId,
      createdAt: nowIso(),
    };
    this.project.tasks.push(task);
    this.save();
  }

  updateTask(id: string, patch: Partial<Omit<Task, 'id'>>): void {
    const task = this.project.tasks.find((item) => item.id === id);
    if (!task) return;
    Object.assign(task, patch);
    this.save();
  }

  moveTask(id: string, columnId: string): void {
    this.updateTask(id, { columnId });
  }

  deleteTask(id: string): void {
    this.project.tasks = this.project.tasks.filter((task) => task.id !== id);
    this.save();
  }

  /* ---------------- notas ---------------- */

  addNote(): void {
    const note: Note = {
      id: uid('note'),
      text: '',
      paper: 'cream',
      remindAt: '',
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    this.project.notes.unshift(note);
    this.project.activeNoteId = note.id;
    this.save();
  }

  updateNote(id: string, patch: Partial<Omit<Note, 'id' | 'createdAt'>>): void {
    const note = this.project.notes.find((item) => item.id === id);
    if (!note) return;
    Object.assign(note, patch);
    note.updatedAt = nowIso();
    this.save();
  }

  deleteNote(id: string): void {
    this.project.notes = this.project.notes.filter((note) => note.id !== id);
    if (this.project.activeNoteId === id) this.project.activeNoteId = this.project.notes[0]?.id ?? null;
    this.save();
  }

  selectNote(id: string): void {
    this.project.activeNoteId = id;
    this.save();
  }

  /* ---------------- workspace ---------------- */

  /**
   * Backup do workspace em objeto, com os bytes dos anexos que moram no disco
   * trazidos de volta (o workspace em si não os guarda).
   */
  async exportWorkspace(): Promise<Workspace> {
    const copy = JSON.parse(JSON.stringify(this.data)) as Workspace;
    for (const project of copy.projects) {
      if (!project.storagePath) continue;
      for (const attachment of project.attachments) {
        if (attachment.data || !attachment.file) continue;
        try {
          attachment.data = await native.readFileBase64(
            joinPath(project.storagePath, attachment.file),
          );
        } catch (error) {
          console.error(`Anexo "${attachment.name}" não pôde entrar no backup:`, error);
        }
      }
    }
    return copy;
  }

  async exportJson(): Promise<string> {
    return JSON.stringify(await this.exportWorkspace(), null, 2);
  }

  async importJson(text: string): Promise<boolean> {
    try {
      this.data = normalizeWorkspace(JSON.parse(text));
      /* Caminhos do backup podem ser de outra máquina. O sync recria abaixo. */
      for (const project of this.data.projects) project.storagePath = '';
      this.view = 'editor';
      this.activeAttachmentId = null;
      await this.saveNow();
      /* Anexos do backup chegam embutidos: voltam para o disco do projeto. */
      await this.syncProjectFiles();
      for (const project of this.data.projects) {
        for (const attachment of project.attachments) {
          await this.#storeAttachment(attachment, project);
        }
      }
      await this.saveNow();
      this.notify('Backup restaurado.');
      return true;
    } catch (error) {
      console.error(error);
      this.notify('Este arquivo não é um backup válido.', 'error');
      return false;
    }
  }

  reset(): void {
    this.data = createSeedWorkspace();
    for (const project of this.data.projects) project.storagePath = '';
    this.view = 'editor';
    this.saveNow();
    this.notify('Workspace restaurado para o exemplo.');
  }

  setTheme(theme: 'light' | 'dark'): void {
    this.data.theme = theme;
    this.save();
  }

  setAccent(accent: Workspace['accent']): void {
    this.data.accent = accent;
    this.save();
  }
}

export const store = new WorkspaceStore();
