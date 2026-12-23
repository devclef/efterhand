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
