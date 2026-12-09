import JSZip from 'jszip';
import * as native from './native';
import type { LocalSkill, NodeStatus, RemoteSkill } from './types';
import { base64ToArrayBuffer } from './utils';

/** Nome no frontmatter do SKILL.md (`name: ...`). */
function frontmatterName(markdown: string): string {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown);
  if (!match) return '';
  const name = /^name:\s*(.+)$/m.exec(match[1]);
  return name ? name[1].trim().replace(/^["']|["']$/g, '') : '';
}

/**
 * Skills do `.agents`: as instaladas em `~/.agents/skills` (mesma pasta do
 * `npx skills add -g`) e as que o índice do skills.sh oferece.
 */
class SkillsStore {
  installed = $state<LocalSkill[]>([]);
  trending = $state<RemoteSkill[]>([]);
  results = $state<RemoteSkill[]>([]);
  query = $state('');
  root = $state('');
  node = $state<NodeStatus | null>(null);

  loadingInstalled = $state(false);
  /** Já tentou ler a pasta alguma vez nesta sessão. */
  loaded = $state(false);
  loadingRemote = $state(false);
  /** Texto do que está rodando agora (instalação, npx, winget…). */
  busy = $state('');
  error = $state('');

  get hasNode(): boolean {
    return this.node?.installed ?? false;
  }

  async init(): Promise<void> {
    await Promise.all([this.refreshInstalled(), this.refreshNode()]);
  }

  async refreshRoot(): Promise<void> {
    try {
      this.root = await native.skillsRoot();
    } catch (error) {
      console.error(error);
    }
  }

  async refreshInstalled(): Promise<void> {
    this.loadingInstalled = true;
    try {
      if (!this.root) await this.refreshRoot();
      this.installed = await native.listSkills();
    } catch (error) {
      console.error(error);
      this.error = String(error);
    } finally {
      this.loadingInstalled = false;
      this.loaded = true;
    }
  }

  async refreshNode(): Promise<void> {
    try {
      this.node = await native.nodeStatus();
    } catch (error) {
      console.error(error);
      this.node = { installed: false, version: '' };
    }
  }

  /** Instala o Node.js LTS pelo winget e confere de novo. */
  async installNode(): Promise<void> {
    this.busy = 'Instalando o Node.js LTS…';
    this.error = '';
    try {
      await native.installNode();
      await this.refreshNode();
    } catch (error) {
      this.error = String(error);
    } finally {
      this.busy = '';
    }
  }

  /** "Em alta": as mais instaladas do índice. */
  async loadTrending(): Promise<void> {
    if (this.trending.length || this.loadingRemote) return;
    this.loadingRemote = true;
    this.error = '';
    try {
      this.trending = await native.popularRemoteSkills();
    } catch (error) {
      console.error(error);
      this.error = String(error);
    } finally {
      this.loadingRemote = false;
    }
  }

  async search(query: string): Promise<void> {
    const value = query.trim();
    this.query = query;
    if (!value) {
      this.results = [];
      return;
    }
    this.loadingRemote = true;
    this.error = '';
    try {
      this.results = await native.searchRemoteSkills(value);
    } catch (error) {
      console.error(error);
      this.error = String(error);
    } finally {
      this.loadingRemote = false;
    }
  }

  /** Referência que o CLI entende: `fonte@skill`. */
  #reference(skill: RemoteSkill): string {
    return skill.skillId ? `${skill.source}@${skill.skillId}` : skill.source;
  }

  async install(skill: RemoteSkill): Promise<void> {
    this.busy = `Instalando ${skill.name}…`;
    this.error = '';
    try {
      await native.installSkill(this.#reference(skill));
      await this.refreshInstalled();
    } catch (error) {
      this.error = String(error);
    } finally {
      this.busy = '';
    }
  }

  /** Mostra o prompt da skill sem instalar. */
  async preview(skill: RemoteSkill): Promise<string> {
    this.busy = `Lendo ${skill.name}…`;
    this.error = '';
    try {
      return await native.previewSkill(this.#reference(skill));
    } catch (error) {
      this.error = String(error);
      return '';
    } finally {
      this.busy = '';
    }
  }

  async remove(name: string): Promise<void> {
    this.busy = `Removendo ${name}…`;
    try {
      await native.deleteSkill(name);
      await this.refreshInstalled();
    } catch (error) {
      this.error = String(error);
    } finally {
      this.busy = '';
    }
  }

  async read(name: string): Promise<string> {
    try {
      return await native.readSkill(name);
    } catch (error) {
      this.error = String(error);
      return '';
    }
  }

  /** Importa um `.md` ou uma pasta com SKILL.md. */
  async importPath(path: string): Promise<string[]> {
    this.busy = 'Importando a skill…';
    this.error = '';
    try {
      const names = await native.importSkill(path);
      await this.refreshInstalled();
      return names;
    } catch (error) {
      this.error = String(error);
      return [];
    } finally {
      this.busy = '';
    }
  }

  /**
   * Importa um `.zip` de skill: o front descompacta (JSZip) e o Rust grava os
   * arquivos dentro da pasta da skill.
   */
  async importZip(path: string): Promise<string> {
    this.busy = 'Descompactando a skill…';
    this.error = '';
    try {
      const raw = await native.readFileBase64(path);
      const zip = await JSZip.loadAsync(base64ToArrayBuffer(raw));
      const entries = Object.values(zip.files).filter((entry) => !entry.dir);
      if (!entries.length) throw new Error('O .zip está vazio.');

      /* A skill é a pasta mais rasa que tem um SKILL.md. */
      const manifests = entries.filter((entry) => /(^|\/)skill\.md$/i.test(entry.name));
      if (!manifests.length) throw new Error('Nenhum SKILL.md dentro do .zip.');
      manifests.sort((a, b) => a.name.split('/').length - b.name.split('/').length);
      const manifestName = manifests[0].name;
      const prefix = manifestName.slice(0, manifestName.length - 'SKILL.md'.length);

      const manifestText = await manifests[0].async('string');
      const fallback = prefix
        ? (prefix.replace(/\/$/, '').split('/').pop() ?? '')
        : (path.split(/[\\/]/).pop()?.replace(/\.zip$/i, '') ?? '');
      const name = frontmatterName(manifestText) || fallback || 'skill';

      const files: native.SkillFile[] = [];
      for (const entry of entries) {
        if (!entry.name.startsWith(prefix)) continue;
        const relative = entry.name.slice(prefix.length);
        if (!relative) continue;
        files.push({ path: relative, data: await entry.async('base64') });
      }
      if (!files.length) throw new Error('O .zip não tem arquivos de skill.');

      const message = await native.writeSkillFiles(name, files);
      await this.refreshInstalled();
      return message;
    } catch (error) {
      this.error = String(error);
      return '';
    } finally {
      this.busy = '';
    }
  }
}

export const skills = new SkillsStore();
