import { describe, expect, it } from "bun:test";
import { classifyKeyAction } from "../CommandContext";
import { encodeKeyFallback } from "../../terminal/key-encoder-fallback";
import { DEFAULT_FALLBACK_OPTIONS } from "../../terminal/key-encoder-fallback";

// ---------------------------------------------------------------------------
// classifyKeyAction -- pure function tests for focus mode gating logic
// ---------------------------------------------------------------------------

describe("classifyKeyAction", () => {
  const runningAgent = { status: "running" };
  const stoppedAgent = { status: "stopped" };
  const errorAgent = { status: "error" };
  const idleAgent = { status: "idle" };

  describe("when focusMode is true", () => {
    it("Alt+Escape returns 'exit-focus'", () => {
      expect(classifyKeyAction(true, "escape", false, true, runningAgent, false)).toBe(
        "exit-focus",
      );
    });

    it("bare Escape returns 'forward-to-pty'", () => {
      expect(classifyKeyAction(true, "escape", false, false, runningAgent, false)).toBe(
        "forward-to-pty",
      );
    });

    it("regular key 'a' returns 'forward-to-pty'", () => {
      expect(classifyKeyAction(true, "a", false, false, runningAgent, false)).toBe(
        "forward-to-pty",
      );
    });

    it("Ctrl+K returns 'forward-to-pty' (shortcuts go to PTY when focused)", () => {
      expect(classifyKeyAction(true, "k", true, false, runningAgent, false)).toBe(
        "forward-to-pty",
      );
    });

    it("arrow key 'up' returns 'forward-to-pty'", () => {
      expect(classifyKeyAction(true, "up", false, false, runningAgent, false)).toBe(
        "forward-to-pty",
      );
    });

    it("Ctrl+C returns 'forward-to-pty'", () => {
      expect(classifyKeyAction(true, "c", true, false, runningAgent, false)).toBe(
        "forward-to-pty",
      );
    });
  });

  describe("when focusMode is false", () => {
    it("Ctrl+I with running agent returns 'enter-focus'", () => {
      expect(
        classifyKeyAction(false, "i", true, false, runningAgent, false),
      ).toBe("enter-focus");
    });

    it("Ctrl+I with stopped agent returns 'show-toast'", () => {
      expect(
        classifyKeyAction(false, "i", true, false, stoppedAgent, false),
      ).toBe("show-toast");
    });

    it("Ctrl+I with error agent returns 'show-toast'", () => {
      expect(
        classifyKeyAction(false, "i", true, false, errorAgent, false),
      ).toBe("show-toast");
    });

    it("Enter with running agent returns 'passthrough' (not focus)", () => {
      expect(
        classifyKeyAction(false, "return", false, false, runningAgent, false),
      ).toBe("passthrough");
    });

    it("Ctrl+I with no active agent returns 'passthrough'", () => {
      expect(
        classifyKeyAction(false, "i", true, false, undefined, false),
      ).toBe("passthrough");
    });

    it("Ctrl+K returns 'passthrough' (normal shortcut processing)", () => {
      expect(
        classifyKeyAction(false, "k", true, false, runningAgent, false),
      ).toBe("passthrough");
    });

    it("Ctrl+I with overlay open returns 'passthrough'", () => {
      expect(
        classifyKeyAction(false, "i", true, false, runningAgent, true),
      ).toBe("passthrough");
    });

    it("random key returns 'passthrough'", () => {
      expect(
        classifyKeyAction(false, "x", false, false, runningAgent, false),
      ).toBe("passthrough");
    });
  });
});

// ---------------------------------------------------------------------------
// Key encoding integration path validation
// ---------------------------------------------------------------------------

describe("key encoding integration", () => {
  it("encodeKeyFallback produces expected output for a sample key", () => {
    // Validates the import chain works and fallback encoder produces correct output
    // Note: fallback encoder uses event.sequence for printable chars, not event.key
    const result = encodeKeyFallback(
      { key: "a", ctrl: false, alt: false, shift: false, meta: false, sequence: "a" },
      DEFAULT_FALLBACK_OPTIONS,
    );
    expect(result).toBe("a");
  });

  it("encodeKeyFallback produces Ctrl sequence for Ctrl+C", () => {
    const result = encodeKeyFallback(
      { key: "c", ctrl: true, alt: false, shift: false, meta: false },
      DEFAULT_FALLBACK_OPTIONS,
    );
    expect(result).toBe("\x03");
  });
});
