import { useSession } from "../contexts/SessionContext";
import { defineCommand } from "./registry";
import { parseShortcut } from "./shortcut";
import type { CommandEffect, PaletteCommand } from "./types";

export function registerAllCommands() {
  const session = useSession();

  // ── Repository commands ──────────────────────────────────────────

  defineCommand({
    id: "add-repository",
    title: "Add Repository",
    keywords: ["repo", "repository", "add", "folder", "project", "clone"],
    execute: (): CommandEffect => ({
      type: "input",
      placeholder: "git@github.com:user/repo.git",
      onSubmit: (url: string) => {
        // Returns a promise; CommandContext's wrapInputSubmit catches errors for toast
        return session.addRepository(url) as unknown as void;
      },
    }),
  });

  defineCommand({
    id: "remove-repository",
    title: "Remove Repository",
    keywords: ["repo", "repository", "remove", "delete"],
    enabled: () => !!session.activeRepository,
    execute: (): CommandEffect => {
      const repo = session.activeRepository;
      if (!repo) return;
      const repoSessions = session.sessionsForRepo(repo.id);
      return {
        type: "confirm",
        title: "Remove Repository",
        message: `Remove "${repo.name}"${repoSessions.length > 0 ? ` and its ${repoSessions.length} session${repoSessions.length !== 1 ? "s" : ""}` : ""}?`,
        onConfirm: () => session.removeRepository(repo.id),
      };
    },
  });

  // ── Session commands ─────────────────────────────────────────────

  defineCommand({
    id: "new-session",
    title: "New Session",
    shortcut: parseShortcut("Ctrl+S"),
    keywords: ["create", "session"],
    enabled: () => session.state.repositories.length > 0,
    execute: (): CommandEffect => {
      const repos = session.state.repositories;
      if (repos.length === 0) return;
      const first = repos[0];
      // If inside a session and only one repo, skip selection
      if (repos.length === 1 && first && session.state.activeSessionId) {
        session.addSession(first.id);
        return;
      }
      const repoCommands: PaletteCommand[] = repos.map((r) => ({
        id: `new-session-in-${r.id}`,
        title: r.name,
        keywords: [r.name.toLowerCase(), "repo"],
      }));
      return { type: "submenu", title: "New Session", commands: repoCommands };
    },
  });

  defineCommand({
    id: "close-session",
    title: "Close Session",
    shortcut: parseShortcut("Ctrl+Shift+W"),
    keywords: ["remove", "delete", "session"],
    enabled: () => !!session.state.activeSessionId,
    execute: (): CommandEffect => {
      const ses = session.activeSession;
      if (!ses) return;
      const count = ses.agents.length;
      return {
        type: "confirm",
        title: "Close Session",
        message: `Close "${ses.name}"${count > 0 ? ` and its ${count} agent${count !== 1 ? "s" : ""}` : ""}?`,
        onConfirm: () => session.removeSession(ses.id),
      };
    },
  });

  // ── Agent commands ───────────────────────────────────────────────

  defineCommand({
    id: "new-agent",
    title: "New Agent",
    shortcut: parseShortcut("Ctrl+N"),
    keywords: ["create", "agent", "add"],
    enabled: () => !!session.state.activeSessionId,
    children: ["new-agent-claude", "new-agent-codex"],
  });

  defineCommand({
    id: "new-agent-claude",
    title: "Claude Code",
    paletteKey: "C",
    keywords: ["claude"],
    execute: () => {
      if (session.state.activeSessionId) session.addAgent("claude");
    },
  });

  defineCommand({
    id: "new-agent-codex",
    title: "Codex",
    paletteKey: "X",
    keywords: ["codex", "openai"],
    execute: () => {
      if (session.state.activeSessionId) session.addAgent("codex");
    },
  });

  defineCommand({
    id: "close-agent",
    title: "Close Agent",
    shortcut: parseShortcut("Ctrl+W"),
    keywords: ["remove", "delete", "close"],
    enabled: () => !!session.activeAgent,
    execute: (): CommandEffect => {
      const agent = session.activeAgent;
      if (!agent) return;
      return {
        type: "confirm",
        title: "Close Agent",
        message: `Close agent "${agent.name}"?`,
        onConfirm: () => session.removeAgent(agent.id),
      };
    },
  });

  // ── Open in... commands ──────────────────────────────────────────

  defineCommand({
    id: "open-in",
    title: "Open Session in...",
    shortcut: parseShortcut("Ctrl+O"),
    keywords: ["open", "editor", "finder", "vscode", "cursor", "external", "session"],
    enabled: () => !!session.state.activeSessionId,
    children: ["open-in-finder", "open-in-cursor", "open-in-vscode"],
  });

  defineCommand({
    id: "open-in-finder",
    title: "Finder",
    paletteKey: "F",
    keywords: ["finder", "files", "explorer"],
    execute: () => {
      const p = session.activeSession?.path;
      if (p) Bun.spawn(["open", p]);
    },
  });

  defineCommand({
    id: "open-in-cursor",
    title: "Cursor",
    paletteKey: "R",
    keywords: ["cursor", "editor"],
    execute: () => {
      const p = session.activeSession?.path;
      if (p) Bun.spawn(["cursor", p]);
    },
  });

  defineCommand({
    id: "open-in-vscode",
    title: "Visual Studio Code",
    paletteKey: "V",
    keywords: ["vscode", "code", "editor"],
    execute: () => {
      const p = session.activeSession?.path;
      if (p) Bun.spawn(["code", p]);
    },
  });

  // ── Open repo root commands ──────────────────────────────────────

  defineCommand({
    id: "open-repo-root",
    title: "Open Repository Root in...",
    keywords: ["open", "repo", "repository", "root", "editor", "finder", "vscode", "cursor"],
    enabled: () => !!session.activeRepository,
    children: ["open-repo-finder", "open-repo-cursor", "open-repo-vscode"],
  });

  defineCommand({
    id: "open-repo-finder",
    title: "Finder",
    paletteKey: "F",
    keywords: ["finder", "files", "explorer"],
    execute: () => {
      const p = session.activeRepository?.path;
      if (p) Bun.spawn(["open", p]);
    },
  });

  defineCommand({
    id: "open-repo-cursor",
    title: "Cursor",
    paletteKey: "R",
    keywords: ["cursor", "editor"],
    execute: () => {
      const p = session.activeRepository?.path;
      if (p) Bun.spawn(["cursor", p]);
    },
  });

  defineCommand({
    id: "open-repo-vscode",
    title: "Visual Studio Code",
    paletteKey: "V",
    keywords: ["vscode", "code", "editor"],
    execute: () => {
      const p = session.activeRepository?.path;
      if (p) Bun.spawn(["code", p]);
    },
  });

  // ── UI commands ──────────────────────────────────────────────────

  defineCommand({
    id: "toggle-sidebar",
    title: "Toggle Sidebar",
    shortcut: parseShortcut("Ctrl+B"),
    keywords: ["sidebar", "hide", "show"],
    enabled: () => !!session.state.activeSessionId,
    execute: () => {
      session.toggleSidebar();
    },
  });

  defineCommand({
    id: "toggle-git-panel",
    title: "Toggle Git Panel",
    shortcut: parseShortcut("Ctrl+G"),
    keywords: ["git", "panel", "branch"],
    enabled: () => !!session.state.activeSessionId,
    execute: () => {
      session.toggleGitPanel();
    },
  });

  defineCommand({
    id: "go-home",
    title: "Go Home",
    shortcut: parseShortcut("Ctrl+H"),
    keywords: ["home", "dashboard", "overview"],
    enabled: () => !!session.state.activeSessionId,
    execute: () => {
      session.deselect();
    },
  });
}
