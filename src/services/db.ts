import { Database } from "bun:sqlite";
import path from "path";
import fs from "fs";
import type { Repository, Session, Agent, AgentStatus, AgentCommand } from "./types";

const DATA_DIR = path.join(process.env.HOME ?? "~", ".chofer");
const DB_PATH = path.join(DATA_DIR, "data.db");

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(DB_PATH);
db.run("PRAGMA journal_mode = WAL");
db.run("PRAGMA foreign_keys = ON");

// --- Schema ---

db.run(`
  CREATE TABLE IF NOT EXISTS repositories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    path TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL DEFAULT (unixepoch('now','subsec') * 1000)
  )
`);

db.run(`
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    repository_id TEXT NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    path TEXT NOT NULL,
    active_agent_id TEXT,
    created_at INTEGER NOT NULL DEFAULT (unixepoch('now','subsec') * 1000)
  )
`);

db.run(`
  CREATE TABLE IF NOT EXISTS agents (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'idle',
    command TEXT NOT NULL,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL DEFAULT (unixepoch('now','subsec') * 1000)
  )
`);

db.run(`
  CREATE TABLE IF NOT EXISTS app_state (
    key TEXT PRIMARY KEY,
    value TEXT
  )
`);

// PTY tracking columns (Phase 1)
try { db.run("ALTER TABLE agents ADD COLUMN cli_session_id TEXT"); } catch {}
try { db.run("ALTER TABLE agents ADD COLUMN pid INTEGER"); } catch {}

// --- Prepared statements ---

const stmts = {
  // Repositories
  insertRepo: db.prepare("INSERT INTO repositories (id, name, url, path, created_at) VALUES ($id, $name, $url, $path, $createdAt)"),
  deleteRepo: db.prepare("DELETE FROM repositories WHERE id = $id"),
  allRepos: db.prepare("SELECT id, name, url, path, created_at as createdAt FROM repositories ORDER BY created_at"),

  // Sessions
  insertSession: db.prepare("INSERT INTO sessions (id, name, repository_id, path, active_agent_id, created_at) VALUES ($id, $name, $repositoryId, $path, $activeAgentId, $createdAt)"),
  deleteSession: db.prepare("DELETE FROM sessions WHERE id = $id"),
  updateSessionActiveAgent: db.prepare("UPDATE sessions SET active_agent_id = $activeAgentId WHERE id = $id"),
  allSessions: db.prepare("SELECT id, name, repository_id as repositoryId, path, active_agent_id as activeAgentId, created_at as createdAt FROM sessions ORDER BY created_at"),

  // Agents
  insertAgent: db.prepare("INSERT INTO agents (id, name, status, command, session_id, cli_session_id, pid, created_at) VALUES ($id, $name, $status, $command, $sessionId, $cliSessionId, $pid, $createdAt)"),
  deleteAgent: db.prepare("DELETE FROM agents WHERE id = $id"),
  updateAgentStatus: db.prepare("UPDATE agents SET status = $status WHERE id = $id"),
  updateAgentCliSessionId: db.prepare("UPDATE agents SET cli_session_id = $cliSessionId WHERE id = $id"),
  updateAgentPid: db.prepare("UPDATE agents SET pid = $pid WHERE id = $id"),
  allAgents: db.prepare("SELECT id, name, status, command, session_id as sessionId, cli_session_id as cliSessionId, pid, created_at as createdAt FROM agents ORDER BY created_at"),

  // App state
  getState: db.prepare("SELECT value FROM app_state WHERE key = $key"),
  setState: db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES ($key, $value)"),
};

// --- Public API ---

