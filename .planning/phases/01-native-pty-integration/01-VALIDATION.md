---
phase: 1
slug: native-pty-integration
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-04-15
---

# Phase 1 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | bun:test (built into Bun runtime) |
| **Config file** | none — Wave 0 installs |
| **Quick run command** | `bun test src/services/__tests__/` |
| **Full suite command** | `bun test` |
| **Estimated runtime** | ~5 seconds |

---

## Sampling Rate

- **After every task commit:** Run `bun test src/services/__tests__/`
- **After every plan wave:** Run `bun test`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 5 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 01-01-01 | 01 | 1 | PTY-01 | integration | `bun test src/services/__tests__/pty-spawn.test.ts -t "claude"` | ❌ W0 | ⬜ pending |
| 01-01-02 | 01 | 1 | PTY-02 | integration | `bun test src/services/__tests__/pty-spawn.test.ts -t "codex"` | ❌ W0 | ⬜ pending |
| 01-01-03 | 01 | 1 | PTY-03 | integration | `bun test src/services/__tests__/pty-spawn.test.ts -t "auto-spawn"` | ❌ W0 | ⬜ pending |
| 01-02-01 | 02 | 1 | PTY-04 | unit | `bun test src/services/__tests__/pty-persistence.test.ts` | ❌ W0 | ⬜ pending |
| 01-03-01 | 03 | 1 | LIFE-04 | unit | `bun test src/services/__tests__/pty-cleanup.test.ts` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `src/services/__tests__/pty-spawn.test.ts` — stubs for PTY-01, PTY-02, PTY-03
- [ ] `src/services/__tests__/pty-persistence.test.ts` — stubs for PTY-04
- [ ] `src/services/__tests__/pty-cleanup.test.ts` — stubs for LIFE-04
- [ ] Zig build: `cd native/zig-pty && zig build -Doptimize=ReleaseFast` — must succeed before tests
- [ ] Test helper: mock Terminal class for unit tests that don't need real PTY allocation

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Agent CLI spawns visually in worktree | PTY-01, PTY-02 | Requires real PTY allocation + CLI binary | 1. Create repo + session 2. Add claude agent 3. Verify process appears in `ps` with correct cwd |
| No zombie processes after exit | LIFE-04 | Requires full app lifecycle | 1. Start Chofer 2. Spawn agents 3. Exit Chofer 4. Run `ps aux | grep -E 'claude|codex'` — no orphans |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 5s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
