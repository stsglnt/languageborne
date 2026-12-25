// Talk is shown like film subtitles: no box, the speaker typed small above, the Polish line in Cormorant,
// the English translation on demand. What the traveler only thinks is not talk: it stands aside in a caption box, typed. Tests come on a typed slip of paper, like a page from a case file:
// multiple choice, word order and typed answers (with a row of Polish letters for keyboards without them).
import { audio } from '../audio/audio';
import type { Content } from '../content';
import type { Test } from '../content/types';
import type { DialogueUI } from '../systems/dialogue';
import { gradeOrder, gradeTyped, shuffle, tiles } from '../systems/grading';
import { clarity, forgotten, garble, hash, jargon } from '../systems/aphasia';
import { enButton, toggleEnglish } from './english';
import { esc } from './format';
import { sheet } from './sheet';
import { clickable, pressWord } from './words';
import { tr } from '../systems/lang';
import './dialogue.css';

export class DialogueBox implements DialogueUI {
  private el: HTMLDivElement;
  /** the line on screen, for a click on one of its words */
  private said = { pl: '', en: '' };
  /** while a line is still settling into words: finishes it at once (the first key press does this) */
  private settling: (() => void) | null = null;
  open = false;
  /** ends the wait for a key at once, as if it had been pressed */
  private release: (() => void) | null = null;
  private hurried = false;

  /** the scene the lines belong to was skipped: the one on screen goes, and the rest of them are not shown, until `false` */
  hurry(on: boolean) { this.hurried = on; if (on) { this.settling?.(); this.release?.(); } }

  constructor(host: HTMLElement, private c: Content) {
    this.el = document.createElement('div');
    this.el.className = 'dlg';
    this.el.hidden = true;
    host.append(this.el);
  }

  private frame(speaker: string, body: string, foot = '', kind: '' | 'slip' | 'thought' | 'asks' = '') {
    this.open = true;
    this.el.hidden = false;
    this.el.className = `dlg ${kind}`.trim();
    this.el.innerHTML = `
      <div class="dlg-card">
        <div class="dlg-who">${esc(speaker)}</div>
        ${body}
      </div>
      <div class="dlg-foot">${foot}${enButton()}</div>`;
  }

  private en(text: string) { return text ? `<div class="en" lang="en">${esc(text)}</div>` : ''; }

