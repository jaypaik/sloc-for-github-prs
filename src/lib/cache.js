// Line counts, cached in memory for the browser session and shared between tabs.

import { fetchAttributeDirs, fetchLineCounts, fetchTotals, GitHubError, prKey } from "./github.js";

const TOTALS_FRESH_MS = 60_000;
// How long a repo is left alone after GitHub fails to list its files, or limits requests.
// shortcut: a stacked PR's own file list isn't remembered and fails afresh on each visit; send it through loadDirs if that matters.
const RETRY_AFTER_MS = 5 * 60_000;
// Short, so a .gitattributes that just landed is seen. Chrome re-checks its copy with GitHub, which
// answers "not modified" until the default branch moves.
// shortcut: after each move the whole list is downloaded again (545 KB for 98,000 files); lengthen this if a large, busy repo feels slow.
const DIRS_FRESH_MS = 10_000;

/**
 * Counts are kept for as long as the PR stays on the same head commit.
 * @param findHead looks up the PR's current head commit; only called when there is something to check
 */
export async function getLineCounts(ref, findHead) {
  const key = `counts:${prKey(ref)}`;
  const cached = await read(key);
  if (cached && (await isCurrent(key, cached, ref, findHead))) return cached.counts;
  return reloadLineCounts(ref);
}

export async function reloadLineCounts(ref) {
  // Don't download the PR's files only to fail on the repo's file list again.
  const list = await read(dirsKey(ref));
  if (isFailing(list)) throw new GitHubError(list.error);
  const counts = await fetchLineCounts(ref, getAttributeDirs);
  write(`counts:${prKey(ref)}`, { counts, checkedAt: Date.now() });
  return counts;
}

async function isCurrent(key, { counts, checkedAt }, ref, findHead) {
  try {
    if ((await findHead()) !== counts.head) return false;
    if (Date.now() - checkedAt < TOTALS_FRESH_MS) return true;
    // The diff can also change under the same head, such as when a stacked PR gets a new base.
    if (!sameLines(await fetchTotals(ref), counts.total)) return false;
    write(key, { counts, checkedAt: Date.now() });
    return true;
  } catch {
    return false; // couldn't check, so load it properly
  }
}

export const sameLines = (a, b) => a.additions === b.additions && a.deletions === b.deletions;

const loadingDirs = new Map();

/** One lookup per repo for the PRs based on its default branch, however many are on the page. A PR based elsewhere asks for itself. */
function getAttributeDirs(ref) {
  const key = dirsKey(ref);
  if (!loadingDirs.has(key)) {
    const loading = loadDirs(key, ref).finally(() => loadingDirs.delete(key));
    loadingDirs.set(key, loading);
  }
  return loadingDirs.get(key);
}

const dirsKey = (ref) => `dirs:${ref.owner}/${ref.repo}`.toLowerCase();
const isFailing = (list) => Boolean(list?.error) && Date.now() - list.loadedAt < RETRY_AFTER_MS;

async function loadDirs(key, ref) {
  const cached = await read(key);
  if (isFailing(cached)) throw new GitHubError(cached.error);
  if (cached?.dirs && Date.now() - cached.loadedAt < DIRS_FRESH_MS) return cached.dirs;
  try {
    const dirs = await fetchAttributeDirs(ref);
    write(key, { dirs, loadedAt: Date.now() });
    return dirs;
  } catch (error) {
    if (error.retryLater) write(key, { error: error.message, loadedAt: Date.now() });
    throw error;
  }
}

// The cache only saves time, so problems with it are never worth failing over.
async function read(key) {
  try {
    return (await chrome.storage.session.get(key))[key];
  } catch {
    return undefined;
  }
}

async function write(key, value) {
  try {
    await chrome.storage.session.set({ [key]: value });
  } catch {
    await chrome.storage.session?.clear().catch(() => {});
  }
}
