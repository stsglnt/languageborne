// The English under the Polish: off until the player turns it on, then on everywhere until they turn it off.
// Whatever is a translation carries lang="en"; game.css hides those while <html> lacks the class `en-on`.
const KEY = 'lb-english';
const root = document.documentElement;

export const englishOn = () => root.classList.contains('en-on');

function show(on: boolean) {
  root.classList.toggle('en-on', on);
  document.querySelectorAll('[data-en]').forEach(b => b.setAttribute('aria-pressed', String(on)));
}

export function toggleEnglish() {
  show(!englishOn());
  try { localStorage.setItem(KEY, englishOn() ? '1' : '0'); } catch { /* ok */ }
}

/** the "en" button, as HTML; a press anywhere on one is handled below */
export const enButton = (cls = '') => `<button type="button" class="en-btn ${cls}" data-en aria-pressed="${englishOn()}" aria-label="English translation" title="English">en</button>`;

try { show(localStorage.getItem(KEY) === '1'); } catch { show(false); }
// before anything behind the button hears of it (a click would turn the page)
addEventListener('click', e => {
  const b = (e.target as Element | null)?.closest?.<HTMLElement>('[data-en]');
  if (!b) return;
  e.stopPropagation();
  toggleEnglish();
  b.blur();
}, true);
