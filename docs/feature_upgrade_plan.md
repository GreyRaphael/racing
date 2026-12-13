# 3-Batch Feature Upgrade Plan — Sunny Kart Racing

Engineering blueprint for upgrading `/home/gewei/racing` in three independently implementable, testable, and committable batches.

---

## Global Invariants & Existing Test Contracts

Every batch **must** pass `npm run build` (`tsc -b && vite build`), all existing **16 Vitest unit tests** (`npm run test:unit`), and all existing **20 Playwright E2E tests** (`npm run test:e2e`).

| Existing Contract | Source | Hard Constraint for Upgrade |
|---|---|---|
| Meadow grass does not reduce top speed | `tests/driving-constraints.spec.ts` ("草地不额外降低速度") | `TRACK_CONFIGS.meadow.surface` MUST keep `offRoadDrag: 0`, `accelMultiplier: 1.0`, `rollingDrag: 2.1`, `lateralGrip: 9.0` (1s throttle at `lateralOffset = 5.75` stays `> 11 m/s`, ~18 m/s). |
| Countdown locks player speed to `0` | `tests/time-trial.spec.ts` ("计时赛倒计时、结算与持久化") | During `race.phase === 'countdown'`, `player.speed === 0` even while holding `W`. Start Boost triggers strictly on `countdown -> racing` transition. |
| Scenery clearance `>= 8.0m` on all 9 tracks | `tests/unit/track.test.ts`, `tests/track-selection.spec.ts` | Turn Warning Chevrons (`~6.95m`) and Boost Pads (`±2m`) MUST live in `Track.group`, **never** inside `Environment`'s `sceneryGroup`. |
| `InputState` literal compatibility | `tests/unit/player-polish.test.ts` | Any new `InputState` field (e.g., `useItemPressed?: boolean`) MUST be optional so existing test literals compile under `tsc -b`. |
| Default collision behavior unchanged | `tests/unit/collision-system.test.ts` | When `shieldTimer === 0`, `CollisionSystem.resolve()` behavior is bit-for-bit preserved. |
| No accidental pickups during startup tests | `tests/driving-constraints.spec.ts`, `tests/time-trial.spec.ts` | Keep `progress < 0.08` and `progress > 0.94` free of Boost Pads and Item Orbs. |
| GPU resource cleanup | `src/game/track/meshBatcher.ts` | `disposeObject3DResources` only traverses `THREE.Mesh`. `THREE.Points` (WeatherSystem) and `THREE.InstancedMesh` pools (SkidMarkSystem, ItemSystem) MUST implement explicit `dispose()` wired into `Game.dispose()` and `Game.setTrack()`. |

---

## Batch 1: Track Mechanics & Surface Feel

**Goal**: Add deterministic Boost Pads, curvature-detected Turn Warning Chevrons, and per-track Surface Physics across all 9 tracks.

### 1.1 Data Structures & Constants (`src/game/constants.ts`)

```ts
export type BoostSource = 'none' | 'drift' | 'pad' | 'start' | 'nitro';

export type SurfaceType = 'grass' | 'sand' | 'ice' | 'stone' | 'ash' | 'crystal';

export interface SurfacePhysics {
  type: SurfaceType;
  label: string;              // Localized display name (e.g. '标准草地', '极地冰面')
  lateralGrip: number;        // Normal lateral damping (baseline: 9.0)
  driftGrip: number;          // Drifting lateral damping (baseline: 2.4)
  driftSteerResponse: number; // Multiplier on drift lateral target (baseline: 1.0)
  accelMultiplier: number;    // Throttle acceleration scale (baseline: 1.0)
  rollingDrag: number;        // Coasting resistance (baseline: 2.1)
  offRoadDrag: number;        // Additional speed drag when isOffRoad (meadow = 0!)
  offRoadGripFactor: number;  // Lateral grip multiplier when isOffRoad (baseline: 1.0)
}

export const BOOST_PAD_CONFIG = {
  duration: 1.0,
  strength: 9.0,
  speedBonus: 6.0,
  cooldown: 0.65,
  length: 5.5,
  width: 2.8,
  minSpacingProgress: 0.15,
  startExclusionMin: 0.08,
  startExclusionMax: 0.94,
} as const;
```

Attach `surface: SurfacePhysics` to `TrackConfig` for all 9 tracks:

| TrackId | `type` | `lateralGrip` | `driftGrip` | `driftSteerResponse` | `accelMultiplier` | `rollingDrag` | `offRoadDrag` | `offRoadGripFactor` |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| `meadow` | `grass` | `9.0` | `2.4` | `1.00` | `1.00` | `2.10` | **`0.0`** | `1.00` |
| `sakura` | `grass` | `9.2` | `2.5` | `1.00` | `1.00` | `2.00` | `0.4` | `0.92` |
| `autumn` | `grass` | `8.8` | `2.3` | `1.04` | `1.00` | `2.10` | `0.8` | `0.88` |
| `desert` | `sand` | `7.4` | `2.0` | `1.12` | `0.96` | `2.35` | `2.2` | `0.72` |
| `atoll` | `sand` | `7.8` | `2.1` | `1.08` | `0.98` | `2.25` | `1.8` | `0.78` |
| `snow` | `ice` | `4.6` | `1.35` | `1.28` | `0.93` | `1.55` | `1.2` | `0.65` |
| `lava` | `ash` | `10.8` | `2.8` | `0.95` | `1.04` | `2.00` | `1.5` | `0.85` |
| `citadel` | `stone` | `10.5` | `2.75` | `0.96` | `1.03` | `2.00` | `1.2` | `0.90` |
| `crystal` | `crystal` | `11.2` | `2.9` | `0.94` | `1.05` | `1.90` | `1.4` | `0.85` |

