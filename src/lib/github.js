// Reads pull request line counts from the JSON routes GitHub's own pages use.
//
// These run from a content script on github.com, so the browser sends the user's session along.
// The routes are undocumented: everything we rely on is read in this file and checked first.

import { ancestorDirs, createGeneratedMatcher } from "./gitattributes.js";

const ORIGIN = "https://github.com";
const MAX_REQUESTS = 6;

const FETCH_HEADERS = {
  accept: "application/json",
  "x-requested-with": "XMLHttpRequest",
  "github-verified-fetch": "true",
};

// Generous: GitHub gives up by itself after about ten seconds. This only stops a dead connection
// from holding one of the request slots for good.
const TIMEOUT_MS = 30_000;

export class GitHubError extends Error {
  /** @param retryLater GitHub is failing or limiting requests, so asking again at once won't help */
  constructor(message, retryLater = false) {
    super(message);
    this.retryLater = retryLater;
  }
}

export const prKey = ({ owner, repo, number }) => `${owner}/${repo}#${number}`.toLowerCase();
const repoPath = ({ owner, repo }) => `/${owner}/${repo}`;
const prPath = (ref) => `${repoPath(ref)}/pull/${ref.number}`;

/** GitHub's own totals. A tiny response, so it doubles as a check that a PR's base hasn't moved. */
export async function fetchTotals(ref) {
  const { diffstat } = await getJson(`${prPath(ref)}/page_data/diffstat`);
  if (!Number.isInteger(diffstat?.linesAdded)) throw unexpected();
  return { additions: diffstat.linesAdded, deletions: diffstat.linesDeleted };
}

/** Head commits for every PR in a list, in one request. `path` is the list's own URL path and query. */
export async function fetchListedHeads(path) {
  const results = (await getJson(path)).payload?.repoPullsDashboardContentRoute?.results;
  if (!Array.isArray(results)) throw unexpected();
  return new Map(results.map((pr) => [`${pr.repoNameWithOwner}#${pr.number}`.toLowerCase(), pr.headSha]));
}

/** The repo's 25 most recently updated PRs, open or not. */
export const recentPullsPath = (ref) =>
  `${repoPath(ref)}/pulls?q=${encodeURIComponent("is:pr sort:updated-desc")}`;

export async function fetchHead(ref) {
  const head = (await getJson(`${prPath(ref)}/page_data/header`)).pullRequest?.headSha;
  if (!head) throw unexpected();
  return head;
}

/** @param listAttributeDirs returns the directories on the default branch that have a .gitattributes */
export async function fetchLineCounts(ref, listAttributeDirs = fetchAttributeDirs) {
  const changes = (await getJson(`${prPath(ref)}/changes`)).payload?.pullRequestsChangesRoute;
  const files = changes?.diffSummaries;
  const head = changes?.comparison?.fullDiff?.headOid;
  if (!head || !Array.isArray(files) || files.some((file) => !Number.isInteger(file.linesAdded))) throw unexpected();

  // A PR based on another branch, such as a stacked PR, can inherit a .gitattributes the default branch lacks.
  // If GitHub ever stops naming the branches, look at the PR's own commit: more requests, but never wrong counts.
  const base = changes.pullRequest?.baseBranch;
  const onDefaultBranch = Boolean(base) && base === changes.repository?.defaultBranch;
  const listDirs = onDefaultBranch ? listAttributeDirs : () => fetchAttributeDirs(ref, head);

  const incomplete = Boolean(changes.pageLimits?.filesLimitExceeded);
  const [attributes, total] = await Promise.all([
    fetchAttributes(ref, head, files.map((file) => file.path), listDirs),
    incomplete ? fetchTotals(ref) : sum(files),
  ]);
  const isGenerated = createGeneratedMatcher(attributes);
  const omittedFiles = files.filter((file) => isGenerated(file.path));
  const omitted = sum(omittedFiles);
  return {
    head,
    total,
    significant: { additions: total.additions - omitted.additions, deletions: total.deletions - omitted.deletions },
    omitted: { lines: omitted.additions + omitted.deletions, files: omittedFiles.map((file) => file.path) },
    incomplete,
  };
}

/** The default branch's answer serves every PR based on it. Other PRs pass their own head commit. */
export async function fetchAttributeDirs(ref, commit = "HEAD") {
  const { paths } = await getJson(`${repoPath(ref)}/tree-list/${commit}`);
  if (!Array.isArray(paths)) throw unexpected();
  return attributeDirs(paths);
}

const attributeDirs = (paths) =>
  paths.filter((path) => /(^|\/)\.gitattributes$/.test(path)).map((path) => path.slice(0, -".gitattributes".length - 1));

/** Every .gitattributes that applies to these paths, as of the PR's head commit. */
async function fetchAttributes(ref, head, paths, listAttributeDirs) {
  // The PR may add a file that the default branch doesn't have yet.
  const known = new Set([...(await listAttributeDirs(ref)), ...attributeDirs(paths)]);
  const dirs = ["", ...ancestorDirs(paths)].filter((dir) => known.has(dir));
  const files = await Promise.all(
    dirs.map(async (dir) => {
      const path = [...dir.split("/").filter(Boolean), ".gitattributes"].map(encodeURIComponent).join("/");
      const response = await request(`${repoPath(ref)}/raw/${head}/${path}`);
      if (response.status === 404) return null; // not on this branch
      if (!response.ok) throw failure(response);
      return { dir, text: await response.text() };
    }),
  );
  return files.filter(Boolean);
}

function sum(files) {
  return {
    additions: files.reduce((total, file) => total + file.linesAdded, 0),
    deletions: files.reduce((total, file) => total + file.linesDeleted, 0),
  };
}

async function getJson(path) {
  // "no-cache" makes Chrome check with GitHub first; it may otherwise reuse tree-list for a day.
  const response = await request(path, { headers: FETCH_HEADERS, cache: "no-cache" });
  if (!response.ok) throw failure(response);
  const body = await response.json().catch(() => null);
  if (!body) throw unexpected(); // for example, redirected to a sign-in page
  return body;
}

let active = 0;
const queue = [];

/** A long list shouldn't fire dozens of requests at GitHub at once. */
async function request(path, init) {
  if (active >= MAX_REQUESTS) await new Promise((start) => queue.push(start));
  else active++;
  try {
    return await fetch(ORIGIN + path, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new GitHubError("Couldn't reach GitHub.");
  } finally {
    // Hand the slot straight to the next request, if one is waiting.
    if (queue.length) queue.shift()();
    else active--;
  }
}

function failure({ status }) {
  if (status === 429) return new GitHubError("GitHub is limiting requests. Try again in a few minutes.", true);
  if ([401, 403, 404].includes(status)) {
    return new GitHubError("GitHub didn't allow this. You may need to sign in again, or renew single sign-on.");
  }
  return new GitHubError(`GitHub returned an error (${status}).`, status >= 500);
}

const unexpected = () =>
  new GitHubError("GitHub sent something unexpected. You may need to sign in, or this extension may need an update.");
