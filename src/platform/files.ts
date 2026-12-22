// Big files (models, motion), fetched once and shared: the loading screen asks for them first and counts the bytes,
// and whoever builds something from them later gets the same download.
const got = new Map<string, Promise<ArrayBuffer>>();

/** the file's bytes; `onPart` hears how much of it has arrived, 0..1 */
export function file(url: string, onPart?: (k: number) => void): Promise<ArrayBuffer> {
  let p = got.get(url);
  if (!p) {
    p = read(url, onPart);
    // a failed download may be tried again; a finished one is let go once it has been used (the browser keeps its copy)
    p.catch(() => got.delete(url));
    got.set(url, p);
  }
  return p;
}
export const release = (url: string) => { got.delete(url); };

async function read(url: string, onPart?: (k: number) => void): Promise<ArrayBuffer> {
  // while a new version is being published a file may be missing for a moment, and the browser may even have kept that
  // answer (a web page instead of the file): ask again, past its cache
  const good = (r: Response) => r.ok && !r.headers.get('content-type')?.includes('text/html');
  let r = await fetch(url);
  for (let n = 1; n <= 3 && !good(r); n++) {
    await new Promise(next => setTimeout(next, n * 700));
    r = await fetch(url, { cache: 'reload' });
  }
  if (!good(r)) throw new Error(`${r.status} for ${url}`);
  const size = Number(r.headers.get('content-length')) || 0;
  if (!onPart || !size || !r.body) return r.arrayBuffer();
  const parts: Uint8Array[] = [], reader = r.body.getReader();
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    n += value.length;
    onPart(Math.min(1, n / size));
  }
  const all = new Uint8Array(n);
  let at = 0;
  for (const v of parts) { all.set(v, at); at += v.length; }
  return all.buffer;
}