export const choferDb = {
  // Load everything at startup (sync)
  loadAll(): {
    repositories: Repository[];
    sessions: Session[];
    activeSessionId: string | null;
    sidebarVisible: boolean;
  } {
    const repos = stmts.allRepos.all() as Repository[];
    const rawSessions = stmts.allSessions.all() as Array<{
      id: string;
      name: string;
      repositoryId: string;
      path: string;
      activeAgentId: string | null;
      createdAt: number;
    }>;
    const rawAgents = stmts.allAgents.all() as Array<{
      id: string;
      name: string;
      status: AgentStatus;
      command: AgentCommand;
      sessionId: string;
      cliSessionId: string | null;
      pid: number | null;
      createdAt: number;
    }>;

    // Group agents by session
    const agentsBySession = new Map<string, Agent[]>();
    for (const a of rawAgents) {
      const list = agentsBySession.get(a.sessionId) ?? [];
      list.push({ id: a.id, name: a.name, status: a.status, command: a.command, cliSessionId: a.cliSessionId, pid: a.pid, createdAt: a.createdAt });
      agentsBySession.set(a.sessionId, list);
    }

    const sessions: Session[] = rawSessions.map((s) => ({
      id: s.id,
      name: s.name,
      repositoryId: s.repositoryId,
      path: s.path,
      agents: agentsBySession.get(s.id) ?? [],
      activeAgentId: s.activeAgentId,
      createdAt: s.createdAt,
    }));

    const activeSessionId = (stmts.getState.get({ $key: "activeSessionId" }) as { value: string } | null)?.value ?? null;
    const sidebarRaw = (stmts.getState.get({ $key: "sidebarVisible" }) as { value: string } | null)?.value;
    const sidebarVisible = sidebarRaw !== "false";

    return { repositories: repos, sessions, activeSessionId, sidebarVisible };
  },

  // Repositories
  insertRepo(repo: Repository) {
    stmts.insertRepo.run({ $id: repo.id, $name: repo.name, $url: repo.url, $path: repo.path, $createdAt: Date.now() });
  },
  deleteRepo(id: string) {
    stmts.deleteRepo.run({ $id: id });
  },

  // Sessions
  insertSession(session: { id: string; name: string; repositoryId: string; path: string; activeAgentId: string | null; createdAt: number }) {
    stmts.insertSession.run({
      $id: session.id,
      $name: session.name,
      $repositoryId: session.repositoryId,
      $path: session.path,
      $activeAgentId: session.activeAgentId,
      $createdAt: session.createdAt,
    });
  },
  deleteSession(id: string) {
    stmts.deleteSession.run({ $id: id });
  },
  updateSessionActiveAgent(sessionId: string, agentId: string | null) {
    stmts.updateSessionActiveAgent.run({ $id: sessionId, $activeAgentId: agentId });
  },

  // Agents
  insertAgent(agent: Agent, sessionId: string) {
    stmts.insertAgent.run({
      $id: agent.id,
      $name: agent.name,
      $status: agent.status,
      $command: agent.command,
      $sessionId: sessionId,
      $cliSessionId: agent.cliSessionId,
      $pid: agent.pid,
      $createdAt: agent.createdAt,
    });
  },
  deleteAgent(id: string) {
    stmts.deleteAgent.run({ $id: id });
  },
  updateAgentStatus(id: string, status: AgentStatus) {
    stmts.updateAgentStatus.run({ $id: id, $status: status });
  },
  updateAgentCliSessionId(id: string, cliSessionId: string | null) {
    stmts.updateAgentCliSessionId.run({ $id: id, $cliSessionId: cliSessionId });
  },
  updateAgentPid(id: string, pid: number | null) {
    stmts.updateAgentPid.run({ $id: id, $pid: pid });
  },

  // App state
  setActiveSessionId(id: string | null) {
    stmts.setState.run({ $key: "activeSessionId", $value: id });
  },
  setSidebarVisible(visible: boolean) {
    stmts.setState.run({ $key: "sidebarVisible", $value: String(visible) });
  },

  // ID counters (so IDs survive restarts)
  getNextId(prefix: string): number {
    const row = stmts.getState.get({ $key: `nextId:${prefix}` }) as { value: string } | null;
    return row ? parseInt(row.value, 10) : 1;
  },
  setNextId(prefix: string, value: number) {
    stmts.setState.run({ $key: `nextId:${prefix}`, $value: String(value) });
  },
};