### 1.2 Track Features Module (`src/game/track/TrackFeatures.ts` — NEW)

Pure, deterministic builders consumed by `Track`:

```ts
export interface BoostPadData {
  id: number;
  progress: number;
  lateralOffset: number;
  length: number;
  width: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  lateral: THREE.Vector3;
  yaw: number;   // atan2(tangent.x, tangent.z) so local +Z aligns with track forward
  pitch: number; // -atan2(tangent.y, hypot(tangent.x, tangent.z))
}

export interface TurnChevronData {
  progress: number;
  outsideSign: -1 | 1; // lateral side of road outside the turn
  turnDir: -1 | 1;     // -1 = left turn, +1 = right turn
  curvature: number;
  position: THREE.Vector3;
  yaw: number;
}
```

- **Curvature helper** `computeSignedCurvatures(samples: TrackSample[]): number[]`:
  - Uses symmetric window `k = 4` samples (`prev = samples[(i - 4 + n) % n]`, `next = samples[(i + 4) % n]`).
  - Computes 2D horizontal tangent delta `dT = next.tangent - prev.tangent` (XZ only) and arc length `ds` across the `8` segments.
  - Signed curvature `kappa = dT.dot(samples[i].lateral) / Math.max(0.5, ds)`.
    - Sign invariant: `kappa > 0` means road turns toward `+lateral` (right turn) -> outside of corner is `-lateral` (`outsideSign = -1`, `turnDir = +1`). `kappa < 0` means left turn -> outside is `+lateral` (`outsideSign = +1`, `turnDir = -1`).
- **Boost Pad placement** `computeBoostPads(samples: TrackSample[], trackLength: number): BoostPadData[]`:
  - Restrict candidates to `progress ∈ [0.08, 0.94]`.
  - Score samples that are either on straights (`|kappa| < 0.015`) or corner exits (`|kappa[i-6]| >= 0.025 && |kappa[i]| < 0.018`).
  - Greedily pick up to **5** pads (minimum **4** guaranteed via relaxed fallback threshold) enforcing circular progress spacing `>= 0.15`.
  - Lateral offset cycles deterministically `[0, -1.4, 1.4, 0, -1.4]` (well inside `±ROAD_HALF_WIDTH`).
  - **3D Rendering** `buildBoostPadsVisual(pads, parentGroup)`:
    - 1 `InstancedMesh` for glowing base plates (`BoxGeometry(width, 0.04, length)`, `y = pos.y + 0.105`, dark metallic frame with cyan emissive tint).
    - 1 `InstancedMesh` for glowing 3D chevron strips (`3` chevrons × `2` angled bars per pad, `MeshStandardMaterial({ color: 0x5ff4ff, emissive: 0x00d8ff, emissiveIntensity: 1.25 })`).
    - Returns `{ update(delta: number): void }` to subtly pulse `emissiveIntensity` (`0.95 + 0.35 * sin(t * 6)`).
- **Turn Warning Chevrons** `computeTurnChevrons(samples: TrackSample[], fenceLimit: number): TurnChevronData[]`:
  - Detect sharp corner arcs where `|kappa| >= 0.028` (contiguous runs of `>= 4` samples).
  - Along each arc, sample chevron positions spaced every `5.5m` (typically 3–6 boards per corner) placed at `sample.position + sample.lateral * outsideSign * (fenceLimit + 0.55)` (`~6.95m` from centerline, directly behind outer guard rail).
  - Orient board facing oncoming traffic (reverse tangent rotated `16°` toward road centerline).
  - **3D Rendering** `buildTurnChevronsVisual(chevrons, parentGroup)`:
    - Strictly **3 `InstancedMesh`es** added to `Track.group`: metallic posts, dark backing boards (`0x1b232a`), and reflective amber/yellow angled chevron bars (`color: 0xffd23f, emissive: 0xffaa00, emissiveIntensity: 0.55`, 2 bars per sign forming arrow pointing in `turnDir`).

### 1.3 Track & Kart Modifications

- **`src/game/track/Track.ts`**:
  - Expose `readonly boostPads: BoostPadData[]` and `readonly turnChevrons: TurnChevronData[]`.
  - Call `computeBoostPads`, `buildBoostPadsVisual`, `computeTurnChevrons`, `buildTurnChevronsVisual` inside constructor after `buildRoad()`.
  - Add `update(delta: number): void` (drives boost pad glow pulse).
  - Add `findBoostPadHit(progress: number, lateralOffset: number): BoostPadData | null`:
    - Checks circular progress distance `<= (pad.length * 0.5 + 0.9) / this.length` and `Math.abs(lateralOffset - pad.lateralOffset) <= pad.width * 0.5 + 0.65`.
