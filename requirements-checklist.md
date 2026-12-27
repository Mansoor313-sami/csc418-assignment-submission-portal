# Lab final checklist

| Task | Requirement | Where |
| --- | --- | --- |
| 1 | File storage in one data directory, `DATA_DIR`, `PORT`, 0.0.0.0 | `server/` |
| 1 | Three midterm tests pass; tests use temporary storage | `tests/run.mjs` |
| 2 | Dockerfile, .dockerignore, `docker run` with a named volume | `Dockerfile`, README method 1 |
| 3 | Portal and test services, named volume, one command | `compose.yaml`, README method 2 |
| 4 | Pipeline from SCM, push trigger, Docker versions stage | `Jenkinsfile`, `jenkins/` |
| 5 | Build, Test with Docker, Test with Compose, Deploy | `Jenkinsfile` |
| 5 | JUnit results published, test containers always removed | `Jenkinsfile` post blocks |
| 6 | Passing, failing and corrected pushes | Jenkins builds and final report |
| Bonus | Docker Hub image tagged with the commit SHA | Push to Docker Hub stage |
| Bonus | Healthcheck and final HTTP check | `compose.yaml`, Health check stage |
