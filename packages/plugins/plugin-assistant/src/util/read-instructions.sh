# Prints what a repository tells its agents, each file after a record separator and its path. AGENTS.md comes first,
# as a repository often links one to the other.
for file in AGENTS.md CLAUDE.md; do
  if [ -f "$file" ]; then
    printf '\036%s\n' "$file"
    cat "$file"
  fi
done
