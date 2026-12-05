import * as native from './native';
import type { Project } from './types';

const STORAGE_KEY = 'open-winlin-prompt.words.v1';
const MAX_WORDS = 1200;

export interface WordEntry {
  word: string;
  count: number;
  lastSeen: string;
}

interface WordFile {
  version: 1;
  updatedAt: string;
  words: WordEntry[];
}

/** Compara sem diferenciar maiúsculas nem acentos. */
export function wordKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
}

/** Palavras do texto, sem cercas de código nem URLs. */
function wordsOf(text: string): string[] {
  const clean = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, ' ');
  return clean.match(/[\p{L}][\p{L}\p{M}\p{N}_'-]*/gu) ?? [];
}

function countWords(projects: Project[]): Map<string, { word: string; count: number }> {
  const counts = new Map<string, { word: string; count: number }>();
  for (const project of projects) {
    for (const prompt of project.prompts) {
      for (const raw of wordsOf(prompt.content)) {
        const word = raw.replace(/^[-']+|[-']+$/g, '');
        if (word.length < 3 || !/\p{L}/u.test(word)) continue;
        const key = wordKey(word);
        const entry = counts.get(key);
        if (entry) entry.count += 1;
        else counts.set(key, { word, count: 1 });
      }
    }
  }
  return counts;
}

function parse(raw: string | null): WordEntry[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as Partial<WordFile>;
    if (!Array.isArray(data.words)) return [];
    return data.words
      .filter((entry): entry is WordEntry =>
        Boolean(entry) &&
        typeof entry.word === 'string' &&
        typeof entry.count === 'number' &&
        entry.count > 0 &&
        typeof entry.lastSeen === 'string',
      )
      .map((entry) => ({ word: entry.word, count: Math.floor(entry.count), lastSeen: entry.lastSeen }));
  } catch {
    return [];
  }
}

class Wordbook {
  entries = $state<WordEntry[]>([]);
  #persistTimer: ReturnType<typeof setTimeout> | null = null;

  /** Carrega o arquivo e soma o conteúdo atual sem apagar o vocabulário antigo. */
  async init(projects: Project[]): Promise<void> {
    try {
      const raw = native.isTauri
        ? await native.loadWordbookRaw()
        : localStorage.getItem(STORAGE_KEY);
      const merged = new Map(parse(raw).map((entry) => [wordKey(entry.word), entry]));
      this.#merge(projects, merged);
      this.entries = [...merged.values()]
        .sort((a, b) => b.count - a.count || b.lastSeen.localeCompare(a.lastSeen))
        .slice(0, MAX_WORDS);
      await this.persist();
    } catch (error) {
      console.error('Não foi possível ler as palavras frequentes:', error);
    }
  }

  /** Aprende com o workspace atual. A maior contagem fica registrada. */
  refresh(projects: Project[]): void {
    const merged = new Map(this.entries.map((entry) => [wordKey(entry.word), { ...entry }]));
    const changed = this.#merge(projects, merged);
    if (!changed) return;
    this.entries = [...merged.values()]
      .sort((a, b) => b.count - a.count || b.lastSeen.localeCompare(a.lastSeen))
      .slice(0, MAX_WORDS);
    this.schedulePersist();
  }

  suggest(prefix: string, limit = 5): WordEntry[] {
    const needle = wordKey(prefix);
    if (needle.length < 2) return [];
    return this.entries
      .filter(
        (entry) =>
          entry.count >= 2 &&
          wordKey(entry.word) !== needle &&
          wordKey(entry.word).startsWith(needle),
      )
      .sort((a, b) => b.count - a.count || b.lastSeen.localeCompare(a.lastSeen))
      .slice(0, limit);
  }

  schedulePersist(): void {
    if (this.#persistTimer) clearTimeout(this.#persistTimer);
    this.#persistTimer = setTimeout(() => void this.persist(), 500);
  }

  async persist(): Promise<void> {
    if (this.#persistTimer) {
      clearTimeout(this.#persistTimer);
      this.#persistTimer = null;
    }
    const payload: WordFile = {
      version: 1,
      updatedAt: new Date().toISOString(),
      words: this.entries,
    };
    try {
      const json = JSON.stringify(payload, null, 2);
      if (native.isTauri) await native.saveWordbookRaw(json);
      else localStorage.setItem(STORAGE_KEY, json);
    } catch (error) {
      console.error('Não foi possível salvar as palavras frequentes:', error);
    }
  }

  #merge(projects: Project[], merged: Map<string, WordEntry>): boolean {
    let changed = false;
    const now = new Date().toISOString();
    for (const [key, item] of countWords(projects)) {
      const current = merged.get(key);
      if (!current) {
        merged.set(key, { word: item.word, count: item.count, lastSeen: now });
        changed = true;
      } else if (item.count > current.count) {
        current.count = item.count;
        current.lastSeen = now;
        changed = true;
      }
    }
    return changed;
  }
}

export const wordbook = new Wordbook();
