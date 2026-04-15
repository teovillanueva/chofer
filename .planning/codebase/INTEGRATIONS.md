# External Integrations

**Analysis Date:** 2026-04-15

## APIs & External Services

**None configured** - This is a standalone TUI application with no external API integrations. All data and operations are handled locally.

## Data Storage

**Databases:**
- SQLite (native Bun support via `bun:sqlite`)
  - Location: `~/.chofer/data.db`
  - Client: `Database` from `bun:sqlite` (imported in `src/services/db.ts`)
  - Connection settings:
    - WAL mode enabled: `PRAGMA journal_mode = WAL`
    - Foreign key constraints enabled: `PRAGMA foreign_keys = ON`

**Database Schema:**
- `repositories` - Stores repository metadata (id, name, url, path, created_at)
- `sessions` - Stores coding sessions linked to repositories (id, name, repository_id, path, active_agent_id, created_at)
- `agents` - Stores AI agents for sessions (id, name, status, command, session_id, created_at)
- `app_state` - Key-value store for application state (activeSessionId, sidebarVisible, nextId counters)

**File Storage:**
- Local filesystem only
  - Repository clones: `~/.chofer/repositories/<repo_name>/`
  - Session workcopy: `~/.chofer/sessions/<repo_name>/<session_id>/`
  - Application data: `~/.chofer/` directory
  - Logs: `~/.chofer/chofer.log`

**Caching:**
- None - Application loads all data from SQLite on startup

## Authentication & Identity

**Auth Provider:**
- None required for local operation
- Git operations use system Git credentials (SSH keys or HTTPS tokens configured in user's git config)

## Monitoring & Observability

**Error Tracking:**
- None - Errors are logged locally

**Logs:**
- Pino JSON logging to `~/.chofer/chofer.log`
- Log level: debug (configured in `src/services/logger.ts`)
- Logger instance: `logger` exported from `src/services/logger.ts`

## CI/CD & Deployment

**Hosting:**
- None - Desktop/local-only application

**CI Pipeline:**
- None configured

## Environment Configuration

**Required env vars:**
- `HOME` (inferred from process.env.HOME, defaults to `~` if not set)

**Secrets location:**
- No secrets required - Application does not authenticate with external services
- Git authentication handled by system-level Git configuration

## Webhooks & Callbacks

**Incoming:**
- None

**Outgoing:**
- None

## Git Integration

**Operations:**
- Repository cloning: `git clone <url>` → `~/.chofer/repositories/`
- Repository fetching: `git fetch --all` on existing repositories
- Session workcopy creation: `git clone --local` for local cloning efficiency
- Session branch creation: `git checkout -b chofer/<sessionId>` for isolated session branches

**Trigger:** User-initiated commands in command palette (add-repository, new-session, etc.)

**Error handling:** Captured stderr from git commands; errors thrown if exit code !== 0

---

*Integration audit: 2026-04-15*