- **`src/game/kart/Kart.ts`**:
  - Promote shared boost state to base `Kart`:
    - `boostTimer = 0`, `boostStrength = 0`, `boostSource: BoostSource = 'none'`, `boostPadCooldown = 0`.
    - `applyBoost(duration: number, strength: number, speedBonus = 0, source: BoostSource = 'drift'): void` — takes max of remaining timer/strength so a weaker pad never overwrites a stronger Nitro, applies `speedBonus`, sets `boostSource`.
    - `updateBoostTimers(delta: number): void` — ticks down `boostTimer` (clears `boostStrength` & `boostSource` at 0) and `boostPadCooldown`.
  - Update `integrate()` to read `this.track.config.surface`:
    - `const baseGrip = this.isDrifting ? surface.driftGrip : surface.lateralGrip;`
    - `const grip = this.isOffRoad ? baseGrip * surface.offRoadGripFactor : baseGrip;`
  - Reset boost fields in `resetRaceState()`; expose `boostTimer`, `boostStrength`, `boostSource` in `KartDebugState`.
- **`src/game/kart/PlayerKart.ts`**:
  - Remove shadowed `boostTimer`/`boostStrength` declarations (inherited from `Kart`).
  - Use `this.applyBoost(...)` for drift mini-turbo release (`source = 'drift'`).
  - Apply `surface.accelMultiplier`, `surface.driftSteerResponse`, `surface.rollingDrag`, and `this.isOffRoad ? surface.offRoadDrag : 0` in `update()`.
- **`src/game/kart/AiKart.ts`**:
  - Call `this.updateBoostTimers(delta)`.
  - Expand `maxSpeed = this.profile.speed + 2 + this.boostStrength`; accelerate faster while `this.boostTimer > 0`.
- **`src/game/Game.ts` & `src/vite-env.d.ts`**:
  - Call `this.track.update(delta)` in `step()`.
  - After kart updates while `canDrive`: check `this.track.findBoostPadHit(kart.progress, kart.lateralOffset)` for every non-destroyed kart; if hit & `kart.boostPadCooldown <= 0`:
    - `kart.applyBoost(BOOST_PAD_CONFIG.duration, BOOST_PAD_CONFIG.strength, BOOST_PAD_CONFIG.speedBonus, 'pad')`
    - `kart.boostPadCooldown = BOOST_PAD_CONFIG.cooldown`
    - `this.particles.burst(kart.position)`
    - If `kart === this.player`: `this.audio.boost()`.
  - Extend `window.__gameDebug.getState()` with:
    - `surface: this.track.config.surface`
    - `boostPads: this.track.boostPads.map(({ id, progress, lateralOffset, position }) => ({ id, progress, lateralOffset, position: { x: position.x, y: position.y, z: position.z } }))`
    - `turnChevrons: { count: this.track.turnChevrons.length }`

### 1.4 File Ownership & Parallelism (Batch 1)

| Worker Slice | Owned Files | Dependencies |
|---|---|---|
| **W1 — Constants & Track Features** | `src/game/constants.ts`, `src/game/track/TrackFeatures.ts` (new), `src/game/track/Track.ts` | None |
| **W2 — Kart Surface & Shared Boost** | `src/game/kart/Kart.ts`, `src/game/kart/PlayerKart.ts`, `src/game/kart/AiKart.ts` | Uses interfaces in §1.1–1.2 |
| **W3 — Game Wiring & Tests** | `src/game/Game.ts`, `src/vite-env.d.ts`, `tests/unit/track-mechanics.test.ts` (new), `tests/track-mechanics.spec.ts` (new) | After W1 + W2 |

### 1.5 Verification Tests (Batch 1)

- **New Unit Tests (`tests/unit/track-mechanics.test.ts`)**:
  1. All 9 tracks generate `>= 4` deterministic boost pads outside `[0.94, 0.08]` start/finish zone and `>= 6` turn warning chevrons placed outside `fenceLimit`.
  2. `Track.findBoostPadHit()` triggers on pad coordinates and returns `null` when laterally outside pad width.
  3. Surface physics differentiation: on `snow`, lateral drift decay is significantly slower than on `crystal`/`lava`, while `meadow` off-road drag is `0`.
  4. `AiKart` and `PlayerKart` both gain speed above normal top speed when `applyBoost(..., 'pad')` is triggered.
- **New E2E Tests (`tests/track-mechanics.spec.ts`)**:
  1. Driving player over `boostPads[0]` (placed just before pad via `setPlayerProgress`) increases speed above normal cruise, sets `boostSource === 'pad'`, and decays cleanly.
  2. Switching between `meadow`, `snow`, and `crystal` exposes distinct `surface` physics configs, non-zero `turnChevrons.count`, and preserves `sceneryClearance >= 8.0m`.

---

## Batch 2: Speed Feel & Game Juice

**Goal**: Add Start Boost, Camera Shake, Exhaust Nitro Flames, Pooled Drift Skid Marks, and Theme-specific Ambient Weather Particles.

### 2.1 Start Boost (`src/game/systems/RaceSystem.ts`, `src/game/ui/Hud.ts`)

