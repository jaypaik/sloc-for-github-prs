import assert from "node:assert/strict";
import { test } from "node:test";

// A PR list with one row, then that PR's own page, with only as much of each as content.js touches.
const requests = [];
let shown = null; // our element on the page
let change; // what the popup changing a setting would call
let pageChanged; // what GitHub redrawing the page would call
let pr = { head: "aaa", added: 10 }; // what GitHub currently has
let hold; // a promise here keeps every request waiting until it settles

const element = () => ({
  dataset: {},
  textContent: "",
  append(...children) {
    for (const child of children) this.textContent += child.textContent;
  },
  setAttribute() {},
  remove: () => (shown = null),
});
// Like the page, a row puts what it is given last.
const host = { querySelector: () => shown, append: (child) => (shown = Object.assign(child, { nextElementSibling: null })) };
const row = { querySelector: (selector) => (selector.includes("description__") ? host : null) };
const link = { pathname: "/octo/app/pull/1", closest: () => row };
// The home page lists an issue and a pull request, in rows of another kind.
const homeRow = { querySelector: (selector) => (selector.includes("ItemDescription__") ? host : null) };
const homeLinks = [{ pathname: "/octo/app/issues/9", closest: () => homeRow }, { pathname: "/octo/app/pull/1", closest: () => homeRow }];
const stack = { host: { querySelector: () => null, append: (child) => (stack.shown = child) }, links: [], shown: null };
// GitHub's count in a PR header. It leaves out a side that is zero.
const native = { textContent: "+30Lines changed: 30 additions & 0 deletions", parentElement: host, toggleAttribute: (name, on) => (native.hidden = on) };
const onPr = () => location.pathname.includes("/pull/");
const onRepoList = () => /^\/[^/]+\/[^/]+\/pulls/.test(location.pathname);
const go = (pathname) => Object.assign(location, { pathname, href: `https://github.com${pathname}` });

globalThis.location = { href: "https://github.com/octo/app/pulls", pathname: "/octo/app/pulls", search: "" };
globalThis.MutationObserver = class {
  constructor(onChange) {
    pageChanged = onChange;
  }
  observe() {}
};
globalThis.document = {
  createElement: element,
  querySelector: () => (onPr() ? native : null),
  querySelectorAll: (selector) =>
    selector.includes("stackNavList__")
      ? stack.links
      : selector.includes("listItem__") // the inbox's rows, which hold the same parts as a list's
        ? [link]
        : selector.includes("ItemTitle__")
          ? homeLinks
          : onRepoList() && selector.includes("listitem-title-link")
          ? [link]
          : [],
};

const store = {};
globalThis.chrome = {
  storage: {
    sync: { get: async (defaults) => defaults },
    session: { get: async (key) => ({ [key]: store[key] }), set: async (items) => void Object.assign(store, items) },
    onChanged: { addListener: (listener) => (change = (key, value) => listener({ [key]: { newValue: value } }, "sync")) },
  },
};

globalThis.fetch = async (url) => {
  const name = url.split("/").pop();
  requests.push(name);
  await hold;
  const files = [
    { path: "a.ts", linesAdded: pr.added, linesDeleted: 0 },
    { path: "a.lock", linesAdded: 20, linesDeleted: 0 },
  ];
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
    HEAD: { paths: [".gitattributes"] },
    header: { pullRequest: { headSha: pr.head } },
    diffstat: { diffstat: { linesAdded: pr.added + 20, linesDeleted: 0 } },
  };
  return new Response(name === ".gitattributes" ? "*.lock linguist-generated" : JSON.stringify(bodies[name]));
};

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** Waits for our element to read `text`. It gives up after two seconds: a loop with no limit keeps the run alive after its test fails. */
async function shows(text) {
  for (let tries = 0; tries < 200 && shown?.textContent !== text; tries++) await wait(10);
  assert.equal(shown?.textContent, text);
}

test("switching modes redraws from the counts already loaded, with no requests", { timeout: 5000 }, async () => {
  await import("../src/content.js");
  await shows("\u00b7+10\u230120");
  requests.length = 0;

  change("mode", "github");
  assert.equal(shown.textContent, "\u00b7+30");
  change("mode", "sloc");
  assert.equal(shown.textContent, "\u00b7+10\u230120");

  await wait(150); // longer than the delay before a rescan
  assert.deepEqual(requests, []);
});

test("a PR's tabs share its counts, with nothing reloaded between them", { timeout: 5000 }, async () => {
  await import("../src/content.js");
  go("/octo/app/pull/1");
  pageChanged();
  await shows("+10\u230120");
  requests.length = 0;

  go("/octo/app/pull/1/changes");
  pageChanged();
  await wait(150);
  assert.equal(shown?.textContent, "+10\u230120");
  assert.deepEqual(requests, []);
});

