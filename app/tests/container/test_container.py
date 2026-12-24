"""Tests a running container from the outside. scripts/check-image.sh starts it."""

import os

import requests

URL = os.getenv("BASE_URL", "http://127.0.0.1:5000")


def get(path):
    return requests.get(f"{URL}{path}", timeout=5)


def test_it_runs_the_expected_commit_and_configuration():
    health = get("/healthz").json()
    assert health["version"] == os.environ["EXPECTED_VERSION"]
    assert health["environment"] == os.environ["EXPECTED_ENVIRONMENT"]


def test_it_serves_the_dashboard_and_its_files():
    assert "GitHub Profile Metrics" in get("/").text
    for path in ("/app.js", "/styles.css", "/fonts/rail-sans.woff2"):
        assert get(path).status_code == 200, path


def test_it_answers_with_a_profile():
    profile = get("/api/profile/octocat").json()["profile"]
    assert (profile["followers"], profile["stars"], profile["languages"]) == (42, 7, {"HCL": 1})


def test_it_passes_on_that_a_user_does_not_exist():
    assert get("/api/profile/nobody").status_code == 404