```ts
export type StartBoostState = 'waiting' | 'early' | 'armed' | 'triggered' | 'missed';

export const START_BOOST_CONFIG = {
  windowSeconds: 0.85,      // Final 0.85s of countdown (during "1")
  earlyLockSeconds: 1.05,   // Holding throttle before this locks out easy spam
  duration: 1.15,
  strength: 9.5,
  speedBonus: 11.0,
  feedbackSeconds: 1.4,
} as const;
```

- State transitions inside `RaceSystem`:
  - `begin()`: resets `startBoostState = 'waiting'`, `startBoostFeedbackTimer = 0`.
  - New method `updateStartBoostInput(throttle: boolean): void` called during `phase === 'countdown'` (before `race.update(delta)`):
    - If `countdownTimer > START_BOOST_CONFIG.earlyLockSeconds`: if `throttle`, set `startBoostState = 'early'`.
    - Else if `countdownTimer <= START_BOOST_CONFIG.windowSeconds`:
      - If `throttle && startBoostState === 'waiting'`, set `startBoostState = 'armed'`.
      - If `!throttle && startBoostState === 'early'`, recover to `'waiting'` (rewards releasing and re-timing!).
      - If `!throttle && startBoostState === 'armed'`, revert to `'waiting'`.
  - When `race.update(delta)` crosses `countdownTimer <= 0` into `'racing'`:
    - If `startBoostState === 'armed'`:
      - Calls `this.player.applyBoost(START_BOOST_CONFIG.duration, START_BOOST_CONFIG.strength, START_BOOST_CONFIG.speedBonus, 'start')`.
      - Sets `startBoostState = 'triggered'`, `startBoostFeedbackTimer = START_BOOST_CONFIG.feedbackSeconds`.
      - Sets one-frame flag `startBoostJustTriggered = true` (consumed by `Game.step()` to trigger audio, particles, and camera shake).
    - Else sets `startBoostState = 'missed'`.
  - While `phase === 'racing'`: decrements `startBoostFeedbackTimer = Math.max(0, startBoostFeedbackTimer - delta)`.
- **HUD Feedback (`index.html`, `src/styles.css`, `src/game/ui/Hud.ts`)**:
  - Add `<div id="start-boost-banner" data-testid="start-boost-banner" class="boost-banner hidden">START BOOST!</div>` inside `#race-hud`.
  - Visible while `race.startBoostFeedbackTimer > 0`; also add subtle `.armed` glow class to `#countdown` when `startBoostState === 'armed'`.
- **Audio (`src/game/systems/AudioSystem.ts`)**:
  - Add `startBoost(): void` (bright rising dual-tone synth chirp, cooldown `0.4s`).

### 2.2 Camera Shake (`src/game/systems/CameraSystem.ts`)

```ts
export interface CameraShakeDebugState {
  enabled: boolean;
  intensity: number;
  offset: { x: number; y: number; z: number };
}
```

- Maintain `private readonly basePosition = new THREE.Vector3()` separate from `this.camera.position` so damping operates on `basePosition` and shake never drifts the camera permanently.
- Fields: `shakeEnabled = true`, `private shakeIntensity = 0`, `private shakeDecay = 1.6`, `private shakePhase = 0`, `private readonly shakeOffset = new THREE.Vector3()`.
- Methods:
  - `setShakeEnabled(enabled: boolean): void` (zeroes active shake immediately when disabled).
  - `addShake(intensity: number, duration = 0.25): void` — clamps `shakeIntensity = Math.min(0.55, Math.max(this.shakeIntensity, intensity))`, sets `shakeDecay = intensity / Math.max(0.05, duration)`.
  - `resetShake(): void` — zeroes intensity and offset (invoked in `snapTo()`).
  - `getShakeDebugState(): CameraShakeDebugState`.
- Inside `update(delta, kart)`:
  - Damp `basePosition` toward `desiredPosition`.
  - If `shakeEnabled && shakeIntensity > 0.001`:
    - `shakePhase += delta * 58;`
    - Deterministic multi-frequency micro-offset (`sin(p)`, `cos(p * 1.37)`, `sin(p * 0.73)`) scaled by `shakeIntensity` (so no flaky `Math.random()` in tests).
    - Decay `shakeIntensity = Math.max(0, shakeIntensity - shakeDecay * delta)`.
  - `this.camera.position.copy(this.basePosition).add(this.shakeOffset)`.
  - Also add boost FOV punch: `const boostFov = kart.boostTimer > 0 ? (kart.boostSource === 'nitro' ? 9 : 4.5) : 0;`.
- Triggers in `Game.step()`:
  - Player fence hit: `addShake(0.26, 0.22)`.
  - Vehicle collision involving player: `addShake(0.35, 0.26)`.
  - Boost onset (`boostTimer > 0 && lastBoostTimer === 0` or `startBoostJustTriggered`): `addShake(boostSource === 'start' || boostSource === 'nitro' ? 0.30 : 0.16, 0.22)`.

### 2.3 Exhaust Nitro Flames (`src/game/kart/kartVisual.ts`, `src/game/kart/Kart.ts`, `src/game/kart/GhostKart.ts`)

