// Puts line counts on PR headers, stack popovers, PR lists, the PR inbox, the home page and notifications.

import { getLineCounts, reloadLineCounts, sameLines } from "./lib/cache.js";
import { fetchHead, fetchListedHeads, fetchTotals, GitHubError, prKey, recentPullsPath } from "./lib/github.js";
import { DEFAULTS } from "./lib/settings.js";
import { splitSquares } from "./lib/squares.js";

const HIDDEN = "data-ghsloc-hidden";
// The inbox is one more pull request list, so the lists' switch covers it.
const SWITCH = { inbox: "list" };
const PR_PATH = /^\/([^/]+)\/([^/]+)\/pull\/(\d+)(?:\/|$)/;
// GitHub's own count on a PR page. The tab strip's per-file stats look the same, so stay inside the page header.
const HEADER_COUNT = [
  '[class*="PageHeader-PageHeader"] [class*="diffStat__"]', // the new view: beside the branch names
  '[class*="PageHeader-PageHeader"] [class*="rightContentWrapper__"] > :has(> .sr-only)', // the classic view: at the end of the tab row
  "#diffstat", // older pages
].join(", ");

let settings = { ...DEFAULTS };
let results = new Map(); // PR key -> { counts } | { error: message }
let pending = new Set();
let listedHeads = new Map(); // list URL -> promise of head commits by PR key
const refetchedFor = new Map(); // PR key -> GitHub's own count that made us refetch
let page = pageId();
let timer;

const observer = new MutationObserver(schedule);

chrome.storage.sync.get(DEFAULTS).then((stored) => {
  settings = { ...DEFAULTS, ...stored };
  observer.observe(document.documentElement, { childList: true, subtree: true });
  scan();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync") return;
  for (const [key, change] of Object.entries(changes)) settings[key] = change.newValue ?? DEFAULTS[key];
  if (changes.mode) {
    // Full counts hold both modes' numbers, so they survive the switch. The rest load again.
    const full = [...results].filter(([, result]) => result.counts?.significant);
    reset();
    results = new Map(full);
  }
  scan();
});

function schedule() {
  timer ??= setTimeout(() => {
    timer = undefined;
    scan();
  }, 100);
}

function reset() {
  results = new Map();
  pending = new Set();
  listedHeads = new Map();
  refetchedFor.clear();
}

function scan() {
  // GitHub navigates without page loads. Check again on each new page; the cache keeps it cheap.
  if (page !== pageId()) {
    page = pageId();
    reset();
  }
  for (const target of [headerTarget(), ...stackTargets(), ...listTargets(), ...inboxTargets(), ...homeTargets(), ...notificationTargets()]) {
    if (!target) continue;
    // Off, or off for this place: make no requests, and leave the page as GitHub drew it.
    if (!settings.enabled || settings[SWITCH[target.kind] ?? target.kind] === false) {
      target.native?.toggleAttribute(HIDDEN, false);
      target.host.querySelector(":scope > .ghsloc")?.remove();
      continue;
    }
    const isGitHubsOwn = target.native && settings.mode === "github";
    if (!isGitHubsOwn && !results.has(target.key) && !pending.has(target.key)) load(target);
    render(target, results.get(target.key));
  }
}

async function load(target, force = false) {
  const { ref, key } = target;
  const [myResults, myPending] = [results, pending];
  myPending.add(key);
  let result;
  try {
    // Lists have no counts of their own, so GitHub mode shows the plain totals there.
    if (settings.mode === "github") result = { counts: { total: await fetchTotals(ref) } };
    else result = { counts: await (force ? reloadLineCounts(ref) : getLineCounts(ref, () => findHead(target))) };
  } catch (error) {
    if (!(error instanceof GitHubError)) console.error("SLOC for GitHub PRs:", error);
    result = { error: error instanceof GitHubError ? error.message : "Something went wrong while loading line counts." };
  }
  myPending.delete(key);
  myResults.set(key, result);
  if (myResults === results) schedule();
}

