FROM node:20.18.1-bookworm-slim

ENV NO_COLOR=1 NODE_DISABLE_COLORS=1

RUN groupadd -g 10001 sandbox && useradd -u 10001 -g 10001 -m -s /bin/sh sandbox \
    && mkdir -p /workspace && chown 10001:10001 /workspace

USER 10001:10001
WORKDIR /workspace
