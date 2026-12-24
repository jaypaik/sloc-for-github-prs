import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { fetchLineCounts, fetchTotals, GitHubError } from "../src/lib/github.js";

const realFetch = globalThis.fetch;
afterEach(() => (globalThis.fetch = realFetch));

const REF = { owner: "octo", repo: "app", number: 1 };

/** Serves paths under /octo/app. Strings are sent as text, numbers as a status, the rest as JSON. */
function mockGitHub(routes) {
  const requests = [];
  globalThis.fetch = async (url) => {
    const path = url.replace("https://github.com/octo/app/", "");
    requests.push(path);
    const body = routes[path] ?? 404;
    if (typeof body === "number") return new Response("{}", { status: body });
    return new Response(typeof body === "string" ? body : JSON.stringify(body));
  };
  return requests;
}

const changes = (files, filesLimitExceeded = false, baseBranch = "main") => ({
  payload: {
    pullRequestsChangesRoute: {
      comparison: { fullDiff: { headOid: "abc" } },
      diffSummaries: files.map(([path, linesAdded, linesDeleted]) => ({ path, linesAdded, linesDeleted })),
      pageLimits: { filesLimitExceeded },
      pullRequest: { baseBranch },
      repository: { defaultBranch: "main" },
    },
  },
});

test("leaves out files marked in .gitattributes", async () => {
  mockGitHub({
    "pull/1/changes": changes([["src/a.ts", 177, 169], ["b.test.ts", 233, 15]]),
    "tree-list/HEAD": { paths: [".gitattributes", "src/a.ts"] },
    "raw/abc/.gitattributes": "*.test.ts linguist-generated=true",
  });
  assert.deepEqual(await fetchLineCounts(REF), {
    head: "abc",
    total: { additions: 410, deletions: 184 },
    significant: { additions: 177, deletions: 169 },
    omitted: { lines: 248, files: ["b.test.ts"] },
    incomplete: false,
  });
});

test("reads only the nested .gitattributes that can apply", async () => {
  const requests = mockGitHub({
    "pull/1/changes": changes([["my gen/a.ts", 5, 1], ["lib/b.ts", 7, 0]]),
    "tree-list/HEAD": { paths: ["my gen/.gitattributes", "other/.gitattributes"] },
    "raw/abc/my%20gen/.gitattributes": "* linguist-generated",
  });
  assert.deepEqual((await fetchLineCounts(REF)).significant, { additions: 7, deletions: 0 });
  assert.equal(requests.length, 3);
});

test("honours a .gitattributes the PR itself adds, and tolerates one it removed", async () => {
  mockGitHub({
    "pull/1/changes": changes([["gen/.gitattributes", 1, 0], ["gen/a.ts", 5, 0], ["old/b.ts", 2, 0]]),
    "tree-list/HEAD": { paths: ["old/.gitattributes"] },
    "raw/abc/gen/.gitattributes": "*.ts linguist-generated",
  });
  assert.deepEqual((await fetchLineCounts(REF)).significant, { additions: 3, deletions: 0 });
});

test("a stacked PR finds a .gitattributes that only a lower PR has added", async () => {
  const requests = mockGitHub({
    "pull/1/changes": changes([["gen/a.ts", 5, 0], ["lib/b.ts", 7, 0]], false, "lower-pr"),
    "tree-list/HEAD": { paths: ["lib/b.ts"] },
    "tree-list/abc": { paths: ["gen/.gitattributes", "gen/a.ts", "lib/b.ts"] },
    "raw/abc/gen/.gitattributes": "* linguist-generated",
  });
  assert.deepEqual((await fetchLineCounts(REF)).significant, { additions: 7, deletions: 0 });
  assert.ok(!requests.includes("tree-list/HEAD"));
});

test("looks at the PR's own commit when GitHub doesn't name its branches", async () => {
  const body = changes([["gen/a.ts", 5, 0], ["lib/b.ts", 7, 0]]);
  delete body.payload.pullRequestsChangesRoute.pullRequest;
  delete body.payload.pullRequestsChangesRoute.repository;
  const requests = mockGitHub({
    "pull/1/changes": body,
    "tree-list/abc": { paths: ["gen/.gitattributes"] },
    "raw/abc/gen/.gitattributes": "* linguist-generated",
  });
  assert.deepEqual((await fetchLineCounts(REF)).significant, { additions: 7, deletions: 0 });
  assert.ok(!requests.includes("tree-list/HEAD"));
});

test("uses GitHub's totals when it didn't list every file", async () => {
  mockGitHub({
    "pull/1/changes": changes([["a.ts", 5, 0]], true),
    "tree-list/HEAD": { paths: [] },
    "pull/1/page_data/diffstat": { diffstat: { linesAdded: 900, linesDeleted: 3 } },
  });
  const counts = await fetchLineCounts(REF);
  assert.equal(counts.incomplete, true);
  assert.deepEqual(counts.total, { additions: 900, deletions: 3 });
});

test("explains failures instead of showing wrong counts", async () => {
  mockGitHub({ "pull/1/changes": 404 });
  await assert.rejects(fetchLineCounts(REF), (e) => e instanceof GitHubError && /sign in/.test(e.message));
  mockGitHub({ "pull/1/changes": "<html>Sign in</html>" });
  await assert.rejects(fetchLineCounts(REF), GitHubError);
  mockGitHub({ "pull/1/changes": { payload: {} } });
  await assert.rejects(fetchLineCounts(REF), GitHubError);
  mockGitHub({ "pull/1/changes": changes([["a", 1, 0]]), "tree-list/HEAD": { paths: [".gitattributes"] }, "raw/abc/.gitattributes": 500 });
  await assert.rejects(fetchLineCounts(REF), GitHubError);
});

test("gives every request a time limit", async () => {
  let signal;
  globalThis.fetch = async (url, init) => {
    signal = init.signal;
    return new Response('{"diffstat":{"linesAdded":1,"linesDeleted":0}}');
  };
  await fetchTotals(REF);
  assert.ok(signal instanceof AbortSignal);
});

test("runs at most six requests at once, and finishes them all", async () => {
  let running = 0;
  let peak = 0;
  globalThis.fetch = async () => {
    peak = Math.max(peak, ++running);
    await new Promise((done) => setTimeout(done, 5));
    running--;
    return new Response('{"diffstat":{"linesAdded":1,"linesDeleted":0}}');
  };
  const all = await Promise.all(Array.from({ length: 25 }, () => fetchTotals(REF)));
  assert.equal(all.length, 25);
  assert.equal(peak, 6);
});
