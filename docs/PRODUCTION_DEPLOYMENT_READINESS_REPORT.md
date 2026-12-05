# DEGEMS Production Deployment Readiness

## Status

**Deployment configuration is consolidated. Production deployment is not yet cleared.**
Environment-specific dependencies and operational work listed at the end remain blockers.

## Architecture

```text
Internet
   |
   v
NGINX (only public ingress: 80/443)
  - TLS termination; externally provisioned DNS-01 certificate
  - HTTP-to-HTTPS redirect, security headers, gzip, limits, JSON access logs
   |
   +---- storefront.degems.com --> Storefront :3000
   +---- admin.degems.com ------> Admin :3000
   +---- dispatch.degems.com ---> Dispatch :3000
   +---- api.degems.com --------> API :3000 ----> External PostgreSQL
   |
   +---- internal observability network
          Prometheus --> API metrics, blackbox probes, optional host exporters
          Grafana --> Prometheus
          Prometheus --> Alertmanager --> configured on-call webhook
```

PostgreSQL is external and is not included in either Compose file. Only Nginx publishes public ports. Grafana is bound to host loopback port 3001 for operator access (use an SSH tunnel); Prometheus and Alertmanager have no published host ports.

## Phase 1 — Container asset inventory

| Existing asset | Classification | Action |
|---|---|---|
| `Dockerfile.storefront`, `Dockerfile.admin`, `Dockerfile.dispatch`, `apps/api/Dockerfile` | Replace | Replaced by the four Node 22 Dockerfiles in `docker/`; CI and production Compose now point to the replacements. |
| `Dockerfile.ui` | Delete | Generic legacy build path replaced by four explicit app images. |
| `docker-compose.yml` | Delete | Duplicate stack replaced by production and observability Compose definitions. |
| `docker-compose.production.yml` | Keep / replace contents | Standard production stack; no database service. |
| `deploy/nginx.conf.template`, `deploy/nginx.production.conf.template` | Delete | Replaced by standalone `nginx/nginx.conf` and its shared proxy include. |
| `deploy/certs/` | Keep | Certificate mount location only. Keep keys out of Git and image build contexts. |
| `monitoring/prometheus.yml`, `monitoring/alerts.yml` | Keep / replace contents | API metrics, blackbox probes, exporters and alert rules. |
| Grafana datasource and dashboard provisioning | Keep | Existing provisioning retained and the operations dashboard is extended. |
| `monitoring/alertmanager.yml`, `monitoring/blackbox.yml` | New | Add alert delivery configuration and HTTP health probing. |
| Helm/Kubernetes manifests | None found | No charts or Kubernetes deployment manifests were present in the repository inventory. |

### Removed assets

- `Dockerfile.storefront`
- `Dockerfile.admin`
- `Dockerfile.dispatch`
- `Dockerfile.ui`
- `apps/api/Dockerfile`
- `docker-compose.yml`
- `deploy/nginx.conf.template`
- `deploy/nginx.production.conf.template`

No application source, Prisma schema, or migration was removed or changed for this deployment work.

## Phase 2 — Container standardization

Created:

- `docker/storefront.Dockerfile`
- `docker/admin.Dockerfile`
- `docker/dispatch.Dockerfile`
- `docker/api.Dockerfile`

Each image uses Node 22, pnpm 10.28.2, dependency/build/runtime stages, Next standalone output, a minimal Debian slim runtime with OpenSSL, the unprivileged `node` user, port 3000, and a process health check. Dependencies are installed before source is copied for build-cache reuse. Prisma client generation is build-time only; no `DATABASE_URL` is passed to Docker builds and no database connection is needed to build an image. Runtime database configuration is loaded by the API from a protected environment file.

CI and image publishing workflows now use the standardized Dockerfiles. The obsolete Docker assets and duplicate Compose file were removed only after their references were migrated.

## Phase 3–4 — Nginx reverse proxy

`nginx/nginx.conf` is a standalone Nginx configuration. `nginx/conf.d/proxy-common.conf` contains the shared websocket, forwarding, timeout, and response-buffer directives.

