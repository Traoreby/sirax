type PublicSupabase = { siteOrigin: string; url: string; key: string; simulation?: boolean };
declare const __SIRAX_SUPABASE_OVERRIDE__: PublicSupabase | null;
declare const __SIRAX_HOSTED_SIMULATION__: boolean;
export const hostedSimulation = typeof __SIRAX_HOSTED_SIMULATION__ !== 'undefined' && __SIRAX_HOSTED_SIMULATION__;

// Supabase publishable keys identify the project. Server and service-role keys stay in Supabase.
const production: PublicSupabase = {
  siteOrigin: 'https://sirax-psi.vercel.app',
  url: 'https://ntonjvdvgrmqbzlcrlqy.supabase.co',
  key: 'sb_publishable_M-ABP5v8-9OsAnWyzJRAaA_aDwK5sFf',
  simulation: hostedSimulation
};

export const publicSupabase = typeof __SIRAX_SUPABASE_OVERRIDE__ === 'undefined'
  ? production : __SIRAX_SUPABASE_OVERRIDE__ ?? production;
