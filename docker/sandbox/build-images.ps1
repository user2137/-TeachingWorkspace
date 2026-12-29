$ErrorActionPreference = "Stop"
$Dir = Split-Path -Parent $MyInvocation.MyCommand.Path
docker build -t tw-sandbox-c-cpp:13.3 -f "$Dir\c-cpp.Dockerfile" "$Dir"
docker build -t tw-sandbox-python:3.12 -f "$Dir\python.Dockerfile" "$Dir"
docker build -t tw-sandbox-java:21 -f "$Dir\java.Dockerfile" "$Dir"
docker build -t tw-sandbox-node:20 -f "$Dir\node.Dockerfile" "$Dir"
Write-Host "All sandbox runtime images built successfully." -ForegroundColor Green
