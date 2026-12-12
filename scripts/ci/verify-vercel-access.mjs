import { appendFile } from 'node:fs/promises';

const site = 'sirax-psi.vercel.app';
const { VERCEL_TOKEN: token, VERCEL_ORG_ID: teamId, VERCEL_PROJECT_ID: projectId, GITHUB_OUTPUT: output } = process.env;
if (!token?.trim() || !/^team_[a-zA-Z0-9]+$/.test(teamId ?? '') || !/^prj_[a-zA-Z0-9]+$/.test(projectId ?? '') || !output) {
  throw new Error('Vercel configuration incomplete. Check VERCEL_TOKEN, VERCEL_ORG_ID and VERCEL_PROJECT_ID in GitHub production.');
}

async function readVercel(path, resource) {
  const response = await fetch('https://api.vercel.com' + path, {
    headers: { authorization: 'Bearer ' + token },
    redirect: 'error',
    signal: AbortSignal.timeout(15_000)
  });
  if (!response.ok) {
    throw new Error(`Vercel ${resource} HTTP ${response.status}. Check the token expiration, team scope and access to SIRAX.`);
  }
  return response.json();
}

const team = await readVercel('/teams/' + teamId, 'team');
if (team.id !== teamId || !/^[a-z0-9-]+$/.test(team.slug ?? '')) throw new Error('Unexpected Vercel team identity.');

const projectPath = '/v9/projects/' + projectId;
const scope = '?teamId=' + teamId;
const project = await readVercel(projectPath + scope, 'project');
if (project.id !== projectId || project.accountId !== teamId || project.name !== 'sirax') {
  throw new Error('Unexpected Vercel project or owning team.');
}
const domain = await readVercel(projectPath + '/domains/' + site + scope, 'production domain');
if (domain.name !== site || domain.projectId !== projectId || !domain.verified || domain.gitBranch || domain.redirect) {
  throw new Error('Unexpected Vercel production domain.');
}

await appendFile(output, 'scope=' + team.slug + '\n');
console.log('Vercel team, SIRAX project and production domain verified.');
