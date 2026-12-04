import { aiStatus, type AiStatus } from './native';

class AiState {
  status = $state<AiStatus | null>(null);
  checking = $state(false);
  busy = $state(false);
  lastError = $state('');

  get available(): boolean {
    return Boolean(this.status?.running);
  }

  get modelReady(): boolean {
    const configured = this.model;
    if (!configured) return false;
    return Boolean(this.status?.models.some((name) => name.split(':')[0] === configured.split(':')[0]));
  }

  model = $state('qwen2.5-coder:1.5b');

  async refresh(): Promise<void> {
    if (this.checking) return;
    this.checking = true;
    this.status = await aiStatus();
    this.lastError = this.status.running ? '' : 'O Ollama não respondeu em 127.0.0.1:11434.';
    this.checking = false;
  }
}

export const ai = new AiState();
