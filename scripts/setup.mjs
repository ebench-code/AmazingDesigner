import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const targetDir = path.join(rootDir, 'awesome-design-md');
const repoUrl = 'https://github.com/VoltAgent/awesome-design-md.git';

if (fs.existsSync(path.join(targetDir, '.git'))) {
  console.log('Updating existing awesome-design-md checkout…');
  execFileSync('git', ['-C', targetDir, 'pull', '--ff-only'], { stdio: 'inherit' });
} else {
  console.log('Cloning VoltAgent/awesome-design-md…');
  execFileSync('git', ['clone', '--depth', '1', repoUrl, targetDir], { stdio: 'inherit' });
}

console.log('\nReady! Run `npm start` to launch AmazingDesigner.');