- Extend `KartVisualPalette` with optional `includeExhaust?: boolean` (default `true`; pass `false` in `GhostKart.ts`).
- Extend `KartVisualParts` with:
  ```ts
  export interface ExhaustFlameRig {
    outerMeshes: THREE.Mesh[];
    innerMeshes: THREE.Mesh[];
    outerMaterial: THREE.MeshBasicMaterial;
    innerMaterial: THREE.MeshBasicMaterial;
  }
  ```
- Geometry at kart rear (`z = +1.12`, `x = ±0.34`, `y = 0.38`):
  - Two dark tailpipe cylinders (`CylinderGeometry(0.09, 0.11, 0.28, 6)` rotated along Z).
  - Two outer flame cones (`ConeGeometry(0.14, 0.85, 6)`, shifted so base sits at pipe nozzle and tip points `+Z`) + two inner bright core cones (`ConeGeometry(0.075, 0.52, 6)`), using `MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })`.
- In `Kart.updateVisual(delta)`:
  - Increment `this.flamePhase += delta * 46`.
  - Active when `this.boostTimer > 0 && !this.destroyed`.
  - Color by `this.boostSource`:
    - `'drift'` / `'start'`: outer `0xff7b1c`, inner `0xfff1a8`
    - `'pad'`: outer `0x20e0ff`, inner `0xd8ffff`
    - `'nitro'`: outer `0x1c7cff`, inner `0xaee8ff`
  - Flicker length `0.78 + Math.sin(this.flamePhase) * 0.28` scaled up `1.3x` for `'nitro'`/`'start'`.
  - Expose `exhaustFlameActive: boolean` on `KartDebugState`.

### 2.4 Pooled Drift Skid Marks (`src/game/systems/SkidMarkSystem.ts` — NEW)

Zero per-frame heap allocations via a single ring-buffered `THREE.InstancedMesh`:

```ts
export interface SkidMarkDebugState {
  activeCount: number;
  totalEmitted: number;
  capacity: number;
}

export class SkidMarkSystem {
  readonly mesh: THREE.InstancedMesh;
  constructor(capacity = 360);
  setTrackTheme(trackId: TrackId): void;
  update(karts: Kart[], playerBraking: boolean): void;
  clear(): void;
  getDebugState(): SkidMarkDebugState;
  dispose(): void;
}
```

- Single `PlaneGeometry(0.24, 1)` rotated `-Math.PI / 2` on X, `MeshBasicMaterial({ color: 0x1b1d20, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })`.
- Theme tinting: `snow -> 0x7aaac8`, `desert`/`atoll -> 0x6b4b26`, others `-> 0x1a1c20`.
- Per-kart scratch state in `Map<Kart, { prevL: THREE.Vector3; prevR: THREE.Vector3; hasPrev: boolean }>`.
- Pre-allocated scratch `Object3D`, `Vector3`s (`currL`, `currR`, `mid`, `seg`) — zero `new THREE.Vector3()` inside `update()`.
- Rear wheel world position computed directly from `kart.position`, `kart.yaw`, `kart.getRight()`, `kart.getForward()` (offsets `±0.82` right, `-0.78` forward, `y = kart.position.y - 0.125`, i.e., `~0.105` above road datum).
- Emits when `(kart.isDrifting && Math.abs(kart.speed) > 4) || (isPlayerHardBraking)` and `!kart.destroyed` and segment length `>= 0.45m` (caps segment length at `3.0m` to prevent teleport streaks after `reset()`).
- Ring-buffer writes matrix at `writeIndex = (writeIndex + 1) % capacity`, increments `totalEmitted`, clamps `activeCount = Math.min(capacity, activeCount + 1)`.
- `clear()` zeroes all instance scales and resets `prev` states (called on `setTrack`, `startRace`, `returnToMenu`).

### 2.5 Theme-Specific Ambient Weather Particles (`src/game/systems/WeatherSystem.ts` — NEW)

```ts
export type WeatherType = 'breeze' | 'sand' | 'snow' | 'spray' | 'leaves' | 'embers' | 'petals' | 'steam' | 'motes';

export interface WeatherProfile {
  type: WeatherType;
  color: number;
  size: number;
  opacity: number;
  fallSpeed: number; // negative = falls down, positive = rises up (lava embers, citadel steam, crystal motes)
  windX: number;
  windZ: number;
  swayAmp: number;
  swayFreq: number;
}
```

- Map all 9 `TrackId`s in `WEATHER_PROFILES: Record<TrackId, WeatherProfile>`:
  - `meadow`: `breeze` (`0xf6ffe8`, `fallSpeed: -0.35`, `windX: 2.2`)
  - `desert`: `sand` (`0xf0be74`, `fallSpeed: -0.40`, `windX: 5.2`)
  - `snow`: `snow` (`0xffffff`, `fallSpeed: -2.40`, `windX: 1.1`, `swayAmp: 0.9`)
  - `atoll`: `spray` (`0xdff8ff`, `fallSpeed: -0.45`, `windX: 2.4`)
  - `autumn`: `leaves` (`0xe86424`, `fallSpeed: -1.60`, `windX: 1.8`, `swayAmp: 1.5`)
  - `lava`: `embers` (`0xff5a1f`, `fallSpeed: +1.85`, `windX: 0.9`, `swayAmp: 1.1`)
  - `sakura`: `petals` (`0xffb7d5`, `fallSpeed: -1.20`, `windX: 1.6`, `swayAmp: 1.4`)
  - `citadel`: `steam` (`0xd8c2b0`, `fallSpeed: +1.10`, `windX: 1.2`, `swayAmp: 0.7`)
  - `crystal`: `motes` (`0x72e6ff`, `fallSpeed: +0.35`, `windX: 0.4`, `swayAmp: 1.0`)
