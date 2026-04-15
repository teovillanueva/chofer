---
phase: 3
slug: context-layer-integration
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-04-15
---

# Phase 3 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | bun:test (built into Bun runtime) |
| **Config file** | none (Bun uses defaults) |
| **Quick run command** | `bun test src/contexts/` |
| **Full suite command** | `bun test` |
| **Estimated runtime** | ~5 seconds |

---

## Sampling Rate

- **After every task commit:** Run `bun test src/contexts/`
- **After every plan wave:** Run `bun test`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 5 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 03-01-01 | 01 | 1 | SC-01 | unit | `bun test src/contexts/ -t "multiple agents"` | ❌ W0 | ⬜ pending |
| 03-01-02 | 01 | 1 | SC-02 | unit | `bun test src/contexts/ -t "session switch"` | ❌ W0 | ⬜ pending |
| 03-01-03 | 01 | 1 | SC-03 | unit | `bun test src/contexts/ -t "cleanup"` | ❌ W0 | ⬜ pending |
| 03-01-04 | 01 | 1 | SC-04 | unit | `bun test src/contexts/ -t "context access"` | ❌ W0 | ⬜ pending |
| 03-01-05 | 01 | 1 | SCROLL | unit | `bun test src/contexts/ -t "scroll persist"` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `src/contexts/__tests__/TerminalContext.test.ts` — unit tests for TerminalContext
- [ ] Mock ITerminalEmulator for testing without native FFI (implements onUpdate, getDirtyUpdate, getTerminalState, getScrollbackLength, isDisposed, dispose)

*If none: "Existing infrastructure covers all phase requirements."*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Scroll position persists visually across tab switches | SCROLL | Requires visual verification of terminal renderer (Phase 4) | Switch agents, scroll up, switch away, switch back — verify position |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 5s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
