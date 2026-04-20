import { choferDb } from "./db";
import { cloneRepository, repoNameFromUrl, removeRepositoryFromDisk } from "./git";
import type { Repository } from "./types";

let nextRepoId = choferDb.getNextId("repo");

/** Check if a repo with this URL (or same name) already exists */
export function findExistingRepo(url: string): Repository | undefined {
  const name = repoNameFromUrl(url);
  const all = choferDb.loadAll().repositories;
  return all.find((r) => r.url === url || r.name === name);
}

export async function addRepository(url: string): Promise<Repository> {
  const existing = findExistingRepo(url);
  if (existing) {
    throw new Error(`Repository "${existing.name}" already exists`);
  }

  const id = `repo-${nextRepoId++}`;
  choferDb.setNextId("repo", nextRepoId);

  const { name, path } = await cloneRepository(url);
  const repo: Repository = { id, name, url, path };
  choferDb.insertRepo(repo);
  return repo;
}

export function removeRepository(repo: Repository): void {
  removeRepositoryFromDisk(repo.name);
  choferDb.deleteRepo(repo.id);
}
