# Docker Secure Code Execution Sandbox Setup

Code Studio supports two execution providers:
- **`DockerExecutionProvider`** (`backend/src/services/dockerExecutionProvider.ts`) — **Required in production** (`NODE_ENV=production` or `EXECUTION_PROVIDER=docker`).
- **`LocalExecutionProvider`** (`backend/src/services/interactiveRunner.ts`) — Development/testing fallback when `EXECUTION_PROVIDER=auto` and Docker is not installed.

## 1. Windows Development (Docker Desktop + WSL2)
1. Install WSL2:
   ```powershell
   wsl --install
   ```
2. Install [Docker Desktop for Windows](https://www.docker.com/products/docker-desktop/) and enable **Use the WSL 2 based engine**.
3. Verify Docker daemon connectivity:
   ```powershell
   docker info --format '{{.ServerVersion}}'
   ```
4. Build the version-pinned sandbox runtime images:
   ```powershell
   .\docker\sandbox\build-images.ps1
   ```

## 2. Linux Production (Docker Engine)
1. Install Docker Engine on Ubuntu/Debian and ensure the backend service user can access `/var/run/docker.sock` (never mount `/var/run/docker.sock` into student containers).
2. Build runtime images:
   ```bash
   chmod +x docker/sandbox/build-images.sh
   ./docker/sandbox/build-images.sh
   ```
3. Set production environment variables in `backend/.env`:
   ```env
   NODE_ENV=production
   EXECUTION_PROVIDER=docker
   DOCKER_CPU_LIMIT=1.0
   DOCKER_MEMORY_MB=256
   DOCKER_PIDS_LIMIT=64
   DOCKER_TIMEOUT_SEC=60
   DOCKER_WORKSPACE_MB=50
   ```

## 3. Security Controls Applied Per Execution
- Non-root user (`10001:10001`)
- `--network=none` (no internet or LAN access)
- `--read-only` root filesystem + bounded `--tmpfs /tmp` (`50m`, `noexec,nosuid`)
- `--cap-drop=ALL` and `--security-opt=no-new-privileges:true`
- `--cpus=1.0`, `--memory=256m`, `--memory-swap=256m`, `--pids-limit=64`
- Automatic `--rm` cleanup + forced `docker rm -f` on timeout, `Ctrl+C`, WebSocket disconnect, or server shutdown.
