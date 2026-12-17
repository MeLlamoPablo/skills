#!/usr/bin/env bash
# Collects the facts a summarize-pr page needs about a PR into one folder.
# Usage: gather.sh <out-dir> [<PR number, URL or branch>]
# Without a PR argument, it uses the PR of the current branch.
set -euo pipefail

out=${1:?Usage: gather.sh <out-dir> [<PR number, URL or branch>]}
pr=${2:-}
mkdir -p "$out"

# REST calls, not `gh pr` (which uses GraphQL): some agent sandboxes, such as Claude Code on the web, refuse GraphQL,
# and watch.sh then fails in them. Only the review threads try GraphQL first (see below).
if [[ $pr =~ github\.com/([^/]+/[^/]+)/pull/([0-9]+) ]]; then
	repo=${BASH_REMATCH[1]}
	number=${BASH_REMATCH[2]}
else
	repo=$(git remote get-url origin | sed -E 's#\.git$##; s#.*github\.com[:/]##')
	if [[ $pr =~ ^[0-9]+$ ]]; then
		number=$pr
	else
		branch=${pr:-$(git branch --show-current)}
		number=$(gh api "repos/$repo/pulls?head=${repo%/*}:$branch&state=all" --jq '.[0].number // empty')
		[ -n "$number" ] || { echo "No PR for the branch $branch in $repo" >&2; exit 1; }
	fi
fi

gh api "repos/$repo/pulls/$number" --jq '{
	number, title, body: (.body // ""), url: .html_url,
	state: (if .merged then "MERGED" elif .state == "closed" then "CLOSED" else "OPEN" end),
	author: {login: .user.login},
	baseRefName: .base.ref, headRefName: .head.ref, headRefOid: .head.sha,
	additions, deletions, changedFiles: .changed_files
}' > "$out/pr.json"

# Prints all items of a list endpoint as one JSON array. It pages by hand, because in some sandboxes `gh api --paginate`
# stops after the first page without an error.
rest_list() {
	for page in $(seq 1 30); do
		part=$(gh api "$1?per_page=100&page=$page")
		[ "$(jq length <<< "$part")" -gt 0 ] || break
		printf '%s\n' "$part"
	done | jq -s 'add // []'
}

rest_list "repos/$repo/pulls/$number/files" | jq -r '.[] | "\(.additions)\t\(.deletions)\t\(.filename)"' > "$out/files.tsv"
gh api "repos/$repo/pulls/$number" -H 'Accept: application/vnd.github.diff' > "$out/full.diff"

# The skill puts a link to the page at the top of the description. It is not the author's text, so the page leaves it out,
# and watch.sh does not see it as a change.
summary_link='^> \[!TIP\]\r?\n> Review \[the summary of this PR\]\([^)]*\)(\r?\n)*'
jq -r --arg link "$summary_link" '.body | sub($link; "") | sub("\\s+$"; "")' "$out/pr.json" > "$out/description.md"

# Review threads on the diff. GitHub Apps (AI reviewers) are "Bot" authors; their logins get the "[bot]" suffix that GitHub shows.
graphql_threads() {
	gh api graphql -F owner="${repo%/*}" -F name="${repo#*/}" -F number="$number" -f query='
	query($owner: String!, $name: String!, $number: Int!) {
		repository(owner: $owner, name: $name) {
			pullRequest(number: $number) {
				reviewThreads(first: 100) {
					totalCount
					nodes {
						path line startLine diffSide isResolved isOutdated
						comments(first: 100) { nodes { author { __typename login avatarUrl(size: 40) } body url } }
					}
				}
			}
		}
	}' --jq '.data.repository.pullRequest.reviewThreads
		| if .totalCount > (.nodes | length) then error("more than 100 review threads; add pagination to gather.sh") end
		| .nodes | map({
			path, line, startLine,
			side: (if .diffSide == "LEFT" then "old" else "new" end),
			isResolved, isOutdated,
			startedByHuman: (.comments.nodes[0].author.__typename != "Bot"),
			comments: (.comments.nodes | map({
				author: (if .author == null then "ghost" elif .author.__typename == "Bot" then "\(.author.login)[bot]" else .author.login end),
				avatarUrl: .author.avatarUrl,
				body, url
			}))
		})'
}

