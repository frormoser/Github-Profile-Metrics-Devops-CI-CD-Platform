# syntax=docker/dockerfile:1

FROM python:3.13-slim AS dependencies
WORKDIR /build
# Copied before the code: this layer is reused until the dependencies change.
COPY requirements.txt .
RUN python -m venv --without-pip /venv \
 && pip --python /venv/bin/python install --no-cache-dir --require-hashes -r requirements.txt

FROM python:3.13-slim
# The base image can be a few weeks behind Debian's security fixes.
RUN apt-get update && apt-get upgrade --yes && rm -rf /var/lib/apt/lists/*
# Nothing gets installed from here on, so pip would only be attack surface.
RUN pip uninstall --yes pip && useradd --uid 10001 --no-create-home app

COPY --from=dependencies /venv /venv
COPY src/ /app/

ENV PATH=/venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PORT=5000

# The commit this image was built from. /healthz and the page show it.
ARG VERSION=dev
ENV APP_VERSION=$VERSION
LABEL org.opencontainers.image.title="github-profile-metrics" \
      org.opencontainers.image.source="https://github.com/frormoser/Github-Profile-Metrics-Devops-CI-CD-Platform" \
      org.opencontainers.image.authors="Federico Joel Rormoser" \
      org.opencontainers.image.revision=$VERSION

WORKDIR /app
USER 10001
EXPOSE 5000

# The slim image has no curl, so Python asks.
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --start-interval=1s --retries=3 \
  CMD ["python", "-c", "import os, urllib.request as r; r.urlopen('http://127.0.0.1:' + os.environ['PORT'] + '/healthz', timeout=2)"]

CMD ["gunicorn", "app:app"]
