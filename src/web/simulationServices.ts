import type { PublicServices } from '../core/services';

export type SimulationTransport = (path: string, init?: RequestInit) => Promise<Response>;

export interface SimulationServices {
  request: SimulationTransport;
  scope(): Promise<string | undefined>;
}

export interface WebServices extends PublicServices {
  readonly simulation?: SimulationServices;
}
