import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const localSimulation = process.env.SIRAX_LOCAL_SIMULATION === '1';
if (localSimulation && (process.env.CI || process.env.VERCEL)) throw new Error('Simulation recipe must run locally.');
const recipeId = process.env.SIRAX_SIMULATION_RECIPE_ID ?? '';
if (localSimulation && recipeId && !/^\d{1,5}$/.test(recipeId)) throw new Error('Invalid local simulation recipe identifier.');
const localFolder = 'sirax-integrated-site' + (recipeId ? '-' + recipeId : '');
const dist = new URL(localSimulation ? '../.preview/' + localFolder + '/' : '../dist/', import.meta.url);
const src = new URL('../src/', import.meta.url);
const serverBundle = new URL(localSimulation ? '../.preview/' + localFolder + '-render.cjs' : '../node_modules/.cache/sirax/render.cjs', import.meta.url);
const rawOrigin = process.env.SIRAX_SITE_URL;
const siteUrl = rawOrigin ? new URL(rawOrigin) : null;
if (siteUrl && (!['https:', 'http:'].includes(siteUrl.protocol) || siteUrl.href !== siteUrl.origin + '/')) {
  throw new Error('SIRAX_SITE_URL must be an HTTP(S) origin.');
}
const origin = siteUrl?.origin;

const authUrl = process.env.SIRAX_SUPABASE_URL;
const authKey = process.env.SIRAX_SUPABASE_PUBLISHABLE_KEY;
let authOverride = null;
const hostedSimulation = process.env.SIRAX_HOSTED_SIMULATION === '1';
if (hostedSimulation && (localSimulation || authUrl || authKey || rawOrigin)) {
  throw new Error('The hosted simulation requires the standard Production build configuration.');
}
if (authUrl || authKey) {
  const project = authUrl ? new URL(authUrl) : null;
  const loopback = localSimulation && siteUrl?.hostname === '127.0.0.1' &&
    siteUrl.protocol === 'http:' && project?.hostname === '127.0.0.1' && project.protocol === 'http:';
  if (!origin || origin === 'https://sirax-psi.vercel.app' || !project || project.href !== project.origin + '/' ||
    (!loopback && !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(project.origin)) ||
    project.hostname === 'ntonjvdvgrmqbzlcrlqy.supabase.co' || !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(authKey ?? '')) {
    throw new Error('Auth testing requires a non-production SIRAX_SITE_URL, a non-production SIRAX_SUPABASE_URL and a publishable key.');
  }
  if (localSimulation && !loopback) throw new Error('Simulation recipe requires loopback site and Auth origins.');
  authOverride = { siteOrigin: origin, url: project.origin, key: authKey, simulation: localSimulation };
}

if (localSimulation && !authOverride) throw new Error('Simulation recipe requires isolated Auth variables.');
const hostedDefine = JSON.stringify(hostedSimulation);

const source = name => fileURLToPath(new URL(name, src));
const assets = fileURLToPath(new URL('assets/', dist));
const styles = await readFile(new URL('styles.css', src));
const stylesheet = `styles-${createHash('sha256').update(styles).digest('hex').slice(0, 12)}.css`;
const [, browser] = await Promise.all([
  build({
    entryPoints: [source('web/render.tsx')],
    outfile: fileURLToPath(serverBundle),
    bundle: true,
    packages: 'external',
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    define: { __SIRAX_SUPABASE_OVERRIDE__: JSON.stringify(authOverride), __SIRAX_HOSTED_SIMULATION__: hostedDefine }
  }),
  build({
    entryPoints: {
      client: source('web/client.tsx'), public: source('web/publicClient.ts'), preview: source('web/previewClient.ts'),
      simulation: source('web/simulationClient.tsx'),
      'brvm-admin': source('admin/BrvmSecureAdmin.tsx')
    },
    outdir: assets,
    bundle: true,
    splitting: true,
    chunkNames: 'chunks/[name]-[hash]',
    metafile: true,
    minify: true,
    format: 'esm',
    target: 'es2022',
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
      __SIRAX_SUPABASE_OVERRIDE__: JSON.stringify(authOverride),
      __SIRAX_HOSTED_SIMULATION__: hostedDefine
    },
    legalComments: 'inline'
  })
]);
const outputs = browser.metafile.outputs;
function preloadDependencies(entry) {
  const dependencies = new Set();
  function visit(path) {
    for (const item of outputs[path].imports) {
      const startsAtEntry = path === entry && item.kind === 'dynamic-import' && /^hydratePage-/.test(basename(item.path));
      if ((item.kind !== 'import-statement' && !startsAtEntry) || item.external || dependencies.has(item.path)) continue;
      dependencies.add(item.path);
      visit(item.path);
    }
  }
  visit(entry);
  return [...dependencies].map(path => relative(assets, path).replaceAll('\\', '/'));
}
const preloads = Object.fromEntries(Object.entries(outputs)
  .filter(([, output]) => output.entryPoint)
  .map(([path]) => [basename(path), preloadDependencies(path)]));
const { render, url, pages, locales, isIndexable, retiredPublicPaths } = (await import(serverBundle.href)).default;

async function write(relativePath, value) {
  const target = new URL(relativePath, dist);
  await mkdir(new URL('./', target), { recursive: true });
  await writeFile(target, value);
}

const routes = [];
await Promise.all(retiredPublicPaths.map(path => rm(new URL(path.slice(1) + 'index.html', dist), { force: true })));
for (const lang of locales) {
  for (const key of pages) {
    const route = url(lang, key);
    routes.push(route);
    await write(join(route.slice(1), 'index.html').replaceAll('\\', '/'), render(lang, key, origin, false, preloads, stylesheet));
  }
}

await cp(new URL('assets/', src), new URL('assets/', dist), { recursive: true });
await Promise.all([write('assets/styles.css', styles), write('assets/' + stylesheet, styles)]);
const brvmStyles = await readFile(new URL('design/brvm-admin.css', src));
const brvmStylesheet = `brvm-admin-${createHash('sha256').update(brvmStyles).digest('hex').slice(0, 12)}.css`;
await write('assets/' + brvmStylesheet, brvmStyles);
for (const lang of locales) {
  const title = lang === 'fr' ? 'Administration BRVM' : 'BRVM administration';
  routes.push(`/${lang}/administration-brvm/`);
  await write(`${lang}/administration-brvm/index.html`, `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${title} | SIRAX</title>
<link rel="stylesheet" href="/assets/${stylesheet}"><link rel="stylesheet" href="/assets/${brvmStylesheet}">
<script type="module" src="/assets/brvm-admin.js"></script></head><body><div id="root"></div></body></html>`);
}
await Promise.all(['assets/content.js', 'assets/corridors.js'].map(file => rm(new URL(file, dist), { force: true })));

await write('index.html', render('fr', 'home', origin, true, preloads, stylesheet));
if (origin) {
  const indexable = pages.filter(isIndexable);
  const entries = locales.flatMap(lang => indexable.map(key => `<url><loc>${origin}${url(lang, key)}</loc></url>`)).join('\n');
  await write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}</urlset>\n`);
}
if (!origin) await rm(new URL('sitemap.xml', dist), { force: true });
await write('robots.txt', origin ? `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n');
console.log(`SIRAX · ${routes.length} localized pages in dist/`);
