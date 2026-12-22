import './ui/theme.css';
import './landing.css';
import { apiMode, connect, signInWithGoogle, signOut } from './platform/api';
import { clearLocal, readLocal } from './platform/sync';
import { startGrain } from './ui/grain';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
startGrain($('grain') as unknown as HTMLCanvasElement);

const play = $('play'), signin = $('signin'), guest = $('guest'), fresh = $('fresh'), who = $('who');
// Google sign-in is switched off until the shared API is set up for this site; guests save in the browser.
const SIGN_IN = false;
const goPlay = (mode?: 'guest') => { location.href = '/play/' + (mode ? '?guest=1' : ''); };

async function init() {
  const api = SIGN_IN ? await connect() : null;
  const hasLocal = !!readLocal();
  if (api) {
    play.hidden = false;
    who.innerHTML = '';
    who.append(api.email ?? '');
    const out = document.createElement('button');
    out.textContent = 'Wyloguj';
    out.onclick = async () => { await signOut(); location.reload(); };
    who.append(out);
    const me = await api.me();
    if (me?.is_owner) $('adminlink').hidden = false;
  } else {
    if (apiMode && SIGN_IN) signin.hidden = false;
    // both always there: Continue greys out until this browser has a save
    guest.hidden = false;
    guest.textContent = 'Kontynuuj';
    (guest as HTMLButtonElement).disabled = !hasLocal;
    fresh.hidden = false;
    fresh.classList.toggle('primary', !hasLocal);
    fresh.classList.toggle('ghost', hasLocal);
    if (!hasLocal) { sure = true; fresh.focus(); }
  }
}

play.onclick = () => goPlay();
// starting over asks once more (if there's a save): the second press wipes it and starts from the train
let sure = false;
fresh.onclick = () => {
  if (!sure) { sure = true; fresh.textContent = 'Na pewno? Wszystko od nowa'; return; }
  clearLocal();
  location.href = '/play/?guest=1&new=1';
};
guest.onclick = () => goPlay(apiMode ? 'guest' : undefined);
signin.onclick = () => void signInWithGoogle(location.origin + '/');
void init();
