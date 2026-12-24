export const waitUntil = async (ok: () => Promise<boolean>, tries: number, pause: () => Promise<void>): Promise<boolean> => {
  for (let n = 0; n < tries; n += 1) {
    if (await ok()) return true;
    await pause();
  }
  return false;
};
