import { TOTAL_LAPS, TrackId, wrapProgress } from '../constants';
import { AiKart } from '../kart/AiKart';
import { Kart } from '../kart/Kart';
import { PlayerKart } from '../kart/PlayerKart';
import { TimeTrialRecord, TimeTrialRecords } from '../../storage/TimeTrialRecords';

export type RaceMode = 'time-trial' | 'race';
export type RacePhase = 'menu' | 'countdown' | 'racing' | 'results';
export type StartBoostState = 'waiting' | 'early' | 'armed' | 'triggered' | 'missed';

export const START_BOOST_CONFIG = {
  windowSeconds: 0.85,
  earlyLockSeconds: 1.05,
  duration: 1.15,
  strength: 9.5,
  speedBonus: 11.0,
  feedbackSeconds: 1.4,
} as const;

export interface RankingEntry {
  name: string;
  progress: number;
  finished: boolean;
  finishTime: number | null;
}

export interface RaceResult {
  totalTime: number;
  lapTimes: number[];
  ranking: RankingEntry[];
  record: TimeTrialRecord | null;
}

export class RaceSystem {
  readonly totalLaps = TOTAL_LAPS;
  phase: RacePhase = 'menu';
  mode: RaceMode = 'time-trial';
  elapsedTime = 0;
  lapElapsedTime = 0;
  countdownTimer = 0;
  startBoostState: StartBoostState = 'waiting';
  startBoostFeedbackTimer = 0;
  result: RaceResult | null = null;
  private startBoostJustTriggered = false;
  private _trackId: TrackId = 'meadow';
  private readonly lastProgress = new Map<Kart, number>();
  private readonly hasLeftStart = new Map<Kart, boolean>();
  private readonly checkpointStage = new Map<Kart, number>();
  private readonly lapTimes: number[] = [];
  private readonly soloKarts: Kart[];
  private readonly raceKarts: Kart[];

  constructor(
    readonly player: PlayerKart,
    readonly ai: AiKart[],
    private readonly records: TimeTrialRecords,
    trackId: TrackId = 'meadow',
  ) {
    this._trackId = trackId;
    this.soloKarts = [this.player];
    this.raceKarts = [this.player, ...this.ai];
  }

  get trackId(): TrackId {
    return this._trackId;
  }

  setTrack(trackId: TrackId): void {
    this._trackId = trackId;
  }

  get karts(): Kart[] {
    return this.mode === 'race' ? this.raceKarts : this.soloKarts;
  }

  begin(mode: RaceMode): void {
    this.mode = mode;
    this.phase = 'countdown';
    this.countdownTimer = 3;
    this.startBoostState = 'waiting';
    this.startBoostFeedbackTimer = 0;
    this.startBoostJustTriggered = false;
    this.elapsedTime = 0;
    this.lapElapsedTime = 0;
    this.lapTimes.length = 0;
    this.result = null;
    this.ai.forEach((kart) => {
      kart.resetRaceState();
      kart.group.visible = mode === 'race';
    });
    // Staggered 2x2 F1-style starting grid in race mode; centered in time-trial
    const grid = mode === 'race'
      ? [
          { progress: 0.014, lateral: -1.8 },
          { progress: 0.010, lateral: 1.8 },
          { progress: 0.006, lateral: -1.8 },
          { progress: 0.002, lateral: 1.8 },
        ]
      : [{ progress: 0.002, lateral: 0 }];
    this.karts.forEach((kart, index) => {
      kart.resetRaceState();
      const slot = grid[index] ?? { progress: 0.002, lateral: 0 };
      kart.placeAt(slot.progress, slot.lateral);
      this.lastProgress.set(kart, kart.progress);
      this.hasLeftStart.set(kart, false);
      this.checkpointStage.set(kart, 0);
    });
  }

  updateStartBoostInput(throttle: boolean): void {
    if (this.phase !== 'countdown') return;
    if (this.countdownTimer > START_BOOST_CONFIG.earlyLockSeconds) {
      if (throttle) this.startBoostState = 'early';
    } else if (this.countdownTimer <= START_BOOST_CONFIG.windowSeconds) {
      if (throttle && this.startBoostState === 'waiting') {
        this.startBoostState = 'armed';
      } else if (!throttle && (this.startBoostState === 'early' || this.startBoostState === 'armed')) {
        this.startBoostState = 'waiting';
      }
    } else if (!throttle && this.startBoostState === 'early') {
      this.startBoostState = 'waiting';
    }
  }

  consumeStartBoostTriggered(): boolean {
    if (!this.startBoostJustTriggered) return false;
    this.startBoostJustTriggered = false;
    return true;
  }

  update(delta: number): void {
    if (this.phase === 'countdown') {
      this.countdownTimer = Math.max(0, this.countdownTimer - delta);
      if (this.countdownTimer <= 0) {
        this.phase = 'racing';
        this.elapsedTime = 0;
        this.lapElapsedTime = 0;
        this.karts.forEach((kart) => {
          this.lastProgress.set(kart, kart.progress);
          this.hasLeftStart.set(kart, false);
          this.checkpointStage.set(kart, 0);
        });
        if (this.startBoostState === 'armed') {
          this.player.applyBoost(
            START_BOOST_CONFIG.duration,
            START_BOOST_CONFIG.strength,
            START_BOOST_CONFIG.speedBonus,
            'start',
          );
          this.startBoostState = 'triggered';
          this.startBoostFeedbackTimer = START_BOOST_CONFIG.feedbackSeconds;
          this.startBoostJustTriggered = true;
        } else {
          this.startBoostState = 'missed';
        }
      }
      return;
    }
    if (this.phase !== 'racing') return;
    if (this.startBoostFeedbackTimer > 0) {
      this.startBoostFeedbackTimer = Math.max(0, this.startBoostFeedbackTimer - delta);
    }
    this.elapsedTime += delta;
    this.lapElapsedTime += delta;
    for (const kart of this.karts) this.processLap(kart);
    // The race ends the moment the player crosses the finish line. AI that
    // have not completed all laps are ranked by track progress instead of by
    // finish time, so the standings reflect the order at the moment of the
    // player's finish rather than forcing every AI to complete the race.
    if (this.player.finished) this.finishRace();
  }

