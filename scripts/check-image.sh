#!/usr/bin/env bash
# Runs an image as one environment would, and tests it from the outside.
#
#   scripts/check-image.sh <image> <dev|qa|staging|production> <expected version>
#
# A stand-in answers for GitHub, so the result does not depend on the network or
# on GitHub's request limits.
set -euo pipefail

image=$1
environment=$2
version=$3
name="metrics-$environment-$$"
root=$(cd "$(dirname "$0")/.." && pwd)

cleanup() {
  local result=$?
  [ "$result" -eq 0 ] || docker logs "$name-app" || true
  docker rm --force "$name-app" "$name-github" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker network create "$name" >/dev/null
docker run --detach --name "$name-github" --network "$name" --network-alias github \
  --volume "$root/app/tests/container:/stub:ro" "$image" python /stub/github_stub.py 9000 >/dev/null

# The container cannot write to its own disk, gain privileges or use more memory
# than this. If the app needs any of it, the test fails here and not in production.
docker run --detach --name "$name-app" --network "$name" --publish 127.0.0.1:5000:5000 \
  --env-file "$root/deploy/$environment.env" --env GITHUB_API_URL=http://github:9000 \
  --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges --memory 256m \
  "$image" >/dev/null

for _ in $(seq 40); do
  health=$(docker inspect --format '{{.State.Health.Status}}' "$name-app")
  [ "$health" != starting ] && break
  sleep 0.5
done
echo "$environment: container is $health"
[ "$health" = healthy ]

EXPECTED_VERSION=$version EXPECTED_ENVIRONMENT=$environment \
  python -m pytest -q "$root/app/tests/container"
