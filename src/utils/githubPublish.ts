import { APP_CONFIG } from '../config';
import type { GitHubPublishConfig, Match } from '../types';

const TOKEN_STORAGE_KEY = 'videocat_gh_token_v1';

export function getSavedGitHubToken(): string {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveGitHubToken(token: string): void {
  try {
    const trimmed = token.trim();
    if (!trimmed) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    } else {
      localStorage.setItem(TOKEN_STORAGE_KEY, trimmed);
    }
  } catch {
    // Ignore storage errors silently
  }
}

export function clearGitHubToken(): void {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors silently
  }
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUtf8(b64: string): string {
  const cleaned = b64.replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function buildHeaders(token?: string): HeadersInit {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };
  if (token && token.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  return headers;
}

export type VerifyTokenResult =
  | { ok: true; repoFullName: string }
  | { ok: false; error: string };

export async function verifyGitHubToken(
  token: string,
  cfg: GitHubPublishConfig = APP_CONFIG.github
): Promise<VerifyTokenResult> {
  const trimmed = token.trim();
  if (!trimmed) {
    return { ok: false, error: 'Ingresá un token de GitHub válido.' };
  }

  try {
    const res = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}`, {
      headers: buildHeaders(trimmed),
      cache: 'no-store',
    });

    if (res.status === 401) {
      return { ok: false, error: 'Token inválido o expirado. Revisá que lo hayas copiado completo.' };
    }
    if (res.status === 403 || res.status === 404) {
      return {
        ok: false,
        error:
          'El token no tiene permiso de escritura (Contents: Read and write) sobre este repositorio.',
      };
    }
    if (!res.ok) {
      return { ok: false, error: `Error al verificar con GitHub (HTTP ${res.status}).` };
    }

    const data = (await res.json()) as {
      full_name?: string;
      permissions?: { push?: boolean };
    };

    if (!data.permissions?.push) {
      return {
        ok: false,
        error:
          'El token es válido, pero no tiene permiso de escritura (Contents: Read and write) sobre este repositorio.',
      };
    }

    return { ok: true, repoFullName: data.full_name ?? `${cfg.owner}/${cfg.repo}` };
  } catch {
    return { ok: false, error: 'No se pudo conectar con GitHub. Verificá tu conexión a internet.' };
  }
}

export interface FetchMatchesResult {
  matches: Match[];
  sha: string;
}

export async function fetchLatestMatchesFromGitHub(
  cfg: GitHubPublishConfig = APP_CONFIG.github,
  token?: string
): Promise<FetchMatchesResult> {
  const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${cfg.filePath}?ref=${encodeURIComponent(cfg.branch)}`;
  const res = await fetch(url, {
    headers: buildHeaders(token),
    cache: 'no-store',
  });

  if (res.status === 401) {
    throw new Error('Token inválido o expirado.');
  }
  if (res.status === 403) {
    throw new Error('GitHub rechazó la lectura (revisá los permisos del token o el límite de consultas).');
  }
  if (res.status === 404) {
    throw new Error(`No se encontró el archivo ${cfg.filePath} en ${cfg.owner}/${cfg.repo}.`);
  }
  if (!res.ok) {
    throw new Error(`No se pudo leer matches.json desde GitHub (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as { content?: string; sha?: string };
  if (!data.content || !data.sha) {
    throw new Error('La respuesta de GitHub no incluyó el contenido esperado de matches.json.');
  }

  const decoded = base64ToUtf8(data.content);
  const parsed = JSON.parse(decoded) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error('El archivo matches.json en GitHub no tiene formato de lista.');
  }

  return {
    matches: (parsed as Match[]).map((m) => ({ ...m, source: 'bundled' })),
    sha: data.sha,
  };
}

export interface PublishResult {
  commitSha: string;
  commitUrl: string;
  actionsUrl: string;
}

export async function publishMatchesToGitHub(
  matches: Match[],
  token: string,
  cfg: GitHubPublishConfig = APP_CONFIG.github,
  commitMessage?: string
): Promise<PublishResult> {
  const trimmed = token.trim();
  if (!trimmed) {
    throw new Error('Necesitás configurar un token de GitHub antes de publicar.');
  }

  const cleaned = matches.map(({ source: _source, ...rest }) => rest);
  const jsonText = `${JSON.stringify(cleaned, null, 2)}\n`;

  const contentsUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${cfg.filePath}`;

  let currentSha: string | undefined;
  try {
    const getRes = await fetch(`${contentsUrl}?ref=${encodeURIComponent(cfg.branch)}`, {
      headers: buildHeaders(trimmed),
      cache: 'no-store',
    });
    if (getRes.status === 401) {
      throw new Error('Token inválido o expirado.');
    }
    if (getRes.status === 403) {
      throw new Error(
        'El token no tiene permiso de escritura (Contents: Read and write) sobre este repositorio.'
      );
    }
    if (getRes.ok) {
      const existing = (await getRes.json()) as { sha?: string };
      currentSha = existing.sha;
    } else if (getRes.status !== 404) {
      throw new Error(`No se pudo consultar el estado actual en GitHub (HTTP ${getRes.status}).`);
    }
  } catch (err) {
    if (err instanceof Error && err.message) throw err;
    throw new Error('No se pudo conectar con GitHub. Verificá tu conexión a internet.');
  }

  let putRes: Response;
  try {
    putRes = await fetch(contentsUrl, {
      method: 'PUT',
      headers: {
        ...buildHeaders(trimmed),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: commitMessage || 'data: actualizar partidos desde Video CAT',
        content: utf8ToBase64(jsonText),
        ...(currentSha ? { sha: currentSha } : {}),
        branch: cfg.branch,
      }),
    });
  } catch {
    throw new Error('Error de red al publicar en GitHub. Intentá nuevamente.');
  }

  if (putRes.status === 401) {
    throw new Error('Token inválido o expirado.');
  }
  if (putRes.status === 403) {
    throw new Error(
      'El token no tiene permiso de escritura (Contents: Read and write) sobre este repositorio.'
    );
  }
  if (putRes.status === 409) {
    throw new Error(
      'Conflicto: alguien modificó matches.json recientemente. Sincronizá desde GitHub e intentá publicar de nuevo.'
    );
  }
  if (!putRes.ok) {
    throw new Error(`GitHub rechazó la publicación (HTTP ${putRes.status}).`);
  }

  const data = (await putRes.json()) as {
    commit?: { sha?: string; html_url?: string };
  };

  const commitSha = data.commit?.sha ?? '';
  const commitUrl =
    data.commit?.html_url ??
    `https://github.com/${cfg.owner}/${cfg.repo}/commits/${encodeURIComponent(cfg.branch)}`;
  const actionsUrl = `https://github.com/${cfg.owner}/${cfg.repo}/actions`;

  return { commitSha, commitUrl, actionsUrl };
}
