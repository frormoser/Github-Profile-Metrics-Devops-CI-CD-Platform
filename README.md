# GitHub Profile Metrics

[![Pipeline](https://github.com/frormoser/Github-Profile-Metrics-Devops-CI-CD-Platform/actions/workflows/ci.yml/badge.svg)](https://github.com/frormoser/Github-Profile-Metrics-Devops-CI-CD-Platform/actions/workflows/ci.yml)

![Delivery line: commit, build, dev, QA, staging and production](docs/pipeline.svg)

A small Flask app that shows the public numbers of any GitHub profile, and the
pipeline that takes it to production: **one image, built once, tested in dev, QA
and staging, and approved by a person before production.**

It is a personal lab. The app is small on purpose; the pipeline is the subject.

[Live demo](https://github-profile-metrics-devops.netlify.app) ·
[Pipeline runs](https://github.com/frormoser/Github-Profile-Metrics-Devops-CI-CD-Platform/actions/workflows/ci.yml) ·
[Published images](https://github.com/frormoser/Github-Profile-Metrics-Devops-CI-CD-Platform/pkgs/container/github-profile-metrics)

## The pipeline

| Step | What happens | What stops it |
|---|---|---|
| Test | Lint and unit tests | Any failure |
| Build | One image, tagged with its commit, scanned and signed | A critical vulnerability that already has a fix |
| Dev, QA, staging | The same image runs with each environment's configuration and is tested from the outside | The image was not built by this repository, or any test fails |
| Production | Waits for approval, repeats the checks and moves the `production` tag | Nobody approves |

A pull request goes through the first two steps and publishes nothing.

There is no server behind the environments. Each one is a file in
[`deploy/`](deploy) and a tag in the registry, which is enough to show the
promotion without paying for infrastructure.

**To roll back**, run the production job again from an older run, which GitHub
allows for 30 days: the tag goes back to that image.

## Run it

```bash
docker run --rm -p 5000:5000 ghcr.io/frormoser/github-profile-metrics:production
```

Then open <http://localhost:5000>. The page says which commit it is running.
Set `GITHUB_TOKEN` to raise GitHub's limit of 60 requests per hour.

Check that the image comes from this repository:

```bash
gh attestation verify oci://ghcr.io/frormoser/github-profile-metrics:production \
  --repo frormoser/Github-Profile-Metrics-Devops-CI-CD-Platform
```

To work on it, with Python 3.13 and Docker:

```bash
pip install -r app/requirements-dev.txt
pytest
docker build --build-arg VERSION=local -t metrics app
scripts/check-image.sh metrics dev local
```

## Decisions

| Decision | Why |
|---|---|
| Promote by digest, never rebuild | What was tested is exactly what reaches production. |
| Configuration outside the image | The same image runs everywhere. Only `deploy/*.env` changes. |
| The container runs with a read-only disk, no capabilities, no root and 256 MB | If the app needs more than that, it fails in dev and not in production. |
| Tests use a stand-in for GitHub | They do not depend on the network or on request limits. |
| Dependencies locked with hashes, actions pinned by commit | A tag or a version can be replaced by something else. A hash cannot. |
| Provenance is verified before every promotion | Only images built by this repository can move forward. |

## Layout

```
app/src/                        Flask API, GitHub client and the page
app/tests/unit/                 Run on every push
app/tests/container/            Run against the image, in every environment
app/Dockerfile                  Two stages, no root, no pip in the result
deploy/                         Configuration of each environment
scripts/check-image.sh          Starts an image and tests it from the outside
.github/workflows/ci.yml        Test, build, and the order of the environments
.github/workflows/promote.yml   What each environment does
jenkins/Jenkinsfile             The first steps in Jenkins, to compare
```

The live demo is only the page, served by Netlify as static files: it asks GitHub
from the browser instead of using the API.

## Licenses

Code under [MIT](LICENSE). The page uses a subset of
[Mona Sans](https://github.com/github/mona-sans), under the
[SIL Open Font License](app/src/static/fonts/OFL.txt).
