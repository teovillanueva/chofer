import { createContext, useContext, type ParentProps } from "solid-js";
import { createStore, produce } from "solid-js/store";
import {
  choferDb,
  repositoryService,
  sessionService,
  agentService,
  ptyService,
  type Repository,
  type Session,
  type Agent,
  type AgentCommand,
} from "../services";
import { logger } from "../services/logger";
import { terminalRegisterAgent, terminalUnregisterAgent } from "./TerminalContext";

// Re-export types for convenience
export type { Repository, Session, Agent, AgentCommand, AgentStatus } from "../services";

type BusyState = { busy: boolean; message: string };

interface SessionState {
  repositories: Repository[];
  sessions: Session[];
  activeSessionId: string | null;
  sidebarVisible: boolean;
  gitPanelVisible: boolean;
  busy: BusyState;
  focusMode: boolean;
}

interface SessionContextValue {
  state: SessionState;
  activeSession: Session | undefined;
  activeAgent: Agent | undefined;
  activeRepository: Repository | undefined;
  addRepository: (url: string) => Promise<string>;
  removeRepository: (id: string) => void;
  addSession: (repoId?: string, name?: string) => Promise<string>;
  removeSession: (id: string) => void;
  setActiveSession: (id: string) => void;
  deselect: () => void;
  addAgent: (command: AgentCommand, name?: string) => string;
  removeAgent: (agentId: string) => void;
  setActiveAgent: (agentId: string) => void;
  toggleSidebar: () => void;
  toggleGitPanel: () => void;
  sessionsForRepo: (repoId: string) => Session[];
  focusMode: boolean;
  enterFocusMode: () => void;
  exitFocusMode: () => void;
}

const SessionContext = createContext<SessionContextValue>();

