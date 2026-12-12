// Pure: is the server the journeys are about to drive the seeded fake instance? (T57; doctor.sh asks the same.)
import { SEED_CHILD } from './seed';

const FAMILY_PORT = 8787;

export const fakeInstanceProblem = (port: number, settingsReply: unknown): string | null => {
  if (port === FAMILY_PORT) return `port ${FAMILY_PORT} is the family app: the journeys never drive it`;
  const child = (settingsReply as { settings?: { childName?: unknown } } | null)?.settings?.childName;
  return child === SEED_CHILD ? null : `the server on port ${port} is not the synthetic seed (child ${SEED_CHILD}): never drive the real app`;
};
