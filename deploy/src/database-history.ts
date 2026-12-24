import { join } from 'node:path';

export const historyMarker = (stateDir: string): string => join(stateDir, 'database-initialized');
export const MISSING_HISTORY = 'Tutor database is missing. Restore it using SOP 12.';
