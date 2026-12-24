import { backupAndPrune, parseDays } from './backup.ts';

const [source, folder, daysText] = process.argv.slice(2);
if (!source || !folder || !daysText) {
  console.error('usage: backup-cli.ts <source.sqlite> <backup-folder> <days-to-keep>');
  process.exit(2);
}
await backupAndPrune({ source, folder, days: parseDays(daysText), now: new Date() });
