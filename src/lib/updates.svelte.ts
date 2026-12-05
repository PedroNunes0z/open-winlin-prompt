import type { Update } from '@tauri-apps/plugin-updater';
import { isTauri, openExternal } from './native';

const RELEASES_URL = 'https://github.com/PedroNunes0z/open-winlin-prompt/releases/latest';

class UpdatesState {
  checking = $state(false);
  installing = $state(false);
  available = $state(false);
  checked = $state(false);
  version = $state('');
  progress = $state<number | null>(null);
  error = $state('');
  pending: Update | null = null;

  async check(): Promise<void> {
    if (!isTauri || this.checking || this.installing) return;
    this.checking = true;
    this.error = '';
    try {
      const { check } = await import('@tauri-apps/plugin-updater');
      const update = await check();
      this.pending = update;
      this.available = Boolean(update);
      this.version = update?.version ?? '';
    } catch (error) {
      this.pending = null;
      this.available = false;
      this.version = '';
      this.error = error instanceof Error ? error.message : String(error);
    } finally {
      this.checked = true;
      this.checking = false;
    }
  }

  async install(): Promise<boolean> {
    if (!isTauri || this.installing) return false;
    if (!this.pending) await this.check();
    const update = this.pending;
    if (!update) return false;

    this.installing = true;
    this.error = '';
    this.progress = 0;
    try {
      let total = 0;
      let downloaded = 0;
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          total = event.data.contentLength ?? 0;
        } else if (event.event === 'Progress') {
          downloaded += event.data.chunkLength;
          this.progress = total > 0 ? Math.min(100, Math.round((downloaded / total) * 100)) : null;
        }
      });
      const { relaunch } = await import('@tauri-apps/plugin-process');
      await relaunch();
      return true;
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
      return false;
    } finally {
      this.installing = false;
      this.progress = null;
    }
  }

  openReleases(): Promise<void> {
    return openExternal(RELEASES_URL);
  }
}

export const updates = new UpdatesState();
