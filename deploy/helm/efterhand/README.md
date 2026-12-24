# Efterhand Helm chart

Deploys Efterhand — seal a letter to your future self, opened with the receipts —
to a Kubernetes cluster. One container image serves the web app, runs the
database migrations (as an init container of the web pod) and runs the daily
fetch job. A PostgreSQL StatefulSet is bundled by default; sealed letters live
there.

This chart is part of the product and is kept in sync with the app. Any change
that adds or renames an environment variable, secret, port, probe, migration
step or job updates `values.yaml`, this README and `.env.example`, and bumps the
chart `version`. See `.kiro/steering/deploy.md`.

## Secrets

The chart renders **no `Secret`**. Every sensitive value is read from an
existing Kubernetes Secret named by `existingSecret` (default `efterhand`), which
you create out of band before installing. It must hold at least:

| Key | Meaning |
|---|---|
| `DATABASE_URL` | Runtime role's PostgreSQL connection string: a login role that is a member of `efterhand_runtime`. |
| `MIGRATE_DATABASE_URL` | Optional. Owner role's connection string, used only to run migrations. When unset, migrations use `DATABASE_URL`. |
| `POSTGRES_PASSWORD` | Password for the bundled PostgreSQL. |

No pod gets the whole Secret. Each workload reads only these keys, through
`secretKeyRef`:

| Workload | Keys |
|---|---|
| `migrate` init container | `MIGRATE_DATABASE_URL` (optional), `DATABASE_URL` |
| `web` container | `DATABASE_URL` |
| Fetch CronJob and seed Job | `DATABASE_URL` |
| Backup CronJob (off by default) | `backup.databaseUrlSecretKey` (default `MIGRATE_DATABASE_URL`) |
| Postgres | `POSTGRES_PASSWORD` |

