# FlujoPro — AWS Architecture & Container Security Portfolio Project

> FlujoPro is a TypeScript/Express commission-tracking application used to demonstrate container hardening and practical AWS architecture decisions. The app currently runs as a local Docker demo; the AWS architecture in this README is a proposal, not a deployed environment.

## Project at a glance

[![Docker](https://img.shields.io/badge/Docker-containerized-2496ED?logo=docker&logoColor=white)](Dockerfile)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](package.json)
[![AWS](https://img.shields.io/badge/AWS-deployment%20target%20(not%20provisioned)-232F3E?logo=amazonaws&logoColor=white)](#proposed-aws-architecture-and-design-trade-offs)
[![Architecture](https://img.shields.io/badge/Architecture-single--instance%20Node.js%20%2B%20SQLite-4B5563)](#architecture-and-limitations)

FlujoPro provides a small commission-tracking interface and API. This portfolio
project focuses on the architectural transition from a simple, low-cost
single-instance application to a more durable AWS service.

| Implemented in this repository | Proposed for a future AWS deployment |
|---|---|
| TypeScript/Express app, SQLite database, and file-backed sessions | Private ECS Fargate tasks behind an HTTPS Application Load Balancer |
| Docker image and local Compose workflow with a persistent local volume | AWS WAF, managed PostgreSQL, shared sessions, and managed secrets |
| Application-level security controls, structured logs, and CI checks | Centralized operations, durable audit retention, backups, and recovery |

The current app is a demonstration, not a payment processor. It has not been
independently penetration-tested and does not claim regulatory compliance.

## Architecture at a glance

Add two diagrams here. Keep the **implemented demo** separate from the **proposed
AWS design** so readers can distinguish tested components from future work.

- **Current demo:** `docs/architecture-current.png` — local Docker deployment.
- **Proposed AWS design:** `docs/architecture-aws-proposed.png` — target
  production direction; not yet deployed.

See [Diagram guidance](#diagram-guidance) for the elements and visual conventions
to include.

## Diagram guidance

### 1. Current local demo

Show the real, implemented request and storage path:

- A browser reaches the Docker-published app at `localhost:3000`.
- One Docker container runs the Node.js/Express app, which serves the UI and API.
- The app reads/writes SQLite data and file-backed sessions under `/app/data`.
- A named Docker volume maps to `/app/data`, preserving data across local
  container recreation. Label this as local persistence, not an AWS backup.
- Mark `/healthz` as the container health check, and note that the published
  port is bound to localhost by the Compose configuration.

Use solid lines for implemented components. Show the container boundary and
the mounted-volume relationship; keep the diagram focused on one request path
and one data path.

### 2. Proposed AWS design

Show the target design as a separate diagram, with every component and
connection labeled **proposed**:

- **Ingress:** users → AWS WAF associated with an internet-facing ALB in public
  subnets → HTTPS terminated with an ACM certificate.
- **Application:** ALB → ECS Fargate tasks in private subnets. Show security
  groups allowing app traffic only from the ALB, and indicate the task count
  spans Availability Zones if that is part of the design.
- **Durable state:** app tasks → Amazon RDS for PostgreSQL for application data
  and a shared Redis-compatible service for sessions. Mark both as requiring
  application changes and data migration from SQLite/file sessions.
- **Health and static content:** show the ALB targeting a proposed `/readyz`
  endpoint. The app can continue serving the small static UI behind the ALB;
  CloudFront is an optional later optimization, not a required first step.
- **Secrets and images:** task execution role → Secrets Manager for runtime
  secrets; CI/build pipeline → ECR → ECS for container images.
- **Operations and audit:** container stdout → CloudWatch Logs. Draw the
  business-audit pipeline separately: PostgreSQL transactional outbox →
  publisher/worker → delivery stream → S3 with Object Lock. Do not imply that
  SQLite audit rows automatically reach stdout or that CloudWatch alone is
  immutable.
- **Boundaries:** draw the VPC, public/private subnets, and relevant trust
  boundaries. Label important flows (for example HTTPS to the ALB and app
  traffic from the ALB to tasks); avoid cluttering the diagram with every
  possible AWS service.

Use dashed lines or a clear “proposed” style, and include a legend. Do not
suggest the current app already has an AWS deployment, PostgreSQL/Redis
adapters, audit export, or AWS infrastructure-as-code.

## Implemented Hardening & Remaining Gaps

| Area | Before / risk identified | After / current state | Status and remaining boundary |
|---|---|---|---|
| Container build and runtime | Local dependencies and generated files could enter the image; the app needed an explicit container run model. | Multi-stage Docker build, lockfile-based dependency installation, production dependency pruning, non-root `node` runtime, health check, and `.dockerignore`. | **Implemented.** Build and runtime verified locally; the image is not itself an AWS deployment. |
| Persistent data | SQLite and file sessions live on disk and are lost if their storage is discarded. | Compose mounts a named volume at `/app/data`; both stores use that directory. | **Implemented for local Compose.** This is not a guarantee of persistence or backup when an AWS task or host is replaced. |
| Proxy and HTTPS handling | Trusting arbitrary forwarded headers could let a direct client claim a request was HTTPS. | Express trusts only the configured `TRUST_PROXY` setting (defaults to `loopback`); production HTTPS enforcement uses `req.secure`. | **Implemented in the app.** Production must set the actual trusted proxy address/subnet and restrict direct origin access. |
| Environment secrets | Development fallback credentials and secrets are present in the app for local use; production needs explicit configuration. | Production startup requires `ADMIN_PASSWORD` and `SESSION_SECRET`; real `.env` files are ignored by Git and excluded from the Docker build context. | **Implemented.** AWS Secrets Manager retrieval/injection and secret rotation are **not configured**. Supply secrets securely in the deployment environment. |
| Password storage | Stored passwords should not be plaintext or use a fast general-purpose hash. | User passwords are hashed with Node.js `scrypt` and a per-user random salt. | **Implemented.** This describes password storage; it is not a claim that all session keys or cryptographic material have a separate key-management service. |
| Request limiting | Authentication and selected API limits were applied inside Express and are local to the process. | In-memory Express limits remain in place for login, signup, and selected commission routes. | **Implemented, application-level only.** Not AWS WAF, not shared across replicas, and not DDoS mitigation. |
| Audit and operational logs | Application diagnostics need a format that container log collectors can consume. | `logger.ts` emits structured JSON to stdout; selected audit events are also written to the SQLite `audit_logs` table. | **Implemented, not immutable.** CloudWatch forwarding/retention and tamper-resistant audit storage are **not configured**; SQLite records can be changed by someone with database access. |

The “before” column describes identified deployment risks and limitations, not
a claim that a third-party audit found exploitable vulnerabilities. The “after”
column records changes present in this repository. AWS controls listed as
pending below must not be represented as completed controls.

## Proposed AWS Architecture and Design Trade-offs

This is a proposed production design, not AWS infrastructure already deployed
by this repository. For a low-cost portfolio demo, run a single task with
disposable local container storage and clearly communicate that commissions,
accounts, and sessions may reset when the task is replaced. The app is not
strictly stateless: SQLite and file sessions retain state for the lifetime of
the task. Do not use disposable storage for real customer records.

### Well-Architected design questions

These are proposed decisions for a future AWS implementation, not features
already present in the app.

#### Database schema and migrations

The current `initDatabase()` creates SQLite tables at startup and contains a
small custom `ALTER TABLE` check for the `userId` column. `BEGIN IMMEDIATE` is
used by a write transaction helper; it is not a versioned schema migration
system. The application currently has no PostgreSQL adapter.

For PostgreSQL, use versioned, reviewed migrations (for example, a focused
migration tool such as `node-pg-migrate`) and run them as a one-off deployment
step before rolling out new app tasks. Do not have every Fargate task mutate the
schema on boot: concurrent task starts, partial deployment, and application
database permissions make that harder to control. Keep application startup
limited to checking database connectivity and expected schema compatibility.
Translate SQLite types, SQL placeholders, constraints, and transaction behavior
deliberately, then migrate and verify existing data.

#### Redis sessions and connection failures

The current app uses `express-session` with `session-file-store`; it does not
use Redis. A production shared session store would require an adapter such as
`connect-redis` plus a supported Redis client. Configure bounded connection
timeouts and client-managed reconnection. Do not silently fall back to
per-process memory sessions: that would make sessions inconsistent across
tasks and disappear on task replacement.

If Redis is temporarily unavailable, keep the Node process alive, return a
controlled service-unavailable response for requests that need session
authentication, and mark the task unready while a required session dependency
is unavailable. Alert on connection failures and recovery. Choose and test
timeouts and retry limits so clients cannot hang indefinitely or overwhelm a
recovering Redis service.

#### Liveness, readiness, and ALB target health

The current `/healthz` responds with `200 {"status":"ok"}` and checks only that
the HTTP process can answer; it does not query SQLite or check sessions. It is
used for the local container health check. In the proposed AWS design, retain a
lightweight liveness check and add `/readyz` for readiness. Readiness should
check required dependencies (PostgreSQL and Redis) with strict timeouts and
return non-success when the task cannot serve authenticated application
traffic. Configure the ALB target group to check `/readyz`, and confirm that
the task security group only accepts traffic from the ALB. This target-group
configuration is not currently in the repository.

#### Static frontend delivery

Today Express serves the static frontend files from the same container as the
API. Keep that same-origin arrangement behind the ALB for an initial deployment;
it avoids adding a separate delivery path for a small portfolio app. Consider
CloudFront with a dedicated static origin only if traffic, geographic latency,
or caching needs justify it. If added, define cache rules for versioned static
assets separately from HTML and API responses, and prevent clients from
bypassing CloudFront to reach a restricted origin.

#### Session-secret rotation

The current app reads one `SESSION_SECRET` string at process startup. Changing
it and restarting tasks invalidates existing signed session cookies; stored
session records alone do not keep those cookies valid. For planned rotation,
support an overlap window using `express-session`'s secret-array behavior: put
the new secret first for signing and retain the previous secret temporarily for
validation. Roll out tasks with the overlap configuration, then remove the old
secret after the chosen transition window and verify session expiry behavior.
This dual-secret rotation flow is not implemented. Secret injection from
Secrets Manager also requires a task deployment to update the process
environment; it is not a live update to running tasks.

#### Operational logs and durable audit events

The logger writes structured JSON to stdout, which ECS can send to CloudWatch
Logs. Separately, selected application audit events are currently written to
SQLite by `createAuditLog()`; the code does not currently emit those audit rows
through the stdout logger. Do not diagram them as one pipeline.

For production, keep operational logs flowing to CloudWatch Logs. For business
audit events that must survive independently of the application database,
write the event to a PostgreSQL transactional outbox in the same transaction as
the business change. A retryable publisher can deliver outbox events to a
delivery stream and then to an S3 bucket with Object Lock configured. Monitor
delivery lag/failures and provide replay/reconciliation. Avoid making a direct
S3 SDK call in the request path the only audit record: it can fail separately
from the database transaction. Validate the selected delivery service and
bucket retention configuration together; Object Lock must be explicitly
configured and tested. This pipeline is proposed and is not implemented.

### 1. Data durability and session storage

- **Demo:** treat task-local SQLite and file sessions as ephemeral. This avoids
  provisioning a database, but task replacement can reset all app data and
  logins. Describe it as a disposable single-task demo, not a durable or
  strictly stateless service.
- **Production:** do not rely on a shared EFS mount as a drop-in production
  database for SQLite. EFS can persist files across task replacement, but it is
  a network filesystem; SQLite locking and concurrent access/deployments make
  this a poor fit for reliable database storage or multiple ECS tasks. The file
  paths could remain unchanged for a tightly controlled single-task experiment,
  but that is not the recommended production architecture and provides no
  database-level high availability.
- **Recommended migration:** move application records to a managed database
  such as Amazon RDS for PostgreSQL and sessions to a shared store such as
  Redis/ElastiCache. This requires database/session adapter changes and data
  migration; this repository currently has neither adapter. Use EFS only for
  appropriate shared file assets, not as a substitute for a production
  relational database.

### 2. HTTPS and network isolation

- Run ECS Fargate tasks in private subnets with no public IP, and allow inbound
  application traffic only from the Application Load Balancer security group.
- Place an ALB in public subnets, terminate TLS using an ACM certificate, and
  redirect HTTP to HTTPS at the ALB. Restrict origin access so clients cannot
  bypass the ALB.
- Configure `TRUST_PROXY=1` only when the ALB is the app's single trusted proxy
  hop and the task security group prevents direct/untrusted access. The app
  parses a numeric value as a hop count; alternatively, configure the exact
  trusted proxy address/subnet. Never trust arbitrary forwarded headers or use
  a hop count where untrusted network paths can reach the task.

### 3. Secret management

Use the ECS task definition's `secrets` integration with AWS Secrets Manager or
Systems Manager Parameter Store to inject `ADMIN_PASSWORD` and `SESSION_SECRET`
as environment variables at task startup. Grant the **task execution role**
only the permissions needed to retrieve the named secrets (and decrypt the
relevant KMS key if applicable). The application already reads environment
variables and does not need to call the AWS API for this pattern. Define secret
rotation and task-redeployment procedures; never bake secrets into the image,
source, or task-definition plaintext.

### 4. Abuse protection and public signup

- Associate AWS WAF with the ALB and add rate-based rules scoped to
  `/api/auth/login` (for example, a starting threshold around 100 requests per
  source IP over a selected evaluation window). Tune using observed traffic and
  false positives; WAF evaluation windows/aggregation and limits are not a
  precise per-minute guarantee. Retain application limits as defense in depth.
- WAF filters traffic before it reaches the task, but it is not a guarantee
  against every DDoS attack. Use AWS Shield protections and an incident plan as
  appropriate to the expected exposure.
- Signup is currently public. For production, prefer disabling self-signup or
  implementing invitations/approval. If business policy requires restricting
  `/api/auth/signup` by source IP, use an explicit WAF allowlist for that path
  and block other sources; account for dynamic user IPs and operational lockout.

### 5. Centralized logs and audit integrity

- The app logger writes structured JSON to stdout, which ECS can route to
  CloudWatch Logs with the `awslogs` log driver. Configure retention, encryption,
  least-privilege access, alarms, and monitoring.
- **CloudWatch Logs is centralized logging, not automatically immutable
  auditing.** Restrict deletion and retention changes, but do not describe IAM
  permissions alone as making records completely tamper-proof. The current
  `audit_logs` table is in SQLite and is not currently exported to stdout.
- For stronger audit integrity, explicitly export application audit events to
  a separately permissioned destination, such as an S3 bucket configured with
  versioning and S3 Object Lock retention. Separate write and administration
  roles, protect the retention configuration, and test the controls. JSON
  formatting alone does not guarantee audit completeness or immutability.

### 6. Dependency and image vulnerability management

- Add CI checks for dependency review/audit, tests, and container image builds.
- Push images to Amazon ECR with image scanning enabled (Amazon Inspector for
  enhanced scanning where appropriate), and gate production deployment on a
  defined severity policy and review of findings.
- This Dockerfile uses a Debian Trixie-based Node image, not Alpine. Scan both
  OS packages and application dependencies; keep the base image and lockfile
  updated, and rebuild/redeploy when fixes are available. The repository does
  not currently configure ECR, Inspector, or a deployment pipeline.

### 7. Operations and recovery

Configure least-privilege IAM and security groups, health-based deployment and
rollback, database backups and restore tests, log/availability alarms, and
documented incident response. Review dependency and image findings before
launch; scanning detects issues but does not itself remediate them.

This project is not certified or assessed against PCI DSS, SOC 2, GDPR, or
other regulatory frameworks. Applicability and compliance require a defined
deployment scope, documented controls, evidence, and qualified review; this
README is not a compliance attestation.

## Run locally with Docker Compose

Requirements: Docker Engine/Desktop with the Compose plugin.

1. Copy `.env.example` to `.env`.
2. Replace the example administrator password and session secret with unique,
   strong values.
3. Start the application:

   ```sh
   docker compose up --build -d
   ```

4. Open `http://localhost:3000` (or the configured `APP_PORT`). Check
   readiness at `http://localhost:3000/healthz`.
5. Follow logs with `docker compose logs -f app`.

Compose binds the published port to localhost. `NODE_ENV` is required by
Compose; the example selects development mode for local HTTP use. Set
`NODE_ENV=production` in production and configure `TRUST_PROXY` to the trusted
proxy address/subnet, or a hop count only when every path to the service goes
through the configured proxy. Do not trust arbitrary proxy addresses.

The named `app-data` volume keeps the database and session files across local
container recreation. `docker compose down` preserves this volume;
`docker compose down -v` deletes it and its data. This local volume is not an
AWS backup or a guarantee of persistence after infrastructure replacement.

## Architecture and limitations

- One Node.js/Express process serves the frontend and API.
- SQLite stores commissions, users, and audit events; sessions use the
  filesystem. Run one application replica with a shared persistent local volume
  unless those stores are migrated.
- Rate limits are in-memory and reset when the process restarts.
- AWS WAF, CloudWatch configuration, Secrets Manager integration, PostgreSQL,
  Redis, and AWS infrastructure-as-code are not currently included.

## Build without Docker

Use Node.js 20.17.0 or later:

```sh
npm ci
npm run build
npm start
```
