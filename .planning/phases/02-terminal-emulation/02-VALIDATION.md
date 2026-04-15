---
phase: 2
slug: terminal-emulation
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-04-15
---

# Phase 2 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | bun:test + Zig test (native) |
| **Config file** | None -- `bun test` discovers `*.test.ts` files |
| **Quick run command** | `bun test src/terminal/` |
| **Full suite command** | `cd native/zig-ghostty-wrapper && zig build test && cd ../.. && bun test src/terminal/` |
| **Estimated runtime** | ~15 seconds |

---

## Sampling Rate

- **After every task commit:** Run `bun test src/terminal/`
- **After every plan wave:** Run `cd native/zig-ghostty-wrapper && zig build test && cd ../.. && bun test src/terminal/`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 02-01-01 | 01 | 1 | TERM-01 | smoke | `cd native/zig-ghostty-wrapper && zig build -Doptimize=ReleaseFast` | Wave 0 | ⬜ pending |
| 02-01-02 | 01 | 1 | TERM-01 | unit | `bun test src/terminal/cell-converter.test.ts` | Wave 0 | ⬜ pending |
| 02-02-01 | 02 | 1 | TERM-01 | unit | `bun test src/terminal/emulator.test.ts -t "colors"` | Wave 0 | ⬜ pending |
| 02-02-02 | 02 | 1 | TERM-02 | unit | `bun test src/terminal/emulator.test.ts -t "dirty"` | Wave 0 | ⬜ pending |
| 02-02-03 | 02 | 1 | TERM-02 | unit | `bun test src/terminal/dirty-state.test.ts` | Wave 0 | ⬜ pending |
| 02-03-01 | 03 | 2 | TERM-03 | unit | `bun test src/terminal/emulator.test.ts -t "scrollback"` | Wave 0 | ⬜ pending |
| 02-03-02 | 03 | 2 | TERM-03 | unit | `bun test src/terminal/emulator.test.ts -t "trim"` | Wave 0 | ⬜ pending |
| 02-03-03 | 03 | 2 | TERM-03 | unit | `bun test src/terminal/emulator.test.ts -t "alternate"` | Wave 0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `native/zig-ghostty-wrapper/` -- extract native library from openmux reference
- [ ] `vendor/ghostty/` -- Git submodule for VT parser dependency
- [ ] `src/terminal/emulator.test.ts` -- stubs for TERM-01, TERM-02, TERM-03
- [ ] `src/terminal/cell-converter.test.ts` -- stubs for TERM-01 cell conversion
- [ ] `src/terminal/dirty-state.test.ts` -- stubs for TERM-02 dirty tracking

*If none: "Existing infrastructure covers all phase requirements."*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Visual ANSI color rendering | TERM-01 | Requires TUI display (Phase 4) | Spawn agent, verify colored output renders correctly in terminal view |
| Scroll through history | TERM-03 | Requires UI scroll (Phase 4) | Generate >80 lines of output, scroll up through history |
| Alternate screen restore | TERM-03 | Requires interactive terminal | Run `vim` in agent, exit, verify prior output restored |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
