pipeline {
  agent any

  options {
    disableConcurrentBuilds()
    timestamps()
    timeout(time: 20, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '20'))
  }

  // GitHub calls the Jenkins webhook after every push.
  triggers { githubPush() }

  environment {
    IMAGE = 'submitly-portal'
    APP_BUILD = "${env.BUILD_NUMBER}"
    DOCKER_TEST = "submitly-test-docker-${env.BUILD_NUMBER}"
    COMPOSE_TEST = "submitly-test-compose-${env.BUILD_NUMBER}"
    // The published portal port, as seen from the Jenkins container.
    PORTAL_URL = 'http://host.docker.internal:3000'
  }

  stages {
    stage('Docker versions') {
      steps {
        // The image tag is the exact commit that Jenkins checked out.
        script { env.IMAGE_TAG = env.GIT_COMMIT; env.APP_COMMIT = env.GIT_COMMIT }
        sh 'rm -rf results'
        sh 'docker version'
        sh 'docker compose version'
      }
    }

    stage('Build') {
      steps {
        sh '''
          docker build \
            --build-arg APP_COMMIT="$APP_COMMIT" \
            --build-arg APP_BUILD="$APP_BUILD" \
            -t "$IMAGE:$IMAGE_TAG" -t "$IMAGE:build-$BUILD_NUMBER" .
        '''
      }
    }

    stage('Test with Docker') {
      steps {
        sh 'docker run --name "$DOCKER_TEST" -e TEST_SUITE=Docker "$IMAGE:$IMAGE_TAG" node tests/run.mjs'
      }
      post {
        always {
          sh '''
            mkdir -p results/docker
            docker cp "$DOCKER_TEST:/app/reports/." results/docker/ || true
            docker rm -f "$DOCKER_TEST" || true
          '''
          junit testResults: 'results/docker/junit.xml', allowEmptyResults: true
        }
      }
    }

    stage('Test with Compose') {
      steps {
        // A separate project name keeps the test away from the running portal.
        sh 'docker compose -p "$COMPOSE_TEST" run --name "$COMPOSE_TEST" tests'
      }
      post {
        always {
          sh '''
            mkdir -p results/compose
            docker cp "$COMPOSE_TEST:/app/reports/." results/compose/ || true
            docker rm -f "$COMPOSE_TEST" || true
            docker compose -p "$COMPOSE_TEST" --profile test down --remove-orphans || true
          '''
          junit testResults: 'results/compose/junit.xml', allowEmptyResults: true
        }
      }
    }

    // Jenkins skips every stage below when a test stage fails.
    stage('Deploy') {
      steps {
        sh 'docker compose up -d --no-build portal'
        sh 'docker compose ps'
      }
    }

    stage('Push to Docker Hub') {
      when { expression { return (env.DOCKERHUB_USER ?: '') != '' } }
      steps {
        // Docker Hub sometimes drops a connection, so try up to three times.
        retry(3) {
          withCredentials([usernamePassword(credentialsId: 'dockerhub', usernameVariable: 'HUB_USER', passwordVariable: 'HUB_TOKEN')]) {
            sh '''
              export DOCKER_CONFIG="$(mktemp -d)"
              trap 'docker logout >/dev/null 2>&1; rm -rf "$DOCKER_CONFIG"' EXIT
              printf '%s' "$HUB_TOKEN" | docker login --username "$HUB_USER" --password-stdin
              docker tag "$IMAGE:$IMAGE_TAG" "$HUB_USER/$IMAGE:$IMAGE_TAG"
              docker push "$HUB_USER/$IMAGE:$IMAGE_TAG"
              echo "Image: https://hub.docker.com/r/$HUB_USER/$IMAGE/tags"
            '''
          }
        }
      }
    }

    stage('Health check') {
      steps {
        sh '''
          container="$(docker compose ps -q portal)"
          status=missing
          for attempt in $(seq 1 30); do
            status="$(docker inspect -f '{{.State.Health.Status}}' "$container")"
            echo "Attempt $attempt: $status"
            [ "$status" = healthy ] && break
            sleep 3
          done
          if [ "$status" != healthy ]; then
            docker compose logs --tail 50 portal
            exit 1
          fi
          answer="$(curl -fsS --max-time 10 "$PORTAL_URL/health")"
          echo "$answer"
          # The portal that answers must be the revision this build deployed.
          echo "$answer" | grep -q "$APP_COMMIT"
        '''
      }
    }
  }

  post {
    always { archiveArtifacts artifacts: 'results/**', allowEmptyArchive: true }
    success { echo "Deployed ${env.IMAGE}:${env.IMAGE_TAG}" }
    failure { echo 'Build failed. Check which stage stopped. A failed test never reaches Deploy.' }
  }
}
