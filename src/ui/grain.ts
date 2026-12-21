/** film grain: a small canvas of noise redrawn a dozen times a second and stretched over the page */
export function startGrain(canvas: HTMLCanvasElement) {
  const w = 480, h = 270;
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = ctx.createImageData(w, h);
  const draw = () => {
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.random() * 255;
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  };
  draw();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  setInterval(draw, 80);
}
