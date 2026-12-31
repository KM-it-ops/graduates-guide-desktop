import { invoke } from '@tauri-apps/api/core';

const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

async function preview<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init);
  const data = await res.json() as T & { error?: string };
  if (!res.ok) throw new Error(data.error || 'Preview request failed');
  return data;
}

export async function writeVaultFile(relPath: string, content: string): Promise<void> {
  if (!isTauri()) {
    await preview('/api/gg/file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: relPath, content }),
    });
    return;
  }
  return invoke('write_vault_file_cmd', { relPath, content });
}

export async function storeApiKey(provider: string, key: string): Promise<void> {
  if (!isTauri()) {
    sessionStorage.setItem(`gg-preview-key-${provider}`, key ? 'set' : '');
    return;
  }
  return invoke('store_api_key', { provider, key });
}

export async function getApiKey(provider: string): Promise<string | null> {
  if (!isTauri()) return sessionStorage.getItem(`gg-preview-key-${provider}`) ? 'set' : null;
  const v = await invoke<string | null>('get_api_key', { provider });
  return v;
}

export async function setCrashReports(enabled: boolean): Promise<void> {
  if (!isTauri()) {
    localStorage.setItem('gg-preview-crash', enabled ? '1' : '0');
    return;
  }
  return invoke('set_crash_reports', { enabled });
}

export async function getCrashReports(): Promise<boolean> {
  if (!isTauri()) return localStorage.getItem('gg-preview-crash') === '1';
  return invoke<boolean>('get_crash_reports');
}

export async function trackerUpdateNote(num: number, notes: string): Promise<void> {
  if (!isTauri()) {
    await preview(`/api/gg/engine?command=tracker-update-note&arg=${num}&arg2=${encodeURIComponent(notes)}`);
    return;
  }
  await invoke('engine_command', {
    command: 'tracker-update-note',
    args: [String(num), notes],
  });
}

export async function engineFollowups(): Promise<unknown> {
  if (!isTauri()) return preview('/api/gg/engine?command=followups');
  return invoke('engine_command', { command: 'followups', args: [] });
}
