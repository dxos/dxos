# Prints the frontmatter of each of a repository's skills, after a record separator and its path; the first folder with
# a skill of a name wins. One awk for all files, since this runs every turn and a process per skill adds up.
shopt -s nullglob
files=(.agents/skills/*/SKILL.md .claude/skills/*/SKILL.md)
[ ${#files[@]} -eq 0 ] && exit 0
awk '
  FNR == 1 { printf "\036%s\n", FILENAME; head = /^---[ \t\r]*$/; next }
  head && /^---[ \t\r]*$/ { head = 0 }
  head { print }
' "${files[@]}"
