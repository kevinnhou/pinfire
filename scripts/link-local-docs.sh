#!/bin/sh
# Development and agent docs are kept out of git. One copy lives in a folder
# outside the repo, and every checkout on this machine links to it.
# Does nothing where that folder is absent, such as CI and EAS Build.
set -eu

store="${PINFIRE_DOCS_DIR:-${HOME:-}/.local/share/pinfire-docs}"
[ -d "$store" ] || exit 0
root=$(cd "$(dirname "$0")/.." && pwd)

cd "$store"
find . -type f -name '*.md' | while IFS= read -r file; do
	doc=${file#./}
	target="$root/$doc"
	if git -C "$root" ls-files --error-unmatch "$doc" >/dev/null 2>&1; then
		continue
	fi
	if [ -f "$target" ] && [ ! -L "$target" ] && ! cmp -s "$target" "$doc"; then
		echo "local docs: kept $doc, which differs from $store/$doc" >&2
		continue
	fi
	mkdir -p "$(dirname "$target")"
	ln -sfn "$store/$doc" "$target"
done
