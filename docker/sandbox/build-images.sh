#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
docker build -t tw-sandbox-c-cpp:13.3 -f "$DIR/c-cpp.Dockerfile" "$DIR"
docker build -t tw-sandbox-python:3.12 -f "$DIR/python.Dockerfile" "$DIR"
docker build -t tw-sandbox-java:21 -f "$DIR/java.Dockerfile" "$DIR"
docker build -t tw-sandbox-node:20 -f "$DIR/node.Dockerfile" "$DIR"
echo "All sandbox runtime images built successfully."
