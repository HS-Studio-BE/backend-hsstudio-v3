// Builds an upload package for Node.js hosting (Alfanet / DirectAdmin's
// Node.js app): pnpm package:hosting
//
// release/backend-hsstudio-v3/  and  release/backend-hsstudio-v3.zip  with
//   dist/          the built backend (startup file: dist/main.js)
//   migrations/    run on start with RUN_MIGRATIONS=true
//   package.json   only the runtime packages, pinned to the exact versions
//                  installed here, so the server's npm install gets the same
//
// No node_modules: the server installs them itself ("Run NPM Install"),
// because sharp and @node-rs/argon2 need Linux builds. No .env: the settings are the
// app's environment variables in the control panel.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const release = path.join(root, 'release');
const target = path.join(release, 'backend-hsstudio-v3');
const zip = path.join(release, 'backend-hsstudio-v3.zip');

console.log('Building...');
execSync('pnpm build', { cwd: root, stdio: 'inherit' });

// Only this package: release/ also holds the data export (export-data.mjs)
fs.rmSync(target, { recursive: true, force: true });
fs.rmSync(zip, { force: true });
fs.mkdirSync(target, { recursive: true });

// The build, without type declarations and the build cache
fs.cpSync(path.join(root, 'dist'), path.join(target, 'dist'), {
  recursive: true,
  filter: (src) => !src.endsWith('.d.ts') && !src.endsWith('.tsbuildinfo'),
});
fs.cpSync(path.join(root, 'migrations'), path.join(target, 'migrations'), { recursive: true });

// Runtime dependencies at their installed versions
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const installed = (name) => JSON.parse(fs.readFileSync(path.join(root, 'node_modules', name, 'package.json'), 'utf8')).version;
const dependencies = Object.fromEntries(Object.keys(pkg.dependencies).map((name) => [name, installed(name)]));

fs.writeFileSync(
  path.join(target, 'package.json'),
  JSON.stringify(
    {
      name: pkg.name,
      version: pkg.version,
      private: true,
      description: 'HS Studio backend (built). Startup file: dist/main.js',
      scripts: { start: 'node dist/main.js' },
      engines: { node: '>=20' },
      dependencies,
      // The server installs with npm, which (unlike pnpm here) refuses peer
      // ranges that lag a major behind, like @nestjs/mapped-types'
      // "^10 || ^11" next to Nest 12. They work together: point its peer at
      // the installed Nest. (In package.json itself, because the control
      // panel's npm install doesn't read an .npmrc next to it.)
      overrides: { '@nestjs/mapped-types': { '@nestjs/common': '$@nestjs/common' } },
    },
    null,
    2,
  ) + '\n',
);

// The zip to upload, made by bsdtar: Windows' own tar.exe (not the GNU tar
// of Git Bash, which can't write zip and reads "G:" as a remote host), or
// the system tar elsewhere. Relative paths, run from release/.
const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
execSync(`"${tar}" -a -c -f backend-hsstudio-v3.zip backend-hsstudio-v3`, { cwd: release, stdio: 'inherit' });

const kb = (file) => Math.round(fs.statSync(file).size / 1024);
console.log(`\nPackage: ${path.relative(root, target)}\nZip:     ${path.relative(root, zip)} (${kb(zip)} KB)`);
console.log('Dependencies:', Object.entries(dependencies).map(([n, v]) => `${n}@${v}`).join(', '));
