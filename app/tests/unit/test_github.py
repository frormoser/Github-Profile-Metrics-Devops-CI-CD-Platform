"""How a GitHub answer becomes the numbers on the page."""

from datetime import UTC, datetime

import pytest
import requests

import github

NOW = datetime(2026, 12, 1, tzinfo=UTC)
USER = {
    "login": "octocat",
    "name": "The Octocat",
    "bio": None,
    "location": "San Francisco",
    "company": None,
    "created_at": "2011-01-25T18:44:36Z",
    "avatar_url": "https://avatars.githubusercontent.com/u/583231",
    "html_url": "https://github.com/octocat",
    "followers": 10,
    "public_repos": 3,
}


def repo(name, stars=0, forks=0, language="Python", pushed_at="2026-11-20T00:00:00Z"):
    return {
        "name": name,
        "description": None,
        "language": language,
        "stargazers_count": stars,
        "forks_count": forks,
        "pushed_at": pushed_at,
        "html_url": f"https://github.com/octocat/{name}",
    }


class Answer:
    def __init__(self, status):
        self.status_code = status
        self.ok = status < 400


def test_adds_up_stars_and_forks():
    result = github.summarize(USER, [repo("a", stars=5, forks=1), repo("b", stars=3)], NOW)
    assert (result["stars"], result["forks"]) == (8, 1)


def test_orders_repositories_by_stars_then_by_last_push():
    repos = [
        repo("old", stars=1, pushed_at="2020-01-01T00:00:00Z"),
        repo("popular", stars=9),
        repo("new", stars=1),
    ]
    result = github.summarize(USER, repos, NOW)
    assert [r["name"] for r in result["top_repos"]] == ["popular", "new", "old"]


def test_counts_languages_and_ignores_repositories_without_one():
    repos = [repo("a"), repo("b"), repo("c", language="HCL"), repo("d", language=None)]
    assert github.summarize(USER, repos, NOW)["languages"] == {"Python": 2, "HCL": 1}


@pytest.mark.parametrize(
    ("pushed_at", "active"),
    [("2026-09-02T00:00:00Z", 1), ("2026-09-01T00:00:00Z", 0), (None, 0)],
)
def test_a_repository_is_active_for_90_days(pushed_at, active):
    result = github.summarize(USER, [repo("a", pushed_at=pushed_at)], NOW)
    assert result["active_repos"] == active


def test_a_profile_without_repositories_is_valid():
    result = github.summarize(USER, [], NOW)
    assert (result["stars"], result["languages"], result["top_repos"]) == (0, {}, [])


@pytest.mark.parametrize(("theirs", "ours"), [(404, 404), (403, 503), (429, 503), (500, 502)])
def test_github_errors_become_a_clear_status(monkeypatch, theirs, ours):
    monkeypatch.setattr(github.session, "get", lambda *args, **kwargs: Answer(theirs))
    with pytest.raises(github.GitHubError) as error:
        github.get("/users/octocat")
    assert error.value.status == ours


def test_a_network_failure_is_a_bad_gateway(monkeypatch):
    def fail(*args, **kwargs):
        raise requests.ConnectTimeout("internal detail")

    monkeypatch.setattr(github.session, "get", fail)
    with pytest.raises(github.GitHubError) as error:
        github.get("/users/octocat")
    assert error.value.status == 502
    assert "internal detail" not in error.value.message
