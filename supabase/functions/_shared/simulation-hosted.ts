import { environment } from './requests.ts';

export const simulationProject = 'https://ntonjvdvgrmqbzlcrlqy.supabase.co';
export const simulationSite = 'https://sirax-psi.vercel.app';

export function verifySimulationProject() {
  if (environment('SUPABASE_URL') !== simulationProject || Deno.env.get('SIRAX_SIMULATION_ACCELERATED') === '1') {
    throw new Error('Unexpected hosted simulation project or clock mode.');
  }
}

export function simulationPublicKey() {
  const raw = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');
  const key = raw ? JSON.parse(raw)?.default : undefined;
  return typeof key === 'string' && key.startsWith('sb_publishable_') ? key : environment('SUPABASE_ANON_KEY');
}
