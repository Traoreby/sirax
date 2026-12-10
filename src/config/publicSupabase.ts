type PublicSupabase = { siteOrigin: string; url: string; key: string; simulation?: boolean };
declare const __SIRAX_SUPABASE_OVERRIDE__: PublicSupabase | null;

// Supabase publishable keys identify the project. Server and service-role keys stay in Supabase.
const production: PublicSupabase = {
  siteOrigin: 'https://sirax-psi.vercel.app',
  url: 'https://ntonjvdvgrmqbzlcrlqy.supabase.co',
  key: 'sb_publishable_M-ABP5v8-9OsAnWyzJRAaA_aDwK5sFf'
};

export const publicSupabase = typeof __SIRAX_SUPABASE_OVERRIDE__ === 'undefined'
  ? production : __SIRAX_SUPABASE_OVERRIDE__ ?? production;
