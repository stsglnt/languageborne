// The languages laid over the Polish game, each fetched only by who plays it.
import type { Lang } from '../systems/lang';
import type { Pack } from './adapt';

export const packs: Record<Exclude<Lang, 'pl'>, () => Promise<{ default: Pack }>> = {
  fr: () => import('./fr'),
};
