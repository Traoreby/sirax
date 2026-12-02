import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const base = new URL('../', import.meta.url);
const [{ outputFiles }, css] = await Promise.all([
  build({ entryPoints: ['src/design/Guide.tsx'], bundle: true, platform: 'node', packages: 'external',
    format: 'cjs', write: false, absWorkingDir: fileURLToPath(base) }),
  readFile(new URL('src/styles.css', base), 'utf8')
]);
const guide = { exports: {} };
new Function('require', 'module', 'exports', outputFiles[0].text)(require, guide, guide.exports);
await writeFile(new URL('docs/design-system.html', base), guide.exports.renderGuide(css));
console.log('Guide généré dans docs/design-system.html');
