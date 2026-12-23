import { describe, expect, it } from "vitest";
import { z } from "zod";
import { firstIssueField } from "./request-errors";

function issue(path: PropertyKey[]): z.core.$ZodIssue {
  return { code: "custom", path, message: "x", input: "SECRET-VALUE" };
}

describe("firstIssueField", () => {
  it("returns a string path head", () => {
    expect(firstIssueField(new z.ZodError([issue(["nonce", 0])]))).toBe("nonce");
  });

  it("returns a numeric path head as a string", () => {
    expect(firstIssueField(new z.ZodError([issue([2, "x"])]))).toBe("2");
  });

  it("falls back to body for an empty path", () => {
    expect(firstIssueField(new z.ZodError([issue([])]))).toBe("body");
  });

  it("falls back to body when there are no issues", () => {
    expect(firstIssueField(new z.ZodError([]))).toBe("body");
  });

  it("uses only the first issue and never the submitted value", () => {
    const field = firstIssueField(
      new z.ZodError([issue(["letterId"]), issue(["envelope"])]),
    );
    expect(field).toBe("letterId");
    expect(field).not.toContain("SECRET");
  });

  it("names the field from a real schema failure", () => {
    const result = z.object({ letterId: z.string() }).safeParse({ letterId: 7 });
    expect(result.success).toBe(false);
    if (!result.success) expect(firstIssueField(result.error)).toBe("letterId");
  });
});
