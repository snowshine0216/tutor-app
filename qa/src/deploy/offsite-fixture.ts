import { createHash, createHmac } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

export const TEST_RECIPIENT = 'age1ql3z7hjy54pw3hyww5ayyfg7zqgvc7w3j2elw8zmrj2kg5sfn9aqmcac8p';
export const TEST_KEY_ID = 'FAKEKEYID123456';
export const TEST_SECRET = 'sec"ret\\with:special=chars end';
export const TEST_BUCKET = 'tutor-backup-test';

export type StoredObject = { bytes: Buffer; contentMd5: string; auth: string; method: string };
export type R2Hooks = {
  putStatus?: number; putLocation?: string; headStatus?: number;
  headLength?: number | null; onPutStart?: () => void; onPutBody?: (buf: Buffer) => void;
  putStatuses?: number[]; dropAfterStore?: boolean; refuseOverwrite?: boolean;
};
export type FakeR2 = {
  endpoint: string; cert: string; objects: Map<string, StoredObject>;
  requests: { method: string; url: string; auth: string; md5: string }[];
  hooks: R2Hooks; close: () => Promise<void>; cleanup: () => void;
};

const hmac = (key: Buffer | string, data: string): Buffer => createHmac('sha256', key).update(data).digest();
const sha256Hex = (data: string): string => createHash('sha256').update(data).digest('hex');

const verifySigV4 = (req: IncomingMessage, secret: string): boolean => {
  const auth = req.headers.authorization ?? '';
  const amzDate = String(req.headers['x-amz-date'] ?? '');
  const payloadHash = String(req.headers['x-amz-content-sha256'] ?? '');
  const signed = /SignedHeaders=([^,]+)/.exec(auth)?.[1]?.split(';') ?? [];
  const sig = /Signature=([0-9a-f]+)/.exec(auth)?.[1];
  if (!sig || !amzDate || !payloadHash) return false;
  const date = amzDate.slice(0, 8);
  const headers = signed.map((h) => `${h}:${String(req.headers[h] ?? '').trim().replace(/\s+/g, ' ')}\n`).join('');
  const canon = [req.method, req.url, '', headers, signed.join(';'), payloadHash].join('\n');
  const sts = ['AWS4-HMAC-SHA256', amzDate, `${date}/auto/s3/aws4_request`, sha256Hex(canon)].join('\n');
  const kSign = hmac(hmac(hmac(hmac(`AWS4${secret}`, date), 'auto'), 's3'), 'aws4_request');
  return sig === hmac(kSign, sts).toString('hex');
};

const readBody = (req: IncomingMessage): Promise<Buffer> => new Promise((resolve) => {
  const chunks: Buffer[] = [];
  req.on('data', (chunk: Buffer) => chunks.push(chunk));
  req.on('end', () => resolve(Buffer.concat(chunks)));
});

const makeCert = (dir: string) => {
  const keyPath = join(dir, 'key.pem');
  const certPath = join(dir, 'cert.pem');
  spawnSync('openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', keyPath, '-out', certPath,
    '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1',
  ], { stdio: 'ignore' });
  return { key: readFileSync(keyPath), certBuf: readFileSync(certPath), cert: certPath };
};

const failPut = (req: IncomingMessage, res: ServerResponse, r2: FakeR2, secret: string): boolean => {
  const next = r2.hooks.putStatuses?.shift() ?? r2.hooks.putStatus;
  if (!next || next === 200) {
    if (r2.hooks.refuseOverwrite && r2.objects.has(req.url ?? '')) {
      res.writeHead(403); res.end(`LOCKED:${secret}`); return true;
    }
    return false;
  }
  if (r2.hooks.putLocation) res.setHeader('location', r2.hooks.putLocation);
  res.writeHead(next);
  res.end(`SECRET_BODY_LEAK:${secret}`);
  return true;
};

const handlePut = async (req: IncomingMessage, res: ServerResponse, r2: FakeR2, secret: string): Promise<void> => {
  r2.hooks.onPutStart?.();
  const body = await readBody(req);
  r2.hooks.onPutBody?.(body);
  if (failPut(req, res, r2, secret)) return;
  const sentMd5 = String(req.headers['content-md5'] ?? '');
  if (!verifySigV4(req, secret) || sentMd5 !== createHash('md5').update(body).digest('base64')) {
    res.writeHead(403); res.end(`BAD_SIG:${secret}`); return;
  }
  r2.objects.set(req.url ?? '', { bytes: body, contentMd5: sentMd5, auth: req.headers.authorization ?? '', method: 'PUT' });
  if (r2.hooks.dropAfterStore) { r2.hooks.dropAfterStore = false; req.socket.destroy(); return; }
  res.writeHead(200); res.end('ok');
};

const handleHead = (req: IncomingMessage, res: ServerResponse, r2: FakeR2, secret: string): void => {
  if (r2.hooks.headStatus && r2.hooks.headStatus !== 200) { res.writeHead(r2.hooks.headStatus); res.end(); return; }
  const obj = r2.objects.get(req.url ?? '');
  if (!verifySigV4(req, secret)) { res.writeHead(403); res.end(); return; }
  if (!obj) { res.writeHead(404); res.end(); return; }
  if (r2.hooks.headLength !== null) res.setHeader('content-length', String(r2.hooks.headLength ?? obj.bytes.length));
  res.writeHead(200); res.end();
};

