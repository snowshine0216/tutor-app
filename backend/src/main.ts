import { buildServer } from './server';

const PORT = Number(process.env.PORT ?? 8787);
const app = await buildServer({ serveWeb: process.env.NODE_ENV === 'production', logger: true });
await app.listen({ port: PORT, host: '0.0.0.0' });
