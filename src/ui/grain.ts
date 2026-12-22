/** film grain: a small canvas of noise moved about a dozen times a second and stretched over the page. White dots of every
 *  strength: that looks the same as blending grey ones as light, which would make the browser mix the whole page every frame */
export function startGrain(canvas: HTMLCanvasElement) {
  const w = 480, h = 270, spare = 64;
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = ctx.createImageData(w + spare, h + spare), d = img.data;
  for (let i = 0; i < d.length; i += 4) { d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = Math.random() * 255; }
  const draw = () => ctx.putImageData(img, -Math.floor(Math.random() * spare), -Math.floor(Math.random() * spare));
  draw();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  setInterval(draw, 80);
}
