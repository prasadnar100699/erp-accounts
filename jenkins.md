# Jenkins deployment

This project uses a Jenkins Pipeline script configured in Jenkins; it does not
need a `Jenkinsfile` in the repository. The script below builds the Vite
frontend and NestJS API once per deployment and deploys them to every server
configured for the selected environment.

## Assumptions

- The Jenkins agent has the label `linux` and has Node.js/npm, `git`, `tar`,
  `ssh`, and `bash`.
- Install the Jenkins **Git** and **SSH Agent** plugins.
- Frontend build output is served by Nginx (or another static web server) from
  `<DEPLOY_FRONTEND_BASE>/current`. The frontend is static and does not need a
  systemd restart.
- The API systemd unit uses `<DEPLOY_API_BASE>/current` as its working
  directory and starts `node dist/main.js`. Keep environment-specific API
  settings in the unit or an external `EnvironmentFile`; this deployment does
  not upload `.env` files or secrets.
- All servers in one environment use the same SSH credential, remote paths,
  and API systemd service name. Servers are updated sequentially.

## Jenkins configuration

In **Manage Jenkins → System → Global properties → Environment variables**,
add the following non-secret values:

| Variable | Example | Purpose |
| --- | --- | --- |
| `SOURCE_REPOSITORY_URL` | `git@github.com:company/alchem-accounts.git` | Git repository URL |
| `SOURCE_GIT_CREDENTIAL_ID` | `alchem-git-read` | Jenkins credential ID for repository checkout |
| `SOURCE_BRANCH` | `main` | Branch to build |
| `DEPLOY_ENVIRONMENTS` | `dev,staging,production` | Environments accepted by the job |
| `DEPLOY_PROTECTED_ENVIRONMENTS` | `production` | Environments requiring manual approval; defaults to `prod,production` |

For each environment, add these variables with the environment name uppercased
as the suffix. For example, use `_STAGING` for `staging`.

| Variable pattern | Example | Purpose |
| --- | --- | --- |
| `DEPLOY_HOSTS_<ENV>` | `deploy@app01,deploy@app02` | Comma-separated SSH targets |
| `DEPLOY_SSH_CREDENTIAL_ID_<ENV>` | `alchem-staging-ssh` | Jenkins SSH private-key credential ID |
| `DEPLOY_API_BASE_<ENV>` | `/srv/alchem/accounts-api` | API release directory; `current` symlink is managed by the pipeline |
| `DEPLOY_API_SERVICE_<ENV>` | `alchem-accounts-api` | systemd service name, without `.service` if not needed |
| `DEPLOY_FRONTEND_BASE_<ENV>` | `/srv/alchem/accounts-web` | Static frontend release directory; configure the web server to serve `current` |
| `DEPLOY_API_URL_<ENV>` | `https://staging.example.com/api/v1` | Optional frontend `VITE_API_URL`; blank uses the relative `/api/v1` URL |
| `DEPLOY_SSH_PORT_<ENV>` | `22` | Optional SSH port; defaults to `22` |

Example staging values:

```text
DEPLOY_HOSTS_STAGING=deploy@staging-app01,deploy@staging-app02
DEPLOY_SSH_CREDENTIAL_ID_STAGING=alchem-staging-ssh
DEPLOY_API_BASE_STAGING=/srv/alchem/accounts-api
DEPLOY_API_SERVICE_STAGING=alchem-accounts-api
DEPLOY_FRONTEND_BASE_STAGING=/srv/alchem/accounts-web
DEPLOY_API_URL_STAGING=https://staging.example.com/api/v1
DEPLOY_SSH_PORT_STAGING=22
```

Create the Git and SSH keys under **Manage Jenkins → Credentials** and put only
their credential IDs in the variables above. Do not put private keys,
passwords, database credentials, or tokens in Jenkins global environment
variables. The deploy account must be able to write to the configured release
directories and run `sudo -n systemctl restart` and `sudo -n systemctl
is-active` for the configured API service. Configure the Jenkins agent's
`known_hosts`; the pipeline does not disable SSH host-key checking.

Configure the web server document root as `<DEPLOY_FRONTEND_BASE>/current`.
Configure the API systemd unit to use `<DEPLOY_API_BASE>/current` as
`WorkingDirectory`, and read its environment from a server-side unit or
`EnvironmentFile`.

## Pipeline script

