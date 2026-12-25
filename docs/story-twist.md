# Sprawa: Cisza — the hidden story (design plan)

Status: built, 2026-12-21 (branch `twist`). Replaces "an occupier came from the sky" as the world's premise.
Section 9 (the boy in the yellow hat, the hospital exam): built, 2026-12-23. Where it differs from sections 3, 6 and 7b, section 9 wins.
**Section 13 (the other side of the bed): built, 2026-12-25. The patient is the boy, not the father. It wins over everything above it: sections 0, 5, 6, 7b and 9 tell
what is now the *false* story, the one the player is meant to work out and believe.**

## 0. The secret (never stated before the roof)

Adam Wolski, a translator (ten languages; "panie profesorze" on Plac Defilad, where Lis is a professor too, so that nothing says "doctor" before the hospital), had a **left-hemisphere stroke at 14:37**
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
| Stare Miasto | Witold's archive holds a card: „Karta nr 4471. Wolski A. Przyjęty 14:37.” | a police record, a file on him: the case gets personal | patient chart |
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

- **Only bosses fight.** The Silent (the old guards: they hum and beep like the machines by a bed), never more than one to a district, just wander the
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
  If the gate is close to him or on the screen, there is no sign: he sees it open.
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

## 9. The boy in the yellow hat (built, 2026-12-23)

### 9.1 The idea

The player is led to a wrong theory of their own, one step ahead of the hero:

- **What the player should believe:** he came to Warsaw by train with his son, the boy got lost, and he has forgotten
  him. "Come on, it's your son, you have to save him!" The hero doesn't see it.
- **What is true:** the boy was never lost. The father was. Kuba (10) sits by the bed every day and calls him.

Every clue has to be true on a second run:

