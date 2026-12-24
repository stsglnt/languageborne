// Several things to do in one place (sit on the bench, or talk to whoever sits on it): which of them E does, and how one
// goes through them. The game proposes one; what the player has picked himself stays picked for as long as it is in reach.

/** `ids`: what is in reach, in an order that doesn't change as he shifts about; `first`: the one the game would do */
export class Choice<T> {
  private picked: T | null = null;

  /** the place in `ids` of what E does now, -1 when there is nothing */
  at(ids: T[], first: T | null): number {
    if (this.picked !== null && !ids.includes(this.picked)) this.picked = null;
    return ids.indexOf((this.picked ?? first) as T);
  }

  /** on to the next one, and round again */
  next(ids: T[], first: T | null) { if (ids.length > 1) this.picked = ids[(this.at(ids, first) + 1) % ids.length]; }
  pick(id: T) { this.picked = id; }
  /** done: the game proposes again */
  clear() { this.picked = null; }
}
