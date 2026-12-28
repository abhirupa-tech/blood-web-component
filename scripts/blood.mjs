// Runs the pinned Blood compiler, downloading it once. Every archive is checked against the
// hash below before it is unpacked. Usage: node scripts/blood.mjs <blood arguments>
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const VERSION = '0.0.25';
const SHA256 = {
  'linux-x86_64': '0c5e90877eda2a174500dbe02f37b35b0c5e771a7e60919b3eb42cb517fd7e84',
  'linux-arm64': '68a0dd09f4386ee8a39c4120857e015fc94afa1830ca98341bb7a0fb294b2249',
  'macos-arm64': 'd480f13c805a11a829297fd5dcc9cb0cef71fbcbbacae87725dd3edaabdbe566',
};

export const root = fileURLToPath(new URL('..', import.meta.url));
const home = join(root, '.cache', 'blood', VERSION);

export async function bloodPath() {
  const exe = join(home, 'blood');
  if (existsSync(exe)) return exe;
  const host = `${process.platform === 'darwin' ? 'macos' : process.platform}-${process.arch === 'x64' ? 'x86_64' : process.arch}`;
  const want = SHA256[host];
  if (!want) throw new Error(`Blood ${VERSION} has no build for ${host}`);
  const file = `blood-${VERSION}-${host}.tar.gz`;
  console.log(`Downloading ${file}`);
  mkdirSync(join(root, '.cache', 'blood'), { recursive: true });
  const tmp = mkdtempSync(join(root, '.cache', 'blood', 'tmp-'));
  try {
    const url = `https://github.com/anomalyco/blood/releases/download/v${VERSION}/${file}`;
    // curl rather than fetch, because it honours proxy settings.
    execFileSync('curl', ['-fsSL', '--retry', '4', '-o', join(tmp, file), url], { stdio: 'inherit' });
    const got = createHash('sha256').update(readFileSync(join(tmp, file))).digest('hex');
    if (got !== want) throw new Error(`${file}: SHA-256 is ${got}, expected ${want}`);
    mkdirSync(join(tmp, 'out'));
    execFileSync('tar', ['-xzf', join(tmp, file), '-C', join(tmp, 'out'), '--no-same-owner']);
    const top = readdirSync(join(tmp, 'out'));
    const from = top.length === 1 && !top.includes('blood') ? join(tmp, 'out', top[0]) : join(tmp, 'out');
    rmSync(home, { recursive: true, force: true });
    renameSync(from, home);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  // Blood only builds with packages it has fetched and checked against package.lock.
  run(exe, ['pkg', 'fetch']);
  return exe;
}

const run = (exe, args) => execFileSync(exe, args, { cwd: join(root, 'core'), stdio: 'inherit', env: { ...process.env, BLOOD_HOME: join(root, '.cache', 'blood', 'home'), BLOOD_TOOLCHAIN: 'local' } });

export const blood = async (args) => run(await bloodPath(), args);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { await blood(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(e.status || 1); }
}
