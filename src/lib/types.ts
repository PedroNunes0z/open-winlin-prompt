export interface Prompt {
  id: string;
  name: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface Attachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  /** Imagem, PDF, áudio e vídeo ficam em base64; texto fica legível. */
  binary: boolean;
  /** Bytes do anexo. Vazio quando o conteúdo já está no arquivo do disco. */
  data: string;
  /** Caminho do arquivo do anexo, relativo à pasta do projeto (`anexos/…`). */
  file?: string;
  /** Hash do conteúdo, para reconhecer o mesmo arquivo de novo. */
  hash?: string;
  /** Caminho original no disco, quando o arquivo veio de lá. */
  path?: string;
  createdAt: string;
}

export interface ApiItem {
  id: string;
  provider: string;
  siteUrl: string;
  baseUrl: string;
  /** Fica vazio: a chave mora em `secrets.json`, fora do workspace. */
  apiKey: string;
  modelIds: string;
  createdAt: string;
}

export interface IdeItem {
  id: string;
  name: string;
  siteUrl: string;
  description: string;
  createdAt: string;
}

export interface SiteItem {
  id: string;
  name: string;
  siteUrl: string;
  description: string;
  createdAt: string;
}

export interface BoardColumn {
  id: string;
  name: string;
}

export type StickyColor = 'yellow' | 'pink' | 'mint' | 'sky' | 'lilac' | 'peach';

export interface Task {
  id: string;
  title: string;
  detail: string;
  color: StickyColor;
  columnId: string;
  createdAt: string;
}

export type PaperColor = 'cream' | 'rose' | 'mint' | 'sky' | 'lilac' | 'sand';

export interface Note {
  id: string;
  text: string;
  paper: PaperColor;
  remindAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  name: string;
  createdAt: string;
  /** Pasta do disco que o projeto acompanha para @referências. */
  folder: string;
  /** Pasta gerenciada pelo app no desktop, com prompts e histórico em arquivos. */
  storagePath: string;
  /** Arquivos da pasta, em caminhos relativos com barras normais. */
  files: string[];
  prompts: Prompt[];
  attachments: Attachment[];
  apis: ApiItem[];
  ides: IdeItem[];
  websites: SiteItem[];
  board: { columns: BoardColumn[] };
  tasks: Task[];
  notes: Note[];
  activeNoteId: string | null;
}

export interface AiSettings {
  enabled: boolean;
  when: 'pause' | 'typing' | 'manual';
  size: 'auto' | 'short' | 'medium' | 'long';
  model: string;
}

export interface Workspace {
  version: 2;
  theme: 'light' | 'dark';
  accent: 'verde' | 'azul' | 'roxo' | 'turquesa' | 'ambar' | 'rosa';
  ai: AiSettings;
  activeProjectId: string;
  activePromptId: string;
  openTabs: string[];
  projects: Project[];
  backup: { lastAt: string; fileName: string };
}

export type WorkspaceView = 'editor' | 'board' | 'notes' | 'attachment' | 'skills';

/* ---------------- skills ---------------- */

/** Skill instalada em `~/.agents/skills`. */
export interface LocalSkill {
  name: string;
  title: string;
  description: string;
  files: number;
  /** Modificação do SKILL.md em milissegundos desde 1970. */
  updatedAt: number;
  source: string;
}

/** Skill do índice do skills.sh. */
export interface RemoteSkill {
  id: string;
  source: string;
  skillId: string;
  name: string;
  installs: number;
}

export interface NodeStatus {
  installed: boolean;
  version: string;
}