| Clue | Truth |
|---|---|
| Three tickets for Sunday | the family's trip to grandma, planned and never taken: the stroke came first |
| The train with the boy | that trip, made up by a mind filling a gap (like the diary's machine), out of older trips |
| The yellow knitted hat | Kuba's: it hangs with his jacket on the stand in the corner of the hospital room |
| The seat beside him, empty | nobody was ever lost on a train: it's his own fall into the dark |
| A boy waits for his dad | he does, in the corridor |

**Yellow belongs to the hat.** Nothing else in the story scenes and comic pages uses that yellow; red stays the monitor's.

### 9.2 The trail

Each step makes the player surer and the hero less sure of his denial. The two flashbacks are on the only way forward,
so nobody can miss them; the rest are extra.

| # | Where | What happens | He says |
|---|---|---|---|
| 1 | Centralna, Krysia (exists) | three tickets on Sunday | „Jestem tu pierwszy raz.” |
| 2 | Centralna, Ola's loudspeaker, after „Pani doktor, proszę na salę trzecią.” | „Chłopiec w żółtej czapce czeka na tatę.” (*A boy in a yellow hat is waiting for his dad.*) | „Ktoś zgubił dziecko.” |
| 3 | Śródmieście, Zosia, once the cat is home | „A gdzie jest pana syn?” (*And where is your son?*) | „Nie mam syna.” Flat, no doubt |
| 4 | the ride over the bridge (exists) | someone small counting cows | „Nie wiem kto.” |
| 5 | Praga, before the depot (exists) | „Kuba!” from a window | „Skąd ja znam to imię?” |
| 6 | Praga, Basia, after the apples | „Zgubiłam czapkę. Wiatr ją zabrał. Znajdzie ją pan?” (*I've lost my hat. The wind took it. Will you find it?*) | „Poszukam.” |
| 7 | **Praga, the step of the depot's tram** | a child's yellow hat. **Flashback 1** | „Znam ten głos. Ale to nie byłem ja. Ja nie mam syna.” |
| 8 | Praga, back to Basia (optional) | „Moja jest brązowa i duża. A ta jest dziecka. Niech pan ją zatrzyma.” (*Mine is brown and big. This one is a child's. Keep it.*) | „Jest ciepła.” |
| 9 | Stare Miasto, Tadeusz (exists; the hat is added) | a boy with his eyes, in a yellow hat | „Nie mam syna. Chyba.” |
| 9a | Labirynt, the library behind the archive's door (optional), after the eighth turn | a small boy in a yellow hat at the end of a corridor: „Zapomniałeś o nich. Zapomniałeś słów.” (*You forgot them. You forgot the words.*) The light fails and he is gone | at the edge: „Albo tracę rozum, albo śpię.” (*Either I'm losing my mind or I'm asleep.*) Then „Skoczyć?”, and the only answer is „Tak.” |
| 10 | **Stare Miasto, the archive's way out, once the archivist is dealt with** | the lost-property ledger: „Czapka dziecięca, żółta. Właściciel czeka.” (*Child's hat, yellow. The owner is waiting.*) **Flashback 2** | „Gdybym miał syna, przecież bym go nie zapomniał… Prawda?” |
| 11 | Plac Defilad, before the doors (exists) | a small hand in his | „Nie mam syna. Prawda?” |

- Step 7: the tram to the Old Town also needs `praga.hat-found`. Until then its step says that something yellow lies there.
  The hat's line has two versions (asked by Basia or not), like Zenon's glasses.
- Step 10: on the way to the west exit, whether the archivist was fought or remembered.
- Saves already past Praga have no hat: flashback 2 is skipped for them (`when: { flags: [praga.hat-found] }`).

**Flashback 1, one comic page** (`public/comic/cows.jpg`). He and a boy at the carriage window, cows outside, faces turned away.
„— Tato, siedem krów! — Osiem. Jedna śpi.” (*“Dad, seven cows!” “Eight. One's asleep.”*)

**Flashback 2, one comic page** (`public/comic/seat.jpg`). The same man alone in a tunnel, the yellow hat on the seat beside him.
„Tunel. Światło. Miejsce obok mnie jest puste.” (*A tunnel. Light. The seat next to me is empty.*)

There are only these two pages; he never wears the hat himself.

**The notebook** gets a case, **Chłopiec w żółtej czapce** (*The boy in the yellow hat*), opened by the hat:
1. the hat: „Mała żółta czapka. Pamiętam pociąg i chłopca. Ale to nie jest mój syn. Ja nie mam syna.”
2. after Tadeusz: „Ktoś widział chłopca w żółtej czapce. Miał moje oczy. Szukał słownika dla taty.”
3. after flashback 2: „Siedział obok mnie w pociągu, a potem miejsce było puste. Ma na imię Kuba. Skąd to wiem?”
4. done (the exam): „Chłopiec się nie zgubił. To ja się zgubiłem.” (*The boy wasn't lost. I was.*)

### 9.3 Quieter hospital clues

They would answer the question before the wrong theory has had its time:

- The archive card loses „Lewa półkula”, in Witold's scene and in the case Cisza: „Nr 4471. Wolski A. Przyjęty 14:37.”
- `voices.yaml`, `hospital`: each line's `min` goes up to 0.8 or more, so the ward is only heard late.
- Kept: 14:37, the beep, Kasia's numbers, Irena's „patrzył w sufit”. They're odd without explaining anything.
- The roof no longer names the hospital or the stroke. The drip stand stays: it's the first crack.

### 9.4 The roof leads to the bed, for everyone

- **With all eight pages:** the Voice is talked down (`glos-who` … `glos-give`), then `free`. The doctor's three
  questions leave this dialogue.
- **Without them:** the Voice is beaten.
- **Both** go on to the giant turning into the monitor (`vigil.ts`, its awake version), then white, then the hospital room.
  The loop back to the train (`petla-*`, `loop()`) goes away.
- The pages still count: with all eight, the exam forgives one more mistake.

### 9.5 The hospital room and the exam

**The scene.** Room three. The bed, the drip, the monitor with its red line, the Palace in the window, rain. The camera is
his, from the pillow. Dr Lis stands at the foot of the bed. A boy sits beside it, bareheaded; his jacket and the
yellow hat hang on a stand in the corner.
The boy's label is „Chłopiec” until the last answer. **Nobody says his name here.**

**The course.** Three questions from Lis (who, where, what). Then the boy explains, in his own words:
„Miałeś udar, tato. Byłeś tu cały czas. Ja też. Codziennie.” (*You had a stroke, Dad. You were here the whole time. So
was I. Every day.*) „Pani doktor mówi, że musisz mówić. Spróbuj. Proszę.” Then he reads from the therapist's cards.

| # | Who | Practises | Question → answer |
|---|---|---|---|
| 1 | Lis | typed | „Jak się pan nazywa?” → *Adam Wolski* (`lis-name`, moved) |
| 2 | Lis | typed, locative | „Gdzie pan jest?” → *w szpitalu* (`lis-where`, moved) |
| 3 | Lis | choice, close words | „Co się stało?” → *Miałem udar.* (`lis-what`, moved) |
| 4 | boy | choice, conditional | „Gdyby mama nie zadzwoniła po karetkę…” → *…nie byłoby mnie tutaj.* |
| 5 | boy | typed, passive | „Karetka została ___ od razu.” (wezwać) → *wezwana* |
| 6 | boy | order, reported speech | „Co powiedziała pani doktor?” → *Pani doktor powiedziała, żebym dużo mówił.* |
| 7 | boy | choice, aspect | „Codziennie ___ mi książkę.” → *czytałeś* (not *przeczytałeś*) |
| 8 | boy | choice, idiom | „Cała klasa trzymała za ciebie ___.” → *kciuki* |
| 9 | boy | typed, participle | „___ tutaj, słyszałem każde słowo.” (leżeć) → *leżąc* |
| 10 | Lis | choice, dative | Thank the doctor → *Chciałbym pani podziękować.* |
| 11 | boy | typed, **no hint** | „Tato… a jak ja mam na imię?” → ***Kuba*** (also *Jakub*, *Kubuś*, whole sentences) |

Questions 4–10 get a second version each, so that trying again isn't only remembering the answers.

**Mistakes.** He slips a little with each one: the room darkens from the edges, the beep slows, and what people say goes
through `garble` at a lower clarity (`clarity` in `exam.yaml`). The question itself always stays readable, with the lines that lead into it, and so does the
boy's explanation of the stroke. A right answer doesn't win any of it back, except the last one: the name makes every word whole.
Until the boy has spoken, only the doctor comments on mistakes. The **fourth** mistake (the fifth with all eight pages) drops him into the void.

**The void (lost).** The boy's words become pure jargon, then a flat tone and black. The twist has been seen, but he can't answer.
- One line, far away: „Jeszcze nie.” (*Not yet.*) Then somebody calls „Kuba!” from a window: the last answer, for those who missed it.
- **Spróbuj jeszcze raz** (*Try again*): the exam from question 1, without the roof and without the boy's explanation.
- **Wróć do miasta** (*Back to the city*): to Plac Defilad, to practise or look for pages. The lift leads back to the bed.

**Awake (won).** The label changes from „Chłopiec” to **Kuba**, the room is bright, then the epilogue's six lines over white: Kuba,
the giant (the monitor), the letter from L., the tickets and „żadnych cygar”, the Palace without rain, and
„Nazywam się Adam Wolski. Jestem tłumaczem. Szukałem chłopca w żółtej czapce. A to on szukał mnie. Sprawa zamknięta.”
(*…I was looking for a boy in a yellow hat. And it was he who was looking for me. Case closed.*)

### 9.6 Where it is

- **Flags:** `srodmiescie.son-denied`, `praga.hat-asked`, `praga.hat-found`, `praga.hat-shown`, `stare.seat-empty`,
  `palac.exam-open`, `palac.exam-passed`. **Item:** `czapka`. A save that already has `palac.awake` counts as passed.
- **The exam:** the course, the lines and the mercy in `locales/pl/b2/exam.yaml`, the questions in `b2/tests/palac.yaml`, the rules in
  `systems/exam.ts` (tests beside it), the room's camera, darkness and beep in `game/ward.ts`.
- **The room:** `maps/szpital.yaml`; its things (`sickbed`, `monitor`, `wardwindow`, `coatstand`) in `world/props.ts`. A page reload there
  goes straight back to the bed.
- **The way there and back:** `wake()`, `bedside()` and `leaveBed()` in `game/main.ts`.
- **Comic pages mid-game:** a narrator node with `image:`.
- **Kuba** is a boy of his own from the same library as everybody else (`people/kuba.glb`, Rocketbox `Male_Child_01`).

## 10. The red glove (the second mystery; built, 2026-12-24)

Small, somebody else's, and optional: no `recovery` flag, no gate and no item of the main story depends on it
(`systems/interiors.test.ts` checks that). It never touches Adam's own secret except as a mirror: somebody waits on the other side, too.

**What everybody sees.** Pani Róża wears one red glove, on her right hand. Every year she asks at the lost-property office whether
the left one has been found, and is *glad* that it hasn't. Passers-by have theories: a spy, a widow.

**The truth.** Twenty years ago she and Edmund danced in the Palace as pair number 7. He bought one pair of gloves and they kept one
each; whoever stopped waiting would hand theirs in at the station. So "not here" means "still waiting". His letter with the
address hid behind the frame of a photograph he sent to the café, and nobody noticed. He has minded the coats in the Palace since.

| Where | Clue | Flag |
|---|---|---|
| Centralna, `rzeczy-znalezione` | the ledger: she asks for the left one, a man rings about the right one, both are glad | `roza.ledger` |
| Śródmieście, `hotel` | room 7 is paid for every year from "a tower"; she orders two teas and never takes the key | `roza.room` |
| Praga, `pasmanteria` | Pani Teresa made the pair, a 7 inside each; he took only one | `roza.wool` |
| Stare Miasto, `kawiarnia` | "nobody looks behind photographs": the letter | `roza.letter` |
| Plac Defilad, `szatnia` | Pan Edmund, the left glove, the empty seventh hook | `roza.edmund` |

Pan Edmund speaks only to somebody who has all four earlier pieces; then he gives the brass 7 for her (`roza.token`). She reads the
letter on the square (`roza.told`), crosses it and stands at his counter (`roza.done`). Each clue comes after that room's own quest.

**Where she is** (`npcs.when`): the office, until he has spoken to her → the hotel, until the tram is ridden → a bench in Praga, until
the radio plays → the café, until the archive is down → a bench on Plac Defilad → the cloakroom.

**How people talk.** Nobody says "go there" or "talk to X". They say what a place or a person is *like* ("Behind this wall someone has a
thousand bottles and a good heart"). A clue must still be solvable from what stands on the map. Keep new lines that way.

## 11. The watch that stopped (the way back underground; built, 2026-12-24)

The one big case that can only be closed by going back to where the game began. Optional like the glove: no gate, no `recovery` flag and
no item of the main story depends on it. **Nothing in the game says "go back to Centralna".** The player has to remember a man they
passed at the start, or work out who he must be.

**The truth.** Pan Bronisław Kos, an old railwayman on the platform of Centralna, lent his pocket watch to a man in a hurry and has waited for
it since; it stopped at 14:37. His black coat hangs on the pillar
beside him: he puts it on when work is over, and with no watch to say so, work is never over.

| Where | Clue | Flag |
|---|---|---|
| Centralna, platform | he keeps reaching into an empty pocket, the chain still on his waistcoat; asked, he tells of the watch | `centralna.watch-told` |
| Stare Miasto, a dark corner on the archivist's side | the watch itself, hands at 14:37 (item `zegarek`) | |
| Plac Defilad, Pan Wiesław | opens the case: "Come back on time. H."; the key to wind it is on the owner's chain | `defilad.watch-opened` |
| Centralna, Pan Feliks | one remark, if he is met with the watch | `centralna.watch-feliks` |
| Centralna, Pan Bronisław | what is written inside (only if it was opened), what time it shows, and the coat | `centralna.watch-done` |

Wiesław is a help, not a step: whoever remembers by himself can go straight back. Afterwards Pan Bronisław winds the watch and goes home.

**The reward** is the black coat (item `czarny-plaszcz`), worn at once or changed later in the notebook. It is only a look.

**The end of the game** lists every optional case (`optional: true` in `quests.yaml`) as closed, still open or never found, and the
same list stands in the notebook from then on. Before the end the notebook doesn't count them, so nobody learns there that something is missing.

## 12. Everyone came by train (the mood of the city; built, 2026-12-24)

**What everybody shares.** Everyone in the city came by train at some point in their life. Nobody is sure what happened, why they
came or how long ago: ten years, or was it ten days? Those who remember a whole life here (a school, a stall, a job) remember the
train as well, and can't say which came first. Nobody remembers a departure. This is on purpose, so nobody ever settles it.

**What they're afraid of.** The answer is at the very top of the Palace, and they all know it. None of them has gone. They have
excuses (no time, bad knees), and the honest ones say they're afraid to face what is there. So they wait.

**What they see in him.** He is the one who keeps asking and keeps going. They hint that it's brave, each in their own way, and
sometimes a little ashamed of themselves. They never send him up, and never say what they think is there.

**The truth.** The train is how one arrives in the dark: he doesn't remember getting on, either. The top is waking up, and it is easier
to wait than to look it in the face. Pan Bronisław's "forty years, or forty days" is the nearest anyone comes to the 41 days.

**Where it is.** The nodes `train` and `brave` (and Pan Bronisław's `arrivals`) in people's dialogues, mostly after what they say when met again;
the kiosk keeper says it first, in the first talk of the game. Passers-by too (`voices.yaml`). Pani Róża and Pan Edmund stay out of it:
their twenty years have to be real for the red glove to work.

## 13. The other side of the bed (the reveal turned round; built, 2026-12-25)

Until now a careful player could work out the whole ending early: the hero is a father, he had a stroke, he has forgotten his son.
That answer is now the **false story**. It explains almost everything, and it is wrong in one place.

### 13.1 The truth, as a timeline

1. Adam Wolski is a translator: ten languages, an office on the thirtieth floor of the Palace. His son Kuba is ten and loves detective novels.
2. Tickets are bought for Sunday, for the three of them, to grandma's.
3. At 14:37 Kuba has a stroke. It is very rare at his age. Mum calls the ambulance.
4. Kuba lies in room three, the Palace in the window. He hears, but words mean nothing and none come out.
5. Adam sits by the bed every day, in his long coat, his fedora on the stand beside Kuba's yellow hat. He reads him his book: a detective
   comes by train to a strange city.
6. Kuba, who has no words left, borrows his father's: the hat, the coat, the ten languages, the voice. In his head he is the detective.
7. The levels A1 to B2 are his way back. On day 41 he answers his father's question: „Kuba”.

### 13.2 The false story

*The hero is the father. He had a stroke and forgot his son.* The player wants it to be true, because it makes „nie mam syna” a tragedy
and gives them somebody to save. The hero denies the boy, everybody pities him, and the hat gets warmer.

### 13.3 The detail that doesn't fit

**He says he has no son, and he never remembers one.** Everything else comes back to him, but not that. It is not forgetting: it is true.
And before that, in the first ten minutes: the ticket from the machine is „ulgowy”, the reduced one, for children.

### 13.4 Clues that read both ways

| Clue | Where | Read as the father | Read as the boy |
|---|---|---|---|
| The ticket is „ulgowy” | Centralna | a machine's mistake | a child's ticket |
| The hat slips over his eyes | Centralna | a tired man, a wet hat | it is his father's |
| „One for Mum, one for Dad” | the milk bar | a voice, and nobody there | how he is being fed |
| The child's hat fits, and is warm | Praga | odd, a loose knit | it is his |
| The sleeves are too long | Teresa | he has lost weight | it is his father's coat |
| 105/65 | Kasia's radio, the monitor | a calm pulse | a child's blood pressure |
| Pages lined in threes | the diary | any old notebook | a school exercise book |
| A card: „Wolski J.” | the archive | the son's file, misplaced | his own |
| Drawn „far too young” | Irena | flattery | she drew what she saw |
| „The parents are waiting in the corridor” | the voices | somebody else's | his |
| Two hands, one big, one small | the echo | his, and his son's | his father's, and his |
| The boy at the stop | Podwale | the lost son | himself |
| „You” as to a child | page 8, the doctor | she is a friend | he is ten |

Rules for new lines: a clue must be true both ways, and nobody may lie. People may be wrong. Each step of the truth (he is a child; the clothes and
the words are his father's; somebody sits by him) is told at least three times, and at least once where nobody can miss it.

### 13.5 The boy at the stop

He sits at the tram stop on Podwale until the first ride from there. „Mówię do niego codziennie, a on mnie nie słyszy” is
true of both of them. The rest is a quiet place: rain, a bench, and nothing to win by staying.
Strangers in the street don't stop in front of the townsfolk (`crowds` in `game/life.ts`), so that he can be seen.

### 13.6 The answer is written down before it is known

On the roof, before the Voice, he writes in ink who is missing: the father, who is him; the son, whom he must find; or the son, who is
him. Nothing says which is right. It comes back three times: in the notebook, by the bed, and on the page after the ending.

### 13.7 By the bed

The doctor's first question is his name. *Adam Wolski* and *Kuba* are both taken down („Zapisano”), neither is called right. In the chair sits the
man the player has been walking about as. The last question is the first one again, now from his father: „Synku… jak masz na imię?”
The questions 4–10 practise what they did before; the father asks them instead of the boy.

### 13.8 Where it is

- **Flags:** `podwale.boy-met`, `teoria.ojciec`, `teoria.zguba`, `teoria.chlopiec`. A save from before has no theory, and loses nothing by it.
- **The boy:** `b1/dialogues/chlopiec.yaml`, `maps/podwale.yaml`. **The theory:** `taras-who` in `b2/dialogues/narrator.yaml`; `when` on a line and
  `theories` in `b2/exam.yaml`; `ui/ending.ts`. **The father:** `tata` in `maps/szpital.yaml`, with the hero's own figure.
- **Left as they were:** the drawn pages (the opening and the two memories). They show what he imagines.
