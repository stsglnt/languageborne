import './ui/theme.css';
import './landing.css';
import { apiMode, connect, signInWithGoogle, signOut } from './platform/api';
import { clearLocal, readLocal } from './platform/sync';
import { startGrain } from './ui/grain';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
startGrain($('grain') as unknown as HTMLCanvasElement);

const play = $('play'), signin = $('signin'), guest = $('guest'), fresh = $('fresh'), who = $('who');
const goPlay = (mode?: 'guest') => { location.href = '/play/' + (mode ? '?guest=1' : ''); };

let signedIn = false;

async function init() {
  const api = await connect();
  signedIn = !!api;
  const hasLocal = !!readLocal();
  if (api) {
    play.hidden = false;
    fresh.hidden = false;
    who.innerHTML = '';
    who.append(api.email ?? '');
    const out = document.createElement('button');
    out.textContent = 'Wyloguj';
    out.onclick = async () => { await signOut(); location.reload(); };
    who.append(out);
    const me = await api.me();
    if (me?.is_owner) $('admin').hidden = false;
  } else {
    if (apiMode) signin.hidden = false;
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
  location.href = signedIn ? '/play/?new=1' : '/play/?guest=1&new=1';
};
guest.onclick = () => goPlay(apiMode ? 'guest' : undefined);
signin.onclick = () => void signInWithGoogle(location.origin + '/');
void init();