- Exact virtual hosts: `storefront.degems.com`, `admin.degems.com`, `dispatch.degems.com`, `api.degems.com`.
- TLS 1.2/1.3 termination, HTTP redirect, unknown-host rejection, HSTS and security headers.
- gzip enabled. The selected stock Nginx image has no Brotli module; Brotli is not enabled.
- General per-IP and API rate limits, connection limits, request/response buffering, and 60-second proxy timeouts.
- Docker DNS resolution is configured dynamically for application upstreams so container address changes do not require a static IP.
- Websocket upgrade forwarding and `X-Request-ID` propagation.
- Nginx JSON access logs go to stdout; error logs go to stderr.
- Nginx `/healthz` is a process check. Individual app checks are monitored directly by Prometheus.
- The public API vhost returns 404 for `/api/metrics`; Prometheus scrapes the API container directly over the Compose network using a bearer token.

### TLS and Let's Encrypt

Nginx mounts `deploy/certs/fullchain.pem` and `deploy/certs/privkey.pem`. The certificate must cover all four configured hostnames. DNS-01 issuance and renewal are deliberately external to Nginx/Compose: use an ACME client with the DNS provider's credentials, write renewed files into the mounted certificate location, then reload Nginx. HTTP-01 is not needed. A valid certificate must exist before Nginx starts.

## Phase 5 and 7 — Observability and scrape configuration

`docker-compose.production.yml` includes Prometheus, Grafana, Alertmanager, and the blackbox exporter. Node Exporter and cAdvisor are optional under the `host-metrics` profile; cAdvisor requires privileged host access and should only be enabled after host-security review.

`docker-compose.observability.yml` runs the same monitoring stack separately when the application stack is deployed independently. It attaches to the existing `degems-app` network. **Do not run it alongside `docker-compose.production.yml`**; the production file already includes the observability services and both files bind Grafana to the same loopback port.

- Prometheus retains up to 15 days / 8 GB of metrics.
- API scrape uses the existing bearer-protected `/api/metrics` endpoint.
- Blackbox probes cover the Nginx health endpoint and each application's health endpoint.
- Node Exporter and cAdvisor targets are configured but their services are profile-gated.
- Grafana datasource and dashboard providers are provisioned from `monitoring/grafana/provisioning/`; the `DEGEMS Operations` dashboard uses the API metrics and probes.
- Alertmanager sends alerts to the URL provided through the protected `alertmanager_webhook_url` secret. Configure a webhook receiver compatible with Alertmanager before relying on notifications.
- No PostgreSQL exporter is included; the database is external and not deployed by this repository.

## Phase 6 — Metrics inventory and exposure

### Existing API metrics

The API uses `prom-client`, a private registry, and authenticated `GET /api/metrics`. Every one of the 62 current API route modules wraps handlers with `instrumentHttpHandler`, which records:

- `ecommerce_http_requests_total{method,route,status}`
- `ecommerce_http_request_duration_seconds{method,route,status}`
- Default Node.js process/runtime metrics

Existing business/state metrics include:

- Checkout identity/onboarding: `checkout_onboarding_total`
- Order state entries and current counts: `ecommerce_orders_total`, `ecommerce_orders_current`
- Payment state entries and current counts: `ecommerce_payments_total`, `ecommerce_payments_current`
- Inventory reservation events/current state: `inventory_reservations_total`, `inventory_reservations_current`
- Active guest carts: `active_guest_carts`
- Notification job counts and queue age: `ecommerce_notification_jobs`, `ecommerce_notification_oldest_age_seconds`

Database-backed gauges are refreshed on each scrape, so their scrape interval creates read load on the external database.

### Coverage gaps

- Storefront, Admin, and Dispatch do not expose application request/response counters or histograms. Blackbox probing exposes availability and probe latency only. Nginx logs contain request/upstream status and duration, but are not converted into Prometheus metrics.
- Checkout route request rates and order/payment/reservation state are measurable, but there are no dedicated counters for payment attempts/failures, coupon redemptions, returns, reviews, dispatch actions, fulfillment operations, or administrative operation classes.
- The Admin and Dispatch operational actions are served by API routes; route-level HTTP metrics exist, but business-action metrics do not.

