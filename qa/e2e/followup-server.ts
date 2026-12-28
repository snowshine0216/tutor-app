// Private fake-mode instance for J19. Only the shared QA entry point opts into follow-up.
import { bootFakeServer, PLACEHOLDER_KEYS } from './server';

const server = await bootFakeServer({ env: PLACEHOLDER_KEYS });
const stop = async () => {
  server.app.server.closeAllConnections();
  await server.close();
  process.exit(0);
};
process.once('SIGTERM', stop);
process.once('disconnect', stop);
const url = await server.app.listen({ port: 0, host: '127.0.0.1' });
process.send?.(url);
