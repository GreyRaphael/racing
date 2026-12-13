import { Kart } from '../kart/Kart';
import { GhostKart } from '../kart/GhostKart';
import { Track } from '../track/Track';

export class Minimap {
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly width: number;
  private readonly height: number;
  private points: Array<{ x: number; y: number }> = [];
  private minX = -60;
  private minZ = -60;
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;

  constructor(canvas: HTMLCanvasElement, track: Track) {
    this.ctx = canvas.getContext('2d');
    this.width = canvas.width;
    this.height = canvas.height;
    this.setTrack(track);
  }

  setTrack(track: Track): void {
    const samples = track.samples;
    if (samples.length === 0) return;

    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minZ = Number.POSITIVE_INFINITY;
    let maxZ = Number.NEGATIVE_INFINITY;

    for (let i = 0; i < samples.length; i += 3) {
      const p = samples[i].position;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }

    this.minX = minX;
    this.minZ = minZ;

    const padding = 14;
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    this.scale = Math.min((this.width - padding * 2) / spanX, (this.height - padding * 2) / spanZ);
    this.offsetX = (this.width - spanX * this.scale) * 0.5;
    this.offsetY = (this.height - spanZ * this.scale) * 0.5;

    this.points = [];
    for (let i = 0; i < samples.length; i += 4) {
      const p = samples[i].position;
      this.points.push(this.project(p.x, p.z));
    }
  }

  render(player: Kart, karts: Kart[], ghost?: GhostKart): void {
    const ctx = this.ctx;
    if (!ctx || this.points.length === 0) return;

    ctx.clearRect(0, 0, this.width, this.height);

    // Track outline
    ctx.beginPath();
    ctx.moveTo(this.points[0].x, this.points[0].y);
    for (let i = 1; i < this.points.length; i += 1) {
      ctx.lineTo(this.points[i].x, this.points[i].y);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Start line marker
    const start = this.points[0];
    ctx.fillStyle = '#ffd469';
    ctx.beginPath();
    ctx.arc(start.x, start.y, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Ghost dot
    if (ghost && ghost.group.visible && ghost.hasData) {
      const gp = this.project(ghost.position.x, ghost.position.z);
      ctx.fillStyle = '#4fe6ff';
      ctx.beginPath();
      ctx.arc(gp.x, gp.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // AI dots
    for (const kart of karts) {
      if (kart === player || kart.destroyed) continue;
      const kp = this.project(kart.position.x, kart.position.z);
      ctx.fillStyle = `#${kart.color.toString(16).padStart(6, '0')}`;
      ctx.beginPath();
      ctx.arc(kp.x, kp.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player marker
    const pp = this.project(player.position.x, player.position.z);
    ctx.fillStyle = '#ef624f';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  private project(x: number, z: number): { x: number; y: number } {
    return {
      x: this.offsetX + (x - this.minX) * this.scale,
      y: this.offsetY + (z - this.minZ) * this.scale,
    };
  }
}