These are explicit coverage limitations, not assumed metrics. Adding application instrumentation was not included because this is deployment/observability configuration and should not alter application behavior without a separate scoped change.

## Phase 8 — Logging architecture

- Containers use the `json-file` driver with 10 MB rotation and five files; logs are emitted through container stdout/stderr.
- Nginx emits structured JSON access logs including request ID, status, upstream status, and timing.
- Application code currently uses ordinary `console` output in some error paths; there is no repository-wide JSON logger, consistent structured context, or log collector.
- The reverse proxy creates and forwards `X-Request-ID`, but the application does not currently bind it to structured log records. Correlation is therefore only available in proxy logs unless the app logger is updated.
- Database audit/event records are distinct from container logs: administrative audit events, payment/reconciliation records, fulfillment events, and notification state are persisted in PostgreSQL by application code.
- Do not log credentials, authorization headers, payment secrets, or customer data. Restrict host access to rotated container logs and monitor disk usage.
- No ELK or Loki stack is introduced.

## Phase 9 — Tracing assessment

**Tracing Not Required Yet.** The current deployment is a single API process plus three Next.js frontends, with Prometheus route latency, status, and availability metrics already available. No OpenTelemetry SDK or exporter is present. Start with the configured metrics and request IDs; add OpenTelemetry only if cross-service latency attribution or production incidents show a concrete need.

## Phase 10 — Failure recovery analysis

| Failure | What breaks | What remains |
|---|---|---|
| Storefront | Storefront pages and customer flows through that UI return errors. | Admin, Dispatch, API, PostgreSQL, and their existing records continue. |
| Admin | Administrative UI and operator actions initiated from it are unavailable. | Storefront, Dispatch, API, PostgreSQL, customer flows, and committed records continue. |
| Dispatch | Rider/dispatch UI actions are unavailable. | Storefront, Admin, API, PostgreSQL, and already-committed fulfillment state continue. |
| API | All database-backed reads/writes and API-mediated UI actions fail; payment webhooks/reconciliation cannot be processed by the API while it is down. | Frontend processes and static app shells may respond; PostgreSQL data and external payment-provider records survive an API container restart. |
| External PostgreSQL | Database-backed API health fails and all dependent reads/writes stop. | Nginx and frontend processes can remain running; external provider systems and any already-durable database state remain outside Compose. Recovery depends on the external database service and its recovery plan. |

### Data-loss questions

The repository persists orders, payment state/attempts/reconciliation, inventory reservations, coupon redemptions, return requests, reviews, audit events, and fulfillment events in PostgreSQL. Order creation updates order, stock/reservation, coupon, and notification state transactionally; fulfillment and administrative return decisions also use database transactions. A frontend/API container restart does not erase a transaction already committed to PostgreSQL.

| Data | Container restart alone | Database/provider caveat |
|---|---|---|
| Orders | Committed orders are not stored in the application container. Failed/in-flight requests may not commit; order placement uses an idempotency key. | External PostgreSQL loss, failed recovery, or a request that never commits can lose an order. |
| Payments | API payment state is persisted in PostgreSQL; Paystack state exists independently at the provider. | Provider success and database update can be temporarily out of sync. Webhook/reconciliation paths exist, but Compose does not schedule them; provider retry and external reconciliation operations must be verified. |
| Inventory | Transactional database updates prevent a process restart from leaving a partially committed transaction. | Database recovery/restore and unresolved in-flight transaction outcomes require operational controls and idempotent retry. |
| Returns | Persisted return requests and decisions survive app-container restarts. | Uncommitted requests/decisions or external database data loss do not. Provider refund completion is a separate external side effect. |
| Reviews | Persisted review records survive app-container restarts. | Uncommitted writes or external database loss do not. |
| Coupon redemptions | Redemption and order changes are persisted transactionally; a process restart does not discard a committed redemption. | Uncommitted requests and external database loss can. |
| Fulfillment events | Committed fulfillment events and related state survive app-container restarts. | Uncommitted work and external database loss can. |

