// The web host's first form: start Studio the way the desktop does, so the shell page opens in a plain browser
// (docs/superpowers phase 0, task 3). The page comes from editorDir (the desktop's own choice, studio-process.mjs);
// the host API lives in plugins/web-host/server.mjs, mounted on Studio's plugin-server extension, same origin.
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startStudio } from 'openfilm/server';

const studio = await startStudio({
  port: Number(process.env.OPENFILM_STUDIO_PORT ?? 4747),
  advertise: process.env.OPENFILM_ADVERTISE === '1', // the openfilm commands find the running Studio by it; off by default
  stays: true,
  indexMedia: true,
  openBrowser: () => {},            // the address is opened below instead
  openPath: () => {},               // a browser has no "open with the system's app"
  editorDir: fileURLToPath(new URL('../desktop/shell/dist/', import.meta.url)),
});
const address = `${studio.origin}/open?key=${studio.key}`;
console.log(`打开：${address}`);
if (process.env.OPENFILM_NO_OPEN !== '1') {
  exec(process.platform === 'win32' ? 'explorer' : process.platform === 'darwin' ? 'open' : 'xdg-open', [address]);
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => void studio.close());