- Implementation:
  - Single `THREE.Points` with `count = 220` particles stored in a single `Float32Array(220 * 3)` + fixed per-particle phase array `Float32Array(220)` (seeded deterministically with LCG so visual tests are reproducible).
  - Volume box `54m × 22m × 54m` wrapped continuously around `anchor: THREE.Vector3` (`player.position`) in `update(delta, anchor)` — zero allocations per frame.
  - `setTrack(trackId)` updates `PointsMaterial` color/size/opacity and swaps active profile without recreating GPU buffers.
  - Explicit `dispose()` disposes geometry & material.

### 2.6 File Ownership & Parallelism (Batch 2)

| Worker Slice | Owned Files | Dependencies |
|---|---|---|
| **W1 — Camera, SkidMarks & Weather** | `src/game/systems/CameraSystem.ts`, `src/game/systems/SkidMarkSystem.ts` (new), `src/game/systems/WeatherSystem.ts` (new) | None |
| **W2 — Exhaust Flames, Start Boost & Audio** | `src/game/kart/kartVisual.ts`, `src/game/kart/Kart.ts`, `src/game/kart/GhostKart.ts`, `src/game/systems/RaceSystem.ts`, `src/game/systems/AudioSystem.ts` | None |
| **W3 — HUD, Game Wiring & Tests** | `index.html`, `src/styles.css`, `src/game/ui/Hud.ts`, `src/game/Game.ts`, `src/vite-env.d.ts`, `tests/unit/speed-feel.test.ts` (new), `tests/speed-feel.spec.ts` (new) | After W1 + W2 |

### 2.7 `window.__gameDebug` Additions (Batch 2)

- `getState()` adds:
  - `startBoost`: `{ state: StartBoostState, feedbackTimer: number }`
  - `cameraShake`: `CameraShakeDebugState`
  - `skidMarks`: `SkidMarkDebugState`
  - `weather`: `{ type: WeatherType, particleCount: number, enabled: boolean }`
  - `player.exhaustFlameActive` & `karts[].exhaustFlameActive`
- Methods: `setCameraShakeEnabled(enabled: boolean): boolean`.

### 2.8 Verification Tests (Batch 2)

- **New Unit Tests (`tests/unit/speed-feel.test.ts`)**:
  1. Start Boost triggers when throttle is engaged during `countdownTimer <= 0.85` and does NOT trigger when throttle was held from `countdownTimer === 3.0`.
  2. `CameraSystem.addShake()` produces non-zero `offset` on next `update()`, decays back to `0`, and stays `0` when `setShakeEnabled(false)`.
  3. `Kart` exhaust flames toggle visibility on/off with `boostTimer` and switch color by `boostSource`.
  4. `SkidMarkSystem` emits marks while drifting/braking, wraps ring buffer cleanly past `capacity`, and resets to `0` on `clear()`.
  5. `WeatherSystem` updates all 9 track profiles without NaN/throws and wraps particles within bounds around moving anchor.
- **New E2E Tests (`tests/speed-feel.spec.ts`)**:
  1. Timed throttle during final countdown window (`advance(2.3)` -> hold `w` -> `advance(0.8)`) triggers Start Boost (`startBoost.state === 'triggered'`, `#start-boost-banner` visible, `player.exhaustFlameActive === true`).
  2. Drifting emits skid marks (`skidMarks.activeCount > 0`), fence collision triggers camera shake (`cameraShake.intensity > 0`), and switching to `snow` / `lava` updates `weather.type`.

---

## Batch 3: Minimalist Asphalt-8-Inspired 2-Item System

**Goal**: Implement a crisp, arcade-simple 2-item system (**Nitro** & **Shield**) with deterministic floating pickup orbs, single item slot (`E` / `Shift`), HUD slot display, shield collision protection/ramming, and simple AI usage.

### 3.1 Constants & Interfaces (`src/game/constants.ts`)

```ts
export type ItemType = 'nitro' | 'shield';

export const ITEM_CONFIG = {
  orbCount: 6,
  pickupRadius: 1.85,
  respawnSeconds: 6.0,
  nitro: {
    label: '氮气瓶',
    shortLabel: 'NITRO',
    duration: 1.8,
    boostStrength: 13.0,
    speedBonus: 9.0,
    color: 0x249bff,
  },
  shield: {
    label: '能量护盾',
    shortLabel: 'SHIELD',
    duration: 5.0,
    ramClosingSpeed: 1.2,
    color: 0x3ef0c8,
  },
} as const;
```

### 3.2 Item System (`src/game/systems/ItemSystem.ts` — NEW)