In short: **none of these committed database records are lost solely because an application container restarts**. They **can** be absent if the transaction never commits or if the external database loses committed data. Payment-provider state has an additional external-side-effect/reconciliation window and is not guaranteed by Compose.

The application exposes internal endpoints for order expiry, payment reconciliation, and notification dispatch, but the Compose files do not schedule callers. Production operations must provide and monitor those schedules using the existing authenticated endpoints; no worker or business code is added here.

## Phase 11 — Production deployment configuration

`docker-compose.production.yml` defines Nginx, Storefront, Admin, Dispatch, API, Prometheus, Grafana, Alertmanager, and the blackbox exporter, with optional Node Exporter/cAdvisor. It includes health checks, restart policies, named persistent monitoring volumes, application/observability networks, log rotation, and dependency ordering. PostgreSQL is external. Only Nginx publishes public ports; Grafana is loopback-only for operators.

Use Docker Compose v2.24 or newer for the required `env_file.required` behavior.

Required deployment values (supply through an untracked, protected `.env.production`):

- `BACKEND_API_URL=https://api.degems.com`
- `STOREFRONT_URL=https://storefront.degems.com`
- `API_NEXTAUTH_URL=https://api.degems.com`
- `NEXTAUTH_ADMIN_URL=https://admin.degems.com`
- `NEXTAUTH_DISPATCH_URL=https://dispatch.degems.com`
- `NEXTAUTH_SECRET` (same configured application secret where required)
- `API_ENV_FILE` (defaults to `.env.production`; must contain `DATABASE_URL` and API/provider runtime settings)
- `METRICS_BEARER_TOKEN_FILE`, `GRAFANA_ADMIN_PASSWORD_FILE`, and `ALERTMANAGER_WEBHOOK_URL_FILE` (protected host file paths)

Use the protected env file with Compose interpolation, for example:

```sh
docker compose --env-file .env.production -f docker-compose.production.yml config
docker compose --env-file .env.production -f docker-compose.production.yml up -d --build
```

The API environment file must not be copied into an image. The example commands require valid domains, certificates, external PostgreSQL credentials, and secret files.

## Phase 12 — Verification status

Verified locally:

- Built all four production application images. Image inspection confirmed Node 22, the non-root `node` user, and configured health checks.
- Started Storefront, Admin, and Dispatch containers; all three reported healthy.
- Started the API container with valid-shaped test settings and an intentionally unavailable database; the process started and `/api/health` correctly returned 503.
- Both Compose files passed `docker compose config --quiet` using validation-only secret files.
- `promtool check config` and `promtool check rules` passed; `amtool check-config` passed.
- `nginx -t` passed with mounted TLS files. A temporary proxy test with mock backends returned the expected upstream response through all four HTTPS virtual hosts; the HTTP health endpoint and HTTPS redirect also passed.
- A monitoring integration smoke test with mock application endpoints showed the API metrics scrape and all five blackbox probes up, confirmed Prometheus-to-Alertmanager connectivity, and confirmed Grafana's Prometheus datasource health and provisioned DEGEMS dashboard.
- Grafana dashboard JSON and all Prometheus/Alertmanager/blackbox YAML files parsed successfully.

Not verified against production dependencies:

- Live PostgreSQL health/data durability, actual DEGEMS API metrics refresh, payment/provider callbacks, and scheduled internal operations.
- DNS/public routing, certificate hostname coverage and renewal, real Alertmanager webhook delivery, and production failure recovery.

## Production blockers

1. Provision and verify external production PostgreSQL, backups, restore testing, and availability objectives.
2. Supply protected runtime secrets and environment values; provision a valid DNS-01 certificate for all four required hostnames and configure DNS/firewall rules.
3. Configure and test the Alertmanager webhook receiver and operational schedules for expiry, payment reconciliation, and notification dispatch.
4. Close/accept the documented frontend request-metric and business-action metric coverage gaps before treating those metrics as production SLIs.
5. Validate live proxy routing, scrape targets, webhook delivery, and recovery behavior in the target environment.

## Final status

**DEPLOYMENT BLOCKERS IDENTIFIED** — see the five exact blockers above. Deployment configuration is prepared; production deployment is not verified until those external dependencies and checks are complete.
