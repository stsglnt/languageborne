# Sprawa: Cisza — the hidden story (design plan)

Status: built, 2026-12-21 (branch `twist`). Replaces "an occupier came from the sky" as the world's premise.

## 0. The secret (never stated before the roof)

Adam Wolski, a translator (ten languages; "panie doktorze" because he has a PhD), had a **left-hemisphere stroke at 14:37**
and is on an ICU table in a Warsaw hospital whose window faces the Palace of Culture. He has **aphasia**: he lost his
languages. The whole game is the inside of his recovery. The levels A1 → B2 are, literally, the stages of getting
language back, and every district is a stage.

He doesn't know any of this. Like Teddy Daniels in *Shutter Island*, he believes he's a **detective called to a city to
solve a case**. The player believes it too. The game never lies outright. It only lets him explain the strange things the
wrong way, and plants enough "wrong" details that a second playthrough reads completely differently.

Clinical anchor (so it rings true, without lecturing):
- **Wernicke-type jargon**: fluent speech made of non-words → how the townsfolk talk at first.
- **Phonemic paraphasias** (`bilot` for `bilet`) → the middle stage.
- **Perseveration** (one word stuck, repeated) → the forgotten bosses.
- **Anosognosia**: the patient doesn't notice that *his own* speech is broken. He thinks everyone else forgot.
  **This is the core trick**: the city isn't garbled. *He* is.
- **Orientation questions** a neurologist asks on waking (name? where? what day?) → the final test.

## 1. What the player is told: the false case

**New prologue** (over black, typed, noir), replacing the sky lines:

1. „Dostałem list bez znaczka i bez adresu.” — *I got a letter with no stamp and no address.*
2. „Pięć słów: „Przyjedź. Miasto zapomina słowa. Potrzebujemy pana.”” — *"Come. The city is forgetting words. We need you."*
3. „Podpis: jedna litera. L.” — *Signed with one letter. L.*
4. „Nie pamiętam, jak wsiadłem do pociągu. Pamiętam tylko, że jestem dobry w szukaniu słów.” — *I don't remember getting on the train. I only remember I'm good at finding words.*

The notebook opens with a master case, always first:

- **Sprawa: Cisza** (*The Case of the Silence*): "Ktoś mnie wezwał. Miasto zapomina słowa. Kto? Dlaczego? I kim jest L.?"
  It stays open until the roof. Its note line changes as clues are found (see §4), like a detective's running theory.

**The red herring: LEKSYKON.** It stays in the game, but only as a **rumour** that people and graffiti push: a machine in
the Palace that "took the words". The detective chases it the way Teddy chases the lighthouse. The diary pages build
the theory ("I built the machine, I'm guilty"), which is the mind's own story for losing his languages.
On the roof there is **no machine**: only a light, too white, and a rhythm.

The **occupier is removed**: no aliens, no toki pona, no "one language" slogans. Enemies are no longer
"Strażnik LEKSYKONU" but nameless *Milczący* (the Silent): shapes in coats that only hum.

## 2. The language decay system ("klarowność")

One number, **clarity** `c ∈ [0, 1]`, drives how broken all text is. It comes from progress, declared in data:

```yaml
# quests.yaml
recovery:
  start: 0.08          # Centralna, first minute: almost pure jargon
  flags: [centralna.met-kiosk, centralna.boss-down, centralna.ola-done, srodmiescie.bridge-open, srodmiescie.zosia-done,
          praga.ryszard-done, praga.depot-boss-down, praga.radio-on, stare.marta-done, stare.archive-down,
          defilad.lis-done, defilad.key-made]
```

`c = start + (1 - start) * set/total`. Rough feel: Centralna 0.1–0.3, Śródmieście 0.3–0.45, Praga 0.45–0.7,
Stare Miasto 0.7–0.85, Plac Defilad 0.85–0.95, the roof 1.0.

A deterministic **aphasia filter** `garble(text, c, seed)` (pure function, unit tested) rewrites Polish word by word.
The seed comes from the text, so a sign reads the same every visit until clarity changes:

| c | what a word becomes | example (`WYJŚCIE DO MIASTA`) |
|---|---|---|
| < 0.25 | **jargon**: a Polish-sounding non-word of the same length (Polish consonant clusters, real diacritics) | `CZYŁNOŚ RO WIEDSZA` |
| 0.25–0.55 | mix of jargon and **paraphasias** (two letters swapped, one consonant replaced by a near one) | `WYJŚCZE DO MAISTA` |
| 0.55–0.85 | most words right, one **paraphasia** here and there; short words always right | `WYJŚCIE DO MIATSA` |
| > 0.85 | correct | `WYJŚCIE DO MIASTA` |

