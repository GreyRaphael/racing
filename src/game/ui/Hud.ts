import { ITEM_CONFIG, TRACK_CONFIGS, TrackConfig, TrackId, formatTime } from '../constants';
import { PlayerKart } from '../kart/PlayerKart';
import { RaceMode, RaceSystem } from '../systems/RaceSystem';
import { GhostSystem } from '../systems/GhostSystem';
import { TimeTrialRecords } from '../../storage/TimeTrialRecords';

export class Hud {
  private readonly root = this.require<HTMLElement>('#race-hud');
  private readonly brandMark = this.require<HTMLElement>('#brand-mark');
  private readonly modeLabel = this.require<HTMLElement>('#mode-label');
  private readonly lap = this.require<HTMLElement>('#lap-counter');
  private readonly lapTime = this.require<HTMLElement>('#lap-time');
  private readonly raceTime = this.require<HTMLElement>('#race-time');
  private readonly bestLap = this.require<HTMLElement>('#best-lap');
  private readonly speed = this.require<HTMLElement>('#speed-value');
  private readonly countdown = this.require<HTMLElement>('#countdown');
  private readonly startBoostBanner = this.require<HTMLElement>('#start-boost-banner');
  private readonly positionCard = this.require<HTMLElement>('#position-card');
  private readonly position = this.require<HTMLElement>('#position-counter');
  private readonly leaderName = this.require<HTMLElement>('#leader-name');
  private readonly progressFill = this.require<HTMLElement>('#progress-fill');
  private readonly ghostProgressMarker = this.require<HTMLElement>('#ghost-progress-marker');
  private readonly ghostDeltaCard = this.require<HTMLElement>('#ghost-delta-card');
  private readonly ghostDelta = this.require<HTMLElement>('#ghost-delta');
  private readonly ghostTargetTime = this.require<HTMLElement>('#ghost-target-time');
  private readonly driftIndicator = this.require<HTMLElement>('#drift-indicator');
  private readonly itemSlot = this.require<HTMLElement>('#item-slot');
  private readonly itemIcon = this.require<HTMLElement>('#item-icon');
  private readonly itemName = this.require<HTMLElement>('#item-name');
  private readonly itemStatus = this.require<HTMLElement>('#item-status');
  private readonly muteButton = this.require<HTMLButtonElement>('#mute-toggle');
  private readonly pauseButton = this.require<HTMLButtonElement>('#pause-button');
  private readonly pauseOverlay = this.require<HTMLElement>('#pause-overlay');
  private readonly listeners = new AbortController();

  readonly minimapCanvas = this.require<HTMLCanvasElement>('#minimap-canvas');

  private activeTrackId: TrackId = 'meadow';
  private lastLap = -1;
  private lastSpeed = -1;
  private lastDriftLabel = '';
  private lastDriftState = '';
  private lastCountdownText = '';
  private lastCountdownHidden = true;
  private lastCountdownArmed = false;
  private lastStartBoostBannerHidden = true;
  private lastPositionKey = '';
  private lastLeaderText = '';
  private lastGhostTargetText = '';
  private lastGhostDeltaText = '';
  private lastGhostDeltaClass = '';
  private lastProgressWidth = '';
  private lastGhostMarkerLeft = '';
  private lastItemClass = '';
  private lastItemIcon = '';
  private lastItemName = '';
  private lastItemStatus = '';

  constructor(
    private readonly records: TimeTrialRecords,
    callbacks?: {
      onToggleMute: () => void;
      onTogglePause: () => void;
      onRestart: () => void;
      onMenu: () => void;
    },
  ) {
    if (callbacks) {
      const signal = this.listeners.signal;
      this.muteButton.addEventListener('click', callbacks.onToggleMute, { signal });
      this.pauseButton.addEventListener('click', callbacks.onTogglePause, { signal });
      this.require<HTMLButtonElement>('#resume-race').addEventListener('click', callbacks.onTogglePause, { signal });
      this.require<HTMLButtonElement>('#pause-restart').addEventListener('click', callbacks.onRestart, { signal });
      this.require<HTMLButtonElement>('#pause-menu').addEventListener('click', callbacks.onMenu, { signal });
    }
  }

  dispose(): void {
    this.listeners.abort();
  }

  setMuted(muted: boolean): void {
    this.muteButton.textContent = muted ? '🔇' : '🔊';
    this.muteButton.setAttribute('aria-pressed', String(muted));
  }

  setPaused(paused: boolean): void {
    this.pauseOverlay.classList.toggle('hidden', !paused);
  }