# GitHub's public REST API has no review threads. Claude Code on the web, which refuses GraphQL, serves them at this
# route instead, as the ids of their review comments. The REST login of a GitHub App already has the "[bot]" suffix.
rest_threads() {
	gh api "repos/$repo/pulls/$number/ccr/review_threads" > "$out/threads.tmp"
	rest_list "repos/$repo/pulls/$number/comments" | jq --slurpfile threads "$out/threads.tmp" '
		(map({key: (.id | tostring), value: .}) | from_entries) as $comments
		| $threads[0] | map(
			[.comment_ids[] | tostring | $comments[.] | select(.)] as $thread
			| {
				path, line,
				startLine: $thread[0].start_line,
				side: (if $thread[0].side == "LEFT" then "old" else "new" end),
				isResolved: .resolved, isOutdated: .outdated,
				startedByHuman: ($thread[0].user.type != "Bot"),
				comments: ($thread | map({
					author: (.user.login // "ghost"),
					avatarUrl: (.user.avatar_url | if . then "\(.)&s=40" else null end),
					body, url: .html_url
				}))
			}
		)'
	rm -f "$out/threads.tmp"
}

if ! graphql_threads > "$out/threads.json" 2> "$out/graphql.log"; then
	rest_threads > "$out/threads.json"
fi
rm -f "$out/graphql.log"

# The artifact host blocks external images, so avatars.mjs embeds these in the page as data URIs.
avatars='{}'
while IFS=$'\t' read -r author url; do
	type=$(curl -fsSL -o "$out/avatar.tmp" -w '%{content_type}' "$url")
	avatars=$(jq --arg author "$author" --arg data "data:${type%%;*};base64,$(base64 < "$out/avatar.tmp" | tr -d '\n')" '.[$author] = $data' <<< "$avatars")
done < <(jq -r '[.[].comments[] | select(.avatarUrl != null) | [.author, .avatarUrl]] | unique[] | @tsv' "$out/threads.json")
rm -f "$out/avatar.tmp"
printf '%s\n' "$avatars" > "$out/avatars.json"

# FramerStudio's deploy workflow keeps the preview links of a PR in one comment that it updates on each push:
# https://github.com/framer/FramerStudio/blob/master/tools/ci/deploy-comment.sh
# The page links only the production preview. In other repos, the file stays empty.
gh api --paginate --slurp "repos/$repo/issues/$number/comments?per_page=100" | jq -r '
	[.[][] | select(.user.login == "github-actions[bot]" and (.body | startswith("<!-- PR_PREVIEW_TAG -->")))]
	| first.body // "" | capture("\\[production preview\\]\\((?<url>[^)]+)\\)").url' > "$out/preview-url.txt"

head_sha=$(jq -r .headRefOid "$out/pr.json")
jq -r '"PR #\(.number): \(.title)\n\(.url)\n\(.headRefName) → \(.baseRefName), head \(.headRefOid)\n+\(.additions) −\(.deletions) in \(.changedFiles) files"' "$out/pr.json"
author=$(jq -r .author.login "$out/pr.json")
if [ "$author" = "$(gh api user --jq .login)" ]; then
	has_link=$(jq -r --arg link "$summary_link" 'if .body | test($link) then "yes" else "no" end' "$out/pr.json")
	echo "Author: $author (you). Summary link in the description: $has_link"
else
	echo "Author: $author"
fi
echo "Production preview (the sidebar links it): $(grep . "$out/preview-url.txt" || echo none)"
jq -r '"Review threads: \(length). Open, started by humans, on the current diff (the page must show these): \(map(select(.startedByHuman and (.isOutdated | not) and (.isResolved | not))) | length)"' "$out/threads.json"
jq -r '.[] | select(.startedByHuman and (.isOutdated | not) and (.isResolved | not)) | "  \(.path):\(.line) by \(.comments[0].author) \(.comments[0].url)"' "$out/threads.json"

node "$(dirname "$0")/removed-tests.mjs" "$out/full.diff" > "$out/removed-tests.txt"
echo "Tests that the PR removes (the page must show these, or the tests that replace them): $(wc -l < "$out/removed-tests.txt" | tr -d ' ')"
sed 's/^/  /' "$out/removed-tests.txt"

# A merged PR that this PR was stacked on is in the base branch now, so the page mentions it only as history.
echo "PRs that the description links to:"
{
	grep -oE 'github\.com/[^/[:space:]]+/[^/[:space:]]+/pull/[0-9]+' "$out/description.md" | sed -E 's|github\.com/([^/]+/[^/]+)/pull/|\1 |' || true
	# "&" skips HTML entities such as "&#39;".
	grep -oE '(^|[^[:alnum:]/&])#[0-9]+' "$out/description.md" | sed -E "s|.*#|$repo |" || true
} | sort -u | while read -r linked_repo linked_number; do
	if ! line=$(gh api "repos/$linked_repo/pulls/$linked_number" --jq '
		"  \(if .merged then "MERGED" elif .state == "closed" then "CLOSED" else "OPEN" end) \(.html_url) \(.title)"' 2>&1); then
		# An issue number gets "Not Found". Any other error (network, rate limit) fails the run, so that watch.sh checks
		# again instead of seeing a changed list.
		grep -q 'HTTP 404' <<<"$line" || { echo "$line" >&2; exit 1; }
		line="  not a PR: $linked_repo#$linked_number"
	fi
	echo "$line"
done | tee "$out/linked-prs.txt"

# Chart and test links point to line numbers in the head commit, so read the code there.
if [ "$(git rev-parse HEAD)" != "$head_sha" ]; then
	echo "warning: the local HEAD is not the PR head $head_sha. Read line numbers with: git show $head_sha:<path>"
fi
