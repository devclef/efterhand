# Database backup and restore

Sealed letters live in one PostgreSQL database. This runbook covers the
chart's backup CronJob, a backup taken by hand, getting a dump off the cluster,
restoring into an empty database, and the checks to run after a restore.

Names used below:

| Placeholder | Meaning |
|---|---|
| `<ns>` | Namespace of the release. |
| `<fullname>` | The chart's full name: the release name, or `<release>-efterhand` when the release name does not contain `efterhand`. A release named `efterhand` has full name `efterhand`. |
| `postgres-0` | The bundled Postgres pod. The StatefulSet is named after `postgres.service.name` (default `postgres`). |
| `<owner>` | The owner role: the role in `MIGRATE_DATABASE_URL` (or `DATABASE_URL` on a single-role install). It owns every table and trigger. On the bundled Postgres this is usually `postgres`. |
| `<db>` | The database name in those URLs. |

## Dumps hold every letter's server secret

A dump holds every row of `letters` and `letter_drafts`, including
`server_secret`. That secret is the time lock: the server releases it only after
`opens_at`. Anyone with a dump and a letter's backup key card (or passkey) can
open that letter before its opening date. A dump also holds every sealed
envelope and every encrypted recall answer.

Protect every dump like the database itself:

- Keep dumps only on storage with the same access rules as the database
  volume, or stricter. Encrypt any copy that leaves the cluster.
- Never commit a dump, attach one to an issue or pull request, or send one in
  chat or email.
- Delete local copies (laptop, `/tmp` in a pod) once they are stored where
  they belong.
- The backup pod reads one connection string with the owner role's password.
  Never paste that URL into a shell history or a log.

## Turn on the backup CronJob

The CronJob is off by default. Turn it on in the values your GitOps repository
passes to the chart:

```yaml
backup:
  enabled: true
  schedule: "30 3 * * *"      # 03:30 every day
  timeZone: "Etc/UTC"
  retention: 7                 # dump files kept; at least 1
  databaseUrlSecretKey: MIGRATE_DATABASE_URL
  storage:
    storageClassName: ""       # empty: cluster default
    size: 5Gi
    existingClaim: ""          # set to write to a claim you made, for example off-cluster storage
  resources: {}
```

