// The shape of everything in content/. Polish text, vocabulary, tests and dialogue live in YAML files there;
// the engine only knows these types. A level is a folder (locales/pl/a1, a2, …); the game loads them all in order.

/** a word or phrase the player can learn */
export interface Word {
  id: string;
  pl: string;
  en: string;
  topic: string;
  /** grammar note, e.g. "noun, m." or "verb (ja: mam)" */
  note?: string;
  /** an example sentence and its translation */
  ex?: string;
  exEn?: string;
  /** the level it belongs to (A1, A2): filled in from the vocab file it comes from */
  level?: string;
}

export interface Vocab {
  lang: string;
  level: string;
  topics: Record<string, { pl: string; en: string }>;
  words: Word[];
}

interface TestBase {
  id: string;
  /** what the player is asked, in Polish */
  prompt: string;
  /** the same in English, shown when the player asks for a hint */
  hint: string;
  /** vocabulary this test practises: passing it adds them to the journal as learned */
  words?: string[];
  /** a short line after a wrong answer (English), e.g. which form was needed */
  explain?: string;
  /** no hint and no correction: he has to know it himself */
  secret?: boolean;
  /** a right answer is only taken down, not called true: what he says there need not be so */
  noted?: boolean;
}
/** pick one; the FIRST option is the correct one (options are shuffled on screen) */
export interface ChoiceTest extends TestBase { type: 'choice'; options: string[] }
/** put the tiles in order; `answer` is the sentence, `extra` are decoy tiles, `also` other word orders that are just as right */
export interface OrderTest extends TestBase { type: 'order'; answer: string; extra?: string[]; also?: string[] }
/** type the answer; any of `answers` is accepted (case, punctuation and extra spaces are ignored). Nobody has to guess which
 *  words are wanted: they are shown in their base form (być, bilet). `use`: all of them go into the answer; `oneOf`: the word
 *  itself is the question (a number, the name of a thing), so it stands among others. Exactly one of the two, unless `secret`. */
export interface TypedTest extends TestBase { type: 'typed'; answers: string[]; use?: string[]; oneOf?: string[] }
export type Test = ChoiceTest | OrderTest | TypedTest;

/** when something applies: all listed flags set, none of notFlags set, all items held */
/** all must hold: flags set, flags not set, items carried, at least this many słowa */
export interface Condition { flags?: string[]; notFlags?: string[]; items?: string[]; slowa?: number }

/** what happens: set/unset flags, give/take items, add or remove słowa, teach words, heal (true: to full) */
export interface Effect { set?: string; unset?: string; give?: string; take?: string; slowa?: number; learn?: string[]; heal?: true | number;
  /** put on a coat he has (an item id, one of COATS in systems/state) */ wear?: string }

export interface DialogueNode {
  /** a line spoken in Polish, with its English translation (shown on demand) */
  say?: string;
  en?: string;
  /** garbled: someone who has lost their words says this; shown as jargon with the English (what the traveler
   *  makes of it) beneath, and it doesn't count as reading the words */
  script?: 'garbled';
  /** a comic page (a path under public/) shown full screen instead of the line: `say` is what is lettered in it */
  image?: string;
  /** who speaks this line, if not the dialogue's NPC (e.g. "ty" for the player, "narrator") */
  by?: string;
  /** go here after the line */
  next?: string;
  /** the line is a question that stays on the screen above its `choices` */
  ask?: true;
  /** player replies; each may need a condition */
  choices?: { pl: string; en: string; next: string; when?: Condition }[];
  /** a language test: where to go when passed or failed */
  test?: string;
  pass?: string;
  fail?: string;
  /** applied when this node is reached */
  effects?: Effect[];
  /** jump to the first branch whose condition holds */
  branch?: { when?: Condition; next: string }[];
  /** the conversation ends after this node */
  end?: boolean;
  /** what a wrong answer gets (a `fail` leads here): he may answer the same question again at once, or leave and come back to it */
  retry?: boolean;
}

export interface Dialogue {
  id: string;
  /** NPC id who speaks (their name comes from the map) */
  speaker: string;
  start: string;
  nodes: Record<string, DialogueNode>;
}

