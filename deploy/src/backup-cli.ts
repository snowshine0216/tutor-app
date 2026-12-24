import { backupAndPrune, parseDays } from './backup.ts';

const [source, folder, daysText] = process.argv.slice(2);
if (!source || !folder || !daysText) {
  console.error('usage: backup-cli.ts <source.sqlite> <backup-folder> <days-to-keep>');
  process.exit(2);
}
try {
  await backupAndPrune({ source, folder, days: parseDays(daysText), now: new Date() });
} catch (error) {
  console.error(error instanceof Error ? error.message : 'backup failed');
  process.exit(1);
}
