/** a light 2D rain for the landing and admin pages (the game draws its own 3D rain) */
export function startRain(canvas: HTMLCanvasElement, density = 0.00012) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let drops: { x: number; y: number; v: number; l: number }[] = [];
  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(innerWidth * innerHeight * density);
    drops = Array.from({ length: n }, () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, v: 9 + Math.random() * 9, l: 10 + Math.random() * 14 }));
  };
  resize();
  addEventListener('resize', resize);
  const frame = () => {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.strokeStyle = 'rgba(190, 210, 255, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const d of drops) {
      ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - d.l * 0.18, d.y + d.l);
      d.y += d.v; d.x -= d.v * 0.18;
      if (d.y > innerHeight) { d.y = -20; d.x = Math.random() * (innerWidth + 100); }
    }
    ctx.stroke();
    if (!reduce) requestAnimationFrame(frame);
  };
  frame();
}
