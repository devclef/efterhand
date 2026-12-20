import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { L1_READ, RF1_LABEL_GAP_PX, TK1_READ } from "../../tools/qa/layout-check.mjs";

// The L1 and TK1 readers run inside the browser through page.evaluate. These tests call them
// against a small stand-in for the DOM, so the 12 px same-band gap is pinned without a browser.

type Rect = { left: number; right: number; top: number; bottom: number; width: number; height: number };
type Node = {
  textContent: string;
  parentElement: Node | null;
  getBoundingClientRect: () => Rect;
  getAttribute: (name: string) => string | null;
  closest: (sel: string) => Node | null;
  querySelector: (sel: string) => Node | null;
  querySelectorAll: (sel: string) => Node[];
};

const rect = (left: number, right: number, top: number, bottom: number): Rect => ({
  left,
  right,
  top,
  bottom,
  width: right - left,
  height: bottom - top,
});

// A node whose attributes and queries answer from the lists it was given.
function node(attrs: Record<string, string>, r: Rect, text = ""): Node {
  const self: Node = {
    textContent: text,
    parentElement: null,
    getBoundingClientRect: () => r,
    getAttribute: (name) => attrs[name] ?? null,
    closest: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  return self;
}

// Stand-in for the page: each selector returns the nodes registered for it.
function page(selectors: Record<string, Node[]>) {
  return {
    querySelectorAll: (sel: string) => selectors[sel] ?? [],
    querySelector: (sel: string) => (selectors[sel] ?? [])[0] ?? null,
    body: { tag: "body" },
  };
}

type GlobalWithDocument = { document?: unknown };
const g = globalThis as GlobalWithDocument;

function useDocument(doc: unknown) {
  g.document = doc;
}

afterEach(() => {
  delete g.document;
});

// Two Scale_Labels in one figure entry, positioned by their horizontal boxes.
function labelPair(a: Rect, b: Rect, kinds = ["Then", "Your answer"]) {
  const entry = { id: "entry" } as unknown as Node;
  const first = node({ "data-line-label": kinds[0] }, a, kinds[0]);
  const second = node({ "data-line-label": kinds[1] }, b, kinds[1]);
  for (const el of [first, second]) {
    el.closest = (sel: string) => (sel === "[data-figure-entry]" ? entry : null);
    el.parentElement = entry as unknown as Node;
  }
  return { labels: [first, second], entry };
}

// design.md A6 (spec 21): 7.1 px between the "Then" and "Your answer" boxes in one band.
const A6_THEN = rect(19.6, 100.4, 800, 818);
const A6_ANSWER = rect(107.5, 200, 800, 818);
// The passing build reading: the same two labels, 14 px apart.
const PASS_ANSWER = rect(114.4, 207, 800, 818);

describe("L1 reader: label gap in one band (12 px)", () => {
  it("reports two labels 7.1 px apart in one band as a failure (A6 fixture)", () => {
    const { labels } = labelPair(A6_THEN, A6_ANSWER);
    useDocument(page({ "[data-line-label]": labels }));
    const r = L1_READ(RF1_LABEL_GAP_PX);
    expect(r.missing).toBe(false);
    expect(r.overlaps).toEqual(["entry 1: Then and Your answer are 7.1 px apart, want 12 px"]);
  });

  it("reports labels 7 px apart as a failure", () => {
    const { labels } = labelPair(rect(0, 50, 0, 10), rect(57, 100, 0, 10));
    useDocument(page({ "[data-line-label]": labels }));
    expect(L1_READ(RF1_LABEL_GAP_PX).overlaps).toEqual(["entry 1: Then and Your answer are 7.0 px apart, want 12 px"]);
  });

  it("passes labels 12 px apart in one band", () => {
    const { labels } = labelPair(rect(0, 50, 0, 10), rect(62, 100, 0, 10));
    useDocument(page({ "[data-line-label]": labels }));
    expect(L1_READ(RF1_LABEL_GAP_PX).overlaps).toEqual([]);
  });

  it("passes the existing passing build reading (14 px apart)", () => {
    const { labels } = labelPair(A6_THEN, PASS_ANSWER);
    useDocument(page({ "[data-line-label]": labels }));
    const r = L1_READ(RF1_LABEL_GAP_PX);
    expect(r.overlaps).toEqual([]);
    expect(r.labels).toBe(2);
  });

  it("does not judge a 7 px horizontal gap between labels stacked in different bands", () => {
    const { labels } = labelPair(rect(0, 50, 0, 10), rect(57, 100, 20, 30));
    useDocument(page({ "[data-line-label]": labels }));
    expect(L1_READ(RF1_LABEL_GAP_PX).overlaps).toEqual([]);
  });
});

// One Number_Line: an axis whose root holds the ticks and labels of that line.
function tkLine(opts: { labels: [Rect, Rect]; ticks?: [number, number] }) {
  const axisRect = rect(0, 492, 800, 802);
  const kinds = ["Then", "Your answer"];
  const root = { tag: "root" } as unknown as Node;
  const axis = node({ "data-line-axis": "" }, axisRect);
  axis.parentElement = root;
  const labels = opts.labels.map((r, i) => node({ "data-line-label": kinds[i] }, r, kinds[i]));
  const ticks = labels.map((l, i) => {
    const x = (opts.ticks?.[i] ?? (l.getBoundingClientRect().left + l.getBoundingClientRect().right) / 2);
    return node({ "data-line-tick": kinds[i] }, rect(x - 1, x + 1, 800, 810));
  });
  const doc = page({ "[data-line-axis]": [axis] });
  const rootQuery = (sel: string) => {
    if (sel === "[data-line-label]") return labels;
    if (sel === "[data-line-tick]") return ticks;
    return [];
  };
  Object.assign(root as unknown as Record<string, unknown>, {
    querySelector: (sel: string) => rootQuery(sel)[0] ?? null,
    querySelectorAll: rootQuery,
  });
  return doc;
}

describe("TK1 reader: label gap in one band (12 px)", () => {
  beforeEach(() => {
    useDocument(undefined);
  });

  it("reports two labels 7.1 px apart in one band as a failure (A6 fixture)", () => {
    useDocument(tkLine({ labels: [A6_THEN, A6_ANSWER] }));
    const r = TK1_READ(RF1_LABEL_GAP_PX);
    expect(r.missing).toBe(false);
    expect(r.overlaps).toEqual(["Then / Your answer 7.1 px apart"]);
  });

  it("reports labels 7 px apart as a failure", () => {
    useDocument(tkLine({ labels: [rect(0, 50, 800, 810), rect(57, 100, 800, 810)] }));
    expect(TK1_READ(RF1_LABEL_GAP_PX).overlaps).toEqual(["Then / Your answer 7.0 px apart"]);
  });

  it("passes labels 12 px apart in one band", () => {
    useDocument(tkLine({ labels: [rect(0, 50, 800, 810), rect(62, 100, 800, 810)] }));
    expect(TK1_READ(RF1_LABEL_GAP_PX).overlaps).toEqual([]);
  });

  it("passes the existing passing build reading (14 px apart)", () => {
    useDocument(tkLine({ labels: [A6_THEN, PASS_ANSWER] }));
    expect(TK1_READ(RF1_LABEL_GAP_PX).overlaps).toEqual([]);
  });

  it("does not judge labels separated across bands by the same-band gap", () => {
    useDocument(tkLine({ labels: [rect(0, 50, 800, 810), rect(57, 100, 830, 840)] }));
    expect(TK1_READ(RF1_LABEL_GAP_PX).overlaps).toEqual([]);
  });
});
