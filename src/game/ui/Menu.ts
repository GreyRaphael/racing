import { RaceMode } from '../systems/RaceSystem';
import { TimeTrialRecords } from '../../storage/TimeTrialRecords';
import { GhostStorage } from '../../storage/GhostStorage';
import { TRACK_CONFIGS, TRACK_IDS, TrackId, formatTime } from '../constants';

export class Menu {
  private readonly root = this.require<HTMLElement>('#menu-screen');
  private readonly trackMenu = this.require<HTMLElement>('#track-menu');
  private readonly startButton = this.require<HTMLButtonElement>('#start-race');
  private readonly recordLabel = this.require<HTMLElement>('#menu-record');
  private readonly eyebrow = this.require<HTMLElement>('#menu-eyebrow');
  private readonly trackName = this.require<HTMLElement>('#menu-track-name');
  private readonly subtitle = this.require<HTMLElement>('#menu-subtitle');
  private readonly ghostReplayRow = this.require<HTMLElement>('#ghost-replay-toggle');
  private readonly ghostStatusText = this.require<HTMLElement>('#menu-ghost-status');
  private readonly ghostToggleButton = this.require<HTMLButtonElement>('#ghost-toggle-button');
  private readonly trackButtons = new Map<TrackId, HTMLButtonElement>();
  private mode: RaceMode = 'time-trial';
  private trackId: TrackId = 'meadow';
  private ghostEnabled = true;
  private readonly listeners = new AbortController();

  constructor(
    private readonly records: TimeTrialRecords,
    private readonly ghostStorage: GhostStorage,
    onStart: (mode: RaceMode) => void,
    private readonly onSelectTrack: (trackId: TrackId) => void,
    private readonly onToggleGhost?: (enabled: boolean) => void,
  ) {
    const signal = this.listeners.signal;
    const timeTrial = this.require<HTMLButtonElement>('#time-trial-mode');
    const race = this.require<HTMLButtonElement>('#race-mode');
    timeTrial.addEventListener('click', () => this.selectMode('time-trial'), { signal });
    race.addEventListener('click', () => this.selectMode('race'), { signal });

    this.renderTrackButtons(signal);

    this.ghostToggleButton.addEventListener('click', () => {
      this.setGhostEnabled(!this.ghostEnabled);
    }, { signal });

    this.startButton.addEventListener('click', () => onStart(this.mode), { signal });
    this.refreshRecord();
  }

  dispose(): void {
    this.listeners.abort();
  }

  get selectedMode(): RaceMode { return this.mode; }
  get selectedTrack(): TrackId { return this.trackId; }
  get isGhostEnabled(): boolean { return this.ghostEnabled; }

  setGhostEnabled(enabled: boolean): void {
    this.ghostEnabled = enabled;
    this.ghostToggleButton.classList.toggle('active', enabled);
    this.ghostToggleButton.setAttribute('aria-pressed', String(enabled));
    this.ghostToggleButton.textContent = enabled ? '已开启' : '已关闭';
    this.onToggleGhost?.(enabled);
  }

  show(): void {
    this.root.classList.remove('hidden');
    this.refreshRecord();
  }

  hide(): void { this.root.classList.add('hidden'); }

  selectTrack(trackId: TrackId): void {
    this.trackId = trackId;
    for (const [id, btn] of this.trackButtons) {
      const isCurrent = id === trackId;
      btn.classList.toggle('selected', isCurrent);
      btn.setAttribute('aria-pressed', String(isCurrent));
    }

    const config = TRACK_CONFIGS[trackId];
    this.eyebrow.textContent = config.eyebrow;
    this.trackName.textContent = config.name;
    this.subtitle.textContent = config.subtitle;

    this.refreshRecord();
    this.onSelectTrack(trackId);
  }

  private renderTrackButtons(signal: AbortSignal): void {
    this.trackMenu.replaceChildren();
    for (const id of TRACK_IDS) {
      const config = TRACK_CONFIGS[id];
      const isDefault = id === this.trackId;
      const btn = document.createElement('button');
      btn.id = `track-${id}`;
      btn.dataset.testid = `track-${id}`;
      btn.type = 'button';
      btn.className = isDefault ? 'track-button selected' : 'track-button';
      btn.setAttribute('aria-pressed', String(isDefault));
      btn.style.setProperty('--track-accent', config.accentColor);
      btn.style.setProperty('--track-accent-bg', config.accentBg);

      const icon = document.createElement('span');
      icon.className = 'track-icon';
      icon.textContent = config.icon;

      const textWrap = document.createElement('span');
      const title = document.createElement('strong');
      title.textContent = config.name;
      const tag = document.createElement('small');
      tag.textContent = config.shortTag;
      textWrap.append(title, tag);

      btn.append(icon, textWrap);
      btn.addEventListener('click', () => this.selectTrack(id), { signal });
      this.trackMenu.append(btn);
      this.trackButtons.set(id, btn);
    }
  }

  private selectMode(mode: RaceMode): void {
    this.mode = mode;
    const timeTrial = this.require<HTMLButtonElement>('#time-trial-mode');
    const race = this.require<HTMLButtonElement>('#race-mode');
    timeTrial.classList.toggle('selected', mode === 'time-trial');
    race.classList.toggle('selected', mode === 'race');
    timeTrial.setAttribute('aria-pressed', String(mode === 'time-trial'));
    race.setAttribute('aria-pressed', String(mode === 'race'));
    this.ghostReplayRow.classList.toggle('hidden', mode !== 'time-trial');
    this.startButton.innerHTML = mode === 'race' ? '开始多人比赛 <span>→</span>' : '开始计时赛 <span>→</span>';
  }

  refreshRecord(): void {
    const record = this.records.load(this.trackId);
    const value = record.bestTotalTime === null ? '暂无记录' : formatTime(record.bestTotalTime);
    this.recordLabel.innerHTML = `最佳总时间 — <span>${value}</span>`;

    const ghost = this.ghostStorage.loadGhost(this.trackId);
    if (ghost) {
      this.ghostStatusText.textContent = `已记录 (${formatTime(ghost.totalTime)})`;
    } else {
      this.ghostStatusText.textContent = '暂无记录';
    }
  }

  private require<T extends HTMLElement>(selector: string): T {
    const element = document.querySelector<T>(selector);
    if (!element) throw new Error(`Missing UI element: ${selector}`);
    return element;
  }
}
