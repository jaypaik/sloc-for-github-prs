import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { ancestorDirs, createGeneratedMatcher } from "../src/lib/gitattributes.js";

const PATHS = [
  "a.test.ts", "src/a.test.ts", "src/a.ts", "test/x.js", "test/deep/er/x.js", "src/test/x.js", "pnpm-lock.yaml",
  "pkg/pnpm-lock.yaml", "drizzle/meta/0001_snapshot.json", "drizzle/meta/deep/0001_snapshot.json", "drizzle/0001.sql",
  "a/b", "a/x/b", "a/x/y/b", "gen/one.go", "gen/sub/two.go", "gen/keep.go", "with space.txt", "dir/with space.txt",
  "é.txt", "[x].txt", "x.txt", "-.txt", "a]b", "foo.min.js", "lib/foo.min.js", "pkg/gen/out.js", "pkg/src/in.js",
  "!bang", "#hash", "a1", "ab", "a-", "a_", "abcb", "a\\b",
];

// Each case is a set of .gitattributes files. Expected values come from git itself.
const CASES = {
  "basename globs": { "": "*.test.ts linguist-generated=true\n*.min.js linguist-generated" },
  "directory globs": { "": "test/** linguist-generated=true\ndrizzle/meta/*_snapshot.json linguist-generated=true" },
  "single star stays in one directory": { "": "gen/* linguist-generated" },
  "anchored and unanchored": { "": "/pnpm-lock.yaml linguist-generated" },
  "unanchored lockfile": { "": "pnpm-lock.yaml linguist-generated" },
  "trailing slash never matches": { "": "gen/ linguist-generated\ntest/ linguist-generated" },
  "double star forms": { "": "a/**/b linguist-generated\n**/gen/* linguist-generated\nsr**c/* linguist-generated" },
  "later lines win": { "": "gen/** linguist-generated\ngen/keep.go -linguist-generated\n" },
  "false and unspecified": { "": "* linguist-generated\n*.go linguist-generated=false\n*.js !linguist-generated" },
  "last attribute on a line wins": { "": "a* -linguist-generated linguist-generated\ntest/* linguist-generated -linguist-generated" },
  "brackets": { "": "a[0-9] linguist-generated\n[[]x].txt linguist-generated\n[!a-w-].txt linguist-generated\na[]_] linguist-generated\na[]]b linguist-generated" },
  "posix classes and ranges": { "": "a[[:digit:]] linguist-generated\n[[:punct:]].txt linguist-generated\na[a-] linguist-generated" },
  "broken brackets": { "": "a[ linguist-generated\na[z-a] linguist-generated\na[[:nope:]] linguist-generated" },
  "question marks": { "": "?.txt linguist-generated\na?b linguist-generated" },
  "escapes": { "": "\\!bang linguist-generated\n\\#hash linguist-generated\n!bang linguist-generated" },
  "quoted": { "": '"with space.txt" linguist-generated\n"\\303\\251.txt" linguist-generated' },
  "comments, blanks, CRLF, tabs": { "": "# *.ts linguist-generated\r\n\r\n  *.ts\tlinguist-generated\r\n" },
  "macros": { "": "[attr]generated linguist-generated -diff\npkg/** generated\ngen/** -generated\n[attr]outer generated\n*.txt outer" },
  "nested overrides root": { "": "pkg/** linguist-generated", pkg: "src/** -linguist-generated\n", gen: "*.go linguist-generated" },
  "nested anchoring": { pkg: "/gen/* linguist-generated\npnpm-lock.yaml linguist-generated" },
  "root wins nothing over nested": { "": "*.js linguist-generated", "pkg/src": "* !linguist-generated" },
  "other attributes only": { "": "* text=auto\n*.ts linguist-language=Foo linguist-vendored" },
};

for (const [name, files] of Object.entries(CASES)) {
  test(`matches git: ${name}`, () => {
    const repo = mkdtempSync(join(tmpdir(), "ghsloc-"));
    execFileSync("git", ["init", "-q", repo]);
    const attributes = Object.entries(files).map(([dir, text]) => ({ dir, text }));
    for (const { dir, text } of attributes) {
      const file = join(repo, dir, ".gitattributes");
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
    }
    const fields = execFileSync("git", ["-C", repo, "check-attr", "-z", "--stdin", "linguist-generated"], {
      input: PATHS.join("\0") + "\0",
    }).toString().split("\0");
    const isGenerated = createGeneratedMatcher(attributes);
    PATHS.forEach((path, i) => {
      const value = fields[i * 3 + 2];
      assert.equal(isGenerated(path), !["unspecified", "unset", "false"].includes(value), `${path} (git: ${value})`);
    });
  });
}

test("ancestorDirs lists every parent once, shallowest first", () => {
  assert.deepEqual(ancestorDirs(["a/b/c.ts", "a/d.ts", "e.ts", "z/f.ts"]), ["a", "z", "a/b"]);
});
