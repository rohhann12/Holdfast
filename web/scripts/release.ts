/** Publishes a Holdfast.dmg on this site: npm run release -- <Holdfast.dmg>. Reads what the pages say about it from the file itself. */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dmg = process.argv[2];
if (!dmg) throw new Error('Usage: npm run release -- <Holdfast.dmg>');

const PRIVATE = /127\.0\.0\.1|localhost|\/Users\/\w+|holdfast\.test|HOLDFAST_[A-Z]+|Unlock \(test\)|\b(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}(?:\.\d{1,3})?:\d+/i;

const mount = mkdtempSync(join(tmpdir(), 'holdfast-dmg-'));
execFileSync('hdiutil', ['attach', '-readonly', '-nobrowse', '-mountpoint', mount, dmg], { stdio: 'ignore' });
try {
  // Never recurse from the top: Applications is a link to this Mac's own apps, and readdir follows it.
  const app = join(mount, 'Holdfast.app');
  const entries = [mount, app].flatMap((folder) => readdirSync(folder, { recursive: folder === app, withFileTypes: true }));
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const bytes = readFileSync(join(entry.parentPath, entry.name));
    const found = [bytes.toString('latin1'), bytes.toString('utf16le')].map((text) => text.match(PRIVATE)?.[0]).find(Boolean);
    if (found) throw new Error(`${entry.name} contains "${found}", which must not be published.`);
  }

  execFileSync('codesign', ['--verify', '--strict', '--deep', app]);
  const info = JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', join(app, 'Contents/Info.plist')], { encoding: 'utf8' }));
  const archs = execFileSync('lipo', ['-archs', join(app, 'Contents/MacOS', info.CFBundleExecutable)], { encoding: 'utf8' }).trim();
  const bytes = readFileSync(dmg);
  const release = {
    version: info.CFBundleShortVersionString,
    build: info.CFBundleVersion,
    macos: info.LSMinimumSystemVersion.replace(/\.0$/, ''),
    intel: archs.split(' ').includes('x86_64'),
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    notarized: spawnSync('xcrun', ['stapler', 'validate', dmg]).status === 0,
  };
  copyFileSync(dmg, 'public/download/Holdfast.dmg');
  writeFileSync('lib/release.json', `${JSON.stringify(release, null, 2)}\n`);
  console.log(release);
} finally {
  execFileSync('hdiutil', ['detach', mount], { stdio: 'ignore' });
}
