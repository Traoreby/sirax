import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/ci/verify-vercel-access.mjs', import.meta.url));
const fixtureToken = 'fixture-token-not-for-logs';

async function check(mockResponse = {}) {
  const output = join(tmpdir(), 'sirax-vercel-access-' + randomUUID());
  const fixture = JSON.stringify(mockResponse);
  const mock = `
    import assert from 'node:assert/strict';
    const failure = ${fixture};
    globalThis.fetch = async (url, options) => {
      assert.equal(options.headers.authorization, 'Bearer ${fixtureToken}');
      assert.ok(!options.method || options.method === 'GET');
      assert.equal(options.redirect, 'error');
      const base = 'https://api.vercel.com';
      const team = 'team_fixture';
      const project = 'prj_fixture';
      const path = base + '/v9/projects/' + project;
      const query = '?teamId=' + team;
      const expected = {
        [base + '/teams/' + team]: ['team', {id:team,slug:'sirax-fixture'}],
        [path + query]: ['project', {id:project,accountId:team,name:'sirax'}],
        [path + '/domains/sirax-psi.vercel.app' + query]: ['production domain',
          {name:'sirax-psi.vercel.app',projectId:failure.wrongDomainProject?'prj_other':project,verified:true}]
      };
      assert.ok(expected[url], 'Unexpected Vercel URL');
      const [resource, data] = expected[url];
      if (resource === failure.resource) return Response.json({message:'${fixtureToken}'},{status:failure.status});
      return Response.json(data);
    };
  `;
  try {
    const module = 'data:text/javascript;base64,' + Buffer.from(mock).toString('base64');
    const result = spawnSync(process.execPath, ['--import', module, script], {
      env: { VERCEL_TOKEN: fixtureToken, VERCEL_ORG_ID: 'team_fixture', VERCEL_PROJECT_ID: 'prj_fixture', GITHUB_OUTPUT: output },
      encoding: 'utf8',
      timeout: 5000
    });
    assert.ifError(result.error);
    assert.ok(!(result.stderr + result.stdout).includes(fixtureToken));
    const artifact = await readFile(output, 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    return { result, artifact };
  } finally {
    await rm(output, {force:true});
  }
}

test('Vercel preflight exports the verified team scope after read-only checks', async () => {
  const {result, artifact} = await check();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(artifact, 'scope=sirax-fixture\n');
});

test('Vercel preflight distinguishes team and project HTTP 403 without exposing the token', async () => {
  for (const resource of ['team','project']) {
    const {result, artifact} = await check({resource,status:403});
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes('Vercel ' + resource + ' HTTP 403'));
    assert.equal(artifact, null);
  }
});

test('Vercel preflight blocks a production domain pointing to another project', async () => {
  const {result, artifact} = await check({wrongDomainProject:true});
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unexpected Vercel production domain/);
  assert.equal(artifact, null);
});
