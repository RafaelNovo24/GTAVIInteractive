import { describe, expect, it } from "vitest";
import { SECTION_END, SECTION_START } from "./export-wiki.ts";
import { blockEdited, fixMapEmbeds, mergeMap, sameJson } from "./sync-wiki.ts";

describe("sameJson", () => {
  it("treats re-indented JSON as unchanged, so the wiki isn't edited for formatting", () => {
    expect(sameJson('{\n\t"a": [1, 2]\n}', '{"a":[1,2]}')).toBe(true);
  });

  it("sees a changed value, a missing page, or unparsable content as needing an edit", () => {
    expect(sameJson('{"a":[1,2]}', '{"a":[1,3]}')).toBe(false);
    expect(sameJson(undefined, '{"a":1}')).toBe(false);
    expect(sameJson("not json", '{"a":1}')).toBe(false);
  });
});

describe("fixMapEmbeds", () => {
  const tag = (t: string) => `<map width="100%" height="600px">${t}</map>`;

  it("swaps {{Map|data=Map:GTA VI: ...}} for <map>, which draws our tiled pages", () => {
    expect(fixMapEmbeds("==Interactive Map==\n{{Map|data=Map:GTA VI: Stunt Jumps}}\n")).toBe(
      `==Interactive Map==\n${tag("Map:GTA VI: Stunt Jumps")}\n`,
    );
    expect(fixMapEmbeds("{{ map | categories=1 | data = Map:GTA VI: BASE Jumps |80%}}")).toBe(
      tag("Map:GTA VI: BASE Jumps"),
    );
  });

  it("leaves other games' image maps and existing <map> tags alone", () => {
    const page = `{{Map|data=Map:GTA V: Nuclear Waste}}\n${tag("Map:GTA VI: Knife Flights")}`;
    expect(fixMapEmbeds(page)).toBe(page);
  });
});

describe("blockEdited", () => {
  const page = (...rows: string[]) => `Intro x:9, y:9\n${SECTION_START}\n${rows.join("\n")}\n${SECTION_END}\nOutro`;

  it("sees a moved pin, a new pin or a changed setting inside the block, so the sync leaves the page alone", () => {
    const ours = page("|width=100%", "|x:1, y:2, title:A");
    expect(blockEdited(page("|width=100%", "|x:1, y:3, title:A"), ours)).toBe(true);
    expect(blockEdited(page("|width=100%", "|x:1, y:2, title:A", "|x:5, y:6, title:B"), ours)).toBe(true);
    expect(blockEdited(page("|width=50%", "|x:1, y:2, title:A"), ours)).toBe(true);
  });

  it("ignores edits outside the block and whitespace the wiki trims", () => {
    const ours = page("|x:1, y:2, title:A");
    expect(blockEdited(page("|x:1, y:2, title:A").replace("Outro", "New text x:7, y:7"), ours)).toBe(false);
    expect(blockEdited(page("|x:1, y:2, title:A ", ""), ours)).toBe(false);
  });

  it("on a page we never edited, lets the sync fill empty markers but not replace someone's content", () => {
    expect(blockEdited(page(), undefined)).toBe(false);
    expect(blockEdited(page("|x:1, y:2, title:A"), undefined)).toBe(true);
  });
});

describe("mergeMap", () => {
  const pin = (x: number, id = String(x)) => ({ id, categoryId: "1", position: [x, 0] });
  const map = (...markers: object[]) => JSON.stringify({ categories: [{ id: "1" }], markers });
  const positions = (text: string) =>
    (JSON.parse(text) as { markers: { position: number[] }[] }).markers.map((m) => m.position[0]);

  it("writes the generated page when nobody else edited it since our last edit", () => {
    expect(mergeMap(map(pin(1)), map(pin(1)), map(pin(2)))).toBe(map(pin(2)));
    expect(mergeMap(undefined, undefined, map(pin(2)))).toBe(map(pin(2)));
  });

  it("keeps an editor's moved, deleted and added pins and applies only our own changes on top", () => {
    // ours had 1, 2, 3; editor moved 1 to 10, deleted 2, added 20; we now drop 3 and add 4
    const merged = mergeMap(map(pin(10), pin(3), pin(20)), map(pin(1), pin(2), pin(3)), map(pin(1), pin(2), pin(4)));
    expect(positions(merged)).toEqual([10, 20, 4]);
    expect((JSON.parse(merged) as { markers: { id: string }[] }).markers.at(-1)!.id).toBe("21");
  });

  it("keeps the editor's other settings and adds nothing they already have", () => {
    const theirs = JSON.stringify({ categories: [{ id: "1" }], description: "Theirs", markers: [pin(4, "9")] });
    const merged = JSON.parse(mergeMap(theirs, map(), map(pin(4)))) as { description: string; markers: unknown[] };
    expect(merged.description).toBe("Theirs");
    expect(merged.markers).toHaveLength(1);
  });
});
