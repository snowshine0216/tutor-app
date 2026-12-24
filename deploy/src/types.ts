export type Layout = {
  repoGit: string;
  releases: string;
  current: string;
  dataDir: string;
  dbFile: string;
  stateDir: string;
  backupDir: string;
  nodeBin: string;
  livePort: number;
  preflightPort: number;
};

export type SpawnCall = {
  user?: string;
  argv: readonly string[];
  cwd: string;
  env: Readonly<Record<string, string>>;
};

export type RunResult = { status: number; stdout: string; stderr: string };

export type Phase = 'idle' | 'preparing' | 'switching' | 'rolling-back';

export type State = {
  live: string | null;
  previous: string | null;
  failed: Record<string, number>;
  paused: boolean;
  phase: Phase;
  candidate: string | null;
  backup: string | null;
};

export type Io = {
  layout: Layout;
  upstream: string;
  pid: number;
  alive: (pid: number) => boolean;
  now: () => Date;
  log: (line: string) => void;
  interrupt: (point: string) => void;
  run: (call: SpawnCall) => Promise<RunResult>;
  stopLive: () => Promise<void>;
  startLive: () => Promise<void>;
  liveHealthy: () => Promise<boolean>;
  startPreflight: (opts: { release: string; dataDir: string; env: Record<string, string> }) => Promise<{ stop: () => Promise<void> }>;
  preflightOk: () => Promise<boolean>;
};