/** what he calls a thing once he has learned more about it: the last entry whose condition holds replaces the plain name.
 *  The plain name is only what anyone can see ("a small black cat"), never what he hasn't been told yet. */
export interface KnownAs { when: Condition; pl: string; en: string; note?: string }
export interface ItemDef { id: string; pl: string; en: string; note?: string; names?: KnownAs[] }
/** a case in the notebook: shown once `open` holds, closed once `done` holds */
export interface QuestDef {
  id: string; pl: string; en: string; note: string; open: Condition; done: Condition;
  /** the note as the case moves on: the last one whose condition holds replaces `note` (a detective's running theory) */
  notes?: { when: Condition; note: string; /** a new title for the case, too */ pl?: string }[];
  /** the story can be finished without it: the ending counts these (systems/cases.ts) */
  optional?: boolean;
}
/** how clear the world's words are: `start` at the beginning, rising evenly with each of `flags` (systems/aphasia) */
export interface RecoveryDef { start: number; flags: string[] }
/** the story the player pieces together: pages (item ids, each read from the narrator node of the same id)
 *  in story order; `complete` is the narrator node read when the last one is found */
export interface SecretDef { pl: string; en: string; names?: KnownAs[]; pages: string[]; complete?: string }
/** an item made of parts found around the world (put together in a dialogue). `known`: he knows that the parts belong
 *  together once any of these holds; until then they are only odd pieces, with no count */
export interface KeyDef { item: string; parts: string[]; known?: Condition[] }
export interface QuestData { items: ItemDef[]; flags: Record<string, string>; quests?: QuestDef[]; secret?: SecretDef; key?: KeyDef; recovery?: RecoveryDef }

export interface EnemyType {
  id: string;
  name: string;
  model: 'guard' | 'boss-guard' | 'herald';
  /** extra quick strikes after the first, each with a shorter wind-up (bosses) */
  combo?: number;
  hp: number;
  damage: number;
  speed: number;
  /** how far it notices the player, how close it strikes from (metres) */
  notice: number;
  reach: number;
  /** telegraph wind-up and recovery after a strike (seconds) */
  windup: number;
  recover: number;
  /** słowa dropped when beaten */
  slowa: number;
  /** a boss: defeating it can set a flag and drop an item */
  boss?: boolean;
}

/** a line heard from a window: `min` is the clarity it needs to be heard at all */
export interface VoiceLine { pl: string; en: string; min?: number }
/** a passer-by's remark heard once in the whole game: `flag` remembers it; `woman` is the line in the feminine */
export interface OnceLine extends VoiceLine { flag: string; woman?: string }
/** voices from windows: his own life, and (rarely) a ward somewhere near; and what passers-by say when spoken to */
export interface Voices { family: VoiceLine[]; hospital: VoiceLine[]; passers?: VoiceLine[]; dog?: VoiceLine[]; /** heard while he strokes an animal: a dog's owner, a cat */ pet?: { dog: VoiceLine[]; cat: VoiceLine[] }; once?: OnceLine[];
  /** what people say when he talks to them with his torch on: by dialogue id (one line, or several to pick from), and passers-by */ torch?: { people: Record<string, VoiceLine | VoiceLine[]>; passers: VoiceLine[] } }

/** the talk by the hospital bed (exam.yaml), run by systems/exam.ts */
export interface ExamLine { by: string; pl: string; en: string; /** said only if this holds */ when?: Condition }
export interface ExamStep {
  lines?: ExamLine[];
  /** only the first time, not when he tries again */
  once?: boolean;
  /** these words reach him whole, whatever he got wrong: he must learn what happened */
  whole?: boolean;
  /** one question, in one or more versions (test ids) */
  tests?: string[];
  /** asked again until he gets it right (or is lost) */
  must?: boolean;
  /** said after a right answer */
  right?: ExamLine[];
}
export interface ExamDef { mercy: number; pages: number; clarity: number[]; steps: ExamStep[]; early: ExamLine[]; slip: ExamLine[]; lost: ExamLine[];
  /** what he may have written down on the roof, before anything was confirmed, and whether it was so (ui/ending.ts) */
  theories?: { flag: string; pl: string; en: string; right: boolean }[] }

export interface LangMeta { code: string; name: string; nameEn: string; diacritics: Record<string, string> }
