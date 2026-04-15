---
phase: 4
slug: terminal-view-rendering
status: draft
nyquist_compliant: true
wave_0_complete: true
created: 2026-04-15
---

# Phase 4 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest |
| **Config file** | vitest.config.ts or "none — Wave 0 installs" |
| **Quick run command** | `bun run test` |
| **Full suite command** | `bun run test` |
| **Estimated runtime** | ~10 seconds |

---

## Sampling Rate

- **After every task commit:** Run `bun run test`
- **After every plan wave:** Run `bun run test`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 10 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | Status |
|---------|------|------|-------------|-----------|-------------------|--------|
| 04-01-01 | 01 | 1 | ACTV-01 | unit | `bun test src/lib/__tests__/rgba-cache.test.ts src/lib/__tests__/cell-renderer.test.ts` | pending |
| 04-01-02 | 01 | 1 | ACTV-02 | typecheck | `npx tsc --noEmit --pretty` | pending |
| 04-02-01 | 02 | 2 | GIT-01 | unit | `bun test src/services/__tests__/git-context.test.ts` | pending |
| 04-02-02 | 02 | 2 | ACTV-01, ACTV-02, GIT-01 | typecheck | `npx tsc --noEmit --pretty` | pending |

*Status: pending / green / red / flaky*

---

## Wave 0 Requirements

Tests are co-created with implementation in each task (not pre-created in a separate Wave 0 plan). Each task's `<verify>` includes an `<automated>` command that runs the tests created within that task. No separate Wave 0 plan is needed.

*Existing infrastructure covers all phase requirements.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Live terminal output renders smoothly (no flicker) | ACTV-01 | Visual rendering quality | Launch agent, observe terminal output streaming |
| Activity indicator visible in sidebar/tabs | ACTV-02 | TUI visual verification | Start agent, switch away, verify dot appears |
| Multi-agent tab switching is instant | ACTV-01 | Visual latency perception | Switch between 2+ agent tabs rapidly |
| Git branch displays correctly | GIT-01 | TUI layout verification | Open git panel, verify branch matches `git branch` |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify commands
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] No Wave 0 gaps — tests co-created with implementation
- [x] No watch-mode flags
- [x] Feedback latency < 10s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** ready
