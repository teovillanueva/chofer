---
phase: 4
slug: terminal-view-rendering
status: draft
nyquist_compliant: false
wave_0_complete: false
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

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 04-01-01 | 01 | 1 | ACTV-01 | unit | `bun run test` | ❌ W0 | ⬜ pending |
| 04-01-02 | 01 | 1 | ACTV-02 | unit | `bun run test` | ❌ W0 | ⬜ pending |
| 04-02-01 | 02 | 1 | GIT-01 | unit | `bun run test` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] Test infrastructure setup if not already present
- [ ] Test stubs for terminal rendering verification
- [ ] Test stubs for activity indicator logic
- [ ] Test stubs for git service functions

*If none: "Existing infrastructure covers all phase requirements."*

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

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 10s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
