import { afterEach, describe, expect, test } from "bun:test";

import { feedData, unwatchAgent, watchAgent } from "../status-watcher";

describe("status-watcher", () => {
  afterEach(() => {
    unwatchAgent("agent-1");
  });

  test("transitions codex from thinking to done when Codex emits an OSC 9 completion notification", () => {
    const states: string[] = [];

    watchAgent("agent-1", (state) => {
      states.push(state);
    });

    feedData("agent-1", "\u001b]0;⠋ session-14\u0007", "codex");
    feedData("agent-1", "\u001b]9;Turn complete\u0007", "codex");

    expect(states).toEqual(["thinking", "done"]);
  });
});
