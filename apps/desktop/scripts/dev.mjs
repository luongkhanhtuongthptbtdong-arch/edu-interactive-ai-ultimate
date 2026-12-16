// Chế độ phát triển: Vite dev server + tsup watch (main/preload) + tự khởi động lại Electron.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const electronBin = require('electron'); // gói "electron" export đường dẫn tới file thực thi

const server = await createServer({ configFile: 'vite.config.mts' });
await server.listen();
const url = server.resolvedUrls.local[0];

let electron = null;
const startElectron = () => {
  electron?.kill();
  electron = spawn(electronBin, ['.'], { stdio: 'inherit', env: { ...process.env, VITE_DEV_SERVER_URL: url } });
};
const tsup = spawn('npx', ['tsup', '--watch', '--onSuccess', 'node -e "console.log(\'[edu] electron-built\')"'], {
  stdio: ['ignore', 'pipe', 'inherit'],
  shell: process.platform === 'win32',
});
tsup.stdout.on('data', (d) => {
  process.stdout.write(d);
  if (String(d).includes('[edu] electron-built')) startElectron();
});
const stop = () => {
  electron?.kill();
  tsup.kill();
  void server.close().then(() => process.exit(0));
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
