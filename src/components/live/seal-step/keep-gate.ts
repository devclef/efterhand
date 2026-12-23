/**
 * The finish gate of the Keep step, for a letter whose backup key is held.
 *
 * The writer opens the backup key card, ticks the box to say the key was saved
 * or printed, then finishes. The page cannot check that the key was saved. It
 * only holds what the writer said.
 */

export interface KeepGateState {
  /** The backup key card has been shown. */
  readonly cardOpened: boolean;
  /** The box is ticked. */
  readonly confirmed: boolean;
  /** Finish was pressed. Nothing changes after this. */
  readonly finished: boolean;
}

export type KeepGateEvent =
  | { type: "CARD_OPENED" }
  | { type: "CONFIRM_CHANGED"; confirmed: boolean }
  | { type: "FINISHED" };

export const INITIAL_KEEP_GATE: KeepGateState = {
  cardOpened: false,
  confirmed: false,
  finished: false,
};

/** An event that is not allowed yet returns the same state. */
export function keepGateReducer(state: KeepGateState, event: KeepGateEvent): KeepGateState {
  if (state.finished) return state;
  switch (event.type) {
    case "CARD_OPENED":
      return state.cardOpened ? state : { ...state, cardOpened: true };
    case "CONFIRM_CHANGED":
      return state.cardOpened ? { ...state, confirmed: event.confirmed } : state;
    case "FINISHED":
      return state.confirmed ? { ...state, finished: true } : state;
  }
}

/** Whether the browser should ask before the page, and the key with it, is lost. */
export function keepNeedsLeaveGuard(state: KeepGateState): boolean {
  return !state.confirmed;
}
