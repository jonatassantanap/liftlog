import { FileSpreadsheet, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { shareOrDownload } from '../db/backup';
import { exportAllCsvZip } from '../db/exportAll';
import { BackupButton } from './BackupButton';
import { Button } from './ui';

/**
 * Spreadsheets of everything (training + diet) in one ZIP. Prepared in advance:
 * iOS only lets the share sheet open inside the tap itself.
 */
export function SpreadsheetButton({ className }: { className?: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    let alive = true;
    exportAllCsvZip().then((f) => alive && setFile(f));
    return () => {
      alive = false;
    };
  }, []);
  return (
    <Button className={className} disabled={!file} onClick={async () => file && setDone(await shareOrDownload(file, 'Planilhas do HealthLog'))}>
      {!file ? <Loader2 size={18} className="animate-spin" /> : <FileSpreadsheet size={18} />}
      {done ? 'Planilhas exportadas ✓' : 'Exportar planilhas (CSV)'}
    </Button>
  );
}

/** Both exports side by side; each one carries training AND diet. */
export function ExportCard() {
  return (
    <div className="space-y-2 rounded-2xl border border-line/60 bg-surface p-4">
      <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-300">Exportar dados</h2>
      <p className="text-xs text-muted">
        Os dois botões levam <b className="text-zinc-300">tudo</b>: treinos, dieta, cofrinho e pesagens. O backup (JSON) restaura o app inteiro; as planilhas (CSV, num
        arquivo .zip) abrem no Excel, Numbers ou Google Planilhas.
      </p>
      <BackupButton className="w-full" label="Backup completo (treino + dieta)" />
      <SpreadsheetButton className="w-full" />
    </div>
  );
}