  show(mode: RaceMode, trackConfig: TrackConfig = TRACK_CONFIGS.meadow): void {
    this.activeTrackId = trackConfig.id;
    this.root.classList.remove('hidden');
    this.brandMark.innerHTML = `${trackConfig.shortCode.split('•')[0].trim()} <span>•</span> ${trackConfig.shortCode.split('•')[1]?.trim() ?? '01'}`;
    this.modeLabel.textContent = `${trackConfig.name} · ${mode === 'race' ? '多人比赛' : '个人计时赛'}`;
    this.positionCard.classList.toggle('hidden', mode !== 'race');
    this.lastLap = -1;
    this.lastPositionKey = '';
    this.lastGhostTargetText = '';
    this.refreshRecord(trackConfig.id);
  }

  hide(): void {
    this.root.classList.add('hidden');
    this.pauseOverlay.classList.add('hidden');
    this.countdown.classList.remove('armed');
    this.startBoostBanner.classList.add('hidden');
    this.lastCountdownArmed = false;
    this.lastStartBoostBannerHidden = true;
    this.itemSlot.classList.remove('has-nitro', 'has-shield', 'shield-active');
    this.lastItemClass = '';
  }

  refreshRecord(trackId: TrackId = this.activeTrackId): void {
    this.activeTrackId = trackId;
    const record = this.records.load(trackId);
    this.bestLap.textContent = record.bestLapTime === null ? '最佳 —' : `最佳 ${formatTime(record.bestLapTime)}`;
  }

