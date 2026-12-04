import { review, Rating } from "../../store/srs";
import { store, type Progress } from "../../store/store";

export type BridgeResult = "added" | "exists";

/**
 * Pure part of {@link bridgeToFsrs}: put an atlas word into the FSRS queue as a card that is due now.
 * Marking a word while reading means "I did not know this", so it starts as a failed first review.
 */
export function withBridgedCard(p: Progress, id: string, now: number, retention: number): { progress: Progress; result: BridgeResult } {
  if (p.cards[id]) return { progress: p, result: "exists" };
  const card = { ...review(undefined, Rating.Again, now, retention), due: now };
  return { progress: { ...p, cards: { ...p.cards, [id]: card } }, result: "added" };
}

/** Reading → marking → reviewing: write a marked word straight into the existing FSRS store. */
export function bridgeToFsrs(id: string, now = Date.now()): BridgeResult {
  const { retention } = store.get().settings;
  let result: BridgeResult = "exists";
  store.progress((p) => {
    const next = withBridgedCard(p, id, now, retention);
    result = next.result;
    return next.progress;
  });
  return result;
}
