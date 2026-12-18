# FlujoPro — AWS Architecture & Container Security Portfolio Project

> TypeScript/Express commission-tracking application demonstrating container hardening, honest architectural boundaries, and practical AWS design trade-offs. Currently runs as a local Docker demo; the AWS architecture below is a **design proposal**, not a provisioned environment.

[![Docker](https://img.shields.io/badge/Docker-containerized-2496ED?logo=docker&logoColor=white)](Dockerfile)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](package.json)
[![AWS](https://img.shields.io/badge/AWS-target%20architecture%20(not%20deployed)-232F3E?logo=amazonaws&logoColor=white)](#proposed-aws-architecture)
[![Architecture](https://img.shields.io/badge/Runtime-Node.js%20%2B%20SQLite-4B5563)](#architecture-and-limitations)

![FlujoPro Dashboard](docs/dashboard-demo.png)

## Implemented vs. Proposed AWS Target

| Area | Implemented in this repository | Proposed for a future AWS deployment |
|---|---|---|
| Compute & runtime | Single Node.js/Express container serving UI and API | ECS Fargate tasks in private subnets across AZs |
| Ingress & edge | Local Compose port bound to `localhost:3000` | AWS WAF + internet-facing ALB (TLS via ACM) |
| Data & sessions | SQLite + file-backed `express-session` under `/app/data` | Amazon RDS (PostgreSQL) + shared Redis sessions |
| Secrets & images | Env vars (`ADMIN_PASSWORD`, `SESSION_SECRET`); `.env` ignored | Secrets Manager injection + ECR image scanning |
| Logs & audit trail | Structured JSON stdout + SQLite `audit_logs` table | CloudWatch Logs + outbox pipeline to S3 Object Lock |

This repository is a portfolio demonstration—not a payment processor, penetration-tested system, or compliance attestation (PCI DSS, SOC 2, GDPR)[cite: 1].

## Architecture Diagrams

- **Current local demo:** `docs/architecture-current.png` (solid lines: Compose, `/healthz`, named volume `app-data`)[cite: 1]
- **Proposed AWS design:** `docs/architecture-aws-proposed.png` (dashed/labeled proposed: WAF, ALB, Fargate, RDS, Redis, Secrets Manager, S3 audit export)[cite: 1]

## Security Hardening & Current Boundaries

| Control | Current state in repo | Remaining boundary |
|---|---|---|
| Container build | Multi-stage build, lockfile `ci` + prune, non-root `node`, `/healthz`, `.dockerignore` | Image alone does not provision AWS or CI/CD push gates |
| Persistence | Compose named volume `app-data` mounted at `/app/data` | Local durability only; not an AWS backup or multi-task store |
| Proxy & HTTPS | Configurable `TRUST_PROXY` (default `loopback`), `req.secure` check in prod | Requires production proxy allowlist and restricted origin |
| Secrets | Startup checks for `ADMIN_PASSWORD` and `SESSION_SECRET` | Secrets Manager injection and rotation are not wired |
| Passwords | Node.js `scrypt` with per-user random salt | Covers password storage only; no external KMS key flow |
| Rate limiting | In-memory Express limits on auth and selected routes | Process-local; does not replace WAF or DDoS protection |
| Audit logging | JSON stdout (`logger.ts`) + SQLite `audit_logs` | Not yet forwarded to CloudWatch or immutable S3 storage[cite: 1] |

## GreenOps & Efficiency Notes

- **Leaner builds:** Multi-stage Docker builds and `.dockerignore` keep images smaller, cutting registry storage and pull transfer.
- **Graviton readiness:** Containerized Node.js/TypeScript workloads are good candidates to evaluate on ARM64/Graviton in future ECS targets.
- **Right-sized baseline:** Keeps a single-process footprint for local demos instead of over-provisioning idle managed services upfront.

## Proposed AWS Architecture (Summary)

- **Schema & migrations:** Use versioned migrations (e.g., `node-pg-migrate`) as a pre-deploy step rather than mutating schemas on every Fargate boot[cite: 1].
- **Session resilience:** Replace file sessions with a shared Redis adapter (`connect-redis`) using bounded timeouts; fail readiness (`/readyz`) rather than falling back to in-memory sessions[cite: 1].
- **Health checks:** Keep lightweight `/healthz` for liveness and add `/readyz` (DB + Redis checks) for ALB target groups[cite: 1].
- **Secret rotation:** Support overlap secret arrays during rotation and trigger task redeployment when Secrets Manager values change[cite: 1].
- **Immutable audit path:** Separate operational logs (stdout -> CloudWatch) from business audit events (PostgreSQL transactional outbox -> delivery stream -> S3 Object Lock)[cite: 1].

For full Well-Architected trade-offs (EFS vs. RDS, WAF tuning, public signup policy), see [docs/aws-architecture-proposal.md](docs/aws-architecture-proposal.md).

## Run Locally with Docker Compose

1. Copy `.env.example` to `.env` and set strong `ADMIN_PASSWORD` and `SESSION_SECRET` values[cite: 1].
2. Start the app:
   ```sh
   docker compose up --build -d

3. Open http://localhost:3000 (or APP_PORT) and check http://localhost:3000/healthz[cite: 1].
4. Inspect logs with docker compose logs -f app. Note: docker compose down -v deletes the app-data volume[cite: 1].

## Build Without Docker
Requires Node.js 20.17.0+:

  ```Bash
    npm ci
    npm run build
    npm start