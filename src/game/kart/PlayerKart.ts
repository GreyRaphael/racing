import { clamp, damp } from '../constants';
import { Track } from '../track/Track';
import { InputState } from '../systems/InputSystem';
import { Kart } from './Kart';

const BASE_MAX_SPEED = 28;
const TIER1_CHARGE = 0.7;
const TIER2_CHARGE = 1.4;

export class PlayerKart extends Kart {
  driftCharge = 0;

  constructor(track: Track) {
    super('你', 0xef624f, track);
  }

  get driftTier(): 0 | 1 | 2 {
    if (this.driftCharge >= TIER2_CHARGE) return 2;
    if (this.driftCharge >= TIER1_CHARGE) return 1;
    return 0;
  }

  override resetRaceState(): void {
    super.resetRaceState();
    this.driftCharge = 0;
  }

  update(delta: number, input: InputState, canDrive: boolean): void {
    const steerInput = Number(input.right) - Number(input.left);
    this.steering = canDrive ? steerInput : 0;
    const wasDrifting = this.isDrifting;
    // Keep the state observable as soon as the handbrake is engaged at a moving speed;
    // steering still changes the handling through the reduced drift resistance below.
    this.isDrifting = canDrive && input.drift && (Math.abs(this.speed) > 0.15 || Math.abs(steerInput) > 0);

    if (!canDrive) {
      this.speed = 0;
      this.driftCharge = 0;
      this.boostTimer = 0;
      this.boostStrength = 0;
      this.boostSource = 'none';
      this.boostPadCooldown = 0;
      this.integrate(delta, -8, BASE_MAX_SPEED);
      this.speed = 0;
      this.updateTrackQuery();
      return;
    }

    // Accumulate drift mini-turbo charge while carving corners at speed, release for boost
    if (this.isDrifting && Math.abs(this.speed) > 8 && Math.abs(steerInput) > 0) {
      this.driftCharge = Math.min(2.0, this.driftCharge + delta);
    } else if (wasDrifting && !this.isDrifting) {
      if (this.driftCharge >= TIER2_CHARGE) {
        this.applyBoost(1.2, 8.5, 5.5, 'drift');
      } else if (this.driftCharge >= TIER1_CHARGE) {
        this.applyBoost(0.75, 5.5, 3.5, 'drift');
      }
      this.driftCharge = 0;
    } else if (!this.isDrifting) {
      this.driftCharge = Math.max(0, this.driftCharge - delta * 2.5);
    }

    this.updateBoostTimers(delta);

    const surface = this.track.config.surface;
    const effectiveMaxSpeed = BASE_MAX_SPEED + this.boostStrength;

    if (input.throttle) this.speed += (19 * surface.accelMultiplier + (this.boostTimer > 0 ? 10 : 0)) * delta;
    if (input.brake) {
      if (this.speed > 0.8) this.speed -= 27 * delta;
      else this.speed -= 8 * delta;
    }

    const driftTarget = this.isDrifting
      ? steerInput * Math.max(2, Math.abs(this.speed) * 0.42) * surface.driftSteerResponse
      : 0;
    const nonDriftGrip = 11 * (surface.lateralGrip / 9) * (this.isOffRoad ? surface.offRoadGripFactor : 1);
    this.lateralVelocity = damp(this.lateralVelocity, driftTarget, this.isDrifting ? 4 : nonDriftGrip, delta);

    const baseResistance = this.isDrifting ? 0.55 : surface.rollingDrag;
    const offRoadDrag = this.isOffRoad ? surface.offRoadDrag : 0;
    const drag = (!input.throttle && !input.brake ? baseResistance : baseResistance * 0.25) + offRoadDrag;
    this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), drag * delta);
    this.speed = clamp(this.speed, -8, effectiveMaxSpeed);
    this.integrate(delta, -8, effectiveMaxSpeed);
    this.updateTrackQuery();
  }
}
