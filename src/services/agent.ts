import { choferDb } from "./db";
import type { Agent, AgentCommand } from "./types";

let nextAgentId = choferDb.getNextId("agent");

export function addAgent(sessionId: string, command: AgentCommand, name?: string): Agent {
  const agentId = `agent-${nextAgentId++}`;
  choferDb.setNextId("agent", nextAgentId);

  const agent: Agent = {
    id: agentId,
    name: name ?? `${command} ${nextAgentId - 1}`,
    status: "idle",
    command,
    cliSessionId: null,
    pid: null,
    createdAt: Date.now(),
  };

  choferDb.insertAgent(agent, sessionId);
  choferDb.updateSessionActiveAgent(sessionId, agentId);
  return agent;
}

export function removeAgent(agentId: string): void {
  choferDb.deleteAgent(agentId);
}
