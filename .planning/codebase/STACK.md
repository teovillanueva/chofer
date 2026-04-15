# Technology Stack

**Analysis Date:** 2026-04-15

## Languages

**Primary:**
- TypeScript 5.x - All source code in `src/` directory
- JSX/TSX - UI components using Solid.js reactive syntax

## Runtime

**Environment:**
- Bun 1.1.15 - JavaScript runtime and package manager (used for development and execution)

**Package Manager:**
- Bun - Bundler and package manager
- Lockfile: `bun.lockb` (present)

## Frameworks

**Core:**
- Solid.js 1.9.9 - Reactive UI framework for TUI components
- @opentui/solid 0.1.99 - OpenTUI bindings for Solid.js (terminal UI library)
- @opentui/core 0.1.99 - Core OpenTUI library (terminal rendering and input handling)

**Build/Dev:**
- Babel 7.29.0+ - JavaScript transpiler (@babel/core, @babel/preset-typescript)
- babel-preset-solid 1.9.9 - Babel preset for compiling Solid.js JSX

## Key Dependencies

**Critical:**
- pino 10.3.1 - Structured JSON logging framework, writes to `~/.chofer/chofer.log`
- solid-js/store - State management for Solid.js (reactive store API)

**Infrastructure:**
- Built-in Bun APIs:
  - `bun:sqlite` - SQLite database driver (native, no external package needed)
  - Node.js compatibility for `path` and `fs` modules

## Configuration

**Environment:**
- TypeScript strict mode enabled with `verbatimModuleSyntax: true`
- JSX source: `@opentui/solid` (jsxImportSource in tsconfig.json)
- Module detection: bundler mode with `moduleResolution: "bundler"`

**Build:**
- `tsconfig.json` - TypeScript compilation and JSX configuration
- `package.json` - Project metadata and script definitions

## Platform Requirements

**Development:**
- Bun 1.1.15 (or compatible version)
- TypeScript 5.x (peer dependency)
- macOS/Linux/Windows system with file system and Git available

**Production:**
- Bun runtime for execution
- SQLite database support (built into Bun)
- Git command-line tool installed on system (for repository operations)
- File system access for `~/.chofer/` directory

## Start Scripts

**Development:**
```bash
bun run --watch src/index.tsx
```

---

*Stack analysis: 2026-04-15*
