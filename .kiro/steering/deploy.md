---
inclusion: fileMatch
fileMatchPattern: ["deploy/**", ".github/workflows/**", "Dockerfile", ".dockerignore", "next.config.*", ".env.example", "drizzle/**", "scripts/**"]
---

# Deployment: Docker, Helm and CI

Efterhand runs on the owner's self-hosted, internet-facing cluster: an RKE2 guest cluster provisioned by Rancher on Harvester. The owner deploys it with Fleet from their own GitOps repository. This repository provides only two things: the Helm chart and the container image. No Fleet configuration lives here. The always-loaded rule in `tech.md` requires the chart to stay in sync with the app.

## Image

- One multi-stage `Dockerfile` producing a small image from Next.js `output: "standalone"`.
- Runs as a non-root user with a read-only root filesystem where possible.
- The same image runs three things: the web server, database migrations, and the daily fetch script.
- Published to `ghcr.io/devclef/efterhand`.
- Tags: the full git commit SHA on every push to `main`, and the version (for example `0.3.0`) on git tags `v*`. The chart's default `image.tag` is its `appVersion`. Never rely on `latest`.
- `dev`: a moving tag, set by the same build as the SHA tag, that always points at the newest `main` build. It is for the iterative cycle only, so the deployer can pin `image.tag: dev` and restart the pod instead of editing a hash. It is never moved by `v*` builds and must not be used for an installation holding real letters. Using it needs `image.pullPolicy: Always` and a pod restart to pick up a new build.

## CI (GitHub Actions)

- `.github/workflows/ci.yml` (pull requests and `main`): runs `scripts/check.sh` (lint, typecheck, tests, build, `helm lint`, `helm template`), then builds the image and smoke-tests it against a Postgres service container. Its `ci-gate` job is the one required check. Each step skips itself until the files it needs exist.
- `.github/workflows/pr-policy.yml`: agent PRs must link their issue, carry one agent label, stay inside that agent's paths in `.github/agents.json`, and stay under the size limit.
- `.github/workflows/build.yml`: after `ci` succeeds on `main`, and on `v*` tags, builds and pushes the image to GHCR, using the built-in `GITHUB_TOKEN` with `packages: write`. No personal access tokens.
- Pin third-party actions to a full commit SHA.
- Build for `linux/amd64` (add `arm64` only if the cluster needs it).
- The workflow never deploys to the cluster. Deployment is the GitOps repository's job.

## Chart layout

```
deploy/helm/<chart>/      # today `revenant`; issue 27 renames it to `efterhand`
├── Chart.yaml           # version bumped on every chart change; appVersion = app version
├── values.yaml          # every setting documented, no secrets, sensible defaults for this cluster
└── templates/
    ├── deployment.yaml      # web app; init containers wait for Postgres, then run migrations
    ├── service.yaml
    ├── _helpers.tpl
    ├── ingress.yaml         # the `host` value, TLS via cert-manager
    ├── cronjob-fetch-figures.yaml    # daily figure fetch, concurrencyPolicy: Forbid
    ├── job-fetch-figures-seed.yaml   # one fetch on each install and upgrade
    ├── configmap.yaml       # RP_ID, APP_ORIGIN and other non-secret config
    ├── postgres-statefulset.yaml
    ├── postgres-service.yaml
    └── NOTES.txt
```

## Rules

### Secrets

- All secrets (Postgres password, `DATABASE_URL`, source API keys) come from an existing Kubernetes Secret named in `values.yaml` (`existingSecret`). The chart never renders secret values, and no secret ever goes into this repository. `NOTES.txt` and the chart README list the keys the Secret must contain.

### Postgres (included in the chart)

- Postgres is part of the chart and enabled by default: a single-replica StatefulSet using the official `postgres` image at a pinned major version.
- Data lives on a PersistentVolumeClaim. `storageClassName` is configurable and defaults to the cluster default (the Harvester CSI storage class on this cluster).
- Sealed letters live in this database, so the PVC must survive `helm uninstall`, Fleet bundle deletion and chart upgrades. What protects it is that a StatefulSet's PVCs are not deleted with it; the `helm.sh/resource-policy: keep` annotation on the volume claim template does nothing, because Helm does not own those PVCs. Nothing protects the data from a deleted namespace or a storage class that reclaims volumes. Never template the PVC in a way that a rename recreates it empty, and keep the StatefulSet's selector and volume claim template free of anything that changes between versions (both are immutable).
- The app connects through the in-cluster Service. Postgres is never exposed through the ingress.
- No backup job in the chart for now. Don't add one unless asked.

### Migrations

- Migrations run in an init container of the web Deployment, after a second init container has waited for Postgres to accept connections. This works on first install (when Postgres doesn't exist yet) and doesn't depend on Helm hooks, which fit poorly with Fleet.
- The web Deployment runs one replica today, so migrations never run concurrently. Moving to more replicas requires moving migrations to a separate Job first.
- Migrations only add. Never drop or rewrite sealed tables or their immutability triggers.

### Fetch job

- A CronJob runs the fetch script directly against the database. It has no HTTP endpoint and needs no shared secret.

### Ingress and HTTPS

- `ingressClassName` and the cert-manager `cluster-issuer` annotation are values, not hardcoded. The owner's Let's Encrypt setup issues the certificate for the `host` value.
- Passkeys only work on a secure origin matching `RP_ID`, so TLS is required and the ingress host must equal `RP_ID`.
- The chart adds no authentication annotations. Letter links, the sealing page and the static assets must be publicly reachable, so the app must not be placed behind Authentik forward-auth or another SSO proxy.

### GitOps boundary

- Fleet configuration (`fleet.yaml`, `GitRepo`, per-cluster values) lives in the owner's GitOps repository, not here. Don't add it.
- Everything a deployer might need to change (image repository and tag, host, ingress class, issuer, storage class, resources, existing Secret name) must be a value in `values.yaml`, so the GitOps repo can override it without forking the chart.
- Every new or changed value is documented in `values.yaml` and the chart README, and the chart `version` is bumped.

### Other

- **Health:** the app exposes `/api/health` for liveness and readiness probes. It must not touch letter data.
- **Logging:** request logs must not include request bodies of sealing or opening routes, or any key material. Don't add client-side logging that could capture URL fragments.
- `helm lint` and `helm template` must pass before any change to the chart is considered done. CI runs both.