What the chart does with these values (full list in the chart README,
[Database backup](../deploy/helm/efterhand/README.md#database-backup)):

- Renders the CronJob `<fullname>-backup`. Each run writes one
  `pg_dump -Fc` file, `efterhand-<UTC stamp>.dump`, under `/backups`. It checks
  the file with `pg_restore --list` before it renames it, and only then removes
  the oldest dumps beyond `retention`.
- Uses `postgres.image`, so `pg_dump` matches the server's major version.
- Reads one key from `existingSecret`: `backup.databaseUrlSecretKey`. Keep the
  default `MIGRATE_DATABASE_URL`. The runtime role cannot read every table, so a
  dump taken as that role fails. On a single-role install with no
  `MIGRATE_DATABASE_URL` in the Secret, set it to `DATABASE_URL`.
- Without `storage.existingClaim`, renders the claim `<fullname>-backup` with
  `helm.sh/resource-policy: keep`. That claim lives in the same cluster. It does
  not protect against losing the cluster or the namespace. For that, point
  `storage.existingClaim` at a claim on storage outside the cluster, or copy
  dumps off regularly (see below).

Check that a run worked:

```sh
kubectl -n <ns> get cronjob <fullname>-backup
kubectl -n <ns> get pods -l app.kubernetes.io/component=backup
kubectl -n <ns> logs <pod name>
# wrote efterhand-20270101T033000Z.dump (123456 bytes)
```

The log holds only file names and sizes. A failed run is not retried; the next
scheduled run tries again.

## Take a backup by hand before an upgrade

Take one before every chart or app upgrade that adds a migration. Two ways:

**From the CronJob** (needs `backup.enabled: true`). The dump lands on the
backup claim with the others:

```sh
kubectl -n <ns> create job --from=cronjob/<fullname>-backup <fullname>-backup-manual-$(date -u +%Y%m%d%H%M)
kubectl -n <ns> wait --for=condition=complete --timeout=15m job/<fullname>-backup-manual-<stamp>
kubectl -n <ns> logs job/<fullname>-backup-manual-<stamp>
```

A manual job counts toward `retention` like a scheduled one, so it can push the
oldest dump out.

**With `kubectl exec`** (works with the CronJob off). The dump is streamed
straight to a file on your machine. Do not use `-t`: a terminal would corrupt
the binary stream.

```sh
umask 077
kubectl -n <ns> exec postgres-0 -- pg_dump -U <owner> -Fc -d <db> > efterhand-before-upgrade.dump
pg_restore --list efterhand-before-upgrade.dump > /dev/null && echo "dump is readable"
```

Inside the bundled Postgres pod, `psql` and `pg_dump` connect over the local
socket with no password. For an external database, run the same `pg_dump`
against `MIGRATE_DATABASE_URL` from a machine that can reach it.

Record the row counts at the same moment, so a restore can be checked against
them later (the query is under [Checks after a restore](#checks-after-a-restore)):

```sh
kubectl -n <ns> exec -i postgres-0 -- psql -X -U <owner> -d <db> < counts.sql > counts-before-upgrade.txt
```

## Copy a dump off the backup volume

No pod mounts the backup claim between runs. Start a short-lived pod that
mounts it, copy the files out, then delete the pod. The pod uses the Postgres
image (it has `tar`, which `kubectl cp` needs) and the same uid as the backup
job.

```sh
kubectl -n <ns> apply -f - <<'EOF'
apiVersion: v1
kind: Pod
metadata:
  name: efterhand-backup-reader
spec:
  restartPolicy: Never
  automountServiceAccountToken: false
  securityContext:
    runAsNonRoot: true
    runAsUser: 999
    runAsGroup: 999
    fsGroup: 999
    seccompProfile:
      type: RuntimeDefault
  containers:
    - name: reader
      image: postgres:17-alpine
      command: ["sleep", "3600"]
      securityContext:
        allowPrivilegeEscalation: false
        readOnlyRootFilesystem: true
        capabilities:
          drop: ["ALL"]
      volumeMounts:
        - name: backups
          mountPath: /backups
          readOnly: true
  volumes:
    - name: backups
      persistentVolumeClaim:
        claimName: <fullname>-backup    # or your backup.storage.existingClaim
        readOnly: true
EOF
kubectl -n <ns> wait --for=condition=Ready pod/efterhand-backup-reader
kubectl -n <ns> exec efterhand-backup-reader -- ls -l /backups
umask 077
kubectl -n <ns> cp efterhand-backup-reader:/backups/efterhand-<stamp>.dump ./efterhand-<stamp>.dump
kubectl -n <ns> delete pod efterhand-backup-reader
pg_restore --list ./efterhand-<stamp>.dump > /dev/null && echo "dump is readable"
```

The claim is `ReadWriteOnce`. If the reader pod stays `Pending`, a backup run
may hold the volume on another node; wait for it to finish and try again. Use
the same `postgres.image` tag as the chart. Store the copy as described in
[Dumps hold every letter's server secret](#dumps-hold-every-letters-server-secret).

## Restore into an empty database

`pg_restore` must run into a database with no Efterhand tables. Two cases:

- **The database is gone** (lost volume, new cluster). Install the chart with
  `replicaCount: 0`, so the web pod's migrate init container does not create
  empty tables first. The bundled Postgres starts with only the `postgres`
  database and role.
- **The database still exists** and you want to go back to a dump. Restore into
  a new database name on the same server, check it, then point the Secret at
  it. Sealed tables cannot be emptied (their triggers refuse `DELETE` and
  `TRUNCATE`), and the old database is evidence until the new one checks out.

### 1. Stop writes

```sh
kubectl -n <ns> scale deployment/<fullname> --replicas=0
kubectl -n <ns> patch cronjob <fullname>-fetch-figures -p '{"spec":{"suspend":true}}'
kubectl -n <ns> patch cronjob <fullname>-backup -p '{"spec":{"suspend":true}}'   # if enabled
```

With the GitOps repository in charge, set `replicaCount: 0` there instead, or
Fleet scales the Deployment back up. The fetch and backup CronJobs are reset to
unsuspended by the next sync, which is fine once the restore is done.

### 2. Create the roles and the empty database

Run as a superuser on the target server (`postgres` on the bundled one). Roles
belong to the server, not to the database, so on a new server they must be
created before the restore. The dump grants rights to `efterhand_runtime`; a
restore without that role fails at the first `GRANT` and, with
`--single-transaction`, leaves the database empty.

```sh
kubectl -n <ns> exec -i postgres-0 -- psql -X -v ON_ERROR_STOP=1 -U postgres <<'SQL'
-- Skip any role that already exists on this server.
CREATE ROLE efterhand_runtime NOLOGIN;
CREATE ROLE efterhand_app LOGIN PASSWORD '<new app password>';
GRANT efterhand_runtime TO efterhand_app;
-- Only when the owner is not the superuser:
-- CREATE ROLE <owner> LOGIN CREATEROLE PASSWORD '<owner password>';
CREATE DATABASE <new db> OWNER <owner>;
SQL
```

Pipe the SQL in on stdin, as above, so the passwords do not land in the shell
history of the pod. Use the passwords the Secret will hold.

### 3. Restore

Stream the dump into the Postgres pod on stdin, as the owner role. The dump
never touches the pod's disk.

**Same owner role name as the source** (the usual case). Ownership in the dump
is kept:

```sh
kubectl -n <ns> exec -i postgres-0 -- \
  pg_restore -U <owner> --exit-on-error --single-transaction -d <new db> < efterhand-<stamp>.dump
echo "exit code: $?"
```

**Different owner role name** (for example the source owner was
`efterhand_owner` and the new server uses `postgres`). Add `--no-owner`, so
every object is owned by the role that runs the restore. The grants to
`efterhand_runtime` are still restored, so that role must exist:

```sh
kubectl -n <ns> exec -i postgres-0 -- \
  pg_restore -U <owner> --no-owner --exit-on-error --single-transaction -d <new db> < efterhand-<stamp>.dump
echo "exit code: $?"
```

`--exit-on-error` stops at the first error, and `--single-transaction` rolls the
whole restore back when that happens. A restore is either complete or leaves the
database empty. Exit code `0` means it is complete. On an error, fix the cause
(usually a missing role), and run the same command again: the database is still
empty.

The dump includes the `drizzle.__drizzle_migrations` journal. When the web pod
starts, its migrate init container sees every migration as applied and changes
nothing.

### 4. Point the app at the restored database and start it

Update `MIGRATE_DATABASE_URL` and `DATABASE_URL` in `existingSecret` to the new
database name (and new passwords, if any). Then:

```sh
kubectl -n <ns> scale deployment/<fullname> --replicas=1     # or set replicaCount: 1 in GitOps
kubectl -n <ns> logs deployment/<fullname> -c migrate
# Migrations applied. Database is up to date.
kubectl -n <ns> patch cronjob <fullname>-fetch-figures -p '{"spec":{"suspend":false}}'
kubectl -n <ns> patch cronjob <fullname>-backup -p '{"spec":{"suspend":false}}'   # if enabled
```

Run the checks below before turning traffic back on, or right after.

## Checks after a restore

Run both queries as the owner role against the restored database, and keep the
output with the restore record.

### Immutability triggers

The migrations in `drizzle/` create these triggers. All eight must be present
and enabled (`tgenabled = 'O'`). They call `revenant_forbid_change()`, which
refuses every change to a sealed row.

| Table | Triggers | Migration |
|---|---|---|
| `letters` | `letters_forbid_change`, `letters_forbid_truncate` | `0000_sealed_letters.sql` |
| `openings` | `openings_forbid_change`, `openings_forbid_truncate` | `0000_sealed_letters.sql` |
| `figures` | `figures_forbid_change`, `figures_forbid_truncate` | `0002_figures.sql` |
| `figure_fetch_runs` | `figure_fetch_runs_forbid_change`, `figure_fetch_runs_forbid_truncate` | `0002_figures.sql` |

`letter_drafts` has no trigger on purpose: drafts are deleted once sealed or
expired.

```sql
SELECT c.relname AS table_name, t.tgname, t.tgenabled
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND NOT t.tgisinternal
ORDER BY 1, 2;
```

If any row is missing or `tgenabled` is not `O`, do not start the app on this
database. Restore again from the dump; never re-create triggers by hand on a
database holding letters.

### Row counts

Save this as `counts.sql`. Run it against the source (if it still exists, or the
counts you recorded at backup time) and against the restored database. Every
count must match.

```sql
SELECT 'letters' AS t, count(*) FROM letters
UNION ALL SELECT 'openings', count(*) FROM openings
UNION ALL SELECT 'letter_drafts', count(*) FROM letter_drafts
UNION ALL SELECT 'figures', count(*) FROM figures
UNION ALL SELECT 'figure_fetch_runs', count(*) FROM figure_fetch_runs
UNION ALL SELECT 'drizzle.__drizzle_migrations', count(*) FROM drizzle.__drizzle_migrations
ORDER BY 1;
```

```sh
kubectl -n <ns> exec -i postgres-0 -- psql -X -U <owner> -d <new db> < counts.sql
```

A dump taken by the CronJob while the site is live can hold a few rows fewer
than the source has now, because writes went on after the dump. Compare against
counts taken at the same moment as the dump, or stop writes first.

### Grants

The runtime role must have the grants from `0005_runtime_role.sql`:

```sql
SELECT grantee, table_name, string_agg(privilege_type, ',' ORDER BY privilege_type)
FROM information_schema.role_table_grants
WHERE grantee = 'efterhand_runtime'
GROUP BY 1, 2 ORDER BY 2;
```

Expected: `INSERT,SELECT` on `letters`, `openings`, `figures` and
`figure_fetch_runs`, and `DELETE,INSERT,SELECT` on `letter_drafts`.

## Tested restore

Run on 2026-12-24 in a throwaway setup. Docker was not available on the test
machine, so two local PostgreSQL 17.12 servers were started from unpacked
binaries instead: the server from the `@embedded-postgres/linux-x64`
17.12.0-beta.19 npm package, and `psql`, `pg_dump` and `pg_restore` from the
PGDG `postgresql-client-17` 17.12 package. Server A (port 55432) is the source;
server B (port 55433) starts empty. Both were made with `initdb -A trust` and
listen on 127.0.0.1 only. The migrations were applied with the repository's own
`scripts/migrate.mjs`. Every row is fake. Paths are shortened to the test
folder. What was not tested: the CronJob itself in a cluster, `kubectl exec`
and `kubectl cp`, and a Postgres pod from `postgres:17-alpine`. Those are left
for the owner on the first real install.

### Source: migrate and add fake rows

```text
$ postgres --version
postgres (PostgreSQL) 17.12

$ psql -X -q -p 55432 -U postgres -c "CREATE ROLE efterhand_owner LOGIN CREATEROLE" -c "CREATE DATABASE efterhand OWNER efterhand_owner"

$ MIGRATE_DATABASE_URL=postgres://efterhand_owner@127.0.0.1:55432/efterhand node scripts/migrate.mjs
Migrations applied. Database is up to date.

$ psql -X -q -p 55432 -U efterhand_owner -d efterhand -c "CREATE ROLE efterhand_app LOGIN" -c "GRANT efterhand_runtime TO efterhand_app"
```

The fake rows were inserted as `efterhand_app`, the runtime login role:

```sql
INSERT INTO letters (id, envelope, envelope_hash, sealed_at, opens_at, server_secret) VALUES
 ('FAKEtestLetterAAAAAAAA', '{"fake":"envelope 1"}', repeat('a', 64), '2026-01-01T00:00:00Z', '2027-01-01T00:00:00Z', decode(repeat('00', 32), 'hex')),
 ('FAKEtestLetterBBBBBBBQ', '{"fake":"envelope 2"}', repeat('b', 64), '2026-02-01T00:00:00Z', '2027-02-01T00:00:00Z', decode(repeat('11', 32), 'hex'));
INSERT INTO openings (letter_id, ciphertext, nonce) VALUES
 ('FAKEtestLetterAAAAAAAA', '\x66616b65', decode(repeat('22', 12), 'hex'));
INSERT INTO letter_drafts (id, server_secret) VALUES
 ('FAKEtestDraftCCCCCCCCg', decode(repeat('33', 32), 'hex'));
INSERT INTO figures (metric_id, value, unit, region, period, source, series_id, source_url, retrieved_at) VALUES
 ('fake-metric', 1.234, 'FAKE unit', 'FAKE region', '2026-01', 'FAKE source', 'FAKE_SERIES', 'https://example.invalid/fake', '2026-01-02T00:00:00Z'),
 ('fake-metric', 5.678, 'FAKE unit', 'FAKE region', '2026-02', 'FAKE source', 'FAKE_SERIES', 'https://example.invalid/fake', '2026-02-02T00:00:00Z');
INSERT INTO figure_fetch_runs (run_started_at, metric_id, outcome, added, revisions, reason) VALUES
 ('2026-02-02T00:00:00Z', 'fake-metric', 'stored', 1, 0, 'fake run');
```

Counts on the source (`counts.sql`):

```text
              t               | count
------------------------------+-------
 drizzle.__drizzle_migrations |     6
 figure_fetch_runs            |     1
 figures                      |     2
 letter_drafts                |     1
 letters                      |     2
 openings                     |     1
(6 rows)
```

### Dump

```text
$ pg_dump -Fc --dbname postgres://efterhand_owner@127.0.0.1:55432/efterhand --file backups/efterhand-test.dump

$ pg_restore --list backups/efterhand-test.dump | grep -c .
67
```

### Restore into an empty server, roles first, owners kept

```text
$ psql -X -q -v ON_ERROR_STOP=1 -p 55433 -U postgres -c "CREATE ROLE efterhand_owner LOGIN CREATEROLE" -c "CREATE ROLE efterhand_runtime NOLOGIN" -c "CREATE ROLE efterhand_app LOGIN" -c "GRANT efterhand_runtime TO efterhand_app" -c "CREATE DATABASE efterhand OWNER efterhand_owner"

$ pg_restore --exit-on-error --single-transaction --dbname postgres://efterhand_owner@127.0.0.1:55433/efterhand backups/efterhand-test.dump
exit code: 0
```

Triggers on the restored database:

```text
    table_name     |              tgname               | tgenabled
-------------------+-----------------------------------+-----------
 figure_fetch_runs | figure_fetch_runs_forbid_change   | O
 figure_fetch_runs | figure_fetch_runs_forbid_truncate | O
 figures           | figures_forbid_change             | O
 figures           | figures_forbid_truncate           | O
 letters           | letters_forbid_change             | O
 letters           | letters_forbid_truncate           | O
 openings          | openings_forbid_change            | O
 openings          | openings_forbid_truncate          | O
(8 rows)
```

Counts on the restored database, the same as the source:

```text
              t               | count
------------------------------+-------
 drizzle.__drizzle_migrations |     6
 figure_fetch_runs            |     1
 figures                      |     2
 letter_drafts                |     1
 letters                      |     2
 openings                     |     1
(6 rows)
```

Sealed rows still cannot change, and the runtime grants came back:

```text
$ psql -p 55433 -U efterhand_app -d efterhand -c "UPDATE letters SET envelope = 'x'"
ERROR:  permission denied for table letters
exit code: 1

$ psql -p 55433 -U efterhand_owner -d efterhand -c "DELETE FROM letters"
ERROR:  revenant: DELETE on letters is not allowed; sealed records are immutable
CONTEXT:  PL/pgSQL function revenant_forbid_change() line 3 at RAISE
exit code: 1

      grantee      |    table_name     |      string_agg
-------------------+-------------------+----------------------
 efterhand_runtime | figure_fetch_runs | INSERT,SELECT
 efterhand_runtime | figures           | INSERT,SELECT
 efterhand_runtime | letter_drafts     | DELETE,INSERT,SELECT
 efterhand_runtime | letters           | INSERT,SELECT
 efterhand_runtime | openings          | INSERT,SELECT
(5 rows)
```

The migrator finds nothing to do on the restored database. The two notices come
from drizzle's own `IF NOT EXISTS` for its journal; the driver prints each as an
object, shortened here to one line:

```text
$ MIGRATE_DATABASE_URL=postgres://efterhand_owner@127.0.0.1:55433/efterhand node scripts/migrate.mjs
NOTICE 42P06: schema "drizzle" already exists, skipping
NOTICE 42P07: relation "__drizzle_migrations" already exists, skipping
Migrations applied. Database is up to date.
```

### Restore with `--no-owner` under a differently named owner

```text
$ psql -X -q -v ON_ERROR_STOP=1 -p 55433 -U postgres -c "CREATE ROLE other_owner LOGIN" -c "CREATE DATABASE efterhand_b OWNER other_owner"

$ pg_restore --no-owner --exit-on-error --single-transaction --dbname postgres://other_owner@127.0.0.1:55433/efterhand_b backups/efterhand-test.dump
exit code: 0

 tableowner  | count
-------------+-------
 other_owner |     5
(1 row)

 triggers
----------
        8
(1 row)
```

Counts matched the source (2, 1, 1, 2, 1 and 6 rows, as above).

### Restore from stdin, as `kubectl exec -i` feeds it

```text
$ pg_restore --exit-on-error --single-transaction --dbname postgres://efterhand_owner@127.0.0.1:55433/efterhand_d < backups/efterhand-test.dump
exit code: 0
```

Counts matched the source.

### A failed restore leaves the database empty

With `efterhand_runtime` dropped from server B first:

```text
$ pg_restore --exit-on-error --single-transaction --dbname postgres://efterhand_owner@127.0.0.1:55433/efterhand_c backups/efterhand-test.dump
pg_restore: error: could not execute query: ERROR:  role "efterhand_runtime" does not exist
Command was: GRANT USAGE ON SCHEMA public TO efterhand_runtime;
exit code: 1

$ psql -X -p 55433 -U efterhand_owner -d efterhand_c -c "SELECT count(*) AS public_tables FROM pg_tables WHERE schemaname = 'public'"
 public_tables
---------------
             0
(1 row)
```
