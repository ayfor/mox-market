#!/usr/bin/env bash
# Smoke probe for the live site (design: bitey-a notes/software--mox-market-agent-pipeline).
# Read-only: plain GETs on public pages. It refuses any /api/ path, so it can never call
# /api/prices/sync-mtgjson (AGENTS.md, Endpoints). It needs no secrets and no database.
#
# Each check runs once; failures are retried once after RETRY_DELAY seconds.
#   pass        every check passed the first time
#   transient   a check failed, then passed on retry (e.g. a cold-start history read)
#   persistent  a check failed twice
# Exit 0 on pass or transient, 1 on persistent, 2 on bad input.
#
# Env: BASE_URL (default https://mox-market.vercel.app), RETRY_DELAY (default 120),
#      EXTRA_PATH (optional extra result page; it must render a Buy/Fair/Wait panel. A
#      made-up card such as /no-such-card-smoke?price=1 proves the alarm path end to end).
# Writes `result` and `signatures` (JSON) to $GITHUB_OUTPUT and a table to
# $GITHUB_STEP_SUMMARY when those are set.
set -uo pipefail

command -v jq >/dev/null || { echo "smoke-probe: jq is required" >&2; exit 2; }

BASE_URL="${BASE_URL:-https://mox-market.vercel.app}"
RETRY_DELAY="${RETRY_DELAY:-120}"
EXTRA_PATH="${EXTRA_PATH:-}"
UNAVAILABLE_TEXT="temporarily unavailable"

case "$BASE_URL" in
  https://*) ;;
  *) echo "smoke-probe: BASE_URL must be https" >&2; exit 2 ;;
esac
case "$RETRY_DELAY" in
  '' | *[!0-9]*) echo "smoke-probe: RETRY_DELAY must be whole seconds" >&2; exit 2 ;;
esac
BASE_URL="${BASE_URL%/}"

# name|path|kind. kind "page" needs 200; "result" also needs a Buy/Fair/Wait panel and
# no "temporarily unavailable" copy.
CHECKS=(
  "landing|/|page"
  "demo-result|/Esper%20Sentinel?price=74.99|result"
)
if [ -n "$EXTRA_PATH" ]; then
  case "$EXTRA_PATH" in
    *"|"*) echo "smoke-probe: refusing path $EXTRA_PATH" >&2; exit 2 ;;
  esac
  CHECKS+=("extra|$EXTRA_PATH|result")
fi

