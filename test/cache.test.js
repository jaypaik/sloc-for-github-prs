import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { getLineCounts } from "../src/lib/cache.js";

const REF = { owner: "octo", repo: "app", number: 1 };
let requests;
let pr; // what GitHub currently has
let clock;

beforeEach(() => {
  const store = {};
  globalThis.chrome = {
    storage: {
      session: {
        get: async (key) => ({ [key]: store[key] }),
        set: async (items) => void Object.assign(store, items),
        clear: async () => Object.keys(store).forEach((key) => delete store[key]),
      },
    },
  };
  requests = [];
  pr = { head: "aaa", files: [["src/a.ts", 10, 0], ["a.test.ts", 20, 0]], tree: [".gitattributes"] };
  clock = 1_000_000;
  Date.now = () => clock;
  globalThis.fetch = async (url) => {
    const name = url.split("/").pop();
    requests.push(name);
    const files = pr.files.map(([path, linesAdded, linesDeleted]) => ({ path, linesAdded, linesDeleted }));
    const bodies = {
      changes: {
        payload: {
          pullRequestsChangesRoute: {
            comparison: { fullDiff: { headOid: pr.head } },
            diffSummaries: files,
            pullRequest: { baseBranch: "main" },
            repository: { defaultBranch: "main" },
          },
        },
      },
      HEAD: { paths: pr.tree },
      diffstat: { diffstat: { linesAdded: files.reduce((n, f) => n + f.linesAdded, 0), linesDeleted: 0 } },
    };
    if (name === "HEAD" && pr.listStatus) return new Response("{}", { status: pr.listStatus });
    return new Response(name === ".gitattributes" ? "*.test.ts linguist-generated" : JSON.stringify(bodies[name]));
  };
});

const load = async () => {
  requests.length = 0;
  return (await getLineCounts(REF, async () => pr.head)).significant.additions;
};

test("first load needs no head lookup, and an unchanged PR needs nothing more", async () => {
  await getLineCounts(REF, () => assert.fail("nothing cached to check"));
  assert.equal(await load(), 10);
  assert.deepEqual(requests, []);
});

test("a new commit reloads at once, even when the totals are identical", async () => {
  await load();
  pr = { ...pr, head: "bbb", files: [["src/a.ts", 20, 0], ["a.test.ts", 10, 0]] };
  assert.equal(await load(), 20);
  assert.ok(!requests.includes("HEAD"), "the repo's folder list is reused for a few seconds");
});

test("a .gitattributes that just landed on the default branch is found", async () => {
  pr.tree = [];
  assert.equal(await load(), 30);
  clock += 11_000;
  pr = { ...pr, head: "bbb", tree: [".gitattributes"] };
  assert.equal(await load(), 10);
});

test("a repo whose file list GitHub can't serve is left alone for five minutes", async () => {
  pr.listStatus = 503;
  await assert.rejects(load(), /503/);
  await assert.rejects(load(), /503/);
  assert.deepEqual(requests, []);
  clock += 5 * 60_000;
  pr.listStatus = undefined;
  assert.equal(await load(), 10);
});

test("a sign-in problem is tried again at once", async () => {
  pr.listStatus = 403;
  await assert.rejects(load(), /sign in/);
  await assert.rejects(load(), /sign in/);
  assert.ok(requests.includes("HEAD"));
});

test("an old entry on the same commit costs one totals check", async () => {
  await load();
  clock += 24 * 60 * 60_000;
  assert.equal(await load(), 10);
  assert.deepEqual(requests, ["diffstat"]);
});

test("a moved base reloads under the same commit", async () => {
  await load();
  clock += 61_000;
  pr.files = [["src/a.ts", 3, 0]];
  assert.equal(await load(), 3);
});

test("a full cache is emptied, and the counts still come back", async () => {
  await load();
  const { set } = chrome.storage.session;
  chrome.storage.session.set = async () => {
    throw new Error("QUOTA_BYTES quota exceeded");
  };
  pr = { ...pr, head: "bbb" };
  assert.equal(await load(), 10);
  await new Promise((done) => setTimeout(done)); // the save isn't awaited
  chrome.storage.session.set = set;

  let lookedUpHead = false;
  await getLineCounts(REF, async () => (lookedUpHead = true) && pr.head);
  assert.equal(lookedUpHead, false, "nothing was left in the cache to check");
  assert.equal(await load(), 10);
  assert.deepEqual(requests, [], "saving works again");
});

test("a failed head lookup falls back to a full load", async () => {
  await load();
  requests.length = 0;
  await getLineCounts(REF, async () => { throw new Error("route gone"); });
  assert.ok(requests.includes("changes"));
});
