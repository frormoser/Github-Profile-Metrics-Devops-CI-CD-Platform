import json
import os
import sys
import pytest

# Ensure app/src is on sys.path so tests can import the application module
TEST_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SRC_PATH = os.path.join(TEST_ROOT, 'src')
if SRC_PATH not in sys.path:
    sys.path.insert(0, SRC_PATH)

import importlib
application = importlib.import_module('app')


@pytest.fixture
def client():
    application.app.config.update({"TESTING": True})
    with application.app.test_client() as c:
        yield c


def test_healthz(client):
    r = client.get('/healthz')
    assert r.status_code == 200
    data = r.get_json()
    assert data.get('status') == 'ok'


def test_root_serves_index(client):
    r = client.get('/')
    assert r.status_code == 200
    assert b'GitHub Profile Metrics' in r.data


class FakeResponse:
    """Minimal stand-in for requests.Response used by the API tests."""

    def __init__(self, payload, status=200):
        self._payload = payload
        self.status_code = status

    def json(self):
        return self._payload

    def raise_for_status(self):
        if self.status_code >= 400:
            import requests
            raise requests.HTTPError(response=self)


def test_profile_aggregates_metrics(client, monkeypatch):
    user = {"login": "octocat", "name": "The Octocat", "followers": 10, "public_repos": 2}
    repos = [
        {"name": "a", "stargazers_count": 5, "forks_count": 1, "language": "Python",
         "pushed_at": "2020-01-01T00:00:00Z"},
        {"name": "b", "stargazers_count": 3, "forks_count": 0, "language": "HCL",
         "pushed_at": "2020-02-01T00:00:00Z"},
    ]

    def fake_get(path, params=None):
        return FakeResponse(repos if path.endswith("/repos") else user)

    application.cache.store.clear()
    monkeypatch.setattr(application, "_github_get", fake_get)

    r = client.get('/api/profile/octocat')
    assert r.status_code == 200
    profile = r.get_json()["profile"]
    assert profile["total_stars"] == 8
    assert profile["total_forks"] == 1
    assert profile["languages"] == {"Python": 1, "HCL": 1}
    assert profile["top_repos"][0]["name"] == "a"


def test_unknown_user_returns_github_status(client, monkeypatch):
    def fake_get(path, params=None):
        resp = FakeResponse({}, status=404)
        resp.raise_for_status()

    application.cache.store.clear()
    monkeypatch.setattr(application, "_github_get", fake_get)

    r = client.get('/api/profile/does-not-exist')
    assert r.status_code == 404
    assert r.get_json()["ok"] is False