for spec in "${CHECKS[@]}"; do
  path="$(printf '%s' "$spec" | cut -d'|' -f2)"
  # Only the part before "?" routes. Allow plain characters and %20, nothing else encoded,
  # so no spelling of /api (e.g. /%61pi, /API) gets through.
  route="${path%%\?*}"
  lower="$(printf '%s' "$route" | sed 's/%20/ /g' | tr '[:upper:]' '[:lower:]')"
  case "$path" in /*) ;; *) echo "smoke-probe: path must start with /: $path" >&2; exit 2 ;; esac
  # Whole-string matches ([[ =~ ]] is not line-based, unlike grep). The full path may hold
  # only these characters: no control characters, quotes, backslashes, pipes or brackets.
  if ! [[ "$path" =~ ^/[A-Za-z0-9._~%/?=\&+-]*$ ]]; then
    echo "smoke-probe: refusing path $path" >&2; exit 2
  fi
  if ! [[ "$lower" =~ ^/([a-z0-9._\ -]+(/[a-z0-9._\ -]+)*)?$ ]]; then
    echo "smoke-probe: refusing path $path" >&2; exit 2
  fi
  case "$lower" in
    /api | /api/* | */. | */./* | */.. | */../*) echo "smoke-probe: refusing path $path" >&2; exit 2 ;;
  esac
done

body="$(mktemp)"
trap 'rm -f "$body"' EXIT

# Runs one check. Prints "ok|code|seconds" or "fail|code|seconds|reason".
run_check() {
  local path="$1" kind="$2" meta code secs
  meta="$(curl -sS -g --path-as-is -o "$body" -w '%{http_code} %{time_total}' --max-time 30 \
    -A 'mox-market-smoke-probe' "$BASE_URL$path" 2>/dev/null)" || meta="${meta:-000 0}"
  code="${meta%% *}"
  secs="${meta##* }"
  if [ "$code" != "200" ]; then
    echo "fail|$code|$secs|http_$code"
    return
  fi
  if [ "$kind" = "result" ]; then
    if grep -qi "$UNAVAILABLE_TEXT" "$body"; then
      echo "fail|$code|$secs|history_unavailable"
      return
    fi
    if ! grep -qE 'data-kind="(buy|fair|wait)"' "$body"; then
      echo "fail|$code|$secs|no_recommendation"
      return
    fi
  fi
  echo "ok|$code|$secs"
}

stamp() { date -u +%Y-%m-%dT%H:%M:%SZ; }

names=() paths=() kinds=() first=() second=() firstAt=() secondAt=()
failed=0
for spec in "${CHECKS[@]}"; do
  names+=("$(printf '%s' "$spec" | cut -d'|' -f1)")
  paths+=("$(printf '%s' "$spec" | cut -d'|' -f2)")
  kinds+=("$(printf '%s' "$spec" | cut -d'|' -f3)")
done

for i in "${!names[@]}"; do
  firstAt[$i]="$(stamp)"
  first[$i]="$(run_check "${paths[$i]}" "${kinds[$i]}")"
  second[$i]=""
  secondAt[$i]=""
  echo "attempt 1 ${names[$i]} ${paths[$i]}: ${first[$i]}"
  case "${first[$i]}" in fail*) failed=1 ;; esac
done

if [ "$failed" = 1 ]; then
  echo "retrying failed checks in ${RETRY_DELAY}s"
  sleep "$RETRY_DELAY"
  for i in "${!names[@]}"; do
    case "${first[$i]}" in
      fail*)
        secondAt[$i]="$(stamp)"
        second[$i]="$(run_check "${paths[$i]}" "${kinds[$i]}")"
        echo "attempt 2 ${names[$i]} ${paths[$i]}: ${second[$i]}"
        ;;
    esac
  done
fi

result="pass"
sigs=""
rows=""
for i in "${!names[@]}"; do
  class="pass"
  case "${first[$i]}" in
    fail*)
      case "${second[$i]}" in ok*) class="transient" ;; *) class="persistent" ;; esac
      reason="$(printf '%s' "${first[$i]}" | cut -d'|' -f4)"
      [ "$class" = "persistent" ] && reason="$(printf '%s' "${second[$i]}" | cut -d'|' -f4)"
      sig="$(jq -nc --arg check "${names[$i]}" --arg path "${paths[$i]}" --arg class "$class" \
        --arg reason "$reason" --arg first "${first[$i]}" --arg firstAt "${firstAt[$i]}" \
        --arg second "${second[$i]}" --arg secondAt "${secondAt[$i]}" \
        '{check:$check,path:$path,class:$class,reason:$reason,first:$first,firstAt:$firstAt,second:$second,secondAt:$secondAt}')"
      sigs="${sigs:+$sigs,}$sig"
      if [ "$class" = "persistent" ]; then result="persistent"
      elif [ "$result" = "pass" ]; then result="transient"; fi
      ;;
  esac
  rows="$rows| ${names[$i]} | \`${paths[$i]}\` | $class | ${first[$i]//|/ } | ${second[$i]//|/ } |"$'\n'
done

echo "result: $result"
if [ -n "${GITHUB_OUTPUT:-}" ]; then
  {
    echo "result=$result"
    echo "signatures=[${sigs}]"
  } >>"$GITHUB_OUTPUT"
fi
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "### Smoke probe: $result"
    echo
    echo "Base URL: $BASE_URL"
    echo
    echo "| Check | Path | Class | Attempt 1 | Attempt 2 |"
    echo "|---|---|---|---|---|"
    printf '%s' "$rows"
  } >>"$GITHUB_STEP_SUMMARY"
fi

[ "$result" = "persistent" ] && exit 1
exit 0
