# GitHub Profile Metrics — CI/CD lab

[![CI](https://github.com/frormoser/Github-Profile-Metrics-Devops-CI-CD-Platform/actions/workflows/ci.yml/badge.svg)](https://github.com/frormoser/Github-Profile-Metrics-Devops-CI-CD-Platform/actions/workflows/ci.yml)

> **Personal lab.** A small app used to practice the delivery cycle: tests,
> container image, registry. Not a production service.

Enter any public GitHub username and the dashboard shows followers, stars,
forks, top repositories and language distribution.

**Live demo:** https://github-profile-metrics-devops.netlify.app

<img width="929" alt="Dashboard screenshot" src="https://github.com/user-attachments/assets/dad680b4-8c43-4b49-93ef-19414ca7b196" />

## How it works

```mermaid
flowchart LR
    push[git push] --> test[GitHub Actions<br/>pytest]
    test --> build[Docker build<br/>Buildx + cache]
    build -->|main only| ghcr[(GHCR<br/>tag = commit SHA)]
    browser[Browser] --> app[Flask + Gunicorn<br/>/api/profile/&lt;user&gt;]
    app --> gh[GitHub REST API]
```

- **Backend** (`app/src/app.py`): Flask exposes `/api/profile/<username>` and
  `/healthz`. It aggregates GitHub data with a small in-memory cache and uses
  `GITHUB_TOKEN` when present, to get a higher rate limit.
- **Frontend** (`app/src/static/`): a static page with Chart.js. When the API is
  not reachable, it calls the GitHub API directly from the browser. That is how
  the Netlify demo works: Netlify only serves the static files.

## Layout

```
app/
  src/app.py               Flask API and static file server
  src/static/              Dashboard (HTML, CSS, JS)
  tests/                   pytest, GitHub API mocked
  Dockerfile               Non-root, Gunicorn, healthcheck
  requirements.txt
.github/workflows/ci.yml   Test → build → push to GHCR on main
jenkins/Jenkinsfile        The same pipeline written for Jenkins
```

## Run it

```bash
# Local, with Python 3.12
pip install -r app/requirements.txt pytest
pytest -q app/tests
python app/src/app.py               # http://localhost:5000

# Container
docker build -t github-profile-metrics app
docker run --rm -p 5000:5000 -e GITHUB_TOKEN=<optional> github-profile-metrics

# Published image
docker run --rm -p 5000:5000 ghcr.io/frormoser/github-profile-metrics:latest
```

## Decisions

| Decision | Why |
|---|---|
| Image tag = commit SHA | Any running image traces back to the exact commit. `latest` is only a convenience. |
| Pull requests build but do not push | The registry only receives what reached `main`. |
| Gunicorn, non-root user, healthcheck | Flask's dev server is not meant to serve traffic; a container should never run as root. |
| GitHub API mocked in tests | Tests are fast and do not depend on rate limits or network. |
| Jenkinsfile mirrors the workflow | Same stages in both tools, to compare them side by side. |

## Next steps

- Deploy the image to a local Kubernetes cluster (kind) with plain manifests.
- Add a vulnerability scan of the image in CI.

## History

An earlier version included Terraform for EKS and DocumentDB, a Helm chart and
ArgoCD manifests that were never deployed. They were removed so the repository
only contains what runs and is tested.
