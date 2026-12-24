{{/*
Expand the name of the chart.
*/}}
{{- define "efterhand.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Create a default fully qualified app name.
We truncate at 63 chars because some Kubernetes name fields are limited to this
(by the DNS naming spec). If release name contains chart name it is used as a
full name.
*/}}
{{- define "efterhand.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- $name := default .Chart.Name .Values.nameOverride }}
{{- if contains $name .Release.Name }}
{{- .Release.Name | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}
{{- end }}

{{/*
Create chart name and version as used by the chart label.
*/}}
{{- define "efterhand.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Common labels applied to every resource.
*/}}
{{- define "efterhand.labels" -}}
helm.sh/chart: {{ include "efterhand.chart" . }}
{{ include "efterhand.selectorLabels" . }}
{{- if .Chart.AppVersion }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
{{- end }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end }}

{{/*
Selector labels. Stable across upgrades — never add version-dependent labels
here, or Deployment selectors become immutable-field conflicts.
*/}}
{{- define "efterhand.selectorLabels" -}}
app.kubernetes.io/name: {{ include "efterhand.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{/*
Selector labels for the bundled Postgres workload. Distinct from the web
selector labels so the StatefulSet, its Service and PVC never match the web
pods. Stable across upgrades — never add version-dependent labels here.
*/}}
{{- define "efterhand.postgres.selectorLabels" -}}
app.kubernetes.io/name: {{ include "efterhand.name" . }}-postgres
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{/*
Common labels for the bundled Postgres workload (StatefulSet, Service, PVC).
Mirrors efterhand.labels but carries the Postgres selector labels so Postgres
resources are labelled distinctly from the web workload.
*/}}
{{- define "efterhand.postgres.labels" -}}
helm.sh/chart: {{ include "efterhand.chart" . }}
{{ include "efterhand.postgres.selectorLabels" . }}
{{- if .Chart.AppVersion }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
{{- end }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end }}

{{/*
Stable labels for the web workload: the selector labels plus part-of and
component. No helm.sh/chart and no version, so they never change between
chart or app releases. Use them on pod templates and anything immutable.
*/}}
{{- define "efterhand.stableLabels" -}}
{{ include "efterhand.selectorLabels" . }}
app.kubernetes.io/part-of: {{ include "efterhand.name" . }}
app.kubernetes.io/component: web
{{- end }}

{{/*
Stable labels for the bundled Postgres workload. Same rule as
efterhand.stableLabels: no chart or version label. The StatefulSet's
volumeClaimTemplates are immutable, so a label there that changes with every
release would make every upgrade fail.
*/}}
{{- define "efterhand.postgres.stableLabels" -}}
{{ include "efterhand.postgres.selectorLabels" . }}
app.kubernetes.io/part-of: {{ include "efterhand.name" . }}
app.kubernetes.io/component: database
{{- end }}

{{/*
Resolve the Postgres image reference from postgres.image.repository and
postgres.image.tag. A plain string (the pre-0.10.0 form of postgres.image) is
still accepted and used as the whole reference.
*/}}
{{- define "efterhand.postgres.image" -}}
{{- $image := .Values.postgres.image -}}
{{- if kindIs "string" $image -}}
{{- $image -}}
{{- else -}}
{{- printf "%s:%s" $image.repository (toString $image.tag) -}}
{{- end -}}
{{- end }}

{{/*
Pull policy for the Postgres image. Falls back to IfNotPresent when
postgres.image is a plain string.
*/}}
{{- define "efterhand.postgres.imagePullPolicy" -}}
{{- $image := .Values.postgres.image -}}
{{- if kindIs "string" $image -}}
IfNotPresent
{{- else -}}
{{- $image.pullPolicy | default "IfNotPresent" -}}
{{- end -}}
{{- end }}

{{/*
Fail the render when a Postgres PVC retention policy field is not Retain or
Delete, the only values Kubernetes accepts.
*/}}
{{- define "efterhand.postgres.validateRetention" -}}
{{- $policy := .Values.postgres.persistentVolumeClaimRetentionPolicy -}}
{{- range $field := list "whenDeleted" "whenScaled" }}
{{- $value := toString (index $policy $field) }}
{{- if not (has $value (list "Retain" "Delete")) }}
{{- fail (printf "postgres.persistentVolumeClaimRetentionPolicy.%s must be Retain or Delete, got %q" $field $value) }}
{{- end }}
{{- end }}
{{- end }}

{{/*
Fail the render when `host` and `rpId` differ. Passkeys are bound to `rpId`,
so the Ingress host must be the same name or no passkey can be used.
*/}}
{{- define "efterhand.validateHost" -}}
{{- if ne (toString .Values.host) (toString .Values.rpId) }}
{{- fail (printf "host (%q) and rpId (%q) must be equal: passkeys are bound to rpId, so the Ingress host must match it." (toString .Values.host) (toString .Values.rpId)) }}
{{- end }}
{{- end }}

{{/*
Resolve the full container image reference. The tag falls back to the chart's
appVersion when .Values.image.tag is empty, so a release never silently uses
`latest`.
*/}}
{{- define "efterhand.image" -}}
{{- $tag := .Values.image.tag | default .Chart.AppVersion -}}
{{- printf "%s:%s" .Values.image.repository $tag -}}
{{- end }}

{{/*
Selector for the web Service. The web selector labels plus
`app.kubernetes.io/component: web`, so the Service only sends traffic to web
pods and never to a fetch Job pod. The Deployment's own selector stays
name + instance, because a Deployment selector is immutable.
*/}}
{{- define "efterhand.serviceSelectorLabels" -}}
{{ include "efterhand.selectorLabels" . }}
app.kubernetes.io/component: web
{{- end }}

{{/*
Stable labels for a fetch Job pod (CronJob runs and the seed Job). Call with
(dict "root" $ "component" "<name>"). They carry their own component, so
neither the web Service nor the web Deployment counts them as web pods.
*/}}
{{- define "efterhand.jobStableLabels" -}}
app.kubernetes.io/name: {{ include "efterhand.name" .root }}
app.kubernetes.io/instance: {{ .root.Release.Name }}
app.kubernetes.io/part-of: {{ include "efterhand.name" .root }}
app.kubernetes.io/component: {{ .component }}
{{- end }}

{{/*
Name of the ServiceAccount the web pod and the fetch Jobs run as. With
serviceAccount.create false and no name, the namespace's `default` account.
*/}}
{{- define "efterhand.serviceAccountName" -}}
{{- if .Values.serviceAccount.create -}}
{{- default (include "efterhand.fullname" .) .Values.serviceAccount.name -}}
{{- else -}}
{{- default "default" .Values.serviceAccount.name -}}
{{- end -}}
{{- end }}

{{/*
A value as a non-negative whole number in plain digits, or a failed render.
Call with (dict "name" "<value path>" "value" <value>). Numbers from a values
file arrive as float64, so they are checked and printed through int64 (a
plain toString would print 1000000 as 1e+06). Strings must be digits only.
*/}}
{{- define "efterhand.wholeNumber" -}}
{{- $v := .value -}}
{{- if or (kindIs "float64" $v) (kindIs "int" $v) (kindIs "int64" $v) -}}
{{- if or (lt (float64 $v) 0.0) (ne (float64 $v) (float64 (int64 $v))) -}}
{{- fail (printf "%s must be a non-negative whole number, got %v" .name $v) -}}
{{- end -}}
{{- int64 $v -}}
{{- else if regexMatch "^[0-9]+$" (toString $v) -}}
{{- toString $v -}}
{{- else -}}
{{- fail (printf "%s must be a non-negative whole number, got %q" .name (toString $v)) -}}
{{- end -}}
{{- end }}
