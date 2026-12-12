import { makeBackup, type BackupHistory } from '../engine/backup';
import type { DatesDataset } from '../engine/types';

export function DownloadBackup({
  dataset,
  history,
}: {
  dataset?: DatesDataset;
  history: BackupHistory;
}) {
  const download = () => {
    const backup = makeBackup(dataset ?? null, history);
    const json = JSON.stringify(backup, null, 2) + '\n';
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'film-for-the-day-backup.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <button type="button" className="text-btn list-backup" onClick={download}>
      Download backup
    </button>
  );
}
