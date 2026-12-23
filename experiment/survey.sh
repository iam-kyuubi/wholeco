#!/usr/bin/env bash
# Reads source only. Nothing from the surveyed projects is installed or run.
mkdir -p out work
one() {
  r=$1; n=${r/\//__}; w=work/$n
  GIT_TERMINAL_PROMPT=0 timeout 150 git clone -q --depth 1 "https://github.com/$r" "$w" 2>/dev/null || { echo "$r CLONE_FAILED" >> out/failed.txt; return; }
  cd "$w"
  f=$(grep -rlE --include=*.{ts,js,tsx,jsx,mjs} --exclude-dir={node_modules,dist,.git,build} 'checkout\.sessions\.create|paymentIntents\.create|refunds\.create|webhooks\.constructEvent' . 2>/dev/null | grep -viE '(test|spec|e2e|mock)' | head -40)
  if [ -n "$f" ] && echo "$f" | xargs grep -lE 'constructEvent' >/dev/null 2>&1; then
    d=../../out/$n; mkdir -p "$d"; git rev-parse HEAD > "$d/COMMIT"; echo "$f" > "$d/FILES"
    { echo "$f"; ls LICENSE* README.md package.json docker-compose*.y*ml .env*example* .env.sample 2>/dev/null; find . -name package.json -not -path '*/node_modules/*' | head -8; find . -name '*.prisma' -not -path '*/node_modules/*' | head -3
      grep -rlE --include=*.{ts,js} --exclude-dir={node_modules,dist,.git} 'constructEvent|stripe' . | grep -viE '(test|spec)' | head -60; } | sort -u | xargs -d '\n' cp --parents -t "$d" 2>/dev/null
  fi
  cd ../..; rm -rf "$w"
}
export -f one
xargs -P 12 -I{} bash -c 'one {}' < experiment/candidates.txt
ls out | wc -l
