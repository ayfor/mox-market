// F7's ruled strings (S7.1d9; C4 ruling 9): the Share button, its status
// line, the clipboard-refusal field's label and the link preview's title and
// description. Josh approved this wording on 2026-12-13 ("wording
// approved"); a change needs his ruling. Keys are F7's "Copy (ruled)" keys
// without the `share.` prefix. String literals only, so client components
// may import it. No em dash (C4.13).

export const SHARE_COPY = Object.freeze({
  /** The actions row's button. */
  button: "Share",
  /** The polite status region after a successful copy. */
  copied: "Link copied.",
  /** The read-only field's label when the clipboard is refused. */
  manualLabel: "Copy this link",
  /** The preview title: {card} is the resolved name, {price} the typed amount in its currency. */
  ogTitle: "{card} at {price} | Mox Market",
  /** The preview title when the card does not resolve or the params are invalid. */
  ogTitleGeneric: "Price check | Mox Market",
  /** The preview description, the same on every result URL. */
  ogDescription:
    "A price check on Mox Market. Prices update daily, so the result may have changed.",
} as const);
