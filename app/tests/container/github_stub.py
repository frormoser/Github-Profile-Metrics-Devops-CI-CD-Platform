"""A stand-in for the GitHub API with one user, so the container tests need no network."""

import json
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

USER = {
    "login": "octocat",
    "name": "The Octocat",
    "bio": "Tests containers",
    "location": None,
    "company": None,
    "created_at": "2011-01-25T18:44:36Z",
    "avatar_url": "https://avatars.githubusercontent.com/u/583231",
    "html_url": "https://github.com/octocat",
    "followers": 42,
    "public_repos": 1,
}
REPO = {
    "name": "hello-world",
    "description": "My first repository",
    "language": "HCL",
    "stargazers_count": 7,
    "forks_count": 2,
    "pushed_at": "2026-01-01T00:00:00Z",
    "html_url": "https://github.com/octocat/hello-world",
}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?")[0]
        answers = {"/users/octocat": USER, "/users/octocat/repos": [REPO]}
        body = json.dumps(answers.get(path, {"message": "Not Found"})).encode()
        self.send_response(200 if path in answers else 404)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    HTTPServer(("0.0.0.0", int(sys.argv[1])), Handler).serve_forever()  # noqa: S104