/** PRs in a list share one request. Any the list doesn't cover are looked up on their own. */
async function findHead({ ref, key, listUrl }) {
  if (listUrl) {
    if (!listedHeads.has(listUrl)) listedHeads.set(listUrl, fetchListedHeads(listUrl).catch(() => new Map()));
    const head = (await listedHeads.get(listUrl)).get(key);
    if (head) return head;
  }
  return fetchHead(ref);
}

// --- Where counts go ---------------------------------------------------------------------

function headerTarget() {
  const ref = refFrom(location.pathname);
  const native = ref && document.querySelector(HEADER_COUNT);
  return native && { ...ref, kind: "header", native, host: native.parentElement };
}

/** The popover that opens from a stacked PR's header, with a row for each PR in the stack. */
function* stackTargets() {
  for (const link of document.querySelectorAll('[class*="stackNavList__"] a')) {
    const ref = refFrom(link.pathname);
    const host = ref && link.querySelector('[class*="ItemDescriptionWrap"]');
    if (host) yield { ...ref, kind: "stack", host, listUrl: recentPullsPath(ref.ref) };
  }
}

function* listTargets() {
  for (const link of document.querySelectorAll('a[data-testid="listitem-title-link"], .js-issue-row a.js-navigation-open')) {
    const ref = refFrom(link.pathname);
    const row = ref && link.closest("li, .js-issue-row");
    const host = row?.querySelector('[class*="description__"]') ?? row?.querySelector(".opened-by")?.parentElement;
    if (host) yield { ...ref, kind: "list", host, listUrl: location.pathname + location.search };
  }
}

/** The pull request inbox. Its rows are a list's rows, but with a title link of another kind. */
function* inboxTargets() {
  if (!location.pathname.startsWith("/pulls/inbox")) return;
  // A link listTargets would also find is left to it: two finders on one row would redraw it without end.
  for (const link of document.querySelectorAll('li[class*="listItem__"] h3 a:not([data-testid="listitem-title-link"])')) {
    const ref = refFrom(link.pathname);
    const host = ref && link.closest("li").querySelector('[class*="description__"]');
    if (host) yield { ...ref, kind: "inbox", host, listUrl: recentPullsPath(ref.ref) };
  }
}

/** The "Pull requests" section of the home page. Its rows also list issues, which have no counts. */
function* homeTargets() {
  // GitHub serves the home page at both addresses.
  if (!["/", "/dashboard"].includes(location.pathname)) return;
  for (const link of document.querySelectorAll('a[class*="ItemTitle__"]')) {
    const ref = refFrom(link.pathname);
    const host = ref && link.closest("li")?.querySelector('[class*="ItemDescription__"]');
    if (host) yield { ...ref, kind: "home", host, listUrl: recentPullsPath(ref.ref) };
  }
}

function* notificationTargets() {
  for (const link of document.querySelectorAll("a.notification-list-item-link")) {
    const ref = refFrom(link.pathname);
    const host = ref && link.closest(".notifications-list-item")?.querySelector(".flex-md-row-reverse");
    if (host) yield { ...ref, kind: "notification", host, listUrl: recentPullsPath(ref.ref) };
  }
}

/** A PR's tabs count as one page: GitHub keeps the header in place, so its counts stay too. */
function pageId() {
  return refFrom(location.pathname)?.key ?? location.href;
}

function refFrom(path) {
  const match = PR_PATH.exec(path);
  if (!match) return null;
  const ref = { owner: match[1], repo: match[2], number: Number(match[3]) };
  return { ref, key: prKey(ref) };
}

// --- Rendering ---------------------------------------------------------------------------

