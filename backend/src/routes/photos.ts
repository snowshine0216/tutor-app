// Worksheet photo routes: serve active row pictures and let the parent add, replace or remove one (P8-P10).
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { ServerDeps } from '../figures/feature';
import { inspectJpeg } from '../figures/jpeg';
import { orphanFiles } from '../photos/cleanup';
import { isPhotoServed } from '../photos/read';
import { photoUrl, putPhoto, readPhotoBytes, removePhotoFiles, validPhotoName } from '../photos/store';
import type { Db } from '../store/db';

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_SIDE = 2048;
const MAX_BASE64 = Math.ceil(MAX_BYTES / 3) * 4;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const uploadBody = z.object({ image: z.string().min(1), mime: z.literal('image/jpeg') });

type DecodeResult = { ok: true; bytes: Buffer } | { ok: false; status: 400 | 413; code: string };

const decodeJpeg = (image: string): DecodeResult => {
  if (image.length > MAX_BASE64) return { ok: false, status: 413, code: 'photo_too_large' };
  if (!BASE64.test(image) || image.length % 4 !== 0) return { ok: false, status: 400, code: 'bad_image' };
  const bytes = Buffer.from(image, 'base64');
  if (bytes.length > MAX_BYTES) return { ok: false, status: 413, code: 'photo_too_large' };
  const magic = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const size = magic ? inspectJpeg(bytes) : 'bad';
  const valid = typeof size !== 'string' && size.width >= 1 && size.height >= 1 && size.width <= MAX_SIDE && size.height <= MAX_SIDE;
  return valid ? { ok: true, bytes } : { ok: false, status: 400, code: 'bad_image' };
};

const isActive = (db: Db, id: string): boolean =>
  Boolean(db.prepare('SELECT 1 AS ok FROM attempts WHERE id = ? AND NOT EXISTS(SELECT 1 FROM deleted_attempts WHERE id = attempts.id)').get(id));

const setPhotoRow = (deps: ServerDeps, id: string, file: string, origin: 'parent' | 'none'): string[] => {
  const { db, figures } = deps;
  db.exec('BEGIN');
  try {
    const prev = db.prepare('SELECT file FROM attempt_photos WHERE attempt_id = ?').get(id) as { file: string } | undefined;
    db.prepare(`INSERT INTO attempt_photos (attempt_id, file, origin) VALUES (?, ?, ?)
      ON CONFLICT(attempt_id) DO UPDATE SET file = excluded.file, origin = excluded.origin`).run(id, file, origin);
    const oldFile = prev?.file && prev.file !== file ? [prev.file] : [];
    const remove = orphanFiles(db, figures, oldFile);
    db.exec('COMMIT');
    return remove;
  } catch (e) { db.exec('ROLLBACK'); throw e; }
};

const serve = (deps: ServerDeps) => async (req: FastifyRequest<{ Params: { name: string } }>, reply: FastifyReply) => {
  const { name } = req.params;
  if (!validPhotoName(name) || !isPhotoServed(deps.db, name)) return reply.code(404).send({ code: 'not_found' });
  const found = readPhotoBytes(deps.config.dataDir, name);
  if (!found) return reply.code(404).send({ code: 'not_found' });
  return reply.type(found.mime).header('cache-control', 'private, max-age=86400').header('x-content-type-options', 'nosniff').send(found.bytes);
};

const upload = (deps: ServerDeps) => async (req: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
  const parsed = uploadBody.safeParse(req.body);
  if (!parsed.success) return reply.code(400).send({ code: 'bad_image' });
  if (!isActive(deps.db, req.params.id)) return reply.code(404).send({ code: 'not_found' });
  const decoded = decodeJpeg(parsed.data.image);
  if (!decoded.ok) return reply.code(decoded.status).send({ code: decoded.code });
  const file = putPhoto(deps.config.dataDir, decoded.bytes, 'jpg');
  const remove = setPhotoRow(deps, req.params.id, file, 'parent');
  removePhotoFiles(deps.config.dataDir, remove);
  return { photo: { url: photoUrl(file) } };
};

const remove = (deps: ServerDeps) => async (req: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
  if (!isActive(deps.db, req.params.id)) return reply.code(404).send({ code: 'not_found' });
  const files = setPhotoRow(deps, req.params.id, '', 'none');
  removePhotoFiles(deps.config.dataDir, files);
  return { removed: true };
};

export const photoRoutes = (app: FastifyInstance, deps: ServerDeps) => {
  app.get<{ Params: { name: string } }>('/api/photos/:name', serve(deps));
  app.put<{ Params: { id: string } }>('/api/attempts/:id/photo', upload(deps));
  app.delete<{ Params: { id: string } }>('/api/attempts/:id/photo', remove(deps));
};
