import { afterEach, describe, expect, it, vi } from "vitest";

import { whenInView } from "./when-in-view";

/** An observer the test moves things into view with. */
class FakeObserver {
  static all: FakeObserver[] = [];
  target: Element | null = null;
  constructor(private readonly tell: IntersectionObserverCallback) {
    FakeObserver.all.push(this);
  }
  observe(target: Element) {
    this.target = target;
  }
  disconnect() {
    this.target = null;
  }
  report(isIntersecting: boolean) {
    if (this.target === null) return;
    this.tell([{ isIntersecting } as IntersectionObserverEntry], this as never);
  }
}
const Observer = FakeObserver as unknown as typeof IntersectionObserver;
const element = () => ({}) as Element;

afterEach(() => {
  FakeObserver.all = [];
});

describe("whenInView", () => {
  it("tells about the seals in view only, out of 100", () => {
    const seen: number[] = [];
    for (let i = 0; i < 100; i++) whenInView(element(), () => seen.push(i), Observer);
    expect(seen).toEqual([]);
    FakeObserver.all.forEach((observer, i) => observer.report(i < 6));
    expect(seen).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("tells once and then stops watching", () => {
    const onSeen = vi.fn();
    whenInView(element(), onSeen, Observer);
    const [observer] = FakeObserver.all;
    observer.report(true);
    observer.report(true);
    expect(onSeen).toHaveBeenCalledOnce();
    expect(observer.target).toBeNull();
  });

  it("stops watching when asked to", () => {
    const onSeen = vi.fn();
    whenInView(element(), onSeen, Observer)();
    FakeObserver.all[0].report(true);
    expect(onSeen).not.toHaveBeenCalled();
  });

  it("tells straight away without IntersectionObserver", () => {
    const onSeen = vi.fn();
    whenInView(element(), onSeen, undefined);
    expect(onSeen).toHaveBeenCalledOnce();
  });
});
