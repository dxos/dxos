# Prints what a repository tells its agents, each file after a record separator and its path. AGENTS.md comes first,
# as a repository often links one to the other. Each is cut just past what the model is given (MAX_INSTRUCTIONS), and
# one that links out of the repository is left out.
root=$(pwd -P)
for file in AGENTS.md CLAUDE.md; do
  [ -f "$file" ] || continue
  case "$(realpath "$file")" in
    "${root%/}"/*) ;;
    *) continue ;;
  esac
  # Not the same as saying nothing, which would withdraw what the file said before.
  [ -r "$file" ] || { echo "$file is not readable" >&2; exit 1; }
  printf '\036%s\n' "$file"
  LC_ALL=C tr -d '\r\036' < "$file" | head -c 60001
done
