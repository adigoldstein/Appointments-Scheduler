// Starts the backend and the frontend together. Angular 22's dev server reads the PORT env var
// (the backend's PORT in .env would move it onto the API port), so the frontend gets its own port.
import { spawn } from 'node:child_process';

const FRONTEND_PORT = '4200';
const nx = process.platform === 'win32' ? 'nx.cmd' : 'nx';

const children = [
  spawn(nx, ['serve', 'backend'], { stdio: 'inherit', shell: true }),
  spawn(nx, ['serve', 'frontend'], {
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, PORT: FRONTEND_PORT },
  }),
];

const stopAll = () => children.forEach((child) => child.kill());
process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);

for (const child of children) {
  child.on('exit', (code) => {
    if (code !== 0) {
      stopAll();
      process.exitCode = code ?? 1;
    }
  });
}
