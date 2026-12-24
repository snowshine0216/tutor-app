export const childEnv = (nodeBin: string, home: string): Record<string, string> => ({
  PATH: `${nodeBin}:/usr/bin:/bin`,
  HOME: home,
  LANG: 'C',
});

export const preflightEnv = (nodeBin: string, home: string, dataDir: string, port: number): Record<string, string> => ({
  ...childEnv(nodeBin, home),
  NODE_ENV: 'production',
  HOST: '127.0.0.1',
  PORT: String(port),
  TUTOR_DATA_DIR: dataDir,
  TZ: 'Asia/Singapore',
});
