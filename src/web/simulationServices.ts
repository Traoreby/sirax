import type { PublicServices } from '../core/services';
import { hostedSimulation } from '../config/publicSupabase';

export const simulationPollMs = hostedSimulation ? 60_000 : 2500;
export function canPollSimulation() {
  return !hostedSimulation || document.visibilityState === 'visible';
}

export type SimulationTransport = (path: string, init?: RequestInit) => Promise<Response>;

export interface SimulationServices {
  request: SimulationTransport;
  scope(): Promise<string | undefined>;
}

export interface WebServices extends PublicServices {
  readonly simulation?: SimulationServices;
}