const routeRequest = (r2: FakeR2, secret: string) => (req: IncomingMessage, res: ServerResponse) => {
  r2.requests.push({ method: req.method ?? '', url: req.url ?? '', auth: req.headers.authorization ?? '', md5: String(req.headers['content-md5'] ?? '') });
  if (req.method === 'PUT') { void handlePut(req, res, r2, secret); return; }
  if (req.method === 'HEAD') { handleHead(req, res, r2, secret); return; }
  res.writeHead(405); res.end();
};

export const startFakeR2 = async (secret = TEST_SECRET): Promise<FakeR2> => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-r2-'));
  const { key, certBuf, cert } = makeCert(dir);
  const r2: FakeR2 = {
    endpoint: '', cert, objects: new Map(), requests: [], hooks: {},
    close: async () => undefined, cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
  const server = createServer({ key, cert: certBuf }, routeRequest(r2, secret));
  r2.close = () => new Promise<void>((resolve) => server.close(() => resolve()));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  r2.endpoint = `https://127.0.0.1:${(server.address() as { port: number }).port}`;
  return r2;
};

const standInBody = (options?: { fail?: boolean; argsLog?: string }): string => [
  'import fs from "node:fs";',
  `if (${JSON.stringify(Boolean(options?.argsLog))}) fs.writeFileSync(${JSON.stringify(options?.argsLog ?? '')}, JSON.stringify(process.argv.slice(2)));`,
  `if (${JSON.stringify(Boolean(options?.fail))}) { console.error("age failed"); process.exit(1); }`,
  'const a = process.argv.slice(2), out = a[a.indexOf("-o") + 1], data = fs.readFileSync(a[a.length - 1]);',
  'const M = Buffer.from("FAKEAGE1:");',
  'if (a.includes("-d")) { if (!data.subarray(0, M.length).equals(M)) process.exit(2); fs.writeFileSync(out, Buffer.from(data.subarray(M.length).map((b) => b ^ 0x5a))); }',
  'else fs.writeFileSync(out, Buffer.concat([M, Buffer.from(data.map((b) => b ^ 0x5a))]));',
].join('\n');

export const writeStandInAge = (dir: string, options?: { fail?: boolean; argsLog?: string }): string => {
  const mjs = join(dir, 'age-standin.mjs');
  const bin = join(dir, 'age-standin');
  writeFileSync(mjs, standInBody(options), { mode: 0o600 });
  writeFileSync(bin, `#!/bin/bash\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(mjs)} "$@"\n`, { mode: 0o755 });
  return bin;
};

export const writeSettingsFile = (dir: string, overrides?: Partial<Record<string, string>>): string => {
  const path = join(dir, 'offsite.env');
  const values: Record<string, string> = {
    OFFSITE_ENDPOINT: 'https://127.0.0.1:443', OFFSITE_BUCKET: TEST_BUCKET,
    OFFSITE_KEY_ID: TEST_KEY_ID, OFFSITE_KEY_SECRET: TEST_SECRET, OFFSITE_RECIPIENT: TEST_RECIPIENT, ...overrides,
  };
  writeFileSync(path, Object.entries(values).map(([k, v]) => `${k}=${v}`).join('\n') + '\n', { mode: 0o600 });
  chmodSync(path, 0o600);
  return path;
};

const seedDb = (dbPath: string): void => {
  const db = new DatabaseSync(dbPath);
  db.exec([
    'PRAGMA journal_mode = WAL;',
    'CREATE TABLE attempts (id TEXT PRIMARY KEY); CREATE TABLE reading_sessions (id TEXT PRIMARY KEY); CREATE TABLE usage (id TEXT PRIMARY KEY);',
    "INSERT INTO attempts VALUES ('a1'), ('a2'); INSERT INTO reading_sessions VALUES ('r1'); INSERT INTO usage VALUES ('u1'), ('u2'), ('u3');",
  ].join('\n'));
  db.close();
};

export const seedTutorData = (dataDir: string): { dbPath: string } => {
  for (const sub of ['trace', 'lab', 'figures', 'voice-incidents', 'speak']) mkdirSync(join(dataDir, sub), { recursive: true });
  writeFileSync(join(dataDir, 'trace', 'worksheet-1.jpg'), 'fake-photo-bytes-1');
  writeFileSync(join(dataDir, 'lab', 'lab-1.png'), 'fake-lab-bytes');
  writeFileSync(join(dataDir, 'figures', 'fig-1.png'), 'fake-figure-bytes');
  writeFileSync(join(dataDir, 'voice-incidents', 'inc-1.json'), '{"ok":true}');
  writeFileSync(join(dataDir, 'video-tasks.json'), '[]');
  writeFileSync(join(dataDir, 'speak', 'skip.mp3'), 'ignored');
  writeFileSync(join(dataDir, 'speak-ignored.mp3'), 'ignored');
  const dbPath = join(dataDir, 'tutor.sqlite');
  seedDb(dbPath);
  return { dbPath };
};

export const makeEnv = () => {
  const root = mkdtempSync(join(tmpdir(), 'tutor-offsite-'));
  const dataDir = join(root, 'data');
  const stateDir = join(root, 'state');
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(stateDir, { recursive: true });
  const ageBin = writeStandInAge(root);
  return { root, dataDir, stateDir, ageBin, cleanup: () => rmSync(root, { recursive: true, force: true }) };
};
