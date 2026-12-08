import { decryptText, encryptText, readEncryptedSecrets } from './crypto';
import { modals } from './modals.svelte';
import { saveTextAs } from './native';
import { secrets } from './secrets.svelte';
import { store } from './workspace.svelte';

const BACKUP_NAME = 'open-winlin-prompt-backup.json';

/**
 * Salva o backup do workspace.
 *
 * Com `includeSecrets`, as chaves de API entram cifradas por uma senha pedida
 * na hora: elas não ficam no workspace, então só assim acompanham o backup.
 */
export async function saveBackup(options: { includeSecrets?: boolean } = {}): Promise<string | null> {
  const workspace = (await store.exportWorkspace()) as unknown as Record<string, unknown>;

  if (options.includeSecrets && secrets.count()) {
    const password = await modals.askPassword({
      title: 'Proteger as chaves',
      description:
        'As chaves de API deste backup serão cifradas com esta senha. Guarde-a: sem ela as chaves não voltam na restauração.',
      confirmLabel: 'Salvar backup',
    });
    if (password === null) return null;
    workspace.encryptedSecrets = await encryptText(JSON.stringify(secrets.keys), password);
  }

  const path = await saveTextAs(JSON.stringify(workspace, null, 2), BACKUP_NAME);
  if (!path) return null;

  store.data.backup = { lastAt: new Date().toISOString(), fileName: BACKUP_NAME };
  await store.saveNow();
  store.notify(`Backup salvo em ${path}.`);
  return path;
}

/**
 * Restaura um backup. Se ele trouxer chaves cifradas, pede a senha antes e
 * devolve as chaves ao arquivo de segredos.
 */
export async function importBackup(contents: string): Promise<void> {
  const box = readEncryptedSecrets(contents);
  if (!box) {
    await store.importJson(contents);
    return;
  }

  const password = await modals.askPassword({
    title: 'Backup protegido',
    description: 'Este backup guarda chaves de API cifradas. Digite a senha usada ao salvar.',
    confirmLabel: 'Restaurar',
  });
  if (password === null) return;

  let keys: Record<string, string>;
  try {
    keys = JSON.parse(await decryptText(box, password)) as Record<string, string>;
  } catch (error) {
    console.error(error);
    store.notify('Senha incorreta: o backup não foi restaurado.', 'error');
    return;
  }
  if (await store.importJson(contents)) secrets.replaceAll(keys);
}
