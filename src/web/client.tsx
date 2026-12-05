import { previewServices } from './previewServices';
import { createSupabaseServices } from './supabaseServices';

const page = document.getElementById('root')?.dataset.page;
const services = createSupabaseServices(previewServices, page === 'wallet');
void import('./hydratePage').then(({ hydratePage }) => hydratePage(services));
