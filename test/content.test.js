import assert from "node:assert/strict";
import { test } from "node:test";

// A PR list with one row, and only as much of the page as content.js touches.
const requests = [];
let shown = null; // our element in the row
let setMode;

const element = () => ({
  dataset: {},
  textContent: "",
  append(...children) {
    for (const child of children) this.textContent += child.textContent;
  },
  setAttribute() {},
  replaceWith: (next) => (shown = next),
  remove: () => (shown = null),
});
const host = { querySelector: () => shown, append: (child) => (shown = child) };
const row = { querySelector: (selector) => (selector.includes("description__") ? host : null) };
const link = { pathname: "/octo/app/pull/1", closest: () => row };

globalThis.location = { href: "https://github.com/octo/app/pulls", pathname: "/octo/app/pulls", search: "" };
globalThis.MutationObserver = class {
  observe() {}
};
globalThis.document = {
  createElement: element,
  querySelector: () => null,
  querySelectorAll: (selector) => (selector.includes("listitem-title-link") ? [link] : []),
};

const store = {};
globalThis.chrome = {
  storage: {
    sync: { get: async (defaults) => defaults },
    session: { get: async (key) => ({ [key]: store[key] }), set: async (items) => void Object.assign(store, items) },
    onChanged: { addListener: (listener) => (setMode = (mode) => listener({ mode: { newValue: mode } }, "sync")) },
  },
};

globalThis.fetch = async (url) => {
  const name = url.split("/").pop();
  requests.push(name);
  const files = [
    { path: "a.ts", linesAdded: 10, linesDeleted: 0 },
    { path: "a.lock", linesAdded: 20, linesDeleted: 0 },
  ];
  const bodies = {
    changes: { payload: { pullRequestsChangesRoute: { comparison: { fullDiff: { headOid: "aaa" } }, diffSummaries: files } } },
    HEAD: { paths: [".gitattributes"] },
    diffstat: { diffstat: { linesAdded: 30, linesDeleted: 0 } },
  };
  return new Response(name === ".gitattributes" ? "*.lock linguist-generated" : JSON.stringify(bodies[name]));
};

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

test("switching modes redraws from the counts already loaded, with no requests", { timeout: 5000 }, async () => {
  await import("../src/content.js");
  while (!shown) await wait(10);
  assert.equal(shown.textContent, "\u00b7+10\u22120\u230120");
  requests.length = 0;

  setMode("github");
  assert.equal(shown.textContent, "\u00b7+30\u22120");
  setMode("sloc");
  assert.equal(shown.textContent, "\u00b7+10\u22120\u230120");

  await wait(150); // longer than the delay before a rescan
  assert.deepEqual(requests, []);
});