export function SessionProvider(props: ParentProps) {
  const persisted = choferDb.loadAll();

  const [state, setState] = createStore<SessionState>({
    repositories: persisted.repositories,
    sessions: persisted.sessions,
    activeSessionId: null,
    sidebarVisible: persisted.sidebarVisible,
    gitPanelVisible: true,
    busy: { busy: false, message: "" },
    focusMode: false,
  });

  const setBusy = (message: string) => setState("busy", { busy: true, message });
  const clearBusy = () => setState("busy", { busy: false, message: "" });

  const getActiveSession = (): Session | undefined =>
    state.sessions.find((s) => s.id === state.activeSessionId);

  const addRepository = async (url: string): Promise<string> => {
    setBusy("Cloning repository...");
    try {
      const repo = await repositoryService.addRepository(url);
      setState(produce((s) => { s.repositories.push(repo); }));
      return repo.id;
    } finally {
      clearBusy();
    }
  };

  const removeRepository = (id: string) => {
    const repo = state.repositories.find((r) => r.id === id);
    if (!repo) return;
    repositoryService.removeRepository(repo);
    setState(produce((s) => {
      const sessionIds = s.sessions.filter((ses) => ses.repositoryId === id).map((ses) => ses.id);
      s.sessions = s.sessions.filter((ses) => ses.repositoryId !== id);
      if (sessionIds.includes(s.activeSessionId!)) {
        s.activeSessionId = s.sessions.length > 0 ? s.sessions[0].id : null;
      }
      const idx = s.repositories.findIndex((r) => r.id === id);
      if (idx !== -1) s.repositories.splice(idx, 1);
    }));
  };

  const addSession = async (explicitRepoId?: string, name?: string): Promise<string> => {
    const activeSession = getActiveSession();
    const repoId = explicitRepoId ?? activeSession?.repositoryId ?? state.repositories[0]?.id;
    const repo = state.repositories.find((r) => r.id === repoId);
    if (!repo) return "";

    setBusy("Creating session...");
    try {
      const session = await sessionService.addSession(repo, name);
      setState(produce((s) => {
        s.sessions.push(session);
        s.activeSessionId = session.id;
      }));
      return session.id;
    } finally {
      clearBusy();
    }
  };

  const removeSession = (id: string) => {
    const ses = state.sessions.find((s) => s.id === id);
    if (!ses) return;
    const repo = state.repositories.find((r) => r.id === ses.repositoryId);
    if (repo) sessionService.removeSession(ses, repo.name);
    setState(produce((s) => {
      const idx = s.sessions.findIndex((ses) => ses.id === id);
      if (idx === -1) return;
      s.sessions.splice(idx, 1);
      if (s.activeSessionId === id) {
        s.activeSessionId = s.sessions.length > 0 ? s.sessions[Math.max(0, idx - 1)].id : null;
        sessionService.setActiveSession(s.activeSessionId);
      }
    }));
  };

  const setActiveSession = (id: string) => {
    sessionService.setActiveSession(id);
    setState("activeSessionId", id);
    setState("focusMode", false);
  };

  const deselect = () => {
    sessionService.setActiveSession(null);
    setState("activeSessionId", null);
    setState("focusMode", false);
  };

  const addAgent = (command: AgentCommand, name?: string): string => {
    const session = getActiveSession();
    if (!session) return "";
    const agent = agentService.addAgent(session.id, command, name);

    // 1. Push agent to reactive state (with status "idle")
    setState(produce((s) => {
      const ses = s.sessions.find((ses) => ses.id === s.activeSessionId);
      if (!ses) return;
      ses.agents.push(agent);
      ses.activeAgentId = agent.id;
    }));

    // 2. Spawn PTY after agent is in reactive state (PTY-03: auto-spawn on agent creation)
    try {
      const pty = ptyService.spawnAgent({
        agentId: agent.id,
        command: agent.command,
        cwd: session.path,
        cliSessionId: agent.cliSessionId!,
      });

      // Persist PID for orphan tracking (PTY-04)
      choferDb.updateAgentPid(agent.id, pty.pid);
      choferDb.updateAgentStatus(agent.id, "running");

      // Register onExit to update reactive state when CLI process exits
      pty.onExit(() => {
        // Unregister terminal subscription (safe to call multiple times)
        terminalUnregisterAgent(agent.id);
        // Exit focus mode if the stopped agent was the active one
        setState("focusMode", false);
        setState(produce((s) => {
          for (const ses of s.sessions) {
            const a = ses.agents.find((a) => a.id === agent.id);
            if (a) {
              a.status = "stopped";
              a.pid = null;
              break;
            }
          }
        }));
      });

      // Update reactive state with running status and PID
      setState(produce((s) => {
        const ses = s.sessions.find((ses) => ses.id === s.activeSessionId);
        if (!ses) return;
        const a = ses.agents.find((a) => a.id === agent.id);
        if (a) {
          a.status = "running";
          a.pid = pty.pid;
        }
      }));

      // Register with TerminalContext for reactive updates (after emulator is created)
      terminalRegisterAgent(agent.id);
    } catch (error) {
      // Spawn failed -- set status to "error" (no auto-retry)
      logger.error({ agentId: agent.id, error }, "PTY spawn failed");
      choferDb.updateAgentStatus(agent.id, "error");
      setState(produce((s) => {
        const ses = s.sessions.find((ses) => ses.id === s.activeSessionId);
        if (!ses) return;
        const a = ses.agents.find((a) => a.id === agent.id);
        if (a) a.status = "error";
      }));
    }

    return agent.id;
  };

  const removeAgent = (agentId: string) => {
    // Exit focus mode if the removed agent was focused
    setState("focusMode", false);
    // Unregister terminal subscription FIRST (before emulator disposal)
    terminalUnregisterAgent(agentId);
    // Kill PTY (which disposes emulator)
    ptyService.killAgent(agentId);

    agentService.removeAgent(agentId);
    setState(produce((s) => {
      const ses = s.sessions.find((ses) => ses.id === s.activeSessionId);
      if (!ses) return;
      const idx = ses.agents.findIndex((a) => a.id === agentId);
      if (idx === -1) return;
      ses.agents.splice(idx, 1);
      if (ses.activeAgentId === agentId) {
        ses.activeAgentId = ses.agents.length > 0 ? ses.agents[Math.max(0, idx - 1)]?.id ?? null : null;
        sessionService.updateActiveAgent(ses.id, ses.activeAgentId);
      }
    }));
  };

  const setActiveAgent = (agentId: string) => {
    const ses = getActiveSession();
    if (ses) sessionService.updateActiveAgent(ses.id, agentId);
    setState("focusMode", false);
    setState(produce((s) => {
      const ses = s.sessions.find((ses) => ses.id === s.activeSessionId);
      if (ses) ses.activeAgentId = agentId;
    }));
  };

  const toggleSidebar = () => {
    setState("sidebarVisible", (v) => {
      choferDb.setSidebarVisible(!v);
      return !v;
    });
  };

  const toggleGitPanel = () => {
    setState("gitPanelVisible", (v) => !v);
  };

  const enterFocusMode = () => {
    const ses = getActiveSession();
    if (!ses) return;
    const agent = ses.agents.find((a) => a.id === ses.activeAgentId);
    if (agent?.status === "running") {
      setState("focusMode", true);
    }
  };

  const exitFocusMode = () => {
    setState("focusMode", false);
  };

  const sessionsForRepo = (repoId: string): Session[] =>
    state.sessions.filter((s) => s.repositoryId === repoId);

  const value: SessionContextValue = {
    state,
    get activeSession() {
      return state.sessions.find((s) => s.id === state.activeSessionId);
    },
    get activeAgent() {
      const ses = state.sessions.find((s) => s.id === state.activeSessionId);
      if (!ses) return undefined;
      return ses.agents.find((a) => a.id === ses.activeAgentId);
    },
    get activeRepository() {
      const ses = state.sessions.find((s) => s.id === state.activeSessionId);
      if (!ses) return undefined;
      return state.repositories.find((r) => r.id === ses.repositoryId);
    },
    addRepository,
    removeRepository,
    addSession,
    removeSession,
    setActiveSession,
    deselect,
    addAgent,
    removeAgent,
    setActiveAgent,
    toggleSidebar,
    toggleGitPanel,
    sessionsForRepo,
    get focusMode() { return state.focusMode; },
    enterFocusMode,
    exitFocusMode,
  };

  return (
    <SessionContext.Provider value={value}>
      {props.children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used within SessionProvider");
  return ctx;
}
