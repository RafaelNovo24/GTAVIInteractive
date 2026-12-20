import { describe, expect, it } from "vitest";
import { isPaletteKey, isTyping, keyOf } from "./shortcuts";

const press = (key: string, code: string, more: Partial<KeyboardEvent> = {}) =>
  ({ key, code, shiftKey: false, metaKey: false, ctrlKey: false, altKey: false, ...more }) as KeyboardEvent;

describe("keyOf", () => {
  it("lowercases Latin keys and leaves named keys alone", () => {
    expect(keyOf(press("H", "KeyH", { shiftKey: true }))).toBe("h");
    expect(keyOf(press("?", "Slash", { shiftKey: true }))).toBe("?");
    expect(keyOf(press("Escape", "Escape"))).toBe("Escape");
  });
  it("reads a Russian or Arabic layout's letters by their place on the keyboard", () => {
    expect(keyOf(press("р", "KeyH"))).toBe("h");
    expect(keyOf(press("ا", "KeyH"))).toBe("h");
    expect(keyOf(press("х", "BracketLeft"))).toBe("[");
    expect(keyOf(press("ج", "BracketLeft"))).toBe("[");
  });
  it("keeps a non-Latin key it has no place for", () => {
    expect(keyOf(press("ё", "Backquote"))).toBe("ё");
  });
});

describe("isPaletteKey", () => {
  it("takes ⌘K on a Mac and Ctrl K elsewhere, on any layout, and nothing else", () => {
    expect(isPaletteKey(press("k", "KeyK", { metaKey: true }), true)).toBe(true);
    expect(isPaletteKey(press("k", "KeyK", { ctrlKey: true }), true)).toBe(false); // a Mac's delete-to-end-of-line
    expect(isPaletteKey(press("k", "KeyK", { ctrlKey: true }), false)).toBe(true);
    expect(isPaletteKey(press("л", "KeyK", { ctrlKey: true }), false)).toBe(true);
    expect(isPaletteKey(press("k", "KeyK"), false)).toBe(false);
    expect(isPaletteKey(press("K", "KeyK", { ctrlKey: true, shiftKey: true }), false)).toBe(false);
  });
});

describe("isTyping", () => {
  const el = (tagName: string, more: Record<string, unknown> = {}) => ({ tagName, ...more }) as unknown as EventTarget;
  it("is true in text fields and false on buttons, checkboxes and the page", () => {
    expect(isTyping(el("INPUT", { type: "search" }))).toBe(true);
    expect(isTyping(el("TEXTAREA"))).toBe(true);
    expect(isTyping(el("DIV", { isContentEditable: true }))).toBe(true);
    expect(isTyping(el("INPUT", { type: "checkbox" }))).toBe(false);
    expect(isTyping(el("BUTTON"))).toBe(false);
    expect(isTyping(null)).toBe(false);
  });
});
