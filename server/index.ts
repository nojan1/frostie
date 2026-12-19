// Entry point: serves the built app and the sync API from one process.
//   PORT      (default 8080)
//   DATA_DIR  directory for the SQLite database (default ./.data)
//   STATIC_DIR built app (default ./dist); set to "" to serve only the API
import { startServer } from './app.ts';

const port = Number(process.env.PORT ?? 8080);
const dataDir = process.env.DATA_DIR ?? '.data';
const staticDir = process.env.STATIC_DIR ?? 'dist';

const { close } = await startServer({
  port,
  dataDir,
  staticDir: staticDir || undefined,
  log: (msg) => console.log(`[server] ${msg}`),
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    await close();
    process.exit(0);
  });
}
