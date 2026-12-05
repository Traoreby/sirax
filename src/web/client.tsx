import { hydratePage } from './hydratePage';
import { createSupabaseServices } from './supabaseServices';

hydratePage(previewServices => createSupabaseServices(previewServices));
