import { describe, expect, test } from "bun:test";
import {
  parseGitStatus,
  parseDiffNumstat,
  mergeGitData,
} from "../git-context";

describe("parseGitStatus", () => {
  test("parses modified file", () => {
    const result = parseGitStatus(" M src/file.ts");
    expect(result).toEqual([{ path: "src/file.ts", status: "M" }]);
  });

  test("parses added file", () => {
    const result = parseGitStatus("A  new-file.ts");
    expect(result).toEqual([{ path: "new-file.ts", status: "A" }]);
  });

  test("parses deleted file", () => {
    const result = parseGitStatus("D  deleted.ts");
    expect(result).toEqual([{ path: "deleted.ts", status: "D" }]);
  });

  test("parses untracked file", () => {
    const result = parseGitStatus("?? untracked.ts");
    expect(result).toEqual([{ path: "untracked.ts", status: "??" }]);
  });

  test("parses renamed file (extracts destination)", () => {
    const result = parseGitStatus("R  old.ts -> new.ts");
    expect(result).toEqual([{ path: "new.ts", status: "R" }]);
  });

  test("handles empty input returning empty array", () => {
    expect(parseGitStatus("")).toEqual([]);
    expect(parseGitStatus("  ")).toEqual([]);
  });

  test("handles multi-line input returning multiple entries", () => {
    const input = " M src/a.ts\nA  src/b.ts\n?? src/c.ts";
    const result = parseGitStatus(input);
    expect(result).toEqual([
      { path: "src/a.ts", status: "M" },
      { path: "src/b.ts", status: "A" },
      { path: "src/c.ts", status: "??" },
    ]);
  });
});

describe("parseDiffNumstat", () => {
  test("parses additions and deletions for a file", () => {
    const result = parseDiffNumstat("10\t5\tsrc/file.ts");
    expect(result).toEqual([
      { path: "src/file.ts", additions: 10, deletions: 5 },
    ]);
  });

  test("handles binary files with additions/deletions = 0", () => {
    const result = parseDiffNumstat("-\t-\timage.png");
    expect(result).toEqual([{ path: "image.png", additions: 0, deletions: 0 }]);
  });

  test("handles empty input returning empty array", () => {
    expect(parseDiffNumstat("")).toEqual([]);
    expect(parseDiffNumstat("  ")).toEqual([]);
  });

  test("handles multi-line input", () => {
    const input = "10\t5\tsrc/a.ts\n3\t1\tsrc/b.ts";
    const result = parseDiffNumstat(input);
    expect(result).toEqual([
      { path: "src/a.ts", additions: 10, deletions: 5 },
      { path: "src/b.ts", additions: 3, deletions: 1 },
    ]);
  });
});

describe("mergeGitData", () => {
  test("merges status and numstat by path", () => {
    const status = [
      { path: "src/file.ts", status: "M" },
      { path: "src/new.ts", status: "A" },
    ];
    const numstat = [
      { path: "src/file.ts", additions: 10, deletions: 5 },
    ];
    const result = mergeGitData(status, numstat);
    expect(result).toEqual([
      { path: "src/file.ts", status: "M", additions: 10, deletions: 5 },
      { path: "src/new.ts", status: "A", additions: 0, deletions: 0 },
    ]);
  });

  test("status entries without numstat get zero additions/deletions", () => {
    const status = [{ path: "untracked.ts", status: "??" }];
    const numstat: Array<{ path: string; additions: number; deletions: number }> = [];
    const result = mergeGitData(status, numstat);
    expect(result).toEqual([
      { path: "untracked.ts", status: "??", additions: 0, deletions: 0 },
    ]);
  });

  test("handles empty inputs", () => {
    expect(mergeGitData([], [])).toEqual([]);
  });
});
