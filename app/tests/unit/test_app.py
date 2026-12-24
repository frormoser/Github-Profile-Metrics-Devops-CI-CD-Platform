"""What the HTTP layer answers. GitHub is replaced by a function."""

import json

import pytest

import app as web


@pytest.fixture
def client():
    web.cache.clear()
    return web.app.test_client()


def test_healthz_reports_the_version(client, monkeypatch):
    monkeypatch.setattr(web, "VERSION", "abc123")
    answer = client.get("/healthz")
    assert answer.status_code == 200
    assert answer.json["version"] == "abc123"


def test_the_dashboard_is_served_with_a_content_security_policy(client):
    answer = client.get("/")
    assert b"GitHub Profile Metrics" in answer.data
    assert "default-src 'none'" in answer.headers["Content-Security-Policy"]


def test_github_is_asked_only_once_for_the_same_profile(client, monkeypatch):
    calls = []
    monkeypatch.setattr(web.github, "profile", lambda name: calls.append(name) or {"username": name})
    assert client.get("/api/profile/octocat").json == {"profile": {"username": "octocat"}}
    assert client.get("/api/profile/OctoCat").status_code == 200
    assert calls == ["octocat"]


@pytest.mark.parametrize("name", ["-octocat", "octo--cat", "octo_cat", "a" * 40, "octo%20cat"])
def test_an_invalid_username_never_reaches_github(client, monkeypatch, name):
    monkeypatch.setattr(web.github, "profile", lambda _: pytest.fail("GitHub was called"))
    assert client.get(f"/api/profile/{name}").status_code == 400


def test_a_github_error_is_not_cached(client, monkeypatch):
    def limited(_):
        raise web.github.GitHubError(503, "GitHub's request limit was reached")

    monkeypatch.setattr(web.github, "profile", limited)
    answer = client.get("/api/profile/octocat")
    assert (answer.status_code, answer.json) == (503, {"error": "GitHub's request limit was reached"})

    monkeypatch.setattr(web.github, "profile", lambda name: {"username": name})
    assert client.get("/api/profile/octocat").status_code == 200


def test_each_request_is_one_json_line_and_the_health_check_is_silent(client, caplog):
    with caplog.at_level("INFO", logger="metrics"):
        client.get("/healthz")
        client.get("/")
    assert [json.loads(line)["path"] for line in caplog.messages] == ["/"]
