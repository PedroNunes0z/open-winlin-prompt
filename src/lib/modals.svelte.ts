import type { ApiItem, IdeItem, SiteItem, Task } from './types';

export type LibraryKind = 'api' | 'ide' | 'website';

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  action: () => void;
}

interface RenameState {
  kind: 'prompt' | 'project';
  id: string;
  value: string;
}

interface TaskState {
  task?: Task;
  columnId: string;
}

interface AttachmentPreviewState {
  id: string;
}

interface PasswordState {
  title: string;
  description: string;
  confirmLabel: string;
  resolve: (value: string | null) => void;
}

class Modals {
  createProject = $state(false);
  createPrompt = $state(false);
  projectSearch = $state(false);
  rename = $state<RenameState | null>(null);
  confirm = $state<ConfirmState | null>(null);
  password = $state<PasswordState | null>(null);
  library = $state<{ kind: LibraryKind; item?: ApiItem | IdeItem | SiteItem } | null>(null);
  task = $state<TaskState | null>(null);
  attachment = $state<AttachmentPreviewState | null>(null);

  /** Pede uma senha e devolve o que foi digitado (ou `null` se cancelar). */
  askPassword(options: { title: string; description: string; confirmLabel: string }): Promise<string | null> {
    return new Promise((resolve) => {
      this.password = { ...options, resolve };
    });
  }

  answerPassword(value: string | null): void {
    const current = this.password;
    this.password = null;
    current?.resolve(value);
  }

  ask(state: ConfirmState): void {
    this.confirm = state;
  }

  askDeletePrompt(name: string, action: () => void): void {
    this.ask({
      title: 'Excluir arquivo?',
      message: `"${name}" será removido deste projeto. Não dá para desfazer.`,
      confirmLabel: 'Excluir arquivo',
      action,
    });
  }

  askDeleteAttachment(name: string, action: () => void): void {
    this.ask({
      title: 'Remover anexo?',
      message: `"${name}" deixa de acompanhar este projeto.`,
      confirmLabel: 'Remover anexo',
      action,
    });
  }
}

export const modals = new Modals();
