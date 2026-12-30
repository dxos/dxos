# Prints the frontmatter of each of a repository's skills, after a record separator and its path; the first folder with
# a skill of a name wins. One awk for all files, since this runs every turn and a process per skill adds up.
shopt -s nullglob
root=$(pwd -P)
files=()
for file in .agents/skills/*/SKILL.md .claude/skills/*/SKILL.md; do
  # A path is printed as one line.
  [[ -f $file && $file != *[[:cntrl:]]* ]] || continue
  # One that links out of the repository is not its own; `cd -P` finds that without a process.
  cd -P "$root/${file%/*}" || continue
  real=$PWD/SKILL.md
  [ -L SKILL.md ] && real=$(realpath SKILL.md)
  cd "$root" || exit 1
  case "$real" in
    "${root%/}"/*) files+=("$file") ;;
  esac
done
[ ${#files[@]} -eq 0 ] && exit 0
# Bounded, so that one file whose frontmatter never ends does not crowd out the rest. A header that is cut is left out
# whole, as the part missing may be what keeps the skill from the model.
LC_ALL=C awk '
  FNR == 1 { text = ""; head = /^---[ \t\r]*$/; next }
  head && FNR > 200 { head = 0 }
  head && /^---[ \t\r]*$/ { printf "\036%s\n%s", FILENAME, text; head = 0 }
  head { gsub(/\036/, ""); text = text substr($0, 1, 4000) "\n" }
' "${files[@]}"
