#!/bin/bash
set -e
set -o xtrace

docker compose -f docker/test.docker-compose.yml pull redis db
docker build --no-cache -f docker/test.Dockerfile -t raveberry-test .
docker compose -f docker/test.docker-compose.yml up --abort-on-container-exit --exit-code-from test test

rm -rf ./backend/static/admin
docker cp raveberry-test:/backend/static/. ./backend/static/

docker/build.sh
