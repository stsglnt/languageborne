import './ui/theme.css';
import './landing.css';
import { apiMode, connect, signInWithGoogle, signOut } from './platform/api';
import { clearLocal, readLocal } from './platform/sync';
import { lang as remembered, rememberLang, type Lang } from './systems/lang';
import { startGrain } from './ui/grain';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
startGrain($('grain') as unknown as HTMLCanvasElement);

/** the start screen speaks the language that is about to be learned */
const TEXT = {
  pl: { quote: 'Miasto zapomniało swoje słowa.', play: 'Graj', go: 'Kontynuuj', fresh: 'Nowa gra', sure: 'Na pewno? Wszystko od nowa', out: 'Wyloguj', music: 'Muzyka', tracks: 'utwory', people: 'Postacie', cat: 'Kot' },
  fr: { quote: 'La ville a oublié ses mots.', play: 'Jouer', go: 'Continuer', fresh: 'Nouvelle partie', sure: 'Sûr\u00a0? Tout recommence à zéro', out: 'Se déconnecter', music: 'Musique', tracks: 'morceaux', people: 'Personnages', cat: 'Chat' },
} satisfies Record<Lang, Record<string, string>>;
let lang: Lang = remembered;

const play = $('play'), signin = $('signin'), guest = $<HTMLButtonElement>('guest'), fresh = $('fresh'), who = $('who');
const out = document.createElement('button');
const goPlay = (...extra: string[]) => { rememberLang(lang); location.href = '/play/?' + [`lang=${lang}`, ...extra].join('&'); };

/** null until it is known whether somebody is signed in */
let signedIn: boolean | null = null;
/** starting over asks once more (if there's a save): the second press wipes it and starts from the train */
let sure = false;

/** the texts, and what this browser has saved, for the language that is picked. Each has a save of its own */
function show() {
  const t = TEXT[lang], hasLocal = !!readLocal(lang);
  document.documentElement.lang = lang;
  $('quote').lang = lang;
  $('quote').textContent = t.quote;
  document.querySelectorAll<HTMLElement>('[data-t]').forEach(e => { e.textContent = t[e.dataset.t as keyof typeof t]; });
  play.textContent = t.play;
  guest.textContent = t.go;
  fresh.textContent = t.fresh;
  out.textContent = t.out;
  sure = false;
  if (signedIn !== false) return;
  // both always there: Continue greys out until this browser has a save
  guest.disabled = !hasLocal;
  fresh.classList.toggle('primary', !hasLocal);
  fresh.classList.toggle('ghost', hasLocal);
  sure = !hasLocal;
}

const picks = [...document.querySelectorAll<HTMLInputElement>('#langs input')];
picks.forEach(i => { i.checked = i.value === lang; i.onchange = () => { lang = i.value as Lang; rememberLang(lang); show(); }; });
show();

async function init() {
  const api = await connect();
  signedIn = !!api;
  if (api) {
    play.hidden = false;
    fresh.hidden = false;
    who.innerHTML = '';
    who.append(api.email ?? '');
    out.onclick = async () => { await signOut(); location.reload(); };
    who.append(out);
    const me = await api.me();
    if (me?.is_owner) $('admin').hidden = false;
  } else {
    if (apiMode) signin.hidden = false;
    guest.hidden = false;
    fresh.hidden = false;
    show();
    if (!readLocal(lang)) fresh.focus();
  }
}

play.onclick = () => goPlay();
fresh.onclick = () => {
  if (!sure) { sure = true; fresh.textContent = TEXT[lang].sure; return; }
  clearLocal(lang);
  if (signedIn) goPlay('new=1'); else goPlay('guest=1', 'new=1');
};
guest.onclick = () => (apiMode ? goPlay('guest=1') : goPlay());
signin.onclick = () => { rememberLang(lang); void signInWithGoogle(location.origin + '/'); };
void init();
