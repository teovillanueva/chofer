---
phase: 2
slug: terminal-emulation
status: draft
nyquist_compliant: true
wave_0_complete: true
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
| 02-01-01 | 01 | 1 | TERM-01 | smoke | `cd native/zig-ghostty-wrapper && zig build -Doptimize=ReleaseFast` | N/A (build) | pending |
| 02-01-02 | 01 | 1 | TERM-01 | smoke | `nm -gU native/zig-ghostty-wrapper/zig-out/lib/libghostty-vt.dylib \| grep ghostty_` | N/A (symbol check) | pending |
| 02-02-00 | 02 | 2 | TERM-01,02,03 | stub | `bun test src/terminal/ --bail` | Wave 0 (Task 0 creates) | pending |
| 02-02-01 | 02 | 2 | TERM-01 | unit | `bun test src/terminal/cell-converter.test.ts` | Created by 02-02 Task 0, promoted by Task 1 | pending |
| 02-02-02 | 02 | 2 | TERM-01,02,03 | integration | `bun test src/terminal/emulator.test.ts` | Created by 02-02 Task 0, promoted by Task 2 | pending |
| 02-02-03 | 02 | 2 | TERM-02 | unit | `bun test src/terminal/dirty-state.test.ts` | Created by 02-02 Task 0, promoted by Task 2 | pending |
| 02-03-01 | 03 | 3 | TERM-01,02,03 | integration | `npx tsc --noEmit` | N/A (type check) | pending |

*Status: pending / green / red / flaky*

---

## Wave 0 Requirements

All Wave 0 items are handled within the plan tasks:

- [x] `native/zig-ghostty-wrapper/` -- Plan 01, Task 1 (extract native library from openmux reference)
- [x] `vendor/ghostty/` -- Plan 01, Task 1 (git submodule for VT parser dependency)
- [x] `src/terminal/emulator.test.ts` -- Plan 02, Task 0 (creates stubs), Task 2 (promotes to real tests)
- [x] `src/terminal/cell-converter.test.ts` -- Plan 02, Task 0 (creates stubs), Task 1 (promotes to real tests)
- [x] `src/terminal/dirty-state.test.ts` -- Plan 02, Task 0 (creates stubs), Task 2 (promotes to real tests)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Visual ANSI color rendering | TERM-01 | Requires TUI display (Phase 4) | Spawn agent, verify colored output renders correctly in terminal view |
| Scroll through history | TERM-03 | Requires UI scroll (Phase 4) | Generate >80 lines of output, scroll up through history |
| Alternate screen restore | TERM-03 | Requires interactive terminal | Run `vim` in agent, exit, verify prior output restored |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 15s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved
