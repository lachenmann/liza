// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Uso: npm run dist               → para este sistema
//      npm run dist -- win32-x64 linux-x64 darwin-arm64
const path = require('node:path'), fs = require('node:fs');
const { execFileSync } = require('node:child_process');
(async () => {
  const { packager } = await import('@electron/packager');
  const root = path.join(__dirname, '..');
  const targets = process.argv.slice(2);
  if (!targets.length) targets.push(`${process.platform}-${process.arch}`);
  for (const t of targets) {
    const [platform, arch] = t.split('-');
    const [dir] = await packager({
      dir: root, out: path.join(root, 'dist'), overwrite: true, platform, arch, name: 'Liza', executableName: platform === 'linux' ? 'liza' : undefined, asar: true,
      icon: path.join(__dirname, platform === 'darwin' ? 'icono.icns' : 'icono.ico'), appBundleId: 'cl.liza.app', appCategoryType: 'public.app-category.board-games',
      ignore: [/^\/(dist|test|build|personal|\.github)($|\/)/, /\.md$/],
    });
    // Los avisos van a la vista, junto a la app. Electron ya deja ahí LICENSES.chromium.html y su LICENSE, que se renombra.
    const at = name => path.join(dir, name);
    fs.renameSync(at('LICENSE'), at('LICENSE.electron.txt'));
    fs.copyFileSync(path.join(root, 'LICENSE'), at('LICENSE'));
    fs.copyFileSync(path.join(root, 'CREDITOS.md'), at('CREDITOS.md'));
    fs.copyFileSync(path.join(root, 'node_modules', 'chess.js', 'LICENSE'), at('LICENSE.chess.js.txt'));
    if (platform === 'darwin') {
      // A Aplicaciones solo se mueve Liza.app: también van dentro, antes de firmar.
      const inside = at('Liza.app/Contents/Resources/licencias');
      fs.mkdirSync(inside);
      for (const f of fs.readdirSync(dir).filter(f => /^(LICENSE|CREDITOS)/.test(f))) fs.copyFileSync(at(f), path.join(inside, f));
    }
    // macOS en Apple Silicon no abre nada sin firma; esta es local, sin certificado.
    if (platform === 'darwin' && process.platform === 'darwin') execFileSync('codesign', ['--force', '--deep', '--sign', '-', path.join(dir, 'Liza.app')], { stdio: 'inherit' });
    console.log(dir);
  }
})().catch(e => { console.error(e); process.exit(1); });
