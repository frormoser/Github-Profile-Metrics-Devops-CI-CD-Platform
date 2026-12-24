"""Gunicorn settings. WEB_CONCURRENCY sets the number of workers."""

import os

bind = f"0.0.0.0:{os.getenv('PORT', '5000')}"
threads = 4
# Needs a writable home, and the container runs with a read-only disk.
control_socket_disable = True
