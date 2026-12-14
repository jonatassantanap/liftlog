/**
 * Google Drive backups, browser-only.
 *
 * Auth: OAuth 2.0 implicit flow via a full-page redirect (no popup: popups are
 * unreliable in an installed iOS web app). Scope `drive.file` only gives
 * access to files LiftLog itself creates. Tokens last ~1 hour; after that the
 * next backup goes through Google again (one quick redirect once consented).
 * The client ID is created by the owner in Google Cloud and saved in Settings.
 */
import { backupFile } from '../db/backup';
import { db } from '../db/db';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const TOKEN_KEY = 'liftlog.gdrive.token';
const STATE_KEY = 'liftlog.gdrive.state';
const FOLDER_KEY = 'liftlog.gdrive.folder';
export const FOLDER_NAME = 'LiftLog Backups';
const KEEP = 30;

export type DriveIntent = 'connect' | 'backup';

interface StoredToken {
  token: string;
  expiresAt: number;
}

const store = {
  get<T>(k: string): T | null {
    try {
      const v = localStorage.getItem(k);
      return v ? (JSON.parse(v) as T) : null;
    } catch {
      return null;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* storage unavailable */
    }
  },
  del(k: string) {
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};

export class DriveError extends Error {}

/** The page Google sends the user back to (must be listed in the Google client). */
export const redirectUri = () => `${location.origin}${import.meta.env.BASE_URL}`;

export function validToken(): string | null {
  const t = store.get<StoredToken>(TOKEN_KEY);
  return t && t.expiresAt - 60_000 > Date.now() ? t.token : null;
}

export function disconnect() {
  const t = store.get<StoredToken>(TOKEN_KEY);
  store.del(TOKEN_KEY);
  store.del(FOLDER_KEY);
  if (t) fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(t.token)}`, { method: 'POST' }).catch(() => {});
}

/** Leave the app for Google's sign-in; we come back to `redirectUri()` with a token. */
export function startAuth(clientId: string, intent: DriveIntent) {
  const state = `${intent}.${crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
  store.set(STATE_KEY, { state, returnTo: location.pathname + location.search });
  const p = new URLSearchParams({
    client_id: clientId.trim(),
    redirect_uri: redirectUri(),
    response_type: 'token',
    scope: SCOPE,
    include_granted_scopes: 'true',
    state,
  });
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${p}`);
}

/**
 * Call once at startup. If we're returning from Google, store the token,
 * clean the URL and report what the user was doing.
 */
export function handleAuthRedirect(): { intent?: DriveIntent; error?: string; returnTo?: string } | null {
  if (!location.hash.includes('access_token=') && !location.hash.includes('error=')) return null;
  const h = new URLSearchParams(location.hash.slice(1));
  const saved = store.get<{ state: string; returnTo: string }>(STATE_KEY);
  store.del(STATE_KEY);
  history.replaceState(null, '', saved?.returnTo ?? location.pathname + location.search);
  if (!saved || h.get('state') !== saved.state) return { error: 'Google sign-in could not be verified. Please try again.' };
  const intent = saved.state.split('.')[0] as DriveIntent;
  if (h.get('error')) {
    return { intent, returnTo: saved.returnTo, error: h.get('error') === 'access_denied' ? 'Google Drive access was not allowed.' : `Google sign-in failed (${h.get('error')}).` };
  }
  store.set(TOKEN_KEY, { token: h.get('access_token')!, expiresAt: Date.now() + Number(h.get('expires_in') ?? 3600) * 1000 });
  return { intent, returnTo: saved.returnTo };
}

async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = validToken();
  if (!token) throw new DriveError('Não conectado ao Google Drive.');
  const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` } });
  if (res.status === 401) {
    store.del(TOKEN_KEY);
    throw new DriveError('O login do Google expirou. Toque no botão de backup de novo.');
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new DriveError(`Erro do Google Drive ${res.status}${body ? `: ${body.slice(0, 200)}` : ''}`);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

async function folderId(): Promise<string> {
  const cached = store.get<string>(FOLDER_KEY);
  if (cached) {
    const ok = await api<{ trashed?: boolean }>(`https://www.googleapis.com/drive/v3/files/${cached}?fields=id,trashed`).catch(() => null);
    if (ok && !ok.trashed) return cached;
  }
  const q = encodeURIComponent(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const found = await api<{ files: Array<{ id: string }> }>(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&spaces=drive`);
  let id = found.files[0]?.id;
  if (!id) {
    const created = await api<{ id: string }>('https://www.googleapis.com/drive/v3/files?fields=id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
    });
    id = created.id;
  }
  store.set(FOLDER_KEY, id);
  return id;
}

/** Upload one file (multipart, ≤5 MB) into the LiftLog folder. */
async function upload(file: File, parent: string): Promise<{ id: string; name: string }> {
  const boundary = `liftlog${Date.now()}`;
  const meta = JSON.stringify({ name: file.name, parents: [parent], mimeType: 'application/json' });
  const body = new Blob(
    [`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n`, file, `\r\n--${boundary}--`],
    { type: `multipart/related; boundary=${boundary}` },
  );
  return api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
}

/** Keep the newest backups, delete older ones LiftLog made. */
async function prune(parent: string) {
  const q = encodeURIComponent(`'${parent}' in parents and trashed=false and name contains 'liftlog-backup-'`);
  const list = await api<{ files: Array<{ id: string }> }>(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=createdTime desc&pageSize=100&fields=files(id)`);
  await Promise.all(list.files.slice(KEEP).map((f) => api(`https://www.googleapis.com/drive/v3/files/${f.id}`, { method: 'DELETE' }).catch(() => {})));
}

/** Back up to Drive now (needs a valid token). Photos are left out to stay small. */
export async function backupToDrive(): Promise<string> {
  if (!navigator.onLine) throw new DriveError('Você está sem internet. O backup será oferecido de novo mais tarde.');
  const file = await backupFile({ includePhotos: false });
  if (file.size > 5 * 1024 * 1024) throw new DriveError('O backup tem mais de 5 MB; use o backup pelo compartilhamento.');
  const parent = await folderId();
  const res = await upload(file, parent);
  prune(parent).catch(() => {});
  const s = await db.settings.get('app');
  if (s) await db.settings.put({ ...s, lastBackupAt: Date.now(), lastDriveBackupAt: Date.now() });
  return res.name;
}
