import { invoke } from '@tauri-apps/api/core';
import type {
  AppConfig,
  DailyResponse,
  HealthResponse,
  PackMetaResponse,
  QueueResponse,
} from './types';

const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

async function preview<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init);
  const data = await res.json() as T & { error?: string };
  if (!res.ok) throw new Error(data.error || 'Preview request failed');
  return data;
}

export async function getConfig(): Promise<AppConfig> {
  if (!isTauri()) return preview<AppConfig>('/api/gg/config');
  return invoke<AppConfig>('get_config');
}

export async function setVaultPath(path: string): Promise<AppConfig> {
  if (!isTauri()) {
    return preview<AppConfig>('/api/gg/vault', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    });
  }
  return invoke<AppConfig>('set_vault_path', { path });
}

export async function pickVaultFolder(): Promise<string | null> {
  if (!isTauri()) {
    const typed = window.prompt('Vault folder path. Leave the sample vault path as it is to try the fixture.');
    return typed && typed.trim() ? typed.trim() : null;
  }
  return invoke<string | null>('pick_vault_folder');
}

export async function setTheme(theme: string): Promise<AppConfig> {
  if (!isTauri()) {
    return preview<AppConfig>('/api/gg/theme', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ theme }),
    });
  }
  return invoke<AppConfig>('set_theme', { theme });
}

export async function engineHealth(): Promise<HealthResponse> {
  if (!isTauri()) return preview<HealthResponse>('/api/gg/engine?command=health');
  return invoke<HealthResponse>('engine_command', { command: 'health', args: [] });
}

export async function engineDaily(): Promise<DailyResponse> {
  if (!isTauri()) return preview<DailyResponse>('/api/gg/engine?command=daily');
  return invoke<DailyResponse>('engine_command', { command: 'daily', args: [] });
}

export async function engineQueue(): Promise<QueueResponse> {
  if (!isTauri()) return preview<QueueResponse>('/api/gg/engine?command=queue');
  return invoke<QueueResponse>('engine_command', { command: 'queue', args: [] });
}

export async function enginePackMeta(relPath: string): Promise<PackMetaResponse> {
  if (!isTauri()) {
    return preview<PackMetaResponse>(`/api/gg/engine?command=pack-meta&arg=${encodeURIComponent(relPath)}`);
  }
  return invoke<PackMetaResponse>('engine_command', {
    command: 'pack-meta',
    args: [relPath],
  });
}

export async function readVaultFile(relPath: string): Promise<string> {
  if (!isTauri()) {
    const data = await preview<{ content: string }>(`/api/gg/file?path=${encodeURIComponent(relPath)}`);
    return data.content;
  }
  return invoke<string>('read_vault_file', { relPath });
}
