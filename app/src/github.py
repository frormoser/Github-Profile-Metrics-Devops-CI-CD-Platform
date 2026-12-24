"""Reads a public profile from the GitHub API and reduces it to a few numbers."""

import os
from collections import Counter
from datetime import UTC, datetime, timedelta

import requests

API_URL = os.getenv("GITHUB_API_URL", "https://api.github.com").rstrip("/")
TIMEOUT = 10
ACTIVE_WINDOW = timedelta(days=90)
TOP_REPOS = 5

session = requests.Session()
session.headers.update({"Accept": "application/vnd.github+json", "User-Agent": "github-profile-metrics"})
if token := os.getenv("GITHUB_TOKEN"):
    session.headers["Authorization"] = f"Bearer {token}"


class GitHubError(Exception):
    """GitHub could not answer. Carries the status this API should return."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def get(path: str, **params):
    try:
        response = session.get(f"{API_URL}{path}", params=params, timeout=TIMEOUT)
    except requests.RequestException as error:
        raise GitHubError(502, "GitHub did not answer") from error

    if response.status_code == 404:
        raise GitHubError(404, "No GitHub user with that name")
    if response.status_code in (403, 429):
        raise GitHubError(503, "GitHub's request limit was reached")
    if not response.ok:
        raise GitHubError(502, f"GitHub answered {response.status_code}")
    return response.json()


def profile(username: str) -> dict:
    user = get(f"/users/{username}")
    # One page of 100, most recent first: enough for almost any personal account.
    repos = get(f"/users/{username}/repos", per_page=100, sort="pushed")
    return summarize(user, repos, now=datetime.now(UTC))


def summarize(user: dict, repos: list[dict], now: datetime) -> dict:
    by_stars = sorted(repos, key=lambda r: (r["stargazers_count"], r["pushed_at"] or ""), reverse=True)
    languages = Counter(r["language"] for r in repos if r["language"])

    return {
        "username": user["login"],
        "name": user["name"],
        "bio": user["bio"],
        "location": user["location"],
        "company": user["company"],
        "since": user["created_at"][:4],
        "avatar_url": user["avatar_url"],
        "url": user["html_url"],
        "followers": user["followers"],
        "public_repos": user["public_repos"],
        "stars": sum(r["stargazers_count"] for r in repos),
        "forks": sum(r["forks_count"] for r in repos),
        "active_repos": sum(1 for r in repos if pushed_within(r, now, ACTIVE_WINDOW)),
        "languages": dict(languages.most_common()),
        "top_repos": [
            {
                "name": r["name"],
                "description": r["description"],
                "language": r["language"],
                "stars": r["stargazers_count"],
                "pushed_at": r["pushed_at"],
                "url": r["html_url"],
            }
            for r in by_stars[:TOP_REPOS]
        ],
    }


def pushed_within(repo: dict, now: datetime, window: timedelta) -> bool:
    # It can be null in a repository without commits.
    return bool(repo["pushed_at"]) and now - datetime.fromisoformat(repo["pushed_at"]) <= window