Create a Jenkins **Pipeline** job, select **Pipeline script**, and paste this
script. The `DEPLOY_ENV` build parameter selects which global-variable set is
used.

```groovy
pipeline {
  agent { label 'linux' }

  options {
    timestamps()
    disableConcurrentBuilds()
  }

  parameters {
    string(name: 'DEPLOY_ENV', defaultValue: '', description: 'Environment from DEPLOY_ENVIRONMENTS')
  }

  stages {
    stage('Validate configuration') {
      steps {
        script {
          def selected = params.DEPLOY_ENV?.trim()?.toLowerCase()
          def environments = (env.DEPLOY_ENVIRONMENTS ?: '')
            .split(',')
            .collect { it.trim().toLowerCase() }
            .findAll { it }

          if (!selected || !environments.contains(selected)) {
            error("Choose DEPLOY_ENV from DEPLOY_ENVIRONMENTS: ${environments.join(', ')}")
          }
          if (!env.SOURCE_REPOSITORY_URL?.trim() ||
              !env.SOURCE_GIT_CREDENTIAL_ID?.trim() ||
              !env.SOURCE_BRANCH?.trim()) {
            error('Set SOURCE_REPOSITORY_URL, SOURCE_GIT_CREDENTIAL_ID, and SOURCE_BRANCH in Jenkins global variables.')
          }

          def suffix = selected.toUpperCase().replaceAll(/[^A-Z0-9]/, '_')
          def setting = { name -> (env["${name}_${suffix}"] ?: '').trim() }
          def hosts = setting('DEPLOY_HOSTS')
          def credentialId = setting('DEPLOY_SSH_CREDENTIAL_ID')
          def apiBase = setting('DEPLOY_API_BASE')
          def apiService = setting('DEPLOY_API_SERVICE')
          def frontendBase = setting('DEPLOY_FRONTEND_BASE')
          def apiUrl = setting('DEPLOY_API_URL')
          def sshPort = setting('DEPLOY_SSH_PORT') ?: '22'

          def missing = []
          if (!hosts) missing << "DEPLOY_HOSTS_${suffix}"
          if (!credentialId) missing << "DEPLOY_SSH_CREDENTIAL_ID_${suffix}"
          if (!apiBase) missing << "DEPLOY_API_BASE_${suffix}"
          if (!apiService) missing << "DEPLOY_API_SERVICE_${suffix}"
          if (!frontendBase) missing << "DEPLOY_FRONTEND_BASE_${suffix}"
          if (missing) error("Missing Jenkins global variables: ${missing.join(', ')}")

          def hostList = hosts.split(',').collect { it.trim() }.findAll { it }
          if (!hostList || hostList.any { !(it ==~ /[A-Za-z0-9_.@:-]+/) }) {
            error("DEPLOY_HOSTS_${suffix} must be a comma-separated list of SSH host targets.")
          }
          def safePath = { path ->
            path.startsWith('/') && !path.contains('..') && path.matches('^/[A-Za-z0-9._/-]+$')
          }
          if (!safePath(apiBase) || !safePath(frontendBase)) {
            error("API and frontend base paths for ${selected} must be absolute paths without spaces or '..'.")
          }
          if (!(apiService ==~ /[A-Za-z0-9_.@-]+/)) {
            error("DEPLOY_API_SERVICE_${suffix} contains unsupported characters.")
          }
          if (!(sshPort ==~ /[0-9]{1,5}/) || sshPort.toInteger() < 1 || sshPort.toInteger() > 65535) {
            error("DEPLOY_SSH_PORT_${suffix} must be a valid TCP port.")
          }

          env.TARGET_ENV = selected
          env.TARGET_HOSTS = hostList.join(',')
          env.TARGET_SSH_CREDENTIAL_ID = credentialId
          env.TARGET_API_BASE = apiBase
          env.TARGET_API_SERVICE = apiService
          env.TARGET_FRONTEND_BASE = frontendBase
          env.TARGET_API_URL = apiUrl
          env.TARGET_SSH_PORT = sshPort

          def protectedEnvironments = (env.DEPLOY_PROTECTED_ENVIRONMENTS ?: 'prod,production')
            .split(',')
            .collect { it.trim().toLowerCase() }
          env.TARGET_NEEDS_APPROVAL = protectedEnvironments.contains(selected).toString()
        }
      }
    }

    stage('Checkout') {
      steps {
        git branch: env.SOURCE_BRANCH,
            credentialsId: env.SOURCE_GIT_CREDENTIAL_ID,
            url: env.SOURCE_REPOSITORY_URL
      }
    }

    stage('Approve protected deployment') {
      when {
        expression { env.TARGET_NEEDS_APPROVAL == 'true' }
      }
      steps {
        input message: "Deploy build ${env.BUILD_NUMBER} to ${env.TARGET_ENV}?", ok: 'Deploy'
      }
    }

    stage('Test and build') {
      steps {
        dir('frontend') {
          sh 'npm ci'
          sh 'VITE_API_URL="$TARGET_API_URL" npm run build'
        }
        dir('alchem-accounts-api') {
          sh 'npm ci'
          sh 'npm test -- --runInBand'
          sh 'npm run build'
        }
        script {
          def commit = sh(script: 'git rev-parse --short=8 HEAD', returnStdout: true).trim()
          env.DEPLOY_RELEASE = "${env.BUILD_NUMBER}-${commit}"
        }
        sh 'tar -czf api-release.tgz -C alchem-accounts-api dist package.json package-lock.json'
        sh 'tar -czf frontend-release.tgz -C frontend dist'
      }
    }

    stage('Deploy') {
      steps {
        sshagent(credentials: [env.TARGET_SSH_CREDENTIAL_ID]) {
          script {
            for (host in env.TARGET_HOSTS.split(',').collect { it.trim() }) {
              withEnv(["TARGET_HOST=${host}"]) {
                sh '''
                  set -eu
                  api_release="${TARGET_API_BASE}/releases/${DEPLOY_RELEASE}"
                  frontend_release="${TARGET_FRONTEND_BASE}/releases/${DEPLOY_RELEASE}"

                  ssh -o BatchMode=yes -p "$TARGET_SSH_PORT" "$TARGET_HOST" \
                    "mkdir -p '$api_release' '$frontend_release'"
                  ssh -o BatchMode=yes -p "$TARGET_SSH_PORT" "$TARGET_HOST" \
                    "tar -xzf - -C '$api_release'" < api-release.tgz
                  ssh -o BatchMode=yes -p "$TARGET_SSH_PORT" "$TARGET_HOST" \
                    "tar -xzf - -C '$frontend_release'" < frontend-release.tgz
                  ssh -o BatchMode=yes -p "$TARGET_SSH_PORT" "$TARGET_HOST" \
                    "cd '$api_release' && npm ci --omit=dev"

                  ssh -o BatchMode=yes -p "$TARGET_SSH_PORT" "$TARGET_HOST" bash -s -- \
                    "$TARGET_API_BASE" "$TARGET_FRONTEND_BASE" "$api_release" \
                    "$frontend_release" "$TARGET_API_SERVICE" <<'REMOTE'
set -eu
api_base=$1
frontend_base=$2
api_release=$3
frontend_release=$4
api_service=$5

replace_link() {
  ln -sfn "$1" "$2.next"
  mv -Tf "$2.next" "$2"
}
restore_link() {
  if [ -n "$2" ]; then
    replace_link "$2" "$1"
  else
    rm -f "$1" "$1.next"
  fi
}

old_api=$(readlink "$api_base/current" 2>/dev/null || true)
old_frontend=$(readlink "$frontend_base/current" 2>/dev/null || true)
replace_link "$api_release" "$api_base/current"
replace_link "$frontend_release/dist" "$frontend_base/current"

if ! sudo -n systemctl restart "$api_service" ||
   ! sudo -n systemctl is-active --quiet "$api_service"; then
  echo "API service failed after deploy; restoring previous release links." >&2
  restore_link "$api_base/current" "$old_api"
  restore_link "$frontend_base/current" "$old_frontend"
  if [ -n "$old_api" ] && ! sudo -n systemctl restart "$api_service"; then
    echo "API service also failed to restart on the previous release." >&2
  fi
  exit 1
fi
REMOTE
                '''
              }
            }
          }
        }
      }
    }
  }
}
```

## Deployment notes

- The API release is installed with `npm ci --omit=dev` on each server; each
  server needs Node.js/npm and package-registry access.
- The service restart is checked with `systemctl is-active`. If it fails, the
  script restores the previous API/frontend symlinks and attempts to restart
  the previous API release.
- Servers are deployed sequentially. If a later server fails, earlier servers
  may already be on the new release; the job will fail and report the failed
  target.
- The job never runs database migrations automatically. Review and run any
  required migrations separately before deployment.
