import { choferDb } from "./db";
import { createSessionWorkcopy, removeSessionWorkcopy } from "./git";
import type { Repository, Session } from "./types";

let nextSessionId = choferDb.getNextId("session");

export async function addSession(repo: Repository, name?: string): Promise<Session> {
  const id = `session-${nextSessionId++}`;
  choferDb.setNextId("session", nextSessionId);

  const sessionPath = await createSessionWorkcopy(repo.path, repo.name, id);
  const session: Session = {
    id,
    name: name ?? `Session ${nextSessionId - 1}`,
    repositoryId: repo.id,
    path: sessionPath,
    agents: [],
    activeAgentId: null,
    createdAt: Date.now(),
  };

  choferDb.insertSession(session);
  choferDb.setActiveSessionId(id);
  return session;
}

export function removeSession(session: Session, repoName: string): void {
  removeSessionWorkcopy(repoName, session.id);
  choferDb.deleteSession(session.id);
}

export function setActiveSession(id: string | null): void {
  choferDb.setActiveSessionId(id);
}

export function updateActiveAgent(sessionId: string, agentId: string | null): void {
  choferDb.updateSessionActiveAgent(sessionId, agentId);
}
