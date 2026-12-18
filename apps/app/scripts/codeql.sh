#!/bin/sh
# npm run codeql: the pipeline's static analysis (.github/workflows/codeql.yml) on this computer, where the
# CodeQL CLI is installed (https://github.com/github/codeql-action/releases, the bundle; CODEQL names it when
# it is not on the PATH). It takes about a minute. The files git knows are analysed as they are now, copied
# apart, so nothing of test_data is read. What it finds goes to reports/codeql, for the sensors
# (.radical/sensors/codeql.mjs), and is listed.
set -e
codeql=${CODEQL:-codeql}
command -v "$codeql" >/dev/null 2>&1 || { echo "codeql: no CodeQL CLI on the PATH (or in CODEQL)"; exit 2; }
out=$(pwd)/reports/codeql
root=$(git rev-parse --show-toplevel)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
rm -rf "$out"; mkdir -p "$out" "$tmp/src"
(cd "$root" && node -e '
const { execFileSync } = require("child_process"), fs = require("fs"), path = require("path");
for (const f of execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8", maxBuffer: 1 << 26 }).split("\0"))
  if (f && fs.existsSync(f)) fs.cpSync(f, path.join(process.argv[1], f));
' "$tmp/src")
one() {
  "$codeql" database create "$tmp/$1" --language="$1" --build-mode=none --source-root="$tmp/src" --codescanning-config="$root/.github/codeql/config.yml" --threads="$2" -q >"$tmp/$1.log" 2>&1 &&
    "$codeql" database analyze "$tmp/$1" --format=sarif-latest --sarif-category="/language:$1" --output="$out/$1.sarif" --threads="$2" -q >>"$tmp/$1.log" 2>&1 || { cat "$tmp/$1.log"; return 1; }
}
one actions 1 & actions=$!
one javascript-typescript 4
wait $actions
for what in security quality scope; do node "$root/.radical/sensors/codeql.mjs" $what; done
