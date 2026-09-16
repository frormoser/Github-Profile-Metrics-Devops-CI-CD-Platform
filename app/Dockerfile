FROM python:3.12-slim

LABEL org.opencontainers.image.title="github-profile-metrics" \
      org.opencontainers.image.source="https://github.com/frormoser/Github-Profile-Metrics-Devops-CI-CD-Platform" \
      org.opencontainers.image.authors="Federico Rormoser"

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PORT=5000

WORKDIR /app

# Dependencies first: this layer is reused while only the code changes.
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY src/ src/

# Never run as root inside the container.
RUN useradd --create-home --uid 10001 appuser
USER appuser

EXPOSE 5000

# slim has no curl; the healthcheck uses the Python standard library.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:5000/healthz').status == 200 else 1)"

# Gunicorn instead of Flask's development server.
CMD ["gunicorn", "--chdir", "src", "--bind", "0.0.0.0:5000", "--workers", "2", "app:app"]
