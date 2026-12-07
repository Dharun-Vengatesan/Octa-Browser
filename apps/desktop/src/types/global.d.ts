import type { OctaBridgeAPI } from '../../electron/preload';

declare global {
  interface Window {
    octaAPI?: OctaBridgeAPI;
  }
}

export {};
