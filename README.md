# Assignment Submission Portal

CSC418 DevOps Lab by Mansoor Ahmad, FA23-BSE-037.

The portal accepts a student name, registration number, assignment title and
submission URL. It runs in a Docker container, keeps its records in a named
volume, and is tested and deployed by Jenkins after every push.

| Path | Purpose |
| --- | --- |
| `web/` | Portal page and the validation rules |
| `server/` | Node.js server and file storage |
| `tests/run.mjs` | Eleven automated tests with JSON and JUnit output |
| `Dockerfile`, `.dockerignore` | The portal image |
| `compose.yaml` | Portal service, test service and named volume |
| `Jenkinsfile` | Build, test and deploy pipeline |
| `jenkins/` | Jenkins image, its configuration, webhook relay and start script |
| `scripts/demo-change.ps1` | Pushes the demonstration defect or its fix |
| `receiver/`, `.github/`, other `scripts/` | Midterm work, not used by the final |

## Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | 3000 | Port the server listens on |
| `HOST` | 0.0.0.0 | Address the server listens on |
| `DATA_DIR` | `/data` in the image, `./data` outside | Folder that holds `submissions.json` |

To run without Docker, install Node.js 22 and use `npm.cmd start` and `npm.cmd test`.
Each test creates its own temporary folder, so the tests never open `DATA_DIR`.

## Method 1: Dockerfile

Commands are for PowerShell in the project folder.

```powershell
# Build the image
docker build -t submitly-portal:manual .

# Run the tests in a container
docker run --rm submitly-portal:manual node tests/run.mjs

# Start the portal on http://localhost:3001 with a named volume
docker run -d --name portal-manual -p 3001:3000 -v submitly-run-data:/data submitly-portal:manual
```

Check that submissions survive a new container. Save one in the browser first.

```powershell
docker rm -f portal-manual
docker run -d --name portal-manual -p 3001:3000 -v submitly-run-data:/data submitly-portal:manual
```

Reload http://localhost:3001. The submission is still listed, and the footer
shows a different container ID. This method uses port 3001 so that it can run
beside the Compose portal.

## Method 2: Docker Compose

```powershell
docker compose up -d --build       # build and start http://localhost:3000
docker compose run --rm --build tests   # run the tests in a container
docker compose ps                  # shows (healthy)
```

Check that submissions survive:

```powershell
docker compose down
docker compose up -d
docker volume ls
docker volume inspect submitly_portal-data
```

`docker compose down` removes the container and network but keeps the volume.
`docker compose down -v` also deletes the volume, so every saved submission is
lost. Do not use `-v` on the deployed portal.

## Jenkins

Start Docker Desktop, sign in to GitHub with Git, then run:

```powershell
powershell.exe -ExecutionPolicy Bypass -File .\jenkins\start.ps1
```

The script does the following:

1. Creates `jenkins/.env` with a random admin password and webhook secret. It
   also asks for a Docker Hub username and access token (press Enter to skip).
2. Starts Jenkins at http://localhost:8082, the webhook relay and the tunnel.
3. Creates or updates the GitHub webhook with the current tunnel address.
4. Runs build 1 once, because Jenkins learns the repository from its first
   build. Every later build is started by a push.

Sign in as `admin` with the password in `jenkins/.env`. Tunnel addresses are
temporary: run the script again after restarting Docker, then push.

Jenkins runs in a container and uses Docker Desktop through the Docker socket.
That gives Jenkins full control of Docker, so its port is open on this computer
only. The tunnel points to `jenkins/relay.mjs`, which forwards nothing except a
correctly signed `POST /github-webhook/`.

### Pipeline stages

| Stage | What it does |
| --- | --- |
| Docker versions | Prints `docker version` and `docker compose version` |
| Build | Builds the image and tags it with the commit SHA and build number |
| Test with Docker | Runs the tests with `docker run` from that image |
| Test with Compose | Runs the same tests through the `tests` service |
| Deploy | `docker compose up -d` with the tested image and the same volume |
| Push to Docker Hub | Pushes the image tagged with the commit SHA |
| Health check | Waits for a healthy portal, then checks its HTTP answer and commit |

A failed test stops the build before Deploy, so the running container and its
volume are not touched. Test containers are removed in `post { always }`, and
JUnit results are published for passing and failing builds.

The Docker Hub token is kept in the Jenkins credentials store as `dockerhub`.
The pipeline sends it to `docker login` through standard input. The stage is
skipped when no Docker Hub user is configured.

## Demonstration

```powershell
git commit --allow-empty -m "Demo: passing change"; git push origin main
# Save a submission at http://localhost:3000, then:
.\scripts\demo-change.ps1 defect
.\scripts\demo-change.ps1 fix
```

The defect removes the registration check. Two tests fail, Deploy is skipped,
and the portal still shows the saved submission. After the fix, the portal is
redeployed with the submission still there.

If PowerShell blocks the script, start it with
`powershell.exe -ExecutionPolicy Bypass -File .\scripts\demo-change.ps1 defect`.

## Midterm version

The midterm portal is kept at the Git tag `midterm-final`. The GitHub Actions
workflow stays in the repository and can be started by hand.
`DEMONSTRATION.md` lists the midterm runs.
