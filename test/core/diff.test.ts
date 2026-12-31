import { describe, expect, it } from "vitest";
import { applyEdit, minimalEdit } from "../../src/core/diff";

describe("minimalEdit", () => {
  it("finds the smallest replacement and round-trips", () => {
    const cases: [string, string][] = [
      ["abc", "abc"],
      ["abc", "abXc"],
      ["- a\n- b\n", "- b\n- a\n"],
      ["", "x"],
      ["x", ""],
      ["aaa", "aa"],
      ["😀b", "😁b"],
      ["a😀", "a😁"],
    ];
    for (const [a, b] of cases) {
      const e = minimalEdit(a, b);
      expect(applyEdit(a, e)).toBe(b);
    }
    expect(minimalEdit("hello world", "hello brave world")).toEqual({ from: 6, to: 6, insert: "brave " });
    const emoji = minimalEdit("😀b", "😁b");
    expect(emoji).toEqual({ from: 0, to: 2, insert: "😁" });
  });
});
