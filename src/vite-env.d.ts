/// <reference types="vite/client" />
import type { ItemType, TrackId } from './game/constants';

declare global {
  interface Window {
    __gameDebug?: {
      getState: () => Record<string, unknown>;
      advance: (seconds: number) => void;
      finishRace: () => void;
      completeLap: () => void;
      setPlayerLateral: (offset: number) => boolean;
      setPlayerProgress: (progress: number, lateralOffset?: number) => boolean;
      resetPlayer: () => void;
      setTrack: (trackId: TrackId) => boolean;
      getStorage: (trackId?: TrackId) => unknown;
      getGhostStorage: (trackId?: TrackId) => unknown;
      setGhostEnabled: (enabled: boolean) => boolean;
      setCameraShakeEnabled: (enabled: boolean) => boolean;
      givePlayerItem: (item: ItemType | null) => boolean;
      setKartProgress: (index: number, progress: number, lateralOffset?: number, speed?: number) => boolean;
    };
  }
}