```ts
export interface ItemOrbState {
  id: number;
  itemType: ItemType;
  progress: number;
  lateralOffset: number;
  position: THREE.Vector3;
  active: boolean;
  respawnTimer: number;
}

export interface ItemUseEvent {
  kart: Kart;
  item: ItemType;
}

export class ItemSystem {
  readonly group = new THREE.Group();
  readonly orbs: ItemOrbState[] = [];
  constructor(track: Track);
  setTrack(track: Track): void;
  reset(): void;
  update(delta: number, karts: Kart[], canDrive: boolean): { pickups: Array<{ kart: Kart; item: ItemType }> };
  activateForKart(kart: Kart): ItemType | null;
  updateAiUsage(delta: number, aiKarts: AiKart[], allKarts: Kart[], canDrive: boolean): ItemUseEvent[];
  getDebugState(): { orbs: Array<{ id: number; itemType: ItemType; progress: number; lateralOffset: number; active: boolean; respawnTimer: number }> };
  dispose(): void;
}
```

- **Deterministic Orb Placement**:
  - 6 base progress anchors `[0.12, 0.27, 0.43, 0.58, 0.74, 0.89]`.
  - If an anchor lies within `0.03` circular progress of any `track.boostPads[k]`, shift it by `+0.035` (clamped inside `[0.09, 0.93]`) so orbs never visually clip boost pads.
  - Lateral offsets cycle `[0, -1.6, 1.6, 0, -1.6, 1.6]`.
  - Item types strictly alternate: even index -> `'nitro'`, odd index -> `'shield'`.
- **3D Visuals**:
  - Each orb is a compact `THREE.Group` with shared geometries & 2 materials (Nitro electric blue `0x249bff`, Shield emerald cyan `0x3ef0c8`):
    - Core `IcosahedronGeometry(0.52, 0)` (emissive glow) + rotating ring `TorusGeometry(0.76, 0.055, 6, 12)`.
  - Bobbing height `sample.position.y + 1.05 + Math.sin(elapsed * 3.2 + id) * 0.18`; continuous Y rotation.
  - When picked up: `orb.active = false`, `orb.respawnTimer = 6.0`, mesh hidden; respawns cleanly after `6.0s`.
- **Pickup & Single-Slot Rule**:
  - In `update()`: for each active orb and each non-destroyed kart with `kart.heldItem === null`, if XZ distance `<= ITEM_CONFIG.pickupRadius`:
    - Assign `kart.heldItem = orb.itemType`, deactivate orb for `6.0s`, record pickup event (so `Game.ts` plays pickup sound + burst particles for player).
  - If `kart.heldItem !== null`, kart passes through without consuming the orb.
- **Activation (`activateForKart(kart)`)**:
  - Returns `null` if `!kart.heldItem || kart.destroyed`.
  - Consumes `item = kart.heldItem; kart.heldItem = null`.
  - `'nitro'`: `kart.applyBoost(1.8, 13.0, 9.0, 'nitro')`.
  - `'shield'`: `kart.shieldTimer = 5.0`.
- **Simple AI Item Usage (`updateAiUsage`)**:
  - Track `aiHoldTime` per AI kart.
  - If `ai.heldItem === 'nitro'` and `Math.abs(ai.steering) < 0.35 && ai.speed > 10`: activate immediately on straightaway.
  - If `ai.heldItem === 'shield'` and (`aiHoldTime > 1.8` OR another active kart is within `8m`): activate shield.

### 3.3 Kart Shield Visual, Input & Collision Integration

- **`src/game/systems/InputSystem.ts`**:
  - Add optional `useItemPressed?: boolean` to `InputState` (initialized `false` in `InputSystem`).
  - Handle `'e'` and `'shift'` on non-repeat `keydown` -> `this.state.useItemPressed = true` (call `event.preventDefault()` for `'e'`).
  - Add `consumeUseItem(): boolean`.
- **`src/game/kart/kartVisual.ts` & `src/game/kart/Kart.ts`**:
  - Add optional `includeShield?: boolean` to `KartVisualPalette` (default `true`; `false` on `GhostKart`).
  - Build low-poly energy dome mesh (`IcosahedronGeometry(1.52, 1)`, `MeshStandardMaterial({ color: 0x3ef0c8, emissive: 0x16b898, emissiveIntensity: 0.7, transparent: true, opacity: 0.28, flatShading: true, depthWrite: false, side: THREE.DoubleSide })`), centered at `(0, 0.58, 0.05)`, initially `visible = false`.
  - On `Kart`:
    - `heldItem: ItemType | null = null`, `shieldTimer = 0`, `get hasShield(): boolean { return this.shieldTimer > 0; }`.
    - Decrement `shieldTimer = Math.max(0, shieldTimer - delta)` inside `updateBoostTimers(delta)`.
    - In `updateVisual(delta)`: toggle `shieldDome.visible = this.hasShield && !this.destroyed`, gently rotate dome, and blink opacity smoothly during the final `1.2s` warning window.
    - Reset `heldItem = null`, `shieldTimer = 0` in `resetRaceState()`.
    - Expose `heldItem`, `shieldTimer`, `hasShield` in `KartDebugState`.
