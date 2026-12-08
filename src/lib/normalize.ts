import { BOARD_COLUMNS, createSeedWorkspace } from './seed';
import type { Workspace } from './types';
import { nowIso, uid } from './utils';

const asString = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;

/** Aceita o workspace novo (v2) e também os backups antigos (v1) do app em navegador. */
export function normalizeWorkspace(raw: unknown): Workspace {
  if (!raw || typeof raw !== 'object') return createSeedWorkspace();
  const input = raw as Record<string, any>;
  if (!Array.isArray(input.projects) || input.projects.length === 0) return createSeedWorkspace();

  const seed = createSeedWorkspace();
  const workspace: Workspace = {
    version: 2,
    theme: input.theme === 'dark' ? 'dark' : 'light',
    accent: ['verde', 'azul', 'roxo', 'turquesa', 'ambar', 'rosa'].includes(input.accent)
      ? input.accent
      : 'verde',
    ai: {
      enabled: Boolean(input.ai?.enabled),
      when: ['pause', 'typing', 'manual'].includes(input.ai?.when) ? input.ai.when : 'pause',
      size: ['auto', 'short', 'medium', 'long'].includes(input.ai?.size) ? input.ai.size : 'auto',
      model: asString(input.ai?.model, seed.ai.model) || seed.ai.model,
    },
    activeProjectId: asString(input.activeProjectId),
    activePromptId: asString(input.activePromptId),
    openTabs: Array.isArray(input.openTabs) ? input.openTabs.filter((id: unknown) => typeof id === 'string') : [],
    projects: [],
    backup: {
      lastAt: asString(input.drive?.lastBackupAt) || asString(input.backup?.lastAt),
      fileName: asString(input.drive?.fileName) || asString(input.backup?.fileName),
    },
  };

  for (const project of input.projects) {
    const prompts = (Array.isArray(project.prompts) ? project.prompts : []).map((prompt: any) => ({
      id: asString(prompt.id) || uid('doc'),
      name: asString(prompt.name, 'Sem título.md'),
      content: asString(prompt.content),
      createdAt: asString(prompt.createdAt, nowIso()),
      updatedAt: asString(prompt.updatedAt, nowIso()),
    }));

    const columns =
      Array.isArray(project.board?.columns) && project.board.columns.length > 0
        ? project.board.columns.map((column: any) => ({
            id: asString(column.id) || uid('col'),
            name: asString(column.name, 'Coluna'),
          }))
        : BOARD_COLUMNS();

    const notes = (Array.isArray(project.notes) ? project.notes : []).map((note: any) => ({
      id: asString(note.id) || uid('note'),
      text: asString(note.text),
      paper: ['cream', 'rose', 'mint', 'sky', 'lilac', 'sand'].includes(note.paper) ? note.paper : 'cream',
      remindAt: asString(note.remindAt),
      createdAt: asString(note.createdAt, nowIso()),
      updatedAt: asString(note.updatedAt, nowIso()),
    }));

    const tasks = (Array.isArray(project.tasks) ? project.tasks : []).map((task: any) => ({
      id: asString(task.id) || uid('task'),
      title: asString(task.title, 'Tarefa'),
      detail: asString(task.detail),
      color: ['yellow', 'pink', 'mint', 'sky', 'lilac', 'peach'].includes(task.color)
        ? task.color
        : 'yellow',
      columnId: asString(task.columnId) || columns[0].id,
      createdAt: asString(task.createdAt, nowIso()),
    }));

    workspace.projects.push({
      id: asString(project.id) || uid('proj'),
      name: asString(project.name, 'Projeto sem nome'),
      createdAt: asString(project.createdAt, nowIso()),
      folder: asString(project.folder),
      storagePath: asString(project.storagePath),
      files: Array.isArray(project.files) ? project.files.filter((file: unknown) => typeof file === 'string') : [],
      prompts,
      attachments: (Array.isArray(project.attachments) ? project.attachments : []).map(
        (attachment: any) => ({
          id: asString(attachment.id) || uid('att'),
          name: asString(attachment.name, 'anexo'),
          mime: asString(attachment.mime, 'application/octet-stream'),
          size: Number(attachment.size) || 0,
          binary: Boolean(attachment.binary),
          data: asString(attachment.data),
          file: asString(attachment.file) || undefined,
          hash: asString(attachment.hash) || undefined,
          path: asString(attachment.path) || undefined,
          createdAt: asString(attachment.createdAt, nowIso()),
        }),
      ),
      apis: (Array.isArray(project.apis) ? project.apis : []).map((api: any) => ({
        id: asString(api.id) || uid('api'),
        provider: asString(api.provider, 'API'),
        siteUrl: asString(api.siteUrl),
        baseUrl: asString(api.baseUrl),
        apiKey: asString(api.apiKey),
        modelIds: asString(api.modelIds),
        createdAt: asString(api.createdAt, nowIso()),
      })),
      ides: (Array.isArray(project.ides) ? project.ides : []).map((ide: any) => ({
        id: asString(ide.id) || uid('ide'),
        name: asString(ide.name, 'IDE'),
        siteUrl: asString(ide.siteUrl),
        description: asString(ide.description),
        createdAt: asString(ide.createdAt, nowIso()),
      })),
      websites: (Array.isArray(project.websites) ? project.websites : []).map((site: any) => ({
        id: asString(site.id) || uid('web'),
        name: asString(site.name, 'Site'),
        siteUrl: asString(site.siteUrl),
        description: asString(site.description),
        createdAt: asString(site.createdAt, nowIso()),
      })),
      board: { columns },
      tasks,
      notes,
      activeNoteId: asString(project.activeNoteId) || notes[0]?.id || null,
    });
  }

  if (!workspace.projects.some((project) => project.id === workspace.activeProjectId)) {
    workspace.activeProjectId = workspace.projects[0].id;
  }
  const activeProject = workspace.projects.find((project) => project.id === workspace.activeProjectId)!;
  workspace.openTabs = workspace.openTabs.filter((id) =>
    workspace.projects.some((project) => project.prompts.some((prompt) => prompt.id === id)),
  );
  const inProject = (id: string) => activeProject.prompts.some((prompt) => prompt.id === id);
  if (!inProject(workspace.activePromptId)) {
    // Sem abas abertas: o workspace fica limpo e mostra os atalhos, em vez de
    // reabrir o primeiro prompt à força.
    workspace.activePromptId = workspace.openTabs.find((id) => inProject(id)) ?? '';
  } else if (!workspace.openTabs.includes(workspace.activePromptId)) {
    workspace.openTabs = [workspace.activePromptId, ...workspace.openTabs];
  }
  return workspace;
}
