import * as THREE from 'three';
import { Track } from '../Track';

export interface AnimatedUpdater {
  update: (delta: number) => void;
}

export interface ThemeContext {
  readonly track: Track;
  getTerrainHeight: (x: number, z: number) => number;
  isClearOfTrack: (position: THREE.Vector3, minClearance?: number) => boolean;
  registerAnimated: (updater: (delta: number) => void) => void;
}

export type ThemeSceneryBuilder = (ctx: ThemeContext) => THREE.Group;