  update(race: RaceSystem, player: PlayerKart, ghostSystem?: GhostSystem): void {
    const clampedLap = Math.min(player.lap, race.totalLaps);
    if (clampedLap !== this.lastLap) {
      this.lastLap = clampedLap;
      this.lap.innerHTML = `${clampedLap} <small>/ ${race.totalLaps}</small>`;
    }
    this.lapTime.textContent = formatTime(race.currentLapTime);
    this.raceTime.textContent = formatTime(race.elapsedTime);

    const speedKmh = Math.round(Math.abs(player.speed) * 3.6);
    if (speedKmh !== this.lastSpeed) {
      this.lastSpeed = speedKmh;
      this.speed.textContent = String(speedKmh);
    }

    const progressWidth = `${Math.round(player.progress * 1000) / 10}%`;
    if (progressWidth !== this.lastProgressWidth) {
      this.lastProgressWidth = progressWidth;
      this.progressFill.style.width = progressWidth;
    }

    const driftState = player.boostTimer > 0 ? 'boost' : player.isDrifting ? 'active' : '';
    if (driftState !== this.lastDriftState) {
      this.lastDriftState = driftState;
      this.driftIndicator.classList.toggle('active', driftState === 'active');
      this.driftIndicator.classList.toggle('boost', driftState === 'boost');
    }
    const driftLabel = player.boostTimer > 0
      ? 'TURBO BOOST!'
      : player.isDrifting
        ? (player.driftTier === 2 ? 'SUPER DRIFT' : player.driftTier === 1 ? 'MINI DRIFT' : 'DRIFTING')
        : player.isOffRoad
          ? 'OFF ROAD'
          : 'DRIFT READY';
    if (driftLabel !== this.lastDriftLabel) {
      this.lastDriftLabel = driftLabel;
      this.driftIndicator.textContent = driftLabel;
    }

    const isCountdown = race.phase === 'countdown';
    if (!isCountdown !== this.lastCountdownHidden) {
      this.lastCountdownHidden = !isCountdown;
      this.countdown.classList.toggle('hidden', !isCountdown);
    }
    const countdownText = isCountdown ? String(race.countdownNumber) : '';
    if (countdownText !== this.lastCountdownText) {
      this.lastCountdownText = countdownText;
      this.countdown.textContent = countdownText;
    }
    const countdownArmed = isCountdown && race.startBoostState === 'armed';
    if (countdownArmed !== this.lastCountdownArmed) {
      this.lastCountdownArmed = countdownArmed;
      this.countdown.classList.toggle('armed', countdownArmed);
    }
    const startBoostHidden = !(race.phase === 'racing' && race.startBoostFeedbackTimer > 0);
    if (startBoostHidden !== this.lastStartBoostBannerHidden) {
      this.lastStartBoostBannerHidden = startBoostHidden;
      this.startBoostBanner.classList.toggle('hidden', startBoostHidden);
    }

    const held = player.heldItem;
    const hasShield = player.hasShield;
    const itemClass = `${held === 'nitro' ? 'has-nitro' : held === 'shield' ? 'has-shield' : ''}|${hasShield ? 'shield-active' : ''}`;
    if (itemClass !== this.lastItemClass) {
      this.lastItemClass = itemClass;
      this.itemSlot.classList.toggle('has-nitro', held === 'nitro');
      this.itemSlot.classList.toggle('has-shield', held === 'shield');
      this.itemSlot.classList.toggle('shield-active', hasShield);
    }
    const nextIcon = held === 'nitro' ? '⚡' : held === 'shield' || hasShield ? '🛡' : '—';
    if (nextIcon !== this.lastItemIcon) {
      this.lastItemIcon = nextIcon;
      this.itemIcon.textContent = nextIcon;
    }
    const nextName = held === 'nitro'
      ? ITEM_CONFIG.nitro.label
      : held === 'shield' || hasShield
        ? ITEM_CONFIG.shield.label
        : '空槽';
    if (nextName !== this.lastItemName) {
      this.lastItemName = nextName;
      this.itemName.textContent = nextName;
    }
    const nextStatus = hasShield
      ? `护盾 ${player.shieldTimer.toFixed(1)}s`
      : held === 'nitro'
        ? `${ITEM_CONFIG.nitro.shortLabel} · E / SHIFT`
        : held === 'shield'
          ? `${ITEM_CONFIG.shield.shortLabel} · E / SHIFT`
          : '拾取赛道光球';
    if (nextStatus !== this.lastItemStatus) {
      this.lastItemStatus = nextStatus;
      this.itemStatus.textContent = nextStatus;
    }

    if (race.mode === 'race') {
      const ranking = race.getRanking();
      const playerPos = Math.max(1, ranking.findIndex((entry) => entry.name === player.name) + 1);
      const posKey = `${playerPos}/${race.karts.length}`;
      if (posKey !== this.lastPositionKey) {
        this.lastPositionKey = posKey;
        this.position.innerHTML = `${playerPos} <small>/ ${race.karts.length}</small>`;
      }
      const leaderText = `领先：${ranking[0]?.name ?? '你'}`;
      if (leaderText !== this.lastLeaderText) {
        this.lastLeaderText = leaderText;
        this.leaderName.textContent = leaderText;
      }
      this.ghostDeltaCard.classList.add('hidden');
      this.ghostProgressMarker.classList.add('hidden');
    } else if (ghostSystem && ghostSystem.enabled && ghostSystem.hasActiveGhost) {
      this.ghostDeltaCard.classList.remove('hidden');
      this.ghostProgressMarker.classList.remove('hidden');
      const ghostData = ghostSystem.currentGhost;
      if (ghostData) {
        const targetText = `幽灵 ${formatTime(ghostData.totalTime)}`;
        if (targetText !== this.lastGhostTargetText) {
          this.lastGhostTargetText = targetText;
          this.ghostTargetTime.textContent = targetText;
        }
      }

      const playerTotalProgress = race.getKartRaceProgress(player);
      const delta = ghostSystem.calculateDelta(playerTotalProgress, race.elapsedTime);
      let deltaText = '±0.00s';
      let deltaClass = '';
      if (delta !== null && race.phase === 'racing') {
        const sign = delta < 0 ? '-' : '+';
        deltaText = `${sign}${Math.abs(delta).toFixed(2)}s`;
        deltaClass = delta <= 0 ? 'leading' : 'trailing';
      }
      if (deltaText !== this.lastGhostDeltaText) {
        this.lastGhostDeltaText = deltaText;
        this.ghostDelta.textContent = deltaText;
      }
      if (deltaClass !== this.lastGhostDeltaClass) {
        this.lastGhostDeltaClass = deltaClass;
        this.ghostDelta.className = deltaClass;
      }

      const ghostLapProgress = ghostSystem.ghostKart.progress % 1;
      const markerLeft = `${Math.round(ghostLapProgress * 1000) / 10}%`;
      if (markerLeft !== this.lastGhostMarkerLeft) {
        this.lastGhostMarkerLeft = markerLeft;
        this.ghostProgressMarker.style.left = markerLeft;
      }
    } else {
      this.ghostDeltaCard.classList.add('hidden');
      this.ghostProgressMarker.classList.add('hidden');
    }
  }

  private require<T extends HTMLElement>(selector: string): T {
    const element = document.querySelector<T>(selector);
    if (!element) throw new Error(`Missing UI element: ${selector}`);
    return element;
  }
}
