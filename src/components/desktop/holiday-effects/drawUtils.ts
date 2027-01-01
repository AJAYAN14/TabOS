export function drawHeart(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  alpha = 1
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  const s = size / 2;
  ctx.moveTo(0, s * 0.7);
  ctx.bezierCurveTo(-s * 1.4, -s * 0.4, -s * 0.8, -s * 1.4, 0, -s * 0.5);
  ctx.bezierCurveTo(s * 0.8, -s * 1.4, s * 1.4, -s * 0.4, 0, s * 0.7);
  ctx.fill();
  ctx.restore();
}

export function drawLantern(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number
): void {
  ctx.save();
  ctx.translate(x, y);
  const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, size * 2.2);
  grad.addColorStop(0, 'rgba(255, 200, 90, 0.34)');
  grad.addColorStop(1, 'rgba(255, 200, 90, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, size * 2.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#e11d48';
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 0.9, size * 1.05, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(-size * 0.38, -size * 1.18, size * 0.76, size * 0.2);
  ctx.fillRect(-size * 0.34, size * 0.98, size * 0.68, size * 0.16);
  ctx.fillRect(-1.2, size * 1.14, 2.4, size * 0.72);
  ctx.restore();
}

export function drawSkyLantern(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number
): void {
  ctx.save();
  ctx.translate(x, y);
  const g = ctx.createRadialGradient(0, size * 0.2, 1, 0, 0, size * 2.2);
  g.addColorStop(0, 'rgba(253, 186, 116, 0.5)');
  g.addColorStop(1, 'rgba(253, 186, 116, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, size * 2.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(-size * 0.65, -size * 0.75);
  ctx.lineTo(size * 0.65, -size * 0.75);
  ctx.lineTo(size * 0.45, size * 0.7);
  ctx.lineTo(-size * 0.45, size * 0.7);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.arc(0, size * 0.48, size * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawDragonBoat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  tick: number
): void {
  ctx.save();
  ctx.translate(x, y + Math.sin(tick * 0.08) * 2.5);

  ctx.fillStyle = '#10b981';
  ctx.beginPath();
  ctx.moveTo(-58, -4);
  ctx.quadraticCurveTo(0, 16, 56, -6);
  ctx.lineTo(48, 8);
  ctx.quadraticCurveTo(0, 26, -48, 8);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(46, -2);
  ctx.lineTo(66, -16);
  ctx.lineTo(74, -8);
  ctx.lineTo(58, 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.arc(64, -10, 2, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 4; i++) {
    const px = -30 + i * 20;
    ctx.fillStyle = i % 2 === 0 ? '#ef4444' : '#fde047';
    ctx.beginPath();
    ctx.arc(px, -11, 5, 0, Math.PI * 2);
    ctx.fill();
    const paddleAng = Math.sin(tick * 0.14 + i * 0.6) * 0.55;
    ctx.save();
    ctx.translate(px, -3);
    ctx.rotate(paddleAng);
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-4, 18);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

export function drawPumpkin(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  tick: number
): void {
  ctx.save();
  ctx.translate(x, y);
  const glow = 0.72 + Math.sin(tick * 0.09) * 0.2;
  const rg = ctx.createRadialGradient(0, 0, 4, 0, 0, s * 2.2);
  rg.addColorStop(0, `rgba(251,146,60,${glow * 0.34})`);
  rg.addColorStop(1, 'rgba(251,146,60,0)');
  ctx.fillStyle = rg;
  ctx.beginPath();
  ctx.arc(0, 0, s * 2.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ea580c';
  ctx.beginPath();
  ctx.ellipse(-s * 0.32, 0, s * 0.58, s * 0.72, 0, 0, Math.PI * 2);
  ctx.ellipse(s * 0.32, 0, s * 0.58, s * 0.72, 0, 0, Math.PI * 2);
  ctx.ellipse(0, 0, s * 0.52, s * 0.78, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#15803d';
  ctx.fillRect(-s * 0.1, -s * 0.95, s * 0.2, s * 0.28);

  ctx.fillStyle = `rgba(254,240,138,${glow})`;
  ctx.beginPath();
  ctx.moveTo(-s * 0.38, -s * 0.1);
  ctx.lineTo(-s * 0.22, -s * 0.3);
  ctx.lineTo(-s * 0.1, -s * 0.1);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(s * 0.1, -s * 0.1);
  ctx.lineTo(s * 0.22, -s * 0.3);
  ctx.lineTo(s * 0.38, -s * 0.1);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, s * 0.16, s * 0.32, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.fill();
  ctx.restore();
}
