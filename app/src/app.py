"""HTTP layer: the dashboard, the profile endpoint and the health check."""

import json
import logging
import os
import re
import sys
import threading
import time

from cachetools import TTLCache
from flask import Flask, g, jsonify, request

import github

VERSION = os.getenv("APP_VERSION", "dev")
ENVIRONMENT = os.getenv("APP_ENV", "local")
CACHE_SECONDS = int(os.getenv("CACHE_SECONDS", "60"))
USERNAME = re.compile(r"[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}", re.IGNORECASE)

HEADERS = {
    "Content-Security-Policy": (
        "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; "
        "img-src 'self' https://avatars.githubusercontent.com; connect-src 'self' https://api.github.com; "
        "base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
    ),
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Content-Type-Options": "nosniff",
}

log = logging.getLogger("metrics")
log.setLevel(os.getenv("LOG_LEVEL", "INFO"))
log.addHandler(logging.StreamHandler(sys.stdout))

cache = TTLCache(maxsize=256, ttl=CACHE_SECONDS)
lock = threading.Lock()
app = Flask(__name__, static_folder="static", static_url_path="")


@app.get("/")
def index():
    return app.send_static_file("index.html")


@app.get("/healthz")
def healthz():
    return jsonify(status="ok", version=VERSION, environment=ENVIRONMENT)


@app.get("/api/profile/<username>")
def profile(username: str):
    if not USERNAME.fullmatch(username):
        return jsonify(error="That is not a valid GitHub username"), 400

    key = username.lower()
    with lock:
        found = cache.get(key)
    if found is None:
        found = github.profile(username)
        with lock:
            cache[key] = found
    return jsonify(profile=found)


@app.errorhandler(github.GitHubError)
def github_error(error: github.GitHubError):
    return jsonify(error=error.message), error.status


@app.before_request
def start_clock():
    g.started = time.perf_counter()


@app.after_request
def finish(response):
    for name, value in HEADERS.items():
        response.headers[name] = value
    # One JSON line per request, so any log collector can read it. The health
    # check runs every few seconds and would bury the rest.
    if request.path != "/healthz":
        ms = round((time.perf_counter() - g.started) * 1000)
        log.info(json.dumps({"method": request.method, "path": request.path, "status": response.status_code, "ms": ms}))
    return response


if __name__ == "__main__":
    app.run(port=int(os.getenv("PORT", "5000")))
