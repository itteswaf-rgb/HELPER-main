import {spawn, execFile} from 'node:child_process';
import fs from 'node:fs';

const [nodeMajor, nodeMinor] = process.versions.node.split('.').map(Number);
if (nodeMajor < 22 || (nodeMajor === 22 && nodeMinor < 13)) {
  console.error('HELPER local hosting requires Node.js 22.13.0 or newer. Current version: ' + process.version);
  process.exit(1);
}
if (!fs.existsSync(new URL('../node_modules/@simplewebauthn/server/package.json', import.meta.url))) {
  console.error('HELPER dependencies are not installed. From this folder, run: npm.cmd ci');
  process.exit(1);
}

const origin = 'http://127.0.0.1:8787';
const workspace = origin + '/workspace.html';

function openWorkspace() {
  console.log('HELPER workspace: ' + workspace);
  if (process.env.HELPER_SKIP_BROWSER === '1') return;
  execFile('rundll32.exe', ['url.dll,FileProtocolHandler', workspace], error => {
    if (error) console.log('Open the address above in your browser.');
  });
}

async function alreadyRunning() {
  try {
    const response = await fetch(workspace, {signal: AbortSignal.timeout(1500)});
    return response.ok && (await response.text()).includes('/workspace.mjs');
  } catch {
    return false;
  }
}

if (await alreadyRunning()) {
  openWorkspace();
} else {
  const server = spawn(process.execPath, ['--experimental-sqlite', 'tools/dev.mjs'], {
    env: {...process.env, PORT: '8787'},
    stdio: ['inherit', 'pipe', 'inherit']
  });
  let opened = false;
  server.stdout.on('data', data => {
    process.stdout.write(data);
    if (!opened && data.toString().includes('HELPER ' + origin)) {
      opened = true;
      openWorkspace();
    }
  });
  server.on('exit', code => { process.exitCode = code ?? 1; });
  process.on('SIGINT', () => server.kill());
}
