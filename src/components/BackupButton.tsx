import { CloudUpload, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { backupFile, saveBackupFile } from '../db/backup';
import { useSettings } from '../db/hooks';
import { backupToDrive, startAuth, validToken } from '../lib/googleDrive';
import { toast } from './Toast';
import { Button, cx } from './ui';

type State = 'idle' | 'busy' | 'done';

/**
 * One-tap backup.
 * - Google Drive set up (Settings): uploads straight to the "LiftLog Backups"
 *   folder; if the Google sign-in has expired, goes through Google first and
 *   finishes the backup on return.
 * - Otherwise (or "Other ways"): the share sheet / download. That file is
 *   prepared in advance because iOS only allows sharing inside the tap itself.
 */
export function BackupButton({ includePhotos = false, onDone, label, className }: { includePhotos?: boolean; onDone?: () => void; label?: string; className?: string }) {
  const s = useSettings();
  const drive = !!s.googleClientId;
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<State>('idle');

  useEffect(() => {
    let alive = true;
    backupFile({ includePhotos }).then((f) => alive && setFile(f));
    return () => {
      alive = false;
    };
  }, [includePhotos]);

  const share = async () => {
    if (!file) return;
    if (await saveBackupFile(file)) {
      setState('done');
      onDone?.();
    }
  };

  const toDrive = async () => {
    if (!validToken()) return startAuth(s.googleClientId!, 'backup'); // comes back and finishes the backup
    setState('busy');
    try {
      await backupToDrive();
      setState('done');
      toast('Backed up to Google Drive (LiftLog Backups folder).');
      onDone?.();
    } catch (e) {
      setState('idle');
      toast((e as Error).message, 'error');
    }
  };

  if (!drive) {
    return (
      <Button variant={state === 'done' ? 'secondary' : 'primary'} className={className} disabled={!file} onClick={share}>
        {!file ? <Loader2 size={18} className="animate-spin" /> : <CloudUpload size={18} />}
        {state === 'done' ? 'Backed up ✓' : (label ?? 'Back up now')}
      </Button>
    );
  }

  return (
    <div className={cx('space-y-1', className)}>
      <Button variant={state === 'done' ? 'secondary' : 'primary'} className="w-full" disabled={state === 'busy'} onClick={toDrive}>
        {state === 'busy' ? <Loader2 size={18} className="animate-spin" /> : <CloudUpload size={18} />}
        {state === 'done' ? 'Saved to Google Drive ✓' : state === 'busy' ? 'Uploading…' : (label ?? 'Back up to Google Drive')}
      </Button>
      {state !== 'done' && (
        <button type="button" className="w-full text-center text-xs text-muted underline" disabled={!file} onClick={share}>
          Other ways (Files, email…)
        </button>
      )}
    </div>
  );
}