- **`src/game/systems/CollisionSystem.ts` & `src/game/Game.ts`**:
  - Extend `VehicleCollision` with `shieldRam: boolean`.
  - **Fence collision**: if `kart.hasShield`, clamp position inside fence and project velocity onto track tangent (`speed` preserved, no `0.92` slowdown or hard bounce).
  - **Vehicle collision**:
    - Save pre-collision kinematics for both `front` and `rear`.
    - If `front.hasShield`: `destructiveCandidate = false`; restore `front` pre-collision forward speed so shielded front kart is never slowed or destroyed.
    - If `rear.hasShield && !front.hasShield`:
      - If `rearImpact && closingSpeed >= ITEM_CONFIG.shield.ramClosingSpeed`: set `destructiveCandidate = true`, `shieldRam = true`!
      - Even on non-destructive glancing hits, shielded `rear` retains its pre-collision forward speed.
  - In `Game.step()`:
    - When `collision.front !== this.player && collision.destructiveCandidate && (collision.shieldRam || collision.closingSpeed >= DESTROY_CLOSING_SPEED) && !collision.front.destroyed`: destroy `collision.front` for 3s while `collision.rear` preserves speed/steering cleanly.
- **`src/game/systems/AudioSystem.ts`**:
  - Add `itemPickup(): void` (crisp high chime), `nitro(): void` (stronger turbo tone), `shield(): void` (resonant energy hum tone).
- **HUD (`index.html`, `src/styles.css`, `src/game/ui/Hud.ts`)**:
  - Add compact `#item-slot` (`data-testid="item-slot"`) glass card to `.hud-main` (next to timer card):
    - Displays icon (`—`, `⚡`, `🛡`), item label (`空槽`, `氮气瓶`, `能量护盾`), key hint (`E / SHIFT`), and active shield countdown (`护盾 4.2s`) when `player.hasShield`.
    - CSS states: `.item-slot.has-nitro` (electric blue border/glow), `.item-slot.has-shield` (teal glow), `.item-slot.shield-active` (pulsing teal ring).
  - Update `.controls-hint` and `.input-hint` to include `E / SHIFT 道具`.

### 3.4 File Ownership & Parallelism (Batch 3)

| Worker Slice | Owned Files | Dependencies |
|---|---|---|
| **W1 — ItemSystem, Constants, Input & Audio** | `src/game/constants.ts`, `src/game/systems/ItemSystem.ts` (new), `src/game/systems/InputSystem.ts`, `src/game/systems/AudioSystem.ts` | None |
| **W2 — Kart Shield Visual & Collision** | `src/game/kart/kartVisual.ts`, `src/game/kart/Kart.ts`, `src/game/kart/GhostKart.ts`, `src/game/systems/CollisionSystem.ts` | Uses `ItemType`/`ITEM_CONFIG` contract in §3.1 |
| **W3 — HUD, Game Wiring & Tests** | `index.html`, `src/styles.css`, `src/game/ui/Hud.ts`, `src/game/Game.ts`, `src/vite-env.d.ts`, `tests/unit/item-system.test.ts` (new), `tests/items.spec.ts` (new) | After W1 + W2 |

### 3.5 `window.__gameDebug` Additions (Batch 3)

- `getState()` adds:
  - `items`: `this.items.getDebugState()`
  - `player` & `karts[]`: `heldItem`, `shieldTimer`, `hasShield`
- Methods:
  - `givePlayerItem(item: ItemType | null): boolean`
  - `setKartProgress(index: number, progress: number, lateralOffset?: number, speed?: number): boolean`

### 3.6 Verification Tests (Batch 3)

- **New Unit Tests (`tests/unit/item-system.test.ts`)**:
  1. All 9 tracks spawn 6 deterministic orbs (3 `nitro`, 3 `shield`) clear of start/finish zone and boost pads.
  2. Kart picks up active orb into single slot, ignores second orb while holding an item, and picked-up orb respawns after `6.0s`.
  3. Activating `nitro` applies `boostSource === 'nitro'` & raises top speed above normal; activating `shield` sets `shieldTimer === 5.0`.
  4. Shielded collision: shielded kart retains speed on fence hit, cannot be destroyed by rear impact, and rams an unshielded opponent ahead cleanly (`shieldRam === true`, `destructiveCandidate === true`).
  5. AI picks up and activates `nitro` on straights and `shield` near opponents.
- **New E2E Tests (`tests/items.spec.ts`)**:
  1. Driving into a Nitro orb fills `#item-slot` with `NITRO` / `氮气瓶`, orb deactivates and respawns after `debugAdvance(6.2)`, pressing `e` consumes slot and activates blue nitro boost (`boostSource === 'nitro'`, speed surge).
  2. Picking up / activating a Shield via `Shift` activates 5s shield (`hasShield === true`, HUD shows shield active), and ramming an AI opponent ahead in `race` mode destroys the AI (`destroyed === true`) without slowing the player.

---

## Execution & Commit Sequence

1. **Batch 1**: Implement W1 & W2 -> W3 -> run `npm run build && npm run test:unit && npm run test:e2e` -> commit (`feat: add boost pads, turn chevrons, and per-track surface physics`).
2. **Batch 2**: Implement W1 & W2 -> W3 -> run `npm run build && npm run test:unit && npm run test:e2e` -> commit (`feat: add start boost, camera shake, exhaust flames, skid marks, and weather`).
3. **Batch 3**: Implement W1 & W2 -> W3 -> run `npm run build && npm run test:unit && npm run test:e2e` -> commit (`feat: add minimalist nitro and shield item system`).
