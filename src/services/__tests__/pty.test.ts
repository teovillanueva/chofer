import { describe, expect, test } from "bun:test";

import { buildCommandArgs } from "../pty";

describe("buildCommandArgs", () => {
  test("includes codex notify config for a new codex session", () => {
    const result = buildCommandArgs("codex", "", "/tmp/project", false);
    const notifyArg = result.args.find((arg) => arg.startsWith("notify="));

    expect(result.file).toBe("codex");
    expect(result.args).toContain("--cd");
    expect(result.args).toContain("/tmp/project");
    expect(result.args).toContain("-c");
    expect(notifyArg).toBeDefined();
  });

  test("includes the same codex notify config when resuming a codex session", () => {
    const newSession = buildCommandArgs("codex", "", "/tmp/project", false);
    const resumedSession = buildCommandArgs("codex", "019d-session-id", "/tmp/project", true);
    const newNotifyArg = newSession.args.find((arg) => arg.startsWith("notify="));
    const resumedNotifyArg = resumedSession.args.find((arg) => arg.startsWith("notify="));

    expect(resumedSession.file).toBe("codex");
    expect(resumedSession.args[0]).toBe("resume");
    expect(resumedSession.args).toContain("019d-session-id");
    expect(resumedSession.args).toContain("-c");
    expect(resumedNotifyArg).toBeDefined();
    expect(resumedNotifyArg).toBe(newNotifyArg);
  });
});
