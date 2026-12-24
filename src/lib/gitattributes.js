// A .gitattributes reader that follows git's own matching rules (attr.c, wildmatch.c).
// test/gitattributes.test.js checks it against `git check-attr`.

const ATTR = "linguist-generated";

/**
 * @param {{dir: string, text: string}[]} files every .gitattributes that may apply;
 *   `dir` is "" for the repo root, otherwise a path like "packages/api"
 * @returns {(path: string) => boolean} whether a path is marked linguist-generated
 */
export function createGeneratedMatcher(files) {
  // Closer files win, so apply shallow ones first and let later rules overwrite.
  const ordered = [...files].sort((a, b) => depth(a.dir) - depth(b.dir));
  const macros = new Map();
  const rules = [];

  for (const { dir, text } of ordered) {
    for (const line of text.replace(/^\uFEFF/, "").split("\n")) {
      const parsed = parseLine(line);
      if (!parsed) continue;
      if (parsed.macro) {
        if (dir === "") macros.set(parsed.macro, parsed.attrs); // git only allows macros at the root
        continue;
      }
      const matches = compilePattern(parsed.pattern);
      if (matches) rules.push({ prefix: dir ? `${dir}/` : "", matches, attrs: parsed.attrs });
    }
  }

  // Work out each rule's effect once, and drop the ones that never touch our attribute.
  const relevant = rules
    .map((rule) => ({ ...rule, effect: resolve(rule.attrs, macros) }))
    .filter((rule) => rule.effect !== undefined);

  return (path) => {
    for (let i = relevant.length - 1; i >= 0; i--) {
      const { prefix, matches, effect } = relevant[i];
      if (path.startsWith(prefix) && matches(path.slice(prefix.length))) return effect;
    }
    return false;
  };
}

/** Directories whose .gitattributes could affect these paths, shallowest first, without the root. */
export function ancestorDirs(paths) {
  const dirs = new Set();
  for (const path of paths) {
    for (let i = path.indexOf("/"); i !== -1; i = path.indexOf("/", i + 1)) dirs.add(path.slice(0, i));
  }
  return [...dirs].sort((a, b) => depth(a) - depth(b) || (a < b ? -1 : 1));
}

const depth = (dir) => (dir ? dir.split("/").length : 0);

/** true / false when the attributes decide linguist-generated, undefined when they don't mention it. */
function resolve(attrs, macros, seen = new Set()) {
  let effect;
  for (const { name, value } of attrs) {
    if (name === ATTR) {
      // Linguist treats anything but unset, unspecified or "false" as generated.
      effect = value !== false && value !== null && value !== "false";
    } else if (value === true && macros.has(name) && !seen.has(name)) {
      effect = resolve(macros.get(name), macros, new Set(seen).add(name)) ?? effect;
    }
  }
  return effect;
}

function parseLine(raw) {
  const line = raw.replace(/^[ \t\r]+/, "");
  if (!line || line[0] === "#") return null;

  let pattern;
  let rest;
  const quoted = line[0] === '"' ? unquote(line) : null;
  if (quoted) {
    ({ value: pattern, rest } = quoted);
  } else {
    const end = line.search(/[ \t\r]/);
    pattern = end === -1 ? line : line.slice(0, end);
    rest = end === -1 ? "" : line.slice(end);
  }

  const attrs = rest.split(/[ \t\r]+/).filter(Boolean).map(parseAttr);
  if (pattern.startsWith("[attr]")) return { macro: pattern.slice(6), attrs };
  if (pattern[0] === "!") return null; // git ignores negative patterns here
  return { pattern, attrs };
}

function parseAttr(token) {
  if (token[0] === "-") return { name: token.slice(1), value: false };
  if (token[0] === "!") return { name: token.slice(1), value: null };
  const eq = token.indexOf("=");
  if (eq === -1) return { name: token, value: true };
  return { name: token.slice(0, eq), value: token.slice(eq + 1) };
}

const ESCAPES = { a: 7, b: 8, f: 12, n: 10, r: 13, t: 9, v: 11, "\\": 92, '"': 34 };

