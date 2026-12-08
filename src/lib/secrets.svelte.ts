import type { Project } from './types';
import * as native from './native';

/**
 * Chaves de API fora do workspace.
 *
 * O workspace é exportado em backup, sincronizado com a pasta do projeto e
 * fica legível em `workspace.json`; a chave não deveria viajar junto. Ela mora
 * em `secrets.json`, gravado pelo Rust (permissão 0600 no Unix) e só entra em
 * um backup se o usuário pedir, cifrado com senha.
 */
class Secrets {
  keys = $state<Record<string, string>>({});
  loaded = $state(false);
  #timer: ReturnType<typeof setTimeout> | null = null;

  async init(): Promise<void> {
    try {
      const raw = await native.loadSecretsRaw();
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.keys = Object.fromEntries(
            Object.entries(parsed as Record<string, unknown>).filter(
              (entry): entry is [string, string] => typeof entry[1] === 'string',
            ),
          );
        }
      }
    } catch (error) {
      console.error('Não foi possível ler as chaves salvas:', error);
    } finally {
      this.loaded = true;
    }
  }

  get(id: string): string {
    return this.keys[id] ?? '';
  }

  has(id: string): boolean {
    return Boolean(this.keys[id]);
  }

  count(): number {
    return Object.keys(this.keys).length;
  }

  set(id: string, value: string): void {
    const next = { ...this.keys };
    const trimmed = value.trim();
    if (trimmed) next[id] = trimmed;
    else delete next[id];
    this.keys = next;
    this.save();
  }

  remove(id: string): void {
    if (!(id in this.keys)) return;
    const next = { ...this.keys };
    delete next[id];
    this.keys = next;
    this.save();
  }

  /** Troca todas as chaves de uma vez (importação de backup). */
  replaceAll(map: Record<string, string>): void {
    this.keys = { ...map };
    this.save();
  }

  /**
   * Move as chaves que ficaram dentro de workspaces antigos para o arquivo de
   * segredos. Devolve `true` quando o workspace precisa ser salvo de novo.
   */
  migrate(projects: Project[]): boolean {
    let changed = false;
    for (const project of projects) {
      for (const api of project.apis) {
        if (!api.apiKey) continue;
        if (!this.keys[api.id]) this.keys[api.id] = api.apiKey.trim();
        api.apiKey = '';
        changed = true;
      }
    }
    if (changed) this.save();
    return changed;
  }

  save(): void {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.persist(), 400);
  }

  async persist(): Promise<void> {
    if (this.#timer) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }
    try {
      await native.saveSecretsRaw(JSON.stringify(this.keys));
    } catch (error) {
      console.error('Não foi possível salvar as chaves:', error);
    }
  }
}

export const secrets = new Secrets();
