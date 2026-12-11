import { build } from 'esbuild';

const functions = ['brvm-simulation','brvm-simulation-tick'];
await Promise.all(functions.map(name => build({
  entryPoints: ['supabase/functions/' + name + '/index.ts'],
  outfile: '.preview/simulation-edge/' + name + '/index.ts',
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  banner: { js: '// @ts-nocheck\n// Compiled JavaScript. CI checks the original TypeScript sources.' },
  external: ['npm:*','node:*'],
  legalComments: 'none'
})));
console.log('Packaged both simulation functions for Supabase --use-api.');
