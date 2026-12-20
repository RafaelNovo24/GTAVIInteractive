// Keyboard shortcuts: which key a press means, whatever the layout, and when a press is typing instead.

/** Macs use ⌘ for app shortcuts; everything else uses Ctrl. */
const isMac = typeof navigator !== "undefined" && /Mac|iP(hone|ad|od)/.test(navigator.platform);
/** The modifier for ⌘K / Ctrl K, as the help shows it. */
export const MOD = isMac ? "⌘" : "Ctrl";

const CODES: Record<string, [string, string]> = {
  BracketLeft: ["[", "{"],
  Slash: ["/", "?"],
};

type Press = Pick<KeyboardEvent, "key" | "code" | "shiftKey">;

/**
 * The key pressed, lowercased: "k", "[", "?". On a Cyrillic or Arabic layout the key is a letter of
 * that script, so a non-Latin single character falls back to the key's place on a US keyboard
 * (KeyH is "h" on any layout). Named keys ("Escape", "ArrowUp") come back as they are.
 */
export function keyOf(e: Press): string {
  if (e.key.length !== 1) return e.key;
  if (e.key.charCodeAt(0) < 128) return e.key.toLowerCase();
  if (/^Key[A-Z]$/.test(e.code)) return e.code.slice(3).toLowerCase();
  return CODES[e.code]?.[e.shiftKey ? 1 : 0] ?? e.key;
}

/** Whether a press lands in something that takes text, where letters must stay letters. */
export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el?.tagName) return false;
  if (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  if (el.tagName !== "INPUT") return false;
  return !["checkbox", "radio", "button", "submit", "reset", "range", "color"].includes((el as HTMLInputElement).type);
}

/**
 * ⌘K on a Mac, Ctrl K elsewhere. Only ⌘ on a Mac: there Ctrl K in a text field deletes to the end of the line.
 */
export const isPaletteKey = (e: Press & Pick<KeyboardEvent, "metaKey" | "ctrlKey" | "altKey">, mac = isMac) =>
  (mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && !e.altKey && !e.shiftKey && keyOf(e) === "k";