  /** resolve on click, Space, Enter or E; T toggles the translation */
  private waitKey(extra: (e: KeyboardEvent) => boolean = () => false): Promise<void> {
    return new Promise(resolve => {
      let over = false;
      const done = () => { over = true; this.release = null; removeEventListener('keydown', onKey, true); this.el.removeEventListener('click', onClick); audio.play('tick'); resolve(); };
      const go = () => { if (this.settling) this.settling(); else done(); };
      const onKey = (e: KeyboardEvent) => {
        if (e.code === 'KeyT') { e.preventDefault(); e.stopPropagation(); toggleEnglish(); return; }
        // (a key still held from running, or from the last answer, must not turn the page unread)
        if (['Space', 'Enter', 'KeyE', 'NumpadEnter'].includes(e.code) || extra(e)) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) go(); }
      };
      const onClick = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('button') && !pressWord(e.target, this.said.pl, this.said.en)) go(); };
      // let the key that opened the dialogue go up first
      this.release = done;
      setTimeout(() => { if (over) return; addEventListener('keydown', onKey, true); this.el.addEventListener('click', onClick); }, 120);
    });
  }

  async line(speaker: string, pl: string, en: string, script?: 'garbled') {
    if (this.hurried) return;
    if (script === 'garbled') {
      // someone who has lost their words: fluent nonsense and one word they keep coming back to;
      // beneath, in English, what the traveler makes of it
      this.frame(speaker, `<div class="pl jargon">${esc(forgotten(pl, speaker))}</div><div class="gloss" lang="en">${esc(en)}</div>`, '<span class="dlg-next">▸</span>');
      await this.waitKey();
      return;
    }
    // a line without a speaker is his inner monologue; what he says aloud looks like anybody's talk
    const thought = !speaker, own = thought || speaker === tr('Ty');
    this.frame(thought ? tr('w myślach') : speaker, `<div class="pl"></div>${this.en(en)}`, '<span class="dlg-next">▸</span>', thought ? 'thought' : '');
    const el = this.el.querySelector<HTMLElement>('.pl')!;
    this.said = { pl, en };
    el.innerHTML = clickable(pl);
    const c = clarity();
    if (own) this.slip(el, pl, c);
    else if (speaker !== tr('Kartka z dziennika')) this.settle(el, pl, c, speaker);
    await this.waitKey();
    this.settling?.();
  }

  /** a flashback: the page is fetched first, so it never opens on an empty frame (but nobody waits for it for ever) */
  async picture(image: string, pl: string, en: string) {
    if (this.hurried) return;
    const img = Object.assign(new Image(), { src: image });
    await Promise.race([img.decode().catch(() => {}), new Promise(r => setTimeout(r, 6000))]);
    this.el.hidden = true;
    this.open = true;
    await sheet(document.body, [{ image, pl, en }]);
  }

  /** people's words arrive broken and settle into Polish, word by word; the lower the clarity, the longer it takes */
  private settle(el: HTMLElement, pl: string, c: number, salt: string) {
    if (c >= 0.85) return;
    const from = Math.max(0, c - 0.2), ms = 350 + 1300 * ((0.85 - c) / 0.85), t0 = performance.now();
    let raf = 0;
    const stop = () => { cancelAnimationFrame(raf); el.innerHTML = clickable(pl); this.settling = null; };
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      el.textContent = garble(pl, k >= 1 ? 1 : from + (1 - from) * k * k, salt);
      if (k < 1) raf = requestAnimationFrame(step); else stop();
    };
    this.settling = stop;
    step();
  }

  /** while the traveler is still far from himself, one word of his own comes out wrong; he stops and corrects it */
  private slip(el: HTMLElement, pl: string, c: number) {
    const words = [...pl.matchAll(/\p{L}{4,}/gu)];
    if (c >= 0.5 || !words.length || hash(pl) % 3 === 0) return;
    const w = words[hash(pl) % words.length];
    const at = w.index!, wrong = jargon(w[0], hash(w[0]));
    el.innerHTML = `${esc(pl.slice(0, at))}<span class="slip">${esc(wrong)}</span>${esc(pl.slice(at + w[0].length))}`;
    const timer = setTimeout(() => stop(), 900);
    const stop = () => { clearTimeout(timer); el.innerHTML = clickable(pl); this.settling = null; };
    this.settling = stop;
  }

  choose(options: { pl: string; en: string }[], ask?: { pl: string; en: string }): Promise<number> {
    const q = ask ? `<div class="pl">${esc(ask.pl)}</div>${this.en(ask.en)}` : '';
    this.frame('', `${q}<div class="opts">${options.map((o, i) => `<button class="opt" data-i="${i}"><b>${i + 1}</b>${esc(o.pl)}${this.en(o.en)}</button>`).join('')}</div>`, '', ask ? 'asks' : '');
    return this.pickButton(options.length);
  }

  private pickButton(n: number): Promise<number> {
    return new Promise(resolve => {
      const finish = (i: number) => { removeEventListener('keydown', onKey, true); audio.play('tick'); resolve(i); };
      const onKey = (e: KeyboardEvent) => {
        const k = Number(e.key);
        if (k >= 1 && k <= n) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) finish(k - 1); }
        if (e.code === 'KeyT') { e.preventDefault(); e.stopPropagation(); toggleEnglish(); }
      };
      addEventListener('keydown', onKey, true);
      this.el.querySelectorAll<HTMLButtonElement>('.opt').forEach(b => { b.onclick = () => finish(Number(b.dataset.i)); });
    });
  }

  private head(t: Test) {
    return `<div class="pl">${esc(t.prompt)}</div><div class="en hint" hidden>${esc(t.hint)}</div>`;
  }

  private hintButton() {
    const h = this.el.querySelector<HTMLElement>('.hint');
    const b = this.el.querySelector<HTMLButtonElement>('[data-hint]');
    if (b && h) b.onclick = e => { e.stopPropagation(); h.hidden = false; b.disabled = true; };
  }

  async test(t: Test): Promise<boolean> {
    const foot = t.secret ? '' : `<button class="dlg-hint" data-hint>${tr('podpowiedź')}</button>`;
    let ok: boolean, expected: string, exact = true;
    if (t.type === 'choice') {
      const order = shuffle(t.options.map((o, i) => ({ o, i })));
      this.frame(tr('Sprawdzian'), `${this.head(t)}<div class="opts">${order.map((x, k) => `<button class="opt" data-i="${k}"><b>${k + 1}</b>${esc(x.o)}</button>`).join('')}</div>`, foot, 'slip');
      this.hintButton();
      const pick = await this.pickButton(order.length);
      ok = order[pick].i === 0;
      expected = t.options[0];
    } else if (t.type === 'order') {
      const r = await this.orderTest(t, foot);
      ok = r.ok; expected = r.expected;
    } else {
      const r = await this.typedTest(t, foot);
      ok = r.ok; expected = r.expected; exact = r.exact;
    }
    await this.verdict(ok, exact, t.secret && !ok ? null : expected, t.explain, t.noted);
    return ok;
  }

  private orderTest(t: Extract<Test, { type: 'order' }>, foot: string) {
    const bank = shuffle([...tiles(t.answer), ...(t.extra ?? [])].map((w, i) => ({ w, i })));
    const picked: number[] = [];
    this.frame(tr('Sprawdzian'), `${this.head(t)}<div class="picked" data-picked></div><div class="bank" data-bank></div>`,
      `${foot}<button class="dlg-check" data-check disabled>${tr('sprawdź')}</button>`, 'slip');
    this.hintButton();
    const P = this.el.querySelector<HTMLElement>('[data-picked]')!, B = this.el.querySelector<HTMLElement>('[data-bank]')!;
    const check = this.el.querySelector<HTMLButtonElement>('[data-check]')!;
    const draw = () => {
      P.innerHTML = picked.length ? picked.map((k, n) => `<button class="tile" data-n="${n}">${esc(bank[k].w)}</button>`).join('') : '';
      B.innerHTML = bank.map((x, k) => `<button class="tile" data-k="${k}" ${picked.includes(k) ? 'disabled' : ''}>${esc(x.w)}</button>`).join('');
      P.querySelectorAll<HTMLButtonElement>('[data-n]').forEach(b => { b.onclick = () => { picked.splice(Number(b.dataset.n), 1); draw(); }; });
      B.querySelectorAll<HTMLButtonElement>('[data-k]').forEach(b => { b.onclick = () => { picked.push(Number(b.dataset.k)); audio.play('type'); draw(); }; });
      check.disabled = picked.length === 0;
    };
    draw();
    return new Promise<{ ok: boolean; expected: string }>(resolve => {
      const finish = () => { removeEventListener('keydown', onKey, true); resolve(gradeOrder(picked.map(k => bank[k].w), t.answer, t.also)); };
      const onKey = (e: KeyboardEvent) => {
        if (e.code === 'Backspace' && picked.length) { e.preventDefault(); picked.pop(); draw(); }
        if ((e.code === 'Enter' || e.code === 'NumpadEnter') && picked.length) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) finish(); }
        const k = Number(e.key);
        if (k >= 1 && k <= bank.length && !picked.includes(k - 1)) { picked.push(k - 1); audio.play('type'); draw(); }
      };
      addEventListener('keydown', onKey, true);
      check.onclick = finish;
    });
  }

  private typedTest(t: Extract<Test, { type: 'typed' }>, foot: string) {
    const letters = Object.keys(this.c.meta.diacritics);
    // the words to answer with, in their base form: the form is the question, not which words are wanted
    const words = t.use ?? t.oneOf;
    const given = words ? `<div class="given"><span>${t.use ? tr('Użyj:') : tr('Wybierz jedno:')}</span> ${words.map(w => `<b>${esc(w)}</b>`).join('&nbsp;· ')}
      ${this.en(t.use ? 'Use this, in the right form.' : 'Pick one, in the right form if it needs to change.')}</div>` : '';
    this.frame(tr('Sprawdzian'), `${this.head(t)}${given}
      <form class="typed" data-form autocomplete="off"><input data-input lang="${this.c.meta.code}" autocapitalize="off" spellcheck="false" placeholder="${tr('po polsku…')}"></form>
      <div class="letters">${letters.map(l => `<button class="tile small" data-l="${l}">${l}</button>`).join('')}</div>`,
      `${foot}<button class="dlg-check" data-check>${tr('sprawdź')}</button>`, 'slip');
    this.hintButton();
    const input = this.el.querySelector<HTMLInputElement>('[data-input]')!;
    setTimeout(() => input.focus(), 50);
    this.el.querySelectorAll<HTMLButtonElement>('[data-l]').forEach(b => {
      b.onclick = e => {
        e.preventDefault();
        const s = input.selectionStart ?? input.value.length, en = input.selectionEnd ?? s;
        input.value = input.value.slice(0, s) + b.dataset.l + input.value.slice(en);
        input.focus();
        input.setSelectionRange(s + 1, s + 1);
      };
    });
    return new Promise<{ ok: boolean; exact: boolean; expected: string }>(resolve => {
      const finish = (e?: Event) => {
        e?.preventDefault();
        if (!input.value.trim()) return;
        const v = gradeTyped(input.value, t.answers, this.c.meta.diacritics);
        input.blur();
        resolve({ ok: v.ok, exact: v.ok ? v.exact : true, expected: v.expected });
      };
      this.el.querySelector<HTMLFormElement>('[data-form]')!.onsubmit = finish;
      this.el.querySelector<HTMLButtonElement>('[data-check]')!.onclick = finish;
    });
  }

  private async verdict(ok: boolean, exact: boolean, expected: string | null, explain?: string, noted = false) {
    audio.play(ok ? 'good' : 'bad');
    const body = ok
      ? `<div class="stamp good">${noted ? tr('Zapisano') : tr('Zgadza się')}</div>${exact ? '' : `<div class="note">${tr('Pisownia:')} <b>${esc(expected ?? '')}</b></div>`}`
      : `<div class="stamp bad">${tr('Błąd')}</div>${expected === null ? '' : `<div class="note">${tr('Poprawnie:')} <b>${esc(expected)}</b></div>`}${explain ? `<div class="note muted">${esc(explain)}</div>` : ''}`;
    this.frame(tr('Sprawdzian'), body, '<span class="dlg-next">▸</span>', 'slip');
    await this.waitKey();
  }

  close() {
    this.open = false;
    this.el.hidden = true;
    this.el.innerHTML = '';
  }
}