/** Undo git's C-style quoting. Octal escapes are UTF-8 bytes. Returns null if malformed. */
function unquote(line) {
  const bytes = [];
  const encoder = new TextEncoder();
  for (let i = 1; i < line.length; ) {
    const char = String.fromCodePoint(line.codePointAt(i));
    if (char === '"') return { value: new TextDecoder().decode(new Uint8Array(bytes)), rest: line.slice(i + 1) };
    if (char !== "\\") {
      bytes.push(...encoder.encode(char));
      i += char.length;
      continue;
    }
    const octal = /^[0-3][0-7]{2}/.exec(line.slice(i + 1, i + 4));
    if (octal) {
      bytes.push(parseInt(octal[0], 8));
      i += 4;
    } else if (line[i + 1] in ESCAPES) {
      bytes.push(ESCAPES[line[i + 1]]);
      i += 2;
    } else {
      return null;
    }
  }
  return null;
}

/** @returns {((relativePath: string) => boolean) | null} null when the pattern can never match a file */
function compilePattern(pattern) {
  if (pattern.endsWith("/")) return null; // directory patterns don't apply to files in .gitattributes
  const basenameOnly = !pattern.includes("/");
  const source = wildmatchSource(asBytes(pattern).replace(/^\//, ""));
  if (source === null) return null;
  let regex;
  try {
    regex = new RegExp(`^${source}$`, "s");
  } catch {
    return null; // e.g. a reversed range such as [z-a]
  }
  return (path) => regex.test(asBytes(basenameOnly ? path.slice(path.lastIndexOf("/") + 1) : path));
}

/** Git compares UTF-8 bytes, so "?" doesn't match "é". One character per byte gives us the same. */
function asBytes(text) {
  if (!/[^\x00-\x7f]/.test(text)) return text;
  return Array.from(new TextEncoder().encode(text), (byte) => String.fromCharCode(byte)).join("");
}

function wildmatchSource(pattern) {
  const chars = [...pattern];
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i];
    if (char === "*") {
      const start = i;
      while (chars[i + 1] === "*") i++;
      const wholeSegment =
        i > start &&
        (start === 0 || chars[start - 1] === "/") &&
        (i + 1 === chars.length || chars[i + 1] === "/");
      if (!wholeSegment) out += "[^/]*";
      else if (i + 1 === chars.length) out += ".*";
      else {
        out += "(?:.*/)?"; // "**/" matches zero or more directories
        i++;
      }
    } else if (char === "?") {
      out += "[^/]";
    } else if (char === "[") {
      const set = bracketSource(chars, i);
      if (!set) return null;
      out += set.source;
      i = set.end;
    } else if (char === "\\") {
      if (++i === chars.length) return null;
      out += escape(chars[i]);
    } else {
      out += escape(char);
    }
  }
  return out;
}

const POSIX = {
  alnum: "a-zA-Z0-9", alpha: "a-zA-Z", blank: " \\t", cntrl: "\\x00-\\x1f\\x7f", digit: "0-9",
  graph: "\\x21-\\x7e", lower: "a-z", print: "\\x20-\\x7e", punct: "!-\\/:-@\\[-`\\{-~",
  space: "\\s", upper: "A-Z", xdigit: "0-9a-fA-F",
};

function bracketSource(chars, start) {
  let i = start + 1;
  let negate = "";
  if (chars[i] === "!" || chars[i] === "^") {
    negate = "^";
    i++;
  }
  let body = "";
  for (let first = true; i < chars.length; i++, first = false) {
    const char = chars[i];
    if (char === "]" && !first) return { source: `(?!/)[${negate}${body}]`, end: i };
    if (char === "[" && chars[i + 1] === ":") {
      const close = chars.indexOf("]", i + 2);
      if (close === -1) return null;
      if (chars[close - 1] === ":" && close - 1 > i + 1) {
        const name = chars.slice(i + 2, close - 1).join("");
        if (!Object.hasOwn(POSIX, name)) return null;
        body += POSIX[name];
        i = close;
        continue;
      }
    }
    if (char === "\\") {
      if (++i === chars.length) return null;
      body += escape(chars[i]);
    } else if (char === "-" && !first && chars[i + 1] !== "]" && i + 1 < chars.length) {
      body += "-";
    } else {
      body += escape(char);
    }
  }
  return null;
}

const escape = (char) => (/[\\^$.*+?()[\]{}|/]/.test(char) ? `\\${char}` : char === "-" ? "\\x2d" : char);
