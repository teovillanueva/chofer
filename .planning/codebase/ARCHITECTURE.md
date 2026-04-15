# Architecture

**Analysis Date:** 2026-04-15

## Pattern Overview

**Overall:** Layered architecture with Context-based state management and Command Registry pattern

**Key Characteristics:**
- **Presentation Layer**: Solid.js TUI components rendered via `@opentui/solid`
- **State Management**: Two context providers (`SessionProvider` for data, `CommandProvider` for interactions)
- **Command System**: Registry-based pattern with effect-driven routing (submenu, input, confirm)
- **Service Layer**: Thin business logic wrappers around database and filesystem operations
- **Persistence**: SQLite database at `~/.chofer/data.db` with session/agent workcopy files

## Layers

**Presentation (Components):**
- Purpose: Render terminal UI and respond to user interactions
- Location: `src/components/`
- Contains: Box/text elements, component state from contexts
- Depends on: `SessionContext`, `CommandContext`, `@opentui/solid`
- Used by: `App.tsx` (AppLayout)

**State Management (Contexts):**
- Purpose: Hold application state and provide mutations
- Location: `src/contexts/SessionContext.tsx`, `src/commands/CommandContext.tsx`
- Contains: Solid.js stores, mutations, computed accessors (activeSession, activeAgent, activeRepository)
- Depends on: Services layer, Solid.js store
- Used by: Components, Command definitions

**Command Layer (Registry + Execution):**
- Purpose: Define commands, route command effects, handle keyboard shortcuts
- Location: `src/commands/`
- Contains: Registry (map of CommandId → CommandDefinition), effect router, shortcut matcher
- Depends on: `SessionContext` (via `useSession()` in definitions.ts)
- Used by: CommandPalette component, keyboard handler

**Service Layer (Business Logic):**
- Purpose: Thin wrappers around database and filesystem operations
- Location: `src/services/`
- Contains: `db.ts` (persistence), `repository.ts` (git clone/remove), `session.ts` (workcopy creation), `agent.ts` (agent lifecycle)
- Depends on: Bun APIs, SQLite, file system
- Used by: SessionContext mutations

**Data Persistence:**
- Purpose: SQLite database and filesystem storage
- Location: `~/.chofer/data.db`, `~/.chofer/repositories/`, `~/.chofer/sessions/`
- Schema: Tables for repositories, sessions, agents, app_state

## Data Flow

**Adding a Repository:**

1. User presses Ctrl+K → opens CommandPalette
2. User selects "Add Repository" → execute() returns input effect
3. CommandContext routes effect → opens input mode
4. User enters git URL → CommandContext calls session.addRepository(url)
5. SessionContext.addRepository() calls repositoryService.addRepository(url)
6. Repository is cloned to `~/.chofer/repositories/{id}/`
7. choferDb.insertRepo() persists to database
8. SessionContext setState() updates repositories array
9. Components re-render with new repo in sidebar

**Navigating Sessions/Agents (Keyboard):**

1. User presses Alt+Down → CommandContext keyboard handler
2. Calls session.setActiveSession(nextSessionId)
3. SessionContext updates activeSessionId signal
4. Sidebar, TabBar, ContentArea reactively re-render
5. SessionContext.activeSession getter computes and updates

**Command Execution with Effects:**

1. User executes command via palette or shortcut
2. Command execute() returns CommandEffect (submenu | input | confirm | void)
3. CommandContext.routeEffect() switches on type:
   - submenu → set breadcrumb + open palette
   - input → set input mode + open palette
   - confirm → show confirm dialog
4. Component visibility tied to signal state (paletteOpen, confirm.show)
5. On completion (confirm, input submit), effect handler invokes business logic

**State Management:**
- SessionContext holds single source of truth: repositories, sessions, agents, activeSessionId
- CommandContext holds interaction state: palette visibility, breadcrumb, confirm dialogs, toast messages
- Both use Solid.js createStore with reactivity (updates → re-renders)
- SessionProvider wraps CommandProvider (commands need useSession())

## Key Abstractions

**CommandDefinition:**
- Purpose: Declarative command specification with metadata
- Examples: `src/commands/definitions.ts` (50+ defined commands)
- Pattern:
  - `id`: unique identifier (e.g., "add-repository", "new-session-in-{repoId}")
  - `execute()`: returns CommandEffect or void
  - `children`: static child commands for submenus
  - `enabled`: reactive accessor for conditional visibility
  - `shortcut`: keyboard binding
  - Fallback for dynamic commands: "new-session-in-{repoId}" matched in CommandContext.executeCommand()

**CommandEffect:**
- Purpose: Describe what UI state change a command triggers
- Pattern: Discriminated union (type field determines shape)
  - submenu: display child commands with breadcrumb
  - input: accept user text input
  - confirm: show confirmation dialog
  - void: no side effect

**Session/Agent Model:**
- Session: ties repository to workspace, holds active agent reference
- Agent: represents a running AI agent instance in a session
- Workcopy: git workcopy file stored separately from main repo clone

**Repository Service:**
- Purpose: Clone/remove repositories, initialize session workcopy
- Examples: `src/services/repository.ts`, `src/services/git.ts`
- Pattern: Async operations wrap Bun shell calls to git

## Entry Points

**Application Root:**
- Location: `src/index.tsx`
- Triggers: Bun runtime entry
- Responsibilities: Render App to terminal via @opentui/solid

**App Component:**
- Location: `src/App.tsx`
- Triggers: Index.tsx render call
- Responsibilities: Wrap AppLayout in SessionProvider → CommandProvider (order matters)

**AppLayout:**
- Location: `src/App.tsx` (AppLayout function)
- Triggers: SessionProvider initialized
- Responsibilities:
  - Render main layout (Sidebar + ContentArea) when activeSessionId exists
  - Render Home component when no session selected
  - Overlay UI (CommandPalette, ConfirmDialog, busy spinner, toast)
  - Listen for terminal dimension changes

**CommandProvider:**
- Location: `src/commands/CommandContext.tsx`
- Triggers: AppLayout renders
- Responsibilities:
  - Call registerAllCommands() (registers with session context)
  - Manage palette state (open, breadcrumb, input mode)
  - Handle keyboard shortcuts (Ctrl+K, Alt+arrows, Alt+1-9)
  - Route command effects to UI state

## Error Handling

**Strategy:** Toast-based error messaging with try-catch at input submission

**Patterns:**
- Input effects wrapped in try-catch: `CommandContext.wrapInputSubmit()` catches errors and shows toast
- Async operations (addRepository, addSession) return promises; errors caught and displayed
- No error boundary component; fatal errors crash process
- Database constraints (foreign keys, unique paths) prevent orphaned data

## Cross-Cutting Concerns

**Logging:** `src/services/logger.ts` - Pino logger instance (not actively logged in current code)

**Validation:**
- Session paths must be unique in database (UNIQUE constraint)
- Repository URLs validated implicitly via git clone success/failure

**Authentication:** Not applicable - TUI app, no user auth

