import { cp, mkdir, writeFile } from 'node:fs/promises';

const sha = process.env.GITHUB_SHA;
if (!/^[a-f0-9]{40}$/.test(sha ?? '') || process.env.SIRAX_HOSTED_SIMULATION !== '1') throw Error('Expected enabled CI release build.');
await mkdir('.vercel/output/static', {recursive:true});
await cp('dist', '.vercel/output/static', {recursive:true});
await writeFile('.vercel/output/static/simulation-release.json', JSON.stringify({sha,simulation:true}));
await writeFile('.vercel/output/config.json', JSON.stringify({version:3,routes:[
  {src:'/simulation-release.json', headers:{'cache-control':'no-store'},continue:true},
  {src:'/assets/(?:chunks/[a-zA-Z0-9_-]+-[A-Z0-9]{8}\\.js|(?:styles|brvm-admin)-[0-9a-f]{12}\\.css)$',
    headers:{'cache-control':'public, max-age=31536000, immutable'},continue:true},
  {handle:'filesystem'},
  {src:'/',dest:'/index.html'},
  {src:'/((?:fr|en)(?:/[^/]+)*)/?',dest:'/$1/index.html'}
]}));
