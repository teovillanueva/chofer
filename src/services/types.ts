export type AgentStatus = "idle" | "running" | "stopped" | "error";
export type AgentCommand = "claude" | "codex";

export interface Agent {
  id: string;
  name: string;
  status: AgentStatus;
  command: AgentCommand;
  cliSessionId: string | null;
  pid: number | null;
  createdAt: number;
}

export interface Session {
  id: string;
  name: string;
  repositoryId: string;
  path: string;
  agents: Agent[];
  activeAgentId: string | null;
  createdAt: number;
}

export interface Repository {
  id: string;
  name: string;
  url: string;
  path: string;
}
