import * as THREE from 'three';
import { BOOST_PAD_CONFIG, COLORS, DESTROY_CLOSING_SPEED, ItemType, TRACK_CONFIGS, TrackConfig, TrackId } from './constants';
import { Environment } from './track/Environment';
import { Track } from './track/Track';
import { AiKart } from './kart/AiKart';
import { PlayerKart } from './kart/PlayerKart';
import { AudioSystem } from './systems/AudioSystem';
import { CameraSystem } from './systems/CameraSystem';
import { CollisionSystem } from './systems/CollisionSystem';
import { InputSystem } from './systems/InputSystem';
import { ItemSystem } from './systems/ItemSystem';
import { ParticleSystem } from './systems/ParticleSystem';
import { RaceMode, RaceSystem } from './systems/RaceSystem';
import { GhostFinishResult, GhostSystem } from './systems/GhostSystem';
import { SkidMarkSystem } from './systems/SkidMarkSystem';
import { WeatherSystem } from './systems/WeatherSystem';
import { Hud } from './ui/Hud';
import { Menu } from './ui/Menu';
import { Minimap } from './ui/Minimap';
import { Results } from './ui/Results';
import { TimeTrialRecords } from '../storage/TimeTrialRecords';

export class Game {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(61, window.innerWidth / window.innerHeight, 0.25, 750);
  readonly renderer: THREE.WebGLRenderer;
  track = new Track(TRACK_CONFIGS.meadow);
  environment = new Environment(this.track);
  readonly input = new InputSystem();
  readonly records = new TimeTrialRecords();
  readonly audio = new AudioSystem();
  readonly particles = new ParticleSystem();
  readonly skidMarks = new SkidMarkSystem();
  readonly weather = new WeatherSystem('meadow');
  readonly items: ItemSystem;
  readonly player = new PlayerKart(this.track);
  readonly ai: AiKart[] = [
    new AiKart('小蓝', COLORS.blue, this.track, { speed: 19.5, lookahead: 0.026, steeringBias: -0.025 }),
    new AiKart('阳光', COLORS.yellow, this.track, { speed: 18.2, lookahead: 0.031, steeringBias: 0.018 }),
    new AiKart('紫电', COLORS.purple, this.track, { speed: 17.3, lookahead: 0.035, steeringBias: -0.01 }),
  ];
  readonly ghostSystem: GhostSystem;
  readonly race: RaceSystem;
  readonly collision: CollisionSystem;
  readonly cameraSystem: CameraSystem;
  readonly menu: Menu;
  readonly hud: Hud;
  readonly minimap: Minimap;
  readonly results: Results;
  private readonly clock = new THREE.Clock();
  private hemisphereLight!: THREE.HemisphereLight;
  private sunlight!: THREE.DirectionalLight;
  private readonly sunlightOffset = new THREE.Vector3(-35, 62, -28);
  private activeMode: RaceMode = 'time-trial';
  private activeTrackId: TrackId = 'meadow';
  private animationFrame = 0;
  private lastPhase = 'menu';
  private lastCountdownNumber = 0;
  private lastBoostTimer = 0;
  private paused = false;
  private lastGhostResult: GhostFinishResult | null = null;
  private started = false;
  private readonly onResize = (): void => this.resize();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.8));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    const initialTheme = TRACK_CONFIGS.meadow.theme;
    this.scene.background = new THREE.Color(initialTheme.sky);
    this.scene.fog = new THREE.Fog(initialTheme.fog, initialTheme.fogNear, initialTheme.fogFar);
    this.setupLighting();
    this.skidMarks.setTrackTheme(this.activeTrackId);
    this.items = new ItemSystem(this.track);
    this.scene.add(
      this.environment.group,
      this.track.group,
      this.particles.group,
      this.skidMarks.mesh,
      this.weather.points,
      this.items.group,
    );
    this.scene.add(this.player.group);
    for (const kart of this.ai) {
      kart.group.visible = false;
      this.scene.add(kart.group);
    }

    this.ghostSystem = new GhostSystem();
    this.scene.add(this.ghostSystem.ghostKart.group);

    this.race = new RaceSystem(this.player, this.ai, this.records, this.activeTrackId);
    this.collision = new CollisionSystem(this.track);
    this.cameraSystem = new CameraSystem(this.camera);
    this.menu = new Menu(
      this.records,
      this.ghostSystem.storage,
      (mode) => this.startRace(mode),
      (trackId) => this.setTrack(trackId),
      (enabled) => this.ghostSystem.setEnabled(enabled),
    );
    this.hud = new Hud(this.records, {
      onToggleMute: () => this.toggleMute(),
      onTogglePause: () => this.togglePause(),
      onRestart: () => this.startRace(this.activeMode),
      onMenu: () => this.returnToMenu(),
    });
    this.minimap = new Minimap(this.hud.minimapCanvas, this.track);
    this.results = new Results(() => this.startRace(this.activeMode), () => this.returnToMenu());
    this.player.placeAt(0.002, 0);
    this.cameraSystem.snapTo(this.player);
    this.updateShadowFocus();
    window.addEventListener('resize', this.onResize);
    this.installDebugInterface();
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.menu.show();
    this.clock.start();
    this.loop();
  }

  setTrack(trackId: TrackId): void {
    if (this.activeTrackId === trackId && this.started) return;
    this.activeTrackId = trackId;
    const config: TrackConfig = TRACK_CONFIGS[trackId];

    // Remove old geometry
    this.scene.remove(this.track.group, this.environment.group);
    this.track.dispose();
    this.environment.dispose();

    // Create new track & scenery
    this.track = new Track(config);
    this.environment = new Environment(this.track);
    this.scene.add(this.environment.group, this.track.group);

    // Apply atmospheric theme
    const theme = config.theme;
    (this.scene.background as THREE.Color).set(theme.sky);
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.set(theme.fog);
      this.scene.fog.near = theme.fogNear;
      this.scene.fog.far = theme.fogFar;
    }
    this.hemisphereLight.color.set(theme.hemisphereSky);
    this.hemisphereLight.groundColor.set(theme.hemisphereGround);
    this.hemisphereLight.intensity = theme.hemisphereIntensity;
    this.sunlight.color.set(theme.sunlightColor);
    this.sunlight.intensity = theme.sunlightIntensity;
    this.sunlightOffset.set(...theme.sunlightPos);
    this.particles.setDustColor(theme.dustColor);
    this.skidMarks.clear();
    this.skidMarks.setTrackTheme(trackId);
    this.weather.setTrack(trackId);
    this.items.setTrack(this.track);

    // Re-bind systems
    this.player.setTrack(this.track);
    for (const kart of this.ai) kart.setTrack(this.track);
    this.ghostSystem.setTrack(trackId);
    this.collision.setTrack(this.track);
    this.race.setTrack(trackId);
    this.minimap.setTrack(this.track);

    // Reset player position on new track
    this.player.resetRaceState();
    this.player.placeAt(0.002, 0);
    this.cameraSystem.snapTo(this.player);
    this.updateShadowFocus();
    this.hud.refreshRecord(trackId);
    this.menu.refreshRecord();
  }

  private startRace(mode: RaceMode): void {
    this.activeMode = mode;
    this.paused = false;
    this.hud.setPaused(false);
    this.audio.initialize();
    this.audio.resume();
    this.race.begin(mode);
    this.skidMarks.clear();
    this.items.reset();
    this.ghostSystem.beginRace(mode);
    this.lastGhostResult = null;
    this.lastCountdownNumber = 0;
    this.lastBoostTimer = 0;
    this.menu.hide();
    this.results.hide();
    this.hud.show(mode, TRACK_CONFIGS[this.activeTrackId]);
    this.lastPhase = this.race.phase;
    this.hud.update(this.race, this.player, this.ghostSystem);
    this.minimap.render(this.player, this.race.karts, this.ghostSystem.ghostKart);
  }

  private returnToMenu(): void {
    this.paused = false;
    this.hud.setPaused(false);
    this.race.phase = 'menu';
    this.audio.stopEngine();
    this.results.hide();
    this.hud.hide();
    this.skidMarks.clear();
    this.items.reset();
    this.ghostSystem.beginRace('menu');
    this.menu.show();
    for (const kart of this.ai) kart.group.visible = false;
    this.player.resetRaceState();
    this.player.placeAt(0.002, 0);
    this.cameraSystem.snapTo(this.player);
  }

  private togglePause(): void {
    if (this.race.phase !== 'racing') return;
    this.paused = !this.paused;
    this.hud.setPaused(this.paused);
    if (this.paused) this.audio.stopEngine();
  }

  private toggleMute(): void {
    const nextMuted = !this.audio.isMuted;
    this.audio.setMuted(nextMuted);
    this.hud.setMuted(nextMuted);
  }

  private loop = (): void => {
    this.animationFrame = window.requestAnimationFrame(this.loop);
    const delta = Math.min(0.05, this.clock.getDelta());
    this.step(delta);
    this.renderer.render(this.scene, this.camera);
  };

  private step(delta: number): void {
    if (this.input.consumeMute()) this.toggleMute();
    if (this.input.consumePause()) this.togglePause();
    if (this.paused) return;

    this.environment.update(delta);
    this.track.update(delta);
    this.weather.update(delta, this.player.position);

    const canDrive = this.race.isDrivingAllowed();
    const allKarts = this.race.karts;
    for (const kart of allKarts) kart.collisionCooldown = Math.max(0, kart.collisionCooldown - delta);
    const resetPressed = this.input.consumeReset();
    const useItemPressed = this.input.consumeUseItem();
    if (resetPressed && this.race.phase === 'racing') {
      this.collision.reset(this.player);
      this.particles.burst(this.player.position);
    }

    if (this.race.phase !== 'menu' && this.race.phase !== 'results') {
      this.player.update(delta, this.input.state, canDrive);
      const playerRaceProgress = this.race.getKartRaceProgress(this.player);
      if (this.race.mode === 'race') {
        for (const kart of this.ai) kart.update(delta, canDrive, playerRaceProgress);
      }

      let playerCustomBoostFeedback = false;
      if (canDrive) {
        for (const kart of allKarts) {
          if (kart.destroyed || kart.finished || kart.boostPadCooldown > 0) continue;
          const hitPad = this.track.findBoostPadHit(kart.progress, kart.lateralOffset);
          if (hitPad) {
            kart.applyBoost(
              BOOST_PAD_CONFIG.duration,
              BOOST_PAD_CONFIG.strength,
              BOOST_PAD_CONFIG.speedBonus,
              'pad',
            );
            kart.boostPadCooldown = BOOST_PAD_CONFIG.cooldown;
            kart.updateVisual(0);
            this.particles.burst(kart.position);
            if (kart === this.player) {
              this.audio.boost();
              this.cameraSystem.addShake(0.16, 0.22);
              playerCustomBoostFeedback = true;
            }
          }
        }
      }

      const itemUpdate = this.items.update(delta, allKarts, canDrive);
      for (const pickup of itemUpdate.pickups) {
        if (pickup.kart === this.player) {
          this.audio.itemPickup();
          this.particles.burst(this.player.position);
        }
      }

      if (useItemPressed && canDrive) {
        const usedItem = this.items.activateForKart(this.player);
        if (usedItem === 'nitro') {
          this.player.updateVisual(0);
          this.audio.nitro();
          this.particles.burst(this.player.position);
          this.cameraSystem.addShake(0.30, 0.22);
          playerCustomBoostFeedback = true;
        } else if (usedItem === 'shield') {
          this.player.updateVisual(0);
          this.audio.shield();
          this.particles.burst(this.player.position);
        }
      }

      if (this.race.mode === 'race' && canDrive) {
        const aiUses = this.items.updateAiUsage(delta, this.ai, allKarts, canDrive);
        for (const ev of aiUses) {
          ev.kart.updateVisual(0);
          this.particles.burst(ev.kart.position);
        }
      }

      const collisionResolution = this.collision.resolve(allKarts);
      for (const [kart, result] of collisionResolution.results) {
        if (result.fenceHit && kart.collisionCooldown <= 0) {
          kart.collisionCooldown = 0.18;
          if (kart === this.player && !kart.hasShield) {
            this.audio.collision();
            this.cameraSystem.addShake(0.26, 0.22);
          }
          this.particles.burst(kart.position);
        } else if (result.grassEntered && kart === this.player) {
          this.audio.grass();
        }
      }
      for (const collision of collisionResolution.vehicleCollisions) {
        // Only an opponent in front is removed. The rear kart keeps its speed,
        // steering and drift state instead of exchanging velocities and sticking.
        if (
          collision.front !== this.player &&
          collision.destructiveCandidate &&
          (collision.shieldRam || collision.closingSpeed >= DESTROY_CLOSING_SPEED) &&
          !collision.front.destroyed
        ) {
          collision.rear.speed = collision.rearSpeed;
          collision.rear.lateralVelocity = collision.rearLateralVelocity;
          collision.rear.yaw = collision.rearYaw;
          collision.rear.updateVisual(0);
          collision.front.destroyFor(3);
          if (collision.rear === this.player) {
            this.audio.collision();
            this.cameraSystem.addShake(0.35, 0.26);
          }
          this.particles.burst(collision.front.position);
        } else {
          const involvesPlayer = collision.front === this.player || collision.rear === this.player;
          if (involvesPlayer && this.player.collisionCooldown <= 0) {
            this.player.collisionCooldown = 0.18;
            this.audio.collision();
            this.cameraSystem.addShake(0.35, 0.26);
            this.particles.burst(this.player.position);
          } else if (!involvesPlayer && collision.front.collisionCooldown <= 0) {
            collision.front.collisionCooldown = 0.18;
            collision.rear.collisionCooldown = 0.18;
            this.particles.burst(collision.front.position);
          }
        }
      }
      if (this.player.isDrifting && canDrive) this.audio.drift();
      if (!playerCustomBoostFeedback && this.player.boostTimer > 0 && this.lastBoostTimer === 0) {
        this.audio.boost();
        const boostShake = this.player.boostSource === 'start' || this.player.boostSource === 'nitro' ? 0.30 : 0.16;
        this.cameraSystem.addShake(boostShake, 0.22);
      }
      this.lastBoostTimer = this.player.boostTimer;
      if (this.race.phase === 'countdown') {
        this.race.updateStartBoostInput(this.input.state.throttle);
      }
      this.race.update(delta);
      if (this.race.consumeStartBoostTriggered()) {
        this.player.updateVisual(0);
        this.lastBoostTimer = this.player.boostTimer;
        this.audio.startBoost();
        this.particles.burst(this.player.position);
        this.cameraSystem.addShake(0.30, 0.22);
      }
      this.skidMarks.update(allKarts, canDrive && this.input.state.brake);
      const updatedPlayerProgress = this.race.getKartRaceProgress(this.player);
      const isGhostActive = this.race.isDrivingAllowed() || (this.player.finished && this.lastPhase === 'racing');
      this.ghostSystem.update(delta, this.race.elapsedTime, this.player, isGhostActive, this.race.mode, updatedPlayerProgress);
      this.syncCountdownBeep();
      this.audio.update(this.player.speed, this.input.state.throttle);
      this.particles.update(delta, this.player);
      this.cameraSystem.update(delta, this.player);
      this.updateShadowFocus();
      this.hud.update(this.race, this.player, this.ghostSystem);
      this.minimap.render(this.player, this.race.karts, this.ghostSystem.ghostKart);
    }

    if (this.race.phase !== this.lastPhase) {
      this.handlePhaseChange();
      this.lastPhase = this.race.phase;
    }
  }

  private handlePhaseChange(): void {
    if (this.race.phase === 'results' && this.race.result) {
      this.hud.hide();
      this.audio.stopEngine();
      if (this.activeMode === 'time-trial') {
        this.lastGhostResult = this.ghostSystem.handleRaceFinish(
          this.race.result.totalTime,
          this.race.result.lapTimes,
        );
      } else {
        this.lastGhostResult = null;
      }
      this.results.show(
        this.race.result,
        this.activeMode,
        TRACK_CONFIGS[this.activeTrackId],
        this.lastGhostResult,
      );
      this.audio.finish();
    }
  }

  private syncCountdownBeep(): void {
    const number = this.race.phase === 'countdown' ? this.race.countdownNumber : 0;
    if (number === this.lastCountdownNumber) return;
    const prev = this.lastCountdownNumber;
    this.lastCountdownNumber = number;
    if (number > 0) this.audio.countdown();
    else if (prev > 0 && this.race.phase === 'racing') this.audio.countdownGo();
  }

  private setupLighting(): void {
    this.hemisphereLight = new THREE.HemisphereLight(0xe4f7ff, 0x6d9a55, 2.2);
    this.scene.add(this.hemisphereLight);
    this.sunlight = new THREE.DirectionalLight(0xfff4cf, 3.8);
    this.sunlight.position.copy(this.sunlightOffset);
    this.sunlight.castShadow = true;
    this.sunlight.shadow.bias = -0.0003;
    this.sunlight.shadow.normalBias = 0.02;
    this.sunlight.shadow.mapSize.set(2048, 2048);
    this.sunlight.shadow.camera.left = -56;
    this.sunlight.shadow.camera.right = 56;
    this.sunlight.shadow.camera.top = 56;
    this.sunlight.shadow.camera.bottom = -56;
    this.sunlight.shadow.camera.near = 1;
    this.sunlight.shadow.camera.far = 180;
    this.scene.add(this.sunlight, this.sunlight.target);
  }

  private updateShadowFocus(): void {
    // Snap shadow target to 1m grid around player so large tracks never clip shadows and edges stay stable
    const snap = 1;
    const tx = Math.round(this.player.position.x / snap) * snap;
    const tz = Math.round(this.player.position.z / snap) * snap;
    this.sunlight.target.position.set(tx, this.player.position.y, tz);
    this.sunlight.position.set(
      tx + this.sunlightOffset.x,
      this.player.position.y + this.sunlightOffset.y,
      tz + this.sunlightOffset.z,
    );
    this.sunlight.target.updateMatrixWorld();
  }

  private resize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
  }

  private installDebugInterface(): void {
    if (!import.meta.env.DEV) return;
    window.__gameDebug = {
      getState: () => ({
        ...this.race.getDebugState(),
        paused: this.paused,
        muted: this.audio.isMuted,
        trackId: this.activeTrackId,
        surface: this.track.config.surface,
        boostPads: this.track.boostPads.map(({ id, progress, lateralOffset, position }) => ({
          id,
          progress,
          lateralOffset,
          position: { x: position.x, y: position.y, z: position.z },
        })),
        turnChevrons: { count: this.track.turnChevrons.length },
        cameraShake: this.cameraSystem.getShakeDebugState(),
        skidMarks: this.skidMarks.getDebugState(),
        weather: this.weather.getDebugState(),
        items: this.items.getDebugState(),
        player: this.player.getDebugState(),
        karts: this.race.karts.map((kart) => kart.getDebugState()),
        ghost: this.ghostSystem.getDebugState(),
        input: { ...this.input.state },
        storage: this.records.load(this.activeTrackId),
        ghostStorage: this.ghostSystem.storage.loadGhost(this.activeTrackId),
        sceneryClearance: this.environment.getSceneryClearance(),
      }),
      advance: (seconds: number) => {
        const safeSeconds = Math.max(0, Math.min(seconds, 120));
        const frames = Math.ceil(safeSeconds * 60);
        for (let i = 0; i < frames; i += 1) this.step(Math.min(1 / 60, safeSeconds / Math.max(1, frames)));
        this.renderer.render(this.scene, this.camera);
      },
      finishRace: () => {
        this.race.forceFinish();
        this.syncAfterDebugCommand();
      },
      completeLap: () => {
        this.race.forceCompleteLap();
        this.syncAfterDebugCommand();
      },
      setPlayerLateral: (offset: number) => {
        this.collision.forceToOffset(this.player, offset);
        return true;
      },
      setPlayerProgress: (progress: number, lateralOffset = 0) => {
        this.player.placeAt(progress, lateralOffset);
        this.player.speed = 0;
        this.player.updateTrackQuery();
        this.cameraSystem.update(1 / 60, this.player);
        this.hud.update(this.race, this.player, this.ghostSystem);
        return true;
      },
      resetPlayer: () => this.collision.reset(this.player),
      setTrack: (trackId: TrackId) => {
        this.setTrack(trackId);
        this.menu.selectTrack(trackId);
        return true;
      },
      getStorage: (trackId: TrackId = this.activeTrackId) => this.records.load(trackId),
      getGhostStorage: (trackId: TrackId = this.activeTrackId) => this.ghostSystem.storage.loadGhost(trackId),
      setGhostEnabled: (enabled: boolean) => {
        this.ghostSystem.setEnabled(enabled);
        this.menu.setGhostEnabled(enabled);
        return true;
      },
      setCameraShakeEnabled: (enabled: boolean) => {
        this.cameraSystem.setShakeEnabled(enabled);
        return true;
      },
      givePlayerItem: (item: ItemType | null) => {
        this.player.heldItem = item;
        this.hud.update(this.race, this.player, this.ghostSystem);
        return true;
      },
      setKartProgress: (index: number, progress: number, lateralOffset = 0, speed?: number) => {
        const kart = this.race.karts[index];
        if (!kart) return false;
        kart.placeAt(progress, lateralOffset);
        if (speed !== undefined) kart.speed = speed;
        kart.updateTrackQuery();
        kart.updateVisual(0);
        if (kart === this.player) {
          this.cameraSystem.update(1 / 60, this.player);
          this.hud.update(this.race, this.player, this.ghostSystem);
        }
        return true;
      },
    };
  }

  private syncAfterDebugCommand(): void {
    this.hud.refreshRecord(this.activeTrackId);
    this.hud.update(this.race, this.player, this.ghostSystem);
    if (this.race.phase !== this.lastPhase) {
      this.handlePhaseChange();
      this.lastPhase = this.race.phase;
    }
  }

  dispose(): void {
    window.cancelAnimationFrame(this.animationFrame);
    window.removeEventListener('resize', this.onResize);
    this.input.dispose();
    this.menu.dispose();
    this.hud.dispose();
    this.results.dispose();
    this.player.dispose();
    for (const kart of this.ai) kart.dispose();
    this.ghostSystem.ghostKart.dispose();
    this.track.dispose();
    this.environment.dispose();
    this.particles.dispose();
    this.skidMarks.dispose();
    this.weather.dispose();
    this.items.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (import.meta.env.DEV) delete window.__gameDebug;
  }
}
