import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { recordFailure, recordSuccess, writeOffsiteStatus } from '../../../deploy/src/offsite-status';
import { readOffsiteStatusView } from '../../../backend/src/offsite/status';

describe('STATE: deploy to backend status contract', () => {
  it('STATE: backend strictly parses every record state written by deploy', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-os-contract-'));
    try {
      const file = join(dir, 'status.json');
      const [t0, t1, t2] = ['2026-12-25T03:45:00.000Z', '2026-12-25T04:15:00.000Z', '2026-12-25T04:20:00.000Z'].map((s) => new Date(s));
      const s1 = recordSuccess(null, 'database', 4096, t0!);
      writeOffsiteStatus(file, s1);
      expect(readOffsiteStatusView(file, t0!.getTime())).toEqual({ setUp: true, database: { at: t0!.toISOString() }, photos: null, warning: null });
      const s2 = recordFailure(s1, 'photos', 'upload', t1!);
      writeOffsiteStatus(file, s2);
      expect(readOffsiteStatusView(file, t1!.getTime())).toEqual({ setUp: true, database: { at: t0!.toISOString() }, photos: null, warning: null });
      writeOffsiteStatus(file, recordSuccess(s2, 'photos', 8192, t2!));
      expect(readOffsiteStatusView(file, t2!.getTime())).toEqual({ setUp: true, database: { at: t0!.toISOString() }, photos: { at: t2!.toISOString() }, warning: null });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
