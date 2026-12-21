import './ui/theme.css';
import './landing.css';
import { apiMode, connect, signInWithGoogle, signOut } from './platform/api';
import { readLocal } from './platform/sync';
import { startRain } from './ui/rain';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
startRain($('rain') as unknown as HTMLCanvasElement);

const play = $('play'), signin = $('signin'), guest = $('guest'), who = $('who');
const goPlay = (mode?: 'guest') => { location.href = '/play/' + (mode ? '?guest=1' : ''); };

async function init() {
  const api = await connect();
  const hasLocal = !!readLocal();
  if (api) {
    play.hidden = false;
    play.textContent = 'Graj · Play';
    who.innerHTML = '';
    who.append(`Signed in as ${api.email ?? 'you'}. Progress is saved to your account.`);
    const out = document.createElement('button');
    out.textContent = 'Sign out';
    out.onclick = async () => { await signOut(); location.reload(); };
    who.append(out);
    const me = await api.me();
    if (me?.is_owner) $('adminlink').hidden = false;
  } else {
    if (apiMode) signin.hidden = false;
    guest.hidden = false;
    guest.textContent = hasLocal ? 'Continue as guest' : apiMode ? 'Play as guest' : 'Play';
    who.textContent = apiMode
      ? 'Same account as Pythonborne. As a guest, progress stays in this browser.'
      : 'Local mode: progress stays in this browser.';
  }
}

play.onclick = () => goPlay();
guest.onclick = () => goPlay(apiMode ? 'guest' : undefined);
signin.onclick = () => void signInWithGoogle(location.origin + '/');
void init();
