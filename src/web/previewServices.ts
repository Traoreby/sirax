import { corridors, tariffCorridors } from '../config/corridors';
import { createPreviewServices } from '../core/services';

export const previewServices = createPreviewServices(corridors, tariffCorridors);
