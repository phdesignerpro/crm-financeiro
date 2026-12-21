import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it("aceita caminhos internos", () => {
    expect(safeNext("/convite/abc123")).toBe("/convite/abc123");
    expect(safeNext("/familia")).toBe("/familia");
  });
  it.each(["//evil.com", "https://evil.com", "/\\evil.com", "javascript:alert(1)", "", null, undefined, 42, "/a?x=1"])(
    "rejeita %j", (v) => expect(safeNext(v)).toBe("/inicio"));
});