test("a push is noticed from GitHub's header, even when it shows no deletions", { timeout: 5000 }, async () => {
  await import("../src/content.js");
  go("/octo/app/pull/1");
  pageChanged();
  await shows("+10\u230120");

  pr = { head: "bbb", added: 15 };
  native.textContent = "+35Lines changed: 35 additions & 0 deletions";
  pageChanged();
  await wait(400); // a rescan, the reload, and the rescan that draws it
  assert.equal(shown?.textContent, "+15\u230120");
});

test("a bar stands in for GitHub's count while a PR's counts load", { timeout: 5000 }, async () => {
  await import("../src/content.js");
  let release;
  hold = new Promise((done) => (release = done));
  go("/octo/app/pull/7");
  pageChanged();
  await wait(150); // a rescan
  const whileLoading = [shown?.title, native.hidden];
  // Let go before checking, so a failure here doesn't leave the next test waiting.
  release();
  hold = undefined;
  assert.deepEqual(whileLoading, ["Loading line counts", true]);

  await shows("+15\u230120");
});

test("counts go back to the end of a row when GitHub adds a part after them", { timeout: 5000 }, async () => {
  await import("../src/content.js");
  go("/octo/app/pulls");
  pageChanged();
  await shows("\u00b7+15\u230120");

  const counts = shown;
  counts.nextElementSibling = {}; // GitHub's checks badge, which loads late
  pageChanged();
  await wait(150); // a rescan
  assert.equal(shown, counts);
  assert.equal(counts.nextElementSibling, null);
});

test("each PR in the stack popover gets its own counts", { timeout: 5000 }, async () => {
  await import("../src/content.js");
  go("/octo/app/pull/1");
  const inRow = (selector) => (selector.includes("ItemDescriptionWrap") ? stack.host : null);
  stack.links = [
    { pathname: "/octo/app/pull/2", querySelector: inRow },
    { pathname: "/octo/app/stacks/3", querySelector: inRow }, // not a PR
  ];
  requests.length = 0;
  pageChanged();
  await wait(400); // a rescan, the load, and the rescan that draws it
  assert.equal(stack.shown?.textContent, "+15\u230120");
  assert.equal(stack.shown.className, "ghsloc ghsloc-stack");
  assert.equal(requests.filter((name) => name === "changes").length, 1);
});

test("a place that is switched off loses its counts and makes no requests", { timeout: 5000 }, async () => {
  await import("../src/content.js");
  stack.links = [];
  go("/octo/app/pulls");
  pageChanged();
  await shows("\u00b7+15\u230120");
  requests.length = 0;

  change("list", false);
  assert.equal(shown, null);
  go("/octo/app/pulls/again"); // a new page, so nothing is kept from the last one
  pageChanged();
  await wait(150); // a rescan
  assert.equal(shown, null);
  assert.deepEqual(requests, []);

  change("list", true);
  await shows("\u00b7+15\u230120");
});

test("switched off, the extension leaves GitHub's count in place and makes no requests", { timeout: 5000 }, async () => {
  await import("../src/content.js");
  stack.links = [];
  go("/octo/app/pull/1");
  pageChanged();
  await shows("+15\u230120");
  assert.equal(native.hidden, true);
  requests.length = 0;

  change("enabled", false);
  assert.equal(shown, null);
  assert.equal(native.hidden, false);
  go("/octo/app/pull/8");
  pageChanged();
  await wait(150); // a rescan
  assert.deepEqual(requests, []);

  change("enabled", true);
  await shows("+15\u230120");
});

test("pull requests in the inbox get counts, and the lists' switch takes them away", { timeout: 5000 }, async () => {
  await import("../src/content.js");
  stack.links = [];
  go("/pulls/inbox");
  pageChanged();
  await shows("\u2022+15\u230120");
  assert.equal(shown.className, "ghsloc ghsloc-inbox");

  change("list", false);
  assert.equal(shown, null);
  change("list", true);
  await shows("\u2022+15\u230120");
});

test("pull requests on the home page get counts, and its switch takes them away", { timeout: 5000 }, async () => {
  await import("../src/content.js");
  stack.links = [];
  // GitHub serves the home page at both addresses.
  for (const path of ["/dashboard", "/"]) {
    change("home", false); // so each address starts with nothing of the last one's drawn
    go(path);
    change("home", true);
    await shows("\u00b7+15\u230120");
    assert.equal(shown.className, "ghsloc ghsloc-home");
  }

  change("list", false); // the lists' switch has no say here
  assert.equal(shown.textContent, "\u00b7+15\u230120");
  change("list", true);

  change("home", false);
  assert.equal(shown, null);
  change("home", true);
  await shows("\u00b7+15\u230120");
});