  isDrivingAllowed(): boolean {
    return this.phase === 'racing';
  }

  get countdownNumber(): number {
    return Math.max(1, Math.ceil(this.countdownTimer));
  }

  get playerPosition(): number {
    return Math.max(1, this.getRanking().findIndex((entry) => entry.name === this.player.name) + 1);
  }

  get currentLapTime(): number {
    return this.lapElapsedTime;
  }

  get bestLapTime(): number | null {
    return this.records.load(this._trackId).bestLapTime;
  }

  getKartRaceProgress(kart: Kart): number {
    if (kart.finished) return this.totalLaps;
    const wrapped = wrapProgress(kart.progress);
    // Prevent backing up slightly past the start line on lap 1 from jumping to ~0.99
    if (kart.lap === 1 && !this.hasLeftStart.get(kart) && wrapped > 0.5) {
      return 0;
    }
    return (kart.lap - 1) + wrapped;
  }

  getRanking(): RankingEntry[] {
    return this.karts
      .map((kart) => ({
        name: kart.name,
        progress: kart.finished ? this.totalLaps + 1 : this.getKartRaceProgress(kart),
        finished: kart.finished,
        finishTime: kart.finishTime,
      }))
      .sort((a, b) => {
        if (a.finished !== b.finished) return a.finished ? -1 : 1;
        if (a.finished && b.finished) return (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity);
        return b.progress - a.progress;
      });
  }

  forceCompleteLap(): void {
    if (this.phase === 'countdown') this.phase = 'racing';
    if (this.phase !== 'racing' || this.player.finished) return;
    this.completeLap(this.player);
  }

  forceFinish(): void {
    if (this.phase === 'menu') this.begin(this.mode);
    if (this.phase === 'countdown') this.phase = 'racing';
    while (this.phase === 'racing' && !this.player.finished) this.completeLap(this.player);
  }

  getDebugState(): Record<string, unknown> {
    return {
      phase: this.phase,
      mode: this.mode,
      trackId: this._trackId,
      countdown: this.phase === 'countdown' ? this.countdownNumber : 0,
      elapsedTime: this.elapsedTime,
      lapTime: this.lapElapsedTime,
      currentLap: this.player.lap,
      playerPosition: this.playerPosition,
      totalLaps: this.totalLaps,
      ranking: this.getRanking(),
      result: this.result,
      startBoost: {
        state: this.startBoostState,
        feedbackTimer: this.startBoostFeedbackTimer,
      },
    };
  }

  private processLap(kart: Kart): void {
    const previous = this.lastProgress.get(kart) ?? kart.progress;
    const current = kart.progress;
    const stage = this.checkpointStage.get(kart) ?? 0;

    if (current > 0.08 && current < 0.5) this.hasLeftStart.set(kart, true);

    // Sequential 3-sector checkpoints prevent reversing over the finish line to farm laps
    if (stage === 0 && current >= 0.2 && current < 0.55) {
      this.checkpointStage.set(kart, 1);
    } else if (stage === 1 && current >= 0.5 && current < 0.85) {
      this.checkpointStage.set(kart, 2);
    } else if (stage === 2 && current >= 0.75) {
      this.checkpointStage.set(kart, 3);
    }

    const updatedStage = this.checkpointStage.get(kart) ?? 0;
    const crossedStart = updatedStage === 3 && previous > 0.78 && current < 0.22;
    this.lastProgress.set(kart, current);
    if (crossedStart && !kart.finished) this.completeLap(kart);
  }

  private completeLap(kart: Kart): void {
    if (kart.finished) return;
    const completedLapTime = this.lapElapsedTime;
    this.checkpointStage.set(kart, 0);
    this.hasLeftStart.set(kart, false);
    if (kart === this.player) {
      this.lapTimes.push(completedLapTime);
      this.lapElapsedTime = 0;
    }
    if (kart.lap >= this.totalLaps) {
      kart.finished = true;
      kart.finishTime = this.elapsedTime;
      return;
    }
    kart.lap += 1;
  }

  private finishRace(): void {
    if (this.phase === 'results') return;
    // Intentional:结算以玩家完赛为触发点。未完赛 AI 通过 getRanking 按
    // 赛道进度排序展示"进行中"状态，而非等待所有 AI 跑完。设计上把玩家
    // 体验放在首位，多人赛的最终名次因此反映玩家冲线瞬间的场上态势。
    this.phase = 'results';
    const totalTime = Math.max(0, this.elapsedTime);
    const lapTimes = this.lapTimes.slice(0, this.totalLaps);
    const record = this.mode === 'time-trial' ? this.records.saveResult(totalTime, lapTimes, this._trackId) : null;
    this.result = { totalTime, lapTimes, ranking: this.getRanking(), record };
  }
}
