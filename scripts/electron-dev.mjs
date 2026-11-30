import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

const PORT = Number(process.env.VITE_DEV_PORT || 5173);
const DEV_URL = `http://127.0.0.1:${PORT}`;
const isWin = process.platform === 'win32';

function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start >= timeoutMs) {
          reject(new Error(`Timed out waiting for Vite dev server at ${url}`));
        } else {
          setTimeout(attempt, 250);
        }
      });
    };
    attempt();
  });
}

const viteProc = spawn(
  isWin ? 'npx.cmd' : 'npx',
  ['vite', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
  {
    cwd: projectRoot,
    stdio: 'inherit',
    shell: isWin,
  }
);

let electronProc = null;

function shutdown(code = 0) {
  if (electronProc && !electronProc.killed) {
    electronProc.kill();
  }
  if (!viteProc.killed) {
    viteProc.kill();
  }
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

viteProc.on('exit', (code) => {
  if (!electronProc) {
    process.exit(code ?? 1);
  }
});

waitForServer(DEV_URL)
  .then(() => {
    electronProc = spawn(
      isWin ? 'npx.cmd' : 'npx',
      ['electron', '.'],
      {
        cwd: projectRoot,
        stdio: 'inherit',
        shell: isWin,
        env: {
          ...process.env,
          VITE_DEV_SERVER_URL: DEV_URL,
        },
      }
    );
    electronProc.on('exit', (code) => {
      shutdown(code ?? 0);
    });
  })
  .catch((err) => {
    console.error(err);
    shutdown(1);
  });
