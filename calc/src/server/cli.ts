/** Запуск интерфейса в браузере: npm start */
import { spawn } from 'node:child_process';
import { startServer } from './server.ts';

const port = Number(process.env.PORT ?? 8077);
const url = await startServer(port);
console.log(`Калк ФФККР: ${url}  (закрыть — Ctrl+C)`);
if (!process.env.NO_OPEN) {
  const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { spawn(cmd[0] as string, cmd[1] as string[], { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); } catch { /* нет браузера */ }
}
