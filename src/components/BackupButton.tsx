import { CloudUpload, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { backupFile, saveBackupFile } from '../db/backup';
import { Button } from './ui';

/**
 * One-tap backup. The file is prepared in advance so the share sheet opens
 * directly from the tap (iOS only allows sharing inside a user gesture).
 */
export function BackupButton({ includePhotos = false, onDone, label = 'Back up now', className }: { includePhotos?: boolean; onDone?: () => void; label?: string; className?: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<'preparing' | 'ready' | 'done'>('preparing');
  useEffect(() => {
    let alive = true;
    backupFile({ includePhotos }).then((f) => {
      if (alive) {
        setFile(f);
        setState('ready');
      }
    });
    return () => {
      alive = false;
    };
  }, [includePhotos]);
  return (
    <Button
      variant={state === 'done' ? 'secondary' : 'primary'}
      className={className}
      disabled={state === 'preparing'}
      onClick={async () => {
        if (!file) return;
        if (await saveBackupFile(file)) {
          setState('done');
          onDone?.();
        }
      }}
    >
      {state === 'preparing' ? <Loader2 size={18} className="animate-spin" /> : <CloudUpload size={18} />}
      {state === 'done' ? 'Backed up ✓' : label}
    </Button>
  );
}