Rules: keep punctuation and case, never garble numbers (codes must stay solvable), words of ≤ 2 letters
survive from 0.25 up, and the chance a word is right ramps with `c` (a stable per-word threshold, so letters
"settle" one word at a time as you progress, never reshuffling at random).

Where it applies:

1. **Signs, neon and screens.** All of them are Polish source text now (the toki pona slogans become Polish), drawn
   through `garble` at the current clarity when the map is built. Chalk (`kind: chalk`) is **always readable**: it is
   the words he still has. In the old story it was the society's; now it's his own handwriting (a late clue).
2. **People's lines.** The teaching text must stay correct, so each NPC line **starts garbled and resolves**: the
   letters settle left to right into real Polish. At low clarity this takes ~1 s and starts as full jargon. By Praga
   it's a flicker on a few words, and by the Old Town it's gone. A key press skips it. People "slowly speak more
   correctly", and the player still reads proper Polish.
3. **The forgotten** (Marek, Henryk, Witold, the bridge terminal): they replace `script: occupier`
   with `script: garbled`. They always show full jargon plus **perseveration** (one word stuck: „bilet bilet bilet”),
   with the traveler's guess beneath, as the glyph lines had. Restoring them still switches them to clean Polish.
4. **His own voice** (`by: ty`, the typed lines): while `c < 0.5` the typing sometimes **writes a wrong word, stops,
   deletes it** and types the right one. Players read it as noir hesitation. On a second run it's the anosognosia showing.

## 3. The bleed-through: hospital details hidden in the city

Each one has an innocent reading. They get more frequent and more explicit with clarity.

| Where | Detail | Innocent reading | Truth |
|---|---|---|---|
| Everywhere | Every clock shows **14:37** | the city stopped | time of the stroke |
| Rest spots | the rest line gains a steady **beep** at Praga+ ("Coś piszczy równo. Jak zegar, tylko szybciej.") | neon hum | heart monitor |
| Rain | never stops ("Tu zawsze pada.") | noir | IV drip |
| Palace mast | red rings climb in a pulse, ~70/min | transmitter | drip stand, drop after drop |
| The giant | its red visor beats at ~72/min, faintly in Śródmieście, clearer in Praga, plainly on the roof | a guard watching the city | the monitor by his bed |
| Death | **white flash**, a flat tone, then a *thump* and the respawn. Later deaths add a garbled voice that resolves with clarity: „…tracimy go… raz, dwa, trzy…” | stylised death | resuscitation |
| Centralna | Marek's notebook: "Peron 1. Pociąg stoi. Nikt nie wysiada." | creepy station | ambulance bay |
| Centralna | Pani Ola's PA, once fixed, reads a train list **and** one line that doesn't fit: „Pani doktor, proszę na salę trzecią.” (no name: L. stays open until Plac Defilad) | odd announcement | hospital paging |
| Śródmieście | Pani Krysia mops the same tile and says "Musi być czysto. Tu wszystko musi być czyste." | cleaner | sterile ward |
| Praga | Radio Praga, once on, hisses numbers between songs: „…ciśnienie sto czterdzieści na dziewięćdziesiąt…” | a code broadcast (he writes it down as a clue!) | vitals |
| Stare Miasto | Witold's archive holds a card: „Karta nr 4471. Wolski A. Przyjęty 14:37. Lewa półkula.” | a police record, a file on him: the case gets personal | patient chart |
| Stare Miasto | Pani Irena once drew him too: „Narysowałam pana wczoraj. Leżał pan i patrzył w sufit.” | she's confused | she's a visitor? A nurse? |
| Plac Defilad | Dr Lis asks him orientation questions as small talk: „Jaki mamy dzień? A rok?” | eccentric | she is his neurologist |
| The cigar | he smokes when idle; at the end: „I żadnych cygar.” | noir prop | a risk factor |

**Where are you from?** Asked only twice, at the start and near the end, so that it stays subtle:

- Centralna, the kiosk keeper (exists already): the test passes, then his own voice adds: „Z Krakowa. …Nie. Z Gdańska?”
- Plac Defilad, Dr Lis: he finally answers right, and she goes quiet: „Tak. Dobrze. Bardzo dobrze, panie Adamie.”
  (She is the first to use his first name, and that's the hook into the roof.)

His **name** follows the same curve. Early on he dodges ("Jestem… detektywem."), then the diary gives him "A.W.",
and at Plac Defilad he says the whole name.

## 4. The case board (how the detective theory evolves)

The note on **Sprawa: Cisza** changes as flags land, so the notebook reads like a detective's running theory:

1. start: "Ktoś mnie wezwał. Miasto zapomina słowa. Kim jest L.?"
2. after Marek: "Ludzie nie są źli. Oni zapomnieli. Słowa wracają, kiedy ktoś im przypomni."
3. after the bridge: "Wszędzie ta sama godzina: 14:37. Co się stało o 14:37?"
4. after Radio Praga: "Radio nadaje liczby. Sto czterdzieści na dziewięćdziesiąt. Szyfr?"
5. after the archive: "Ktoś założył mi kartę. Numer 4471. Przyjęty o 14:37. Dlaczego ktoś mnie śledzi?"
6. after Dr Lis: "L. to Lis. Ona mnie wezwała. Ale ona nie wygląda na kogoś, kto prosi o pomoc. Wygląda, jakby czekała."
7. done (the roof): "Sprawa zamknięta. Pacjent: Adam Wolski."

## 5. The diary, reframed

The eight pages stay where they are (A1 → B2) and keep the "I built the machine" story, the false confession. Two changes:

- Every page gets a heading: „Dzień 1”, „Dzień 4”, „Dzień 9”, … „Dzień 41”. The detective reads them as a diary.
  On a second run they are clearly the days of a hospital stay. The handwriting text grows in step: page 1 is
  short A1 sentences, the way a speech therapist would set them.
- Page 8 is in **someone else's hand**: „Pan Adam Wolski pisze coraz lepiej. Dzień 41. Proszę dalej ćwiczyć. — A.L.”
  The detective thinks: so L. has been reading my diary. (A.L. = Agnieszka Lis.)
- The "diary complete" line changes from "I built LEKSYKON" to the doubt that sets up the roof:
  „To moje pismo. Ale ostatnia strona nie. Ktoś czytał, co pisałem. Ktoś czekał, aż skończę.”

## 6. The roof: the reveal

There's no machine. The mast is a pole with a bag of clear fluid, the rings are its drops, and the
"Voice" is a shape under a white lamp that speaks with his voice.

**With all eight pages** (the true ending), the Voice talks to him instead of fighting:
- It isn't LEKSYKON. It's the part of him that wants to stay where it's quiet: „Tu jest cicho. Nikt cię o nic
  nie pyta. Zostań.” (*It's quiet here. Nobody asks you anything. Stay.*)
- The B2 tests become **his arguments for going back**: conditionals, the passive, idioms, all of them about what
  he'd lose by staying.
- With each pass, the Voice's speaker label flickers from „Głos” to „Głos lekarki”, and its lines turn into Dr Lis's,
  heard through water: „Panie Adamie… słyszy mnie pan?”
- The last tests are the **orientation questions**, typed answers:
  „Jak się pan nazywa?” → *Adam Wolski*; „Gdzie pan jest?” → *w szpitalu*; „Co się stało?” → *miałem udar*.
  The player types the words that name the twist themselves.
- **The giant** (`src/game/vigil.ts`): the camera turns to it, its body goes piece by piece until only the red line is
  left, and the line comes close, beating with the beep: it is the trace on a monitor standing next to him (72, 140/90,
  the numbers from Kasia's radio). In the false ending it keeps its shape and the light only stops beating.
- **Epilogue over white** (the prologue component with a white theme): a beep that settles into rhythm,
  then: „Czterdzieści jeden dni temu miał pan udar. Stracił pan mowę. Dziś pierwszy raz powiedział pan całe zdanie.”
  — „Za oknem stoi Pałac Kultury. Pada deszcz. Na korytarzu ktoś mówi po ukraińsku. Rozumiem każde słowo.”
  — The letter from the opening was her voice at the bed, every day: „Proszę wrócić. Czekamy na pana.” Signed L.
  — Lis: „I żadnych cygar.” Then the title card: **Languageborne**.

**Without the pages** (the beaten Voice, the false ending): the Voice dies, the city lights up, and he thinks he won.
Then a flat tone, white, and he's on the train again: „Warszawa Centralna. Mówią, że tutaj ktoś jeszcze mówi po polsku.”
It's a Shutter Island-style loop that hints there's more to find (the save keeps everything learned).

## 7. The streets: who can hurt you, and who just lives there

- **Only bosses fight.** The Silent (the old guards: they hum and beep like the machines by a bed) just wander the
  streets and stop to stare when you come close; there are no drones or machines, only people. They can't hurt you
  and can't be hurt. Losing a boss fight is a white flash, a flat tone
  and a thump ("Zamilkłeś."), and the fight starts again from where it began. Nothing is dropped.
- **Street life** (`src/game/life.ts`, `life:` on a map): passers-by who walk from one end to the other and like
  going past the traveler, some with a dog on a lead, and cats that cross, sit and bolt when you come near.
- **Voices from windows** (`content/locales/pl/voices.yaml`): every minute or so, a line from his own life (his
  wife, his son Kuba, the publisher on the phone) and, rarely, a ward near by ("Siostro, kroplówka na trójce się
  kończy."). They're never addressed to him, they come through the same clarity as everything else, and the
  telling ones (his name, "Kocham cię. Wracaj szybko.") need a high clarity to be heard at all.

## 7a. The incident, and the keys

- People mention **"what happened"** and never say what it was: „po tym, co się stało”, „od tamtego dnia”, „po wypadku”.
  The detective hears a city-wide disaster; on a second run it's the stroke.
- **Nobody says what a key opens.** A key is "for you"; when something unlocks by itself, a
  sign across the screen (`Hud.event`) says „Gdzieś coś się otworzyło.” (*Somewhere, something opened.*), never a person.
- **Being handed something is a thought**: a `by: narrator` node after the giving („Daje mi bilet.”). Thoughts stand in a
  caption box in the corner; what he says aloud (`by: ty`) looks like anybody's talk.
- **People take him for the one investigating** the lost words, and each has a theory: the water, the rain, the radio, a
  machine, a punishment, nobody reading, „zawsze tak było”. They don't send him to anyone („idź do…”); they pass on what
  they've heard („podobno”, „chyba”, „moja sąsiadka mówi…”).
- **The opening is a comic** (`intro.comic` on Centralna, `src/ui/comic.ts`): four pages in `public/comic/`, the Polish
  lettered in the art (kept in the `prologue-*` narrator nodes too), the English beneath, a click per page.

## 7b. The people who knew him

A few people (one per district at most, and only Tadeusz speaks of a son) mention his real life as if he should know it. He denies it (they've mixed him up with someone), and a district
later something surfaces on its own: a detail, never the answer. Each denial is a little weaker than the last.

| Someone says | He says | Later, elsewhere |
|---|---|---|
| Centralna, Krysia: three tickets on Sunday | „Jestem tu pierwszy raz.” | the tram over the bridge: a train window, someone small counting cows |
| (nobody: a name called from a window) | | Praga, before the depot: „Kuba!” „Skąd ja znam to imię?” |
| Praga, Basia: sour apples, as always? | „Jestem tu pierwszy raz.” | Stare Miasto, by the café: apple cake, someone singing out of tune |
| Stare Miasto, Tadeusz: a boy with his eyes, a dictionary for his dad | „Nie mam syna. Chyba.” | Plac Defilad, before the doors: a small hand. „Nie mam syna. Prawda?” |

- Encounters are in the people's dialogues; echoes are `echo-*` narrator nodes on map triggers, each heard once, and only
  if the encounter happened. None of them count towards clarity.
- The notebook's case **Pomyłka** holds his explanation: they mean another man who looks like him.
- **Nothing says outright that it's his family before the roof.** The answer is the epilogue's last page: „Mam syna. Ma na imię Kuba.”

## 8. Implementation

Code:
- `src/systems/aphasia.ts`: `garble(text, c, seed)`, `clarity(state, recovery)`, plus tests (deterministic, keeps
  numbers and punctuation, `c=1` is identity, monotonic: a word right at `c` stays right at any higher `c`).
- `types.ts`: `script: 'garbled'` replaces `'occupier'`; `QuestData.recovery`; quests get an optional `notes` list
  (`{ when, note }`) for the evolving case.
- `ui/dialogue.ts`: the resolve animation for NPC lines; `garbled` lines with a gloss; the hesitation in own lines.
- `world/props.ts`, `world/textures.ts`: signs and screens take Polish and run it through `garble`; the toki pona
  font, its CSS and `OCCUPIER_FONT` are removed, and so is `public/fonts/nasin-nanpa*`.
- `ui/prologue.ts`: a `white` variant for the epilogue. `game/main.ts`: the death flash (white, a flat tone, a thump via
  a tiny WebAudio oscillator), with the resuscitation voice gated by clarity.
- The clock prop (or text on existing screens) reading 14:37. The palace mast pulse set to ~70/min.
- The validator checks `recovery.flags` exist; `garbled` lines are exempt from the diacritics check.

Content:
- The prologue, the master case and its notes, the "where are you from" beats in five dialogues, the bleed-through
  lines above, diary headings and page 8, the roof dialogue, the false-ending loop, every sign rewritten in Polish,
  and enemy names. Every new Polish line at its district's level, with English beside it.
- Save version → 3 (the premise changed; old saves start over).

Order of work: aphasia filter + tests → signs → dialogue rendering → removing the occupier → content pass by district →
the roof and the epilogue → the death flash → checks, build, deploy to languageborne.pages.dev.
