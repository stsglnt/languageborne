// The owner's admin page: who has played Languageborne and their language stats, plus every sign-in across
// both games. The server answers only the owner (OWNER_EMAIL, verified Google sign-in); everyone else gets a 404,
// so this page shows nothing to anyone else. Read only.
import './ui/theme.css';
import './admin.css';
import { apiMode, connect, signInWithGoogle, type AdminLbRow, type AdminPlayer } from './platform/api';
import { ago, duration, esc, when } from './ui/format';

const app = document.getElementById('app')!;

function lbTable(rows: AdminLbRow[]): string {
  if (!rows.length) return '<p class="muted">Nobody has played Languageborne yet.</p>';
  return `<div class="wrap"><table><thead><tr>
    <th>Player</th><th>Last played</th><th>Lang</th><th class="num">Words</th><th class="num">Tests ✓</th><th class="num">Tests ✗</th>
    <th class="num">Deaths</th><th class="num">Bosses</th><th class="num">Time</th><th class="opt">Region</th><th class="opt">First played</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td>${esc(r.email || '(no email)')}</td>
      <td>${esc(ago(r.last_seen))}<br><small>${esc(when(r.last_seen))}</small></td>
      <td>${esc(r.lang.toUpperCase())} ${esc(r.level)}</td>
      <td class="num">${r.words_learned}</td><td class="num ok">${r.tests_passed}</td><td class="num bad">${r.tests_failed}</td>
      <td class="num">${r.deaths}</td><td class="num">${r.bosses_beaten}</td><td class="num">${esc(duration(r.seconds_played))}</td>
      <td class="opt">${esc(r.region || '—')}</td><td class="opt"><small>${esc(when(r.first_seen))}</small></td></tr>`).join('')}
  </tbody></table></div>`;
}

function signInTable(rows: AdminPlayer[]): string {
  return `<div class="wrap"><table><thead><tr><th>Account</th><th>Last seen (either game)</th><th class="opt">First seen</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td>${r.guest ? '<span class="muted">Guest (Pythonborne)</span>' : esc(r.email || '(no email)')}</td>
      <td>${esc(ago(r.last_seen))}<br><small>${esc(when(r.last_seen))}</small></td><td class="opt"><small>${esc(when(r.first_seen))}</small></td></tr>`).join('')}
  </tbody></table></div>`;
}

const totals = (rows: AdminLbRow[]) => {
  const sum = (k: keyof AdminLbRow) => rows.reduce((a, r) => a + (r[k] as number), 0);
  const tests = sum('tests_passed') + sum('tests_failed');
  return `<div class="cards">
    <div><b>${rows.length}</b><span>players</span></div>
    <div><b>${sum('words_learned')}</b><span>words learned</span></div>
    <div><b>${tests ? Math.round((100 * sum('tests_passed')) / tests) : 0}%</b><span>tests passed (${tests})</span></div>
    <div><b>${sum('deaths')}</b><span>deaths</span></div>
    <div><b>${esc(duration(sum('seconds_played')))}</b><span>played</span></div></div>`;
};

async function render() {
  if (!apiMode) { app.innerHTML = '<h1>Admin</h1><p class="muted">This build has no server configured (local mode).</p>'; return; }
  const api = await connect();
  if (!api) {
    app.innerHTML = '<h1>Admin</h1><p class="muted">Sign in to continue.</p><button class="btn primary" id="in">Sign in with Google</button>';
    document.getElementById('in')!.onclick = () => void signInWithGoogle();
    return;
  }
  app.innerHTML = '<h1>Admin</h1><p class="muted">Loading… (the free server can take up to a minute to wake up)</p>';
  const [lb, players] = await Promise.all([api.adminLb(), api.adminPlayers()]);
  if (!lb || !players) { app.innerHTML = '<h1>Admin</h1><p class="muted">Nothing here.</p><p><a href="/">Back to the game</a></p>'; return; }
  app.innerHTML = `<h1>Admin</h1>
    <section><h2>Languageborne players</h2>${totals(lb)}${lbTable(lb)}
      <p class="note muted">Stats are counted by the server from what the game reports. Time counts only while the tab is visible. Words and bosses count once each.</p></section>
    <section><h2>Sign-ins (shared with Pythonborne)</h2>
      <p class="muted">${players.filter(p => !p.guest).length} accounts, most recent first.</p>${signInTable(players)}</section>
    <p><a href="/">Back to the game</a></p>`;
}

void render();