Any other key in the Secret is never mounted. The runtime role can read and add
rows and delete drafts, but owns nothing, so it cannot change sealed rows or
their triggers. See [Upgrading to 0.12.0](#upgrading-to-0120) to set it up.

**Create this Secret before you install the chart.** The chart does not create
it. If the Secret named by `existingSecret` is missing, the web pod will not
start. See [Install](#install) for the `kubectl create secret` command.

## Health

- Startup probe: `GET /api/health`, every `startupProbe.periodSeconds` (5) for
  up to `startupProbe.failureThreshold` (30) tries, so 150 seconds by default.
  Liveness and readiness start only after it passes.
- Liveness probe: `GET /api/health`
- Readiness probe: `GET /api/health/ready`

## Pod security

The web pod and the fetch Jobs:

- run as the chart's ServiceAccount (`serviceAccount.create`) with no API token
  mounted (`automountServiceAccountToken: false`). No Role is bound to it.
- run non-root with the `RuntimeDefault` seccomp profile, no privilege
  escalation, all capabilities dropped and a read-only root filesystem. `/tmp`
  is a writable `emptyDir`.

The Postgres pod also runs as that ServiceAccount with no API token mounted.

The web pod carries a `checksum/config` annotation, the SHA-256 of the rendered
ConfigMap, so a change to the ConfigMap restarts it.

The web pod has `app.kubernetes.io/component: web`. The fetch CronJob pods have
`fetch-figures` and the seed Job pod has `fetch-figures-seed`. The web Service
selects `component: web`, so it never sends traffic to a Job pod.

## PostgreSQL

When `postgres.enabled` is `true` (the default), the chart deploys a bundled
PostgreSQL as a single-replica StatefulSet. Sealed letters live on its data
volume claim, `data-<postgres.service.name>-0`.

What keeps the data, and what does not:

- **Kept:** deleting the StatefulSet, `helm uninstall`, deleting a Fleet
  bundle, or scaling the StatefulSet down. Helm does not own the claim, and the
  StatefulSet's `persistentVolumeClaimRetentionPolicy` (`Retain` for both
  `whenDeleted` and `whenScaled` by default) keeps it. A later install with the
  same release and `postgres.service.name` reuses the claim and its data.
- **Lost:** deleting the namespace deletes the claim with it. Deleting the
  claim, by hand or through the namespace, also deletes the volume when its
  storage class has `reclaimPolicy: Delete`, which is the default for most
  classes. Setting a retention policy field to `Delete` deletes the claim with
  the StatefulSet.

To protect against those, use a storage class with `reclaimPolicy: Retain` (or
patch the bound PersistentVolume to `Retain`) and keep backups. See
[Database backup](#database-backup) for the chart's optional backup job.

The Postgres container gets only `POSTGRES_PASSWORD` from the existing Secret,
through `secretKeyRef`. It runs as uid and gid 999 with no privilege
escalation, all capabilities dropped and the `RuntimeDefault` seccomp profile.

Postgres is reached only in-cluster through the
`postgres.service.name` Service and is never exposed via the Ingress. Set
`postgres.enabled: false` to use an external database instead; the app then
reads `DATABASE_URL` from the Secret as usual.

## Install

Create the Secret first, then install:

```bash
kubectl create secret generic efterhand \
  --from-literal=DATABASE_URL='postgres://...' \
  --from-literal=POSTGRES_PASSWORD='...'

helm install efterhand oci://ghcr.io/devclef/efterhand/charts/efterhand --version 0.13.0 \
  --set host=efterhand.com \
  --set rpId=efterhand.com \
  --set appOrigin=https://efterhand.com
```

Passkeys are bound to `rpId`, so `host`, `rpId` and the host of `appOrigin` must
all match and the site must be served over HTTPS.

Validate the chart without installing:

```bash
helm lint deploy/helm/efterhand
helm template t deploy/helm/efterhand
```

## Values

| Value | Default | Meaning |
|---|---|---|
| `nameOverride` | `""` | Replaces the chart name (`efterhand`) in resource names and in the `app.kubernetes.io/name` labels, including the Postgres StatefulSet selector. See [Upgrading from a revenant release](#upgrading-from-a-revenant-release). |
| `fullnameOverride` | `""` | Replaces the full resource name (`<release>-efterhand`). Does not change the selector labels. |
| `replicaCount` | `1` | Web Deployment replicas. Keep at 1 in the MVP: migrations run in an init container of the web pod, so more than one replica would run them concurrently. |
| `image.repository` | `ghcr.io/devclef/efterhand` | Container image repository. One image serves web, migrations and the fetch job. |
| `image.tag` | `""` | Image tag. Empty falls back to the chart `appVersion`. Use a full git SHA or a `v*` version in production; never rely on `latest`. |
| `image.pullPolicy` | `IfNotPresent` | Image pull policy. Use `Always` only with the moving `dev` tag. |
| `service.type` | `ClusterIP` | Service type. The app is reached through the Ingress. |
| `service.port` | `3000` | Service port. The web container listens on 3000 (Next.js standalone). |
| `host` | `efterhand.com` | Public hostname served by the Ingress. MUST equal `rpId`. |
| `rpId` | `efterhand.com` | WebAuthn Relying Party ID. Passkeys are bound to this domain; must match `host` and the registrable domain of `appOrigin`. |
| `appOrigin` | `https://efterhand.com` | Full origin (scheme + host) the app runs on. Must be https and match `host`. |
| `ingress.enabled` | `true` | Create an Ingress for the web Service. |
| `ingress.className` | `""` | IngressController class name. Empty uses the cluster's default class. |
| `ingress.clusterIssuer` | `letsencrypt-prod` | cert-manager ClusterIssuer that issues the TLS certificate for `host`. |
| `ingress.annotations` | `{}` | Extra Ingress annotations, merged with the cert-manager issuer annotation (a key set here wins). Never add auth or SSO annotations. |
| `existingSecret` | `efterhand` | Name of an existing Secret holding all sensitive values (see [Secrets](#secrets)). The chart never renders secret values. |
| `postgres.enabled` | `true` | Deploy the bundled PostgreSQL StatefulSet. Sealed letters live here. |
| `postgres.image.repository` | `postgres` | Postgres image repository. Also used by the wait-for-postgres init container for `pg_isready`. A plain string `postgres.image` (the pre-0.10.0 form) is still accepted as the whole reference. |
| `postgres.image.tag` | `17-alpine` | Postgres image tag, pinned to a major version. |
| `postgres.image.pullPolicy` | `IfNotPresent` | Pull policy for the Postgres image and the wait-for-postgres init container. Separate from `image.pullPolicy`. |
| `postgres.persistentVolumeClaimRetentionPolicy.whenDeleted` | `Retain` | `Retain` keeps the data claim when the StatefulSet is deleted (including by `helm uninstall`); `Delete` removes it. Any other value fails the render. |
| `postgres.persistentVolumeClaimRetentionPolicy.whenScaled` | `Retain` | `Retain` keeps the data claim when the StatefulSet is scaled down; `Delete` removes it. Any other value fails the render. |
| `postgres.service.name` | `postgres` | In-cluster Service name the app connects through. Never exposed via Ingress. |
| `postgres.service.port` | `5432` | Postgres Service port. |
| `postgres.storage.size` | `5Gi` | PersistentVolumeClaim size for Postgres data. |
| `postgres.storage.className` | `""` | StorageClass for the PVC. Empty uses the cluster default. |
| `podAnnotations` | `{}` | Annotations on the web pod only. Not set on the Deployment, the Postgres StatefulSet, the fetch CronJob or the seed Job. The chart always adds `checksum/config` there. |
| `podSecurityContext` | `runAsNonRoot: true`, `runAsUser/Group/fsGroup: 1001`, `seccompProfile.type: RuntimeDefault` | Pod-level security context for the web pod and the fetch Jobs. |
| `securityContext` | non-root, `allowPrivilegeEscalation: false`, `readOnlyRootFilesystem: true`, all capabilities dropped | Container-level security context for the web app and the fetch Jobs. `/tmp` is an `emptyDir`. |
| `serviceAccount.create` | `true` | Create a ServiceAccount for the web pod and the fetch Jobs. Its token is never mounted. |
| `serviceAccount.name` | `""` | ServiceAccount name. Empty uses the full name when `create` is true, or `default` when it is false. |
| `startupProbe.periodSeconds` | `5` | Seconds between startup checks on `GET /api/health`. |
| `startupProbe.timeoutSeconds` | `5` | Seconds a single startup check may take. |
| `startupProbe.failureThreshold` | `30` | Failed startup checks allowed before the container is restarted. |
| `trustedProxyHops` | `""` | Proxies in front of the app that append to `X-Forwarded-For` and are trusted. Written to `TRUSTED_PROXY_HOPS` only when set; empty means the app's default of `1`. Must be a non-negative whole number. |
| `resources` | `{}` | CPU/memory requests and limits for the web container. Set per environment. |
| `nodeSelector` | `{}` | Node selector for scheduling the web pod. |
| `tolerations` | `[]` | Tolerations for the web pod. |
| `affinity` | `{}` | Affinity rules for the web pod. |
| `figures.source` | `db` | Where `GET /api/figures` reads figures from: `db` (figures stored by the fetch job) or `file` (the figure history bundled in the image). Written to `FIGURES_SOURCE` in the ConfigMap. Any other value fails the render. |
| `figures.contact` | `""` | Contact (email or URL) the daily fetch names in its User-Agent. Written to `FIGURES_CONTACT` only when set. |
| `fetchFigures.enabled` | `true` | Render the daily figure fetch CronJob (`scripts/fetch-figures.mjs`). Uses the same image, security context and `DATABASE_URL` Secret key as the web pod. |
| `fetchFigures.schedule` | `"17 6 * * *"` | Cron schedule for the fetch, in `fetchFigures.timeZone`. |
| `fetchFigures.timeZone` | `"Etc/UTC"` | IANA time zone the schedule is evaluated in. |
| `fetchFigures.startingDeadlineSeconds` | `600` | Seconds after the scheduled time a missed run may still start. Empty or `0` means no deadline. |
| `fetchFigures.activeDeadlineSeconds` | `1800` | Seconds a single fetch run may take before Kubernetes stops it. Empty or `0` means unlimited. |
| `fetchFigures.successfulJobsHistoryLimit` | `3` | Successful CronJob runs kept. Minimum `1`. |
| `fetchFigures.failedJobsHistoryLimit` | `3` | Failed CronJob runs kept. Minimum `1`. |
| `fetchFigures.seedOnDeploy` | `true` | Run the figure fetch once as a Job on every install and upgrade (see [Seed run](#seed-run)). Set to `false` to skip it. |
| `fetchFigures.seedWaitForSchemaSeconds` | `600` | Seconds the seed Job waits for the database schema before it gives up. |
| `fetchFigures.seedTtlSecondsAfterFinished` | `86400` | Seconds after a seed Job finishes before Kubernetes deletes it and its logs. Empty keeps finished seed Jobs. |
| `sweepDrafts.enabled` | `true` | Render the draft sweep CronJob (`scripts/sweep-drafts.mjs`, see [Draft sweep](#draft-sweep)). Uses the same image, security context and `DATABASE_URL` Secret key as the fetch CronJob. |
| `sweepDrafts.schedule` | `"*/15 * * * *"` | Cron schedule for the sweep, in `sweepDrafts.timeZone`. |
| `sweepDrafts.timeZone` | `"Etc/UTC"` | IANA time zone the schedule is evaluated in. |
| `sweepDrafts.startingDeadlineSeconds` | `300` | Seconds after the scheduled time a missed run may still start. Empty or `0` means no deadline. |
| `sweepDrafts.activeDeadlineSeconds` | `600` | Seconds a single sweep run may take before Kubernetes stops it. Empty or `0` means unlimited. |
| `sweepDrafts.successfulJobsHistoryLimit` | `1` | Successful CronJob runs kept. Minimum `1`. |
| `sweepDrafts.failedJobsHistoryLimit` | `3` | Failed CronJob runs kept. Minimum `1`. |
| `sweepDrafts.resources` | `{}` | CPU/memory requests and limits for the sweep container. |
| `backup.enabled` | `false` | Render the database backup CronJob and, unless `backup.storage.existingClaim` is set, its dump claim (see [Database backup](#database-backup)). |
| `backup.schedule` | `"30 3 * * *"` | Cron schedule for the backup, in `backup.timeZone`. |
| `backup.timeZone` | `"Etc/UTC"` | IANA time zone the schedule is evaluated in. |
| `backup.retention` | `7` | Dump files kept. Older ones are removed only after a new dump is checked and renamed, so the newest is always kept. Minimum `1`; anything else fails the render. |
| `backup.databaseUrlSecretKey` | `MIGRATE_DATABASE_URL` | Key in `existingSecret` holding the connection string `pg_dump` uses. The owner role by default, because the runtime role cannot read every table. Set `DATABASE_URL` only when everything runs as one role. |
| `backup.storage.storageClassName` | `""` | StorageClass for the dump claim. Empty uses the cluster default. |
| `backup.storage.size` | `5Gi` | Size of the dump claim. |
| `backup.storage.existingClaim` | `""` | An existing claim to write dumps to instead, for example on storage outside the cluster. When set, the chart renders no claim. |
| `backup.resources` | `{}` | CPU/memory requests and limits for the backup container. |

## Daily figure fetch

When `fetchFigures.enabled` is `true` (the default), the chart renders a
CronJob that runs `node scripts/fetch-figures.mjs` from the app image. It writes
the latest official figures to the database, which `GET /api/figures` reads when
`figures.source` is `db`.

- **Schedule:** `fetchFigures.schedule` defaults to `"17 6 * * *"`, which is
  06:17 every day.
- **Time zone:** `fetchFigures.timeZone` defaults to `"Etc/UTC"`, so the schedule
  is evaluated in UTC unless you change it.
- **Overlap and retries:** `concurrencyPolicy: Forbid` stops a second run from
  starting while one is still going. `backoffLimit: 0` and `restartPolicy: Never`
  mean a failed run is not retried inside the Job; the next scheduled run tries
  again. Failed runs stay visible in Kubernetes (`failedJobsHistoryLimit`, default
  `3`, minimum `1`).
- **Database access:** the job reads `DATABASE_URL` (the runtime role) from the
  existing Secret, never `MIGRATE_DATABASE_URL`. It
  has no HTTP endpoint and needs no other secret.

**Source API keys:** none are needed today. If a source ever requires one (for
example `BLS_API_KEY` or `EIA_API_KEY`), add the key to the existing Secret, for
example `kubectl create secret generic efterhand --from-literal=BLS_API_KEY='...'`
(or add it to the Secret you already manage). Then add an `env` entry with
`secretKeyRef` to the `fetch-figures` container in
`templates/cronjob-fetch-figures.yaml`, and bump the chart `version`. Never put
the key in `values.yaml` or the ConfigMap.

## Draft sweep

When `sweepDrafts.enabled` is `true` (the default), the chart renders a CronJob
that runs `node scripts/sweep-drafts.mjs` from the app image. It deletes letter
drafts older than the draft lifetime the app uses, and prints only how many it
deleted. It touches only `letter_drafts`, never a sealed table.

- **Schedule:** `sweepDrafts.schedule` defaults to `"*/15 * * * *"`, every 15
  minutes, in `sweepDrafts.timeZone` (default `"Etc/UTC"`).
- **Overlap and retries:** `concurrencyPolicy: Forbid` stops a second run from
  starting while one is still going. `backoffLimit: 0` and `restartPolicy: Never`
  mean a failed run is not retried inside the Job; the next run tries again.
- **Database access:** the job reads `DATABASE_URL` (the runtime role) from the
  existing Secret, never `MIGRATE_DATABASE_URL`. It needs no other secret.

## Database backup

Set `backup.enabled: true` to render a CronJob named `<fullname>-backup`. It is
off by default. To take a backup by hand, copy a dump off the volume, restore
it and check the result, see
[docs/backup-and-restore.md](../../../docs/backup-and-restore.md).

- **What a run does:** `pg_dump -Fc` writes
  `/backups/.efterhand-<UTC stamp>.dump.tmp`. The run fails if that file is
  empty or `pg_restore --list` cannot read it, and then removes only its own
  temp file. A good file is renamed to `efterhand-<stamp>.dump`. Only after
  that are the oldest `efterhand-*.dump` files beyond `backup.retention`
  removed, so the newest dump is always kept.
- **Image:** `postgres.image`, so `pg_dump` has the server's major version.
- **Database access:** one env var, from `existingSecret` key
  `backup.databaseUrlSecretKey`. The default is `MIGRATE_DATABASE_URL`, the
  owner role, because the runtime role cannot read every table. The pod
  fails to start if that key is missing from the Secret.
- **Logs:** only file names and sizes. The script uses no `set -x`, and
  `pg_dump` errors are printed with any `postgres://` URL replaced.
- **Overlap and retries:** `concurrencyPolicy: Forbid`, `backoffLimit: 0` and
  `restartPolicy: Never`. A failed run is not retried; the next scheduled run
  tries again. The last 3 successful and 3 failed runs are kept.
- **Pod security:** uid and gid 999 with `fsGroup: 999`, no API token, read-only
  root filesystem, no privilege escalation, all capabilities dropped,
  `RuntimeDefault` seccomp and a `/tmp` `emptyDir`.

**Where dumps live.** Without `backup.storage.existingClaim`, the chart renders
a claim named `<fullname>-backup` (`backup.storage.size`,
`backup.storage.storageClassName`). It has `helm.sh/resource-policy: keep`, so
`helm uninstall` and deleting a Fleet bundle leave it and its dumps in place.
Delete it by hand when you no longer need it. Like the Postgres claim, it does
not survive a deleted namespace, and its volume goes with it on a storage class
with `reclaimPolicy: Delete`.

A claim in the same cluster does not protect against losing the cluster. For
that, create a claim on storage outside the cluster (for example an NFS or
object-storage-backed volume) and set `backup.storage.existingClaim` to its
name. The chart then renders no claim and never deletes or annotates yours.

## Seed run

When `fetchFigures.seedOnDeploy` is `true` (the default), each install and upgrade
also runs the figure fetch once, as a Job named
`<fullname>-fetch-seed-r<revision>` (the revision is the Helm release revision).
This gives the site figures before the first scheduled run at 06:17.

The seed Job waits up to `fetchFigures.seedWaitForSchemaSeconds` (default `600`)
for the database schema, which the web pod's migrate init container creates. If
the schema is still missing after that, the Job fails. The scheduled CronJob
still runs daily. A finished seed Job, with its log, is deleted
`fetchFigures.seedTtlSecondsAfterFinished` seconds later (default one day).

To read the seed log, replace `<ns>` with your namespace and `<revision>` with
the release revision (for example from `helm history efterhand -n <ns>`):

```bash
kubectl -n <ns> logs job/<fullname>-fetch-seed-r<revision>
```

## Migrations

The `migrate` init container runs `node scripts/migrate.mjs` and nothing else.
A non-zero exit fails the init container, so the web container never starts.

### Upgrading from 0.7.x

Chart 0.8.0 removes the `demo` block (`demo.sealPersonas`) and `realSealing`.
Old values such as `demo.sealPersonas: true` or `realSealing: true` in a GitOps
repo are ignored: they render nothing, and the ConfigMap no longer has
`REAL_SEALING`. You can delete them from your values.

The init container no longer runs `scripts/seal-personas.mjs`. It only applies
migrations, including `0004_drop_demo_letters.sql` (issue 41), which drops the
demo tables. Nothing runs after it that needs those tables, so the init
container succeeds once that migration has applied. That migration refuses to
run, and changes nothing, while any `openings` row still references a demo
letter; the init container then fails and the old pod keeps serving.

### Upgrading to 0.10.0

Chart 0.10.0 removes `helm.sh/chart` and `app.kubernetes.io/version` from the
Postgres volume claim template. A StatefulSet's claim template is immutable, so
this one upgrade fails unless you first delete the StatefulSet without deleting
its pod or volume:

```bash
kubectl -n <ns> delete statefulset postgres --cascade=orphan
```

The upgrade then creates the StatefulSet again and it adopts the running pod
and the claim `data-postgres-0` with its data. Later upgrades need no such step,
because the claim template no longer changes between versions.

If your values set `postgres.image` to a string, it keeps working. To set a pull
policy, change it to `postgres.image.repository`, `.tag` and `.pullPolicy`.

### Upgrading to 0.11.0

The web Service now selects `app.kubernetes.io/component: web`. Pods from an
older chart lack that label, so the Service sends no traffic until the new web
pod is ready, usually a few seconds. No manual step is needed.

The web container no longer gets every key of the existing Secret, only
`DATABASE_URL`. If you added a key to the Secret that the app reads, set it
another way. Today the app reads no other secret.

### Upgrading to 0.12.0

Migration `0005_runtime_role.sql` creates the `NOLOGIN` group role
`efterhand_runtime`. It may read and add rows and delete drafts, and owns no
table or trigger. The migrate init container now also reads the optional key
`MIGRATE_DATABASE_URL` (the owner role). The web container and the fetch Jobs
still read only `DATABASE_URL`, which should now point at a login role that is
a member of `efterhand_runtime`. With only `DATABASE_URL` set, everything runs
as one role, as before.

**Fresh install:**

1. Create the login role for the app, for example as the owner role:
   `CREATE ROLE efterhand_app LOGIN PASSWORD '...';`
2. Install with `DATABASE_URL` set to the owner role, so the first migration
   runs and creates `efterhand_runtime`.
3. As the owner role: `GRANT efterhand_runtime TO efterhand_app;`
4. Set both keys in the Secret: `MIGRATE_DATABASE_URL` to the owner URL and
   `DATABASE_URL` to the `efterhand_app` URL. Restart the web pod with
   `kubectl -n <ns> rollout restart deployment/<fullname>`.

**Upgrade of an existing single-role database:**

1. Deploy 0.12.0 with the Secret unchanged. Migration 0005 creates
   `efterhand_runtime`, and the app keeps working on the old owner URL.
2. As the owner role, create the login role with a password and grant it the
   group role:

   ```sql
   CREATE ROLE efterhand_app LOGIN PASSWORD '...';
   GRANT efterhand_runtime TO efterhand_app;
   ```

3. Add `MIGRATE_DATABASE_URL` to the Secret with the old owner URL.
4. Switch `DATABASE_URL` in the Secret to the `efterhand_app` URL.
5. Restart: `kubectl -n <ns> rollout restart deployment/<fullname>`. The fetch
   Jobs pick up the new URL on their next run.

**Rollback:** point `DATABASE_URL` back to the owner URL and restart the web
pod. The group role and its grants can stay; they change nothing for the owner.

### Upgrading from a revenant release

Chart 0.9.0 renames the chart from `revenant` to `efterhand`. The full name of
each resource becomes `<release>-efterhand`, unless the release name already
contains `efterhand`, in which case it is the release name alone.

The Postgres StatefulSet's selector labels come from the chart name, and a
StatefulSet selector is immutable. An in-place upgrade of a release installed
from the `revenant` chart therefore fails unless you do one of these first:

- Set `nameOverride: revenant` to keep the old labels, and `fullnameOverride`
  if you also want to keep the old resource names.
- Or delete the StatefulSet without deleting its pod or volume, so the upgrade
  can create it with the new labels:

  ```bash
  kubectl -n <ns> delete statefulset postgres --cascade=orphan
  ```

The volume claim `data-postgres-0` keeps its name either way, because it comes
from the StatefulSet name (`postgres.service.name`) and the claim template, not
from the chart name. The data on it, and the sealed letters, survive the
upgrade.

## Release / GitOps overrides

The MVP is deployed with Fleet from a separate GitOps repository (see
`.kiro/steering/deploy.md`). That repo keeps its own values and usually
overrides:

| Value | Why a GitOps repo overrides it |
|---|---|
| `image.repository` | Point at the published image, `ghcr.io/devclef/efterhand`. |
| `image.tag` | Pin to a released `v*` tag or a full git SHA, never `latest`. |
| `host` | The public hostname for the target cluster. |
| `rpId` | WebAuthn Relying Party ID; must equal `host`. |
| `appOrigin` | Full origin the app runs on; must be https and match `host`. |
| `ingress.className` | The cluster's IngressController class. |
| `ingress.clusterIssuer` | The cert-manager ClusterIssuer for TLS on `host`. |
| `postgres.storage.className` | The StorageClass for the Postgres PVC. |
| `resources` | CPU/memory requests and limits per environment. |
| `existingSecret` | Name of the pre-created Secret holding sensitive values. |

After this change is merged, the owner tags `v0.2.1`. That tag publishes the
image `ghcr.io/devclef/efterhand:0.2.1`, which a GitOps repo then references via
`image.tag`. The same tag also packages this chart and pushes it to
`oci://ghcr.io/devclef/efterhand/charts/efterhand` at the `version` in `Chart.yaml`.
To install from a checkout instead, use `deploy/helm/efterhand` as the chart.

## Chart version

Bump `version` in `Chart.yaml` on every change to the chart. `appVersion`
matches the app version in `package.json`.

| Version | Change |
|---|---|
| `0.9.0` | Chart renamed from `revenant` to `efterhand` and moved to `deploy/helm/efterhand`. Defaults for `host`, `rpId`, `appOrigin` and `existingSecret` point at `efterhand`. The render fails when `host` and `rpId` differ. `nameOverride` and `fullnameOverride` are documented. |
| `0.10.0` | Postgres pod and volume claim templates use stable labels with no chart or version label. The useless `helm.sh/resource-policy: keep` annotation is gone; `postgres.persistentVolumeClaimRetentionPolicy` (default `Retain`) keeps the claim. The Postgres container has its own security context and `postgres.image.pullPolicy`; `postgres.image` is split into `repository`, `tag` and `pullPolicy`. See [Upgrading to 0.10.0](#upgrading-to-0100). |
| `0.11.0` | Web pod, fetch Jobs and Postgres run as a ServiceAccount with no token mounted. Web pod and fetch Jobs use the `RuntimeDefault` seccomp profile and a `/tmp` `emptyDir`, and get only `DATABASE_URL` from the Secret. Web pod: `startupProbe`, `checksum/config` annotation, `component: web` label; the Service selects it. Job pods have their own component labels. Seed Job `ttlSecondsAfterFinished`. New values `trustedProxyHops`, `figures.contact`, `ingress.annotations`, `serviceAccount.*`, `startupProbe.*`, `fetchFigures.seedTtlSecondsAfterFinished`. See [Upgrading to 0.11.0](#upgrading-to-0110). |
| `0.12.0` | The migrate init container also reads the optional Secret key `MIGRATE_DATABASE_URL` (owner role). `DATABASE_URL`, read by the web container and the fetch Jobs, is now documented as the runtime role, a member of `efterhand_runtime`. See [Upgrading to 0.12.0](#upgrading-to-0120). |
| `0.13.0` | Optional database backup CronJob and dump claim, off by default (`backup.*`). See [Database backup](#database-backup). |
| `0.14.0` | Draft sweep CronJob, on by default, every 15 minutes (`sweepDrafts.*`). See [Draft sweep](#draft-sweep). |
