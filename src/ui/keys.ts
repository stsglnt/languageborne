// The keys, for whoever plays with a keyboard: a small list in the corner that stays there. H folds it away (remembered).
const PREF_KEY = 'lb-keys';

const KEYS: [keys: string[], also: string, pl: string, en: string][] = [
  [['W', 'A', 'S', 'D'], 'klik', 'idź', 'walk'],
  [['Spacja'], 'trzymaj', 'biegnij', 'run'],
  [['R'], 'prawy klik', 'uderz', 'hit'],
  [['F'], '', 'latarka', 'torch'],
  [['E'], '', 'mów, usiądź', 'talk, sit'],
  [['Tab'], '', 'notatnik', 'notebook'],
  [['M'], '', 'wycisz', 'mute'],
];

export function keyHelp(host: HTMLElement) {
  const box = document.createElement('div');
  box.className = 'keys';
  box.innerHTML = `<dl>${KEYS.map(([k, also, pl, en]) => `<dt>${k.map(x => `<kbd>${x}</kbd>`).join('')}${also ? `<i>/ ${also}</i>` : ''}</dt><dd>${pl} <small lang="en">${en}</small></dd>`).join('')}</dl>
    <button type="button"><kbd>H</kbd><span></span></button>`;
  const btn = box.querySelector('button')!, label = btn.querySelector('span')!;
  let folded = false;
  try { folded = localStorage.getItem(PREF_KEY) === 'off'; } catch { /* private mode */ }
  const show = () => { box.classList.toggle('folded', folded); label.innerHTML = folded ? 'klawisze <small lang="en">keys</small>' : 'schowaj <small lang="en">hide</small>'; btn.setAttribute('aria-expanded', String(!folded)); };
  const toggle = () => { folded = !folded; try { localStorage.setItem(PREF_KEY, folded ? 'off' : 'on'); } catch { /* ok */ } show(); };
  // (no focus kept on the button: Enter and Space belong to the game)
  btn.onclick = () => { toggle(); btn.blur(); };
  addEventListener('keydown', e => {
    if (e.code !== 'KeyH' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !!(e.target as HTMLElement).closest?.('input, textarea')) return;
    if (host.classList.contains('ui-open')) return;
    toggle();
  });
  show();
  host.classList.add('hud-keys');
  host.append(box);
}