function render(target, result) {
  const { kind, key, host, native } = target;
  if (native && result?.counts) refetchIfOutdated(target, result.counts);

  let element = null;
  if (result?.counts && !(native && settings.mode === "github")) element = countsElement(kind, result.counts);
  else if (result?.error && native && settings.mode === "sloc") element = errorElement(result.error);
  else if (!result && pending.has(key)) element = loadingElement(kind);

  // GitHub's element belongs to React, so hide it rather than change it. It stays beside an error.
  native?.toggleAttribute(HIDDEN, Boolean(element && !result?.error));

  const existing = host.querySelector(":scope > .ghsloc");
  if (!element) {
    existing?.remove();
    return;
  }
  // Skip identical renders, or our own changes would keep waking the observer.
  element.dataset.state = `${key} ${element.textContent} ${element.title}`;
  const same = existing?.dataset.state === element.dataset.state;
  // GitHub fills in parts of a row late, such as a list's checks badge. Ours goes back to the end, after them.
  if (same && !existing.nextElementSibling) return;
  if (!same) existing?.remove();
  host.append(same ? existing : element);
}

/** GitHub updates its header live after a push. If its numbers moved, ours are old. */
function refetchIfOutdated(target, { total }) {
  const { native, key } = target;
  // GitHub leaves out a side that is zero ("+76"), so prefer its screen-reader text, which has both.
  const shown =
    /([\d,]+) additions? & ([\d,]+) deletions?/.exec(native.textContent) ??
    /\+\s*([\d,]+)\s*[-\u2212\u2013]\s*([\d,]+)/.exec(native.textContent);
  if (!shown) return;
  const [additions, deletions] = shown.slice(1).map((text) => Number(text.replaceAll(",", "")));
  if (sameLines({ additions, deletions }, total)) return;
  if (refetchedFor.get(key) === shown[0] || pending.has(key)) return;
  refetchedFor.set(key, shown[0]);
  load(target, true);
}

function countsElement(kind, counts) {
  const sloc = settings.mode === "sloc";
  const { additions, deletions } = sloc ? counts.significant : counts.total;
  const omitted = sloc ? counts.omitted.lines : 0;
  if (!additions && !deletions && !omitted) return null;
  const root = shell(kind);
  // Like GitHub, leave out a side that is zero.
  if (additions) root.append(el("span", "ghsloc-add", `+${additions.toLocaleString("en-US")}`));
  if (deletions) root.append(el("span", "ghsloc-del", `-${deletions.toLocaleString("en-US")}`));
  if (omitted) root.append(el("span", "ghsloc-omit", `\u2301${omitted.toLocaleString("en-US")}`));
  root.append(squares(additions, deletions, omitted));
  root.title = tooltip(counts, sloc);
  return root;
}

function tooltip({ total, omitted, incomplete }, sloc) {
  if (!sloc) return "All changed lines";
  const lines = [`All changed lines: +${total.additions} -${total.deletions}`];
  if (omitted.files.length) {
    const shown = omitted.files.slice(0, 15);
    lines.push("", `Left out by .gitattributes (${omitted.files.length}):`, ...shown);
    if (omitted.files.length > shown.length) lines.push(`and ${omitted.files.length - shown.length} more`);
  } else {
    lines.push("No files left out by .gitattributes");
  }
  if (incomplete) lines.push("", "GitHub didn't list every file, so some generated lines may be counted.");
  return lines.join("\n");
}

function squares(additions, deletions, omitted) {
  const box = el("span", "ghsloc-squares");
  box.setAttribute("aria-hidden", "true");
  box.append(...splitSquares(additions, deletions, omitted).map((name) => el("i", name)));
  return box;
}

function loadingElement(kind) {
  const root = shell(kind);
  root.append(el("span", "ghsloc-loading"));
  root.title = "Loading line counts";
  return root;
}

// Where GitHub sets the parts of a row apart with a dot, ours opens with the same one.
const LEADING_DOT = { list: "\u00b7", inbox: "\u2022", home: "\u00b7" };

/** Our element for one place. */
function shell(kind) {
  const root = el("span", `ghsloc ghsloc-${kind}`);
  if (LEADING_DOT[kind]) root.append(el("span", "ghsloc-dot", LEADING_DOT[kind]));
  return root;
}

function errorElement(message) {
  const note = el("span", "ghsloc ghsloc-error", "SLOC unavailable");
  note.title = message;
  return note;
}

function el(tag, className, text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}
