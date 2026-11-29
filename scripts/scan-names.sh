#!/usr/bin/env bash
# Fails when a sample or competitor name appears anywhere in the committed tree or the staged index.
set -e
PAT='glint|restu|floorline|overheard|askwise|lookout|gavel|gavell|tryyyyy|mrnetwork|pugarhuda|winsznx|denisturbin|datwebguy|timidan|savage27z|competitor|competitive_analysis'
FILES=$( { git ls-files; git diff --cached --name-only; } | sort -u | grep -v '^reference/' | grep -v '^scripts/scan-names.sh$' | grep -v '^.github/workflows/' || true)
HITS=""
if [ -n "$FILES" ]; then
  HITS=$(echo "$FILES" | while read -r f; do [ -f "$f" ] && grep -Eil "$PAT" "$f" 2>/dev/null || true; done)
fi
if [ -n "$HITS" ]; then
  echo "$HITS"
  echo "Blocked: a sample or competitor name is in the committed tree."
  exit 1
fi
echo "scan-names: clean"
