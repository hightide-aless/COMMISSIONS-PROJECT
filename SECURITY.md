# Security and Secure Design

This project now includes explicit secure design guidance, threat-model awareness, and an automated security check workflow.

## Purpose

`SECURITY.md` documents secure design goals, current controls, and developer actions needed to keep the system secure over time.

## Secure design principles applied

- Data is classified and handled with least privilege in mind.
- Authentication and session management are enforced server-side.
- Access control is applied consistently to all API endpoints.
- Business logic enforces ownership of `commission` records per user.
- SQL queries use parameterized statements only.
- Session cookies are hardened (`httpOnly`, `sameSite`, `secure` in production).
- HTTPS enforcement is enabled in production environments.
- Security headers are applied centrally for all responses.
- Input validation and sanitization is reused across server endpoints.
- Vulnerability and supply chain checks are automated via `npm audit`.

## Secure design lifecycle expectations

Developers should follow these steps for every change:

1. Gather requirements, including confidentiality, integrity, availability, and authenticity controls for data and business logic.
2. Identify sensitive assets and trust boundaries in the application.
3. Create or update the threat model for critical flows such as authentication, authorization, user session handling, and commission management.
4. Document expected success and failure behaviors for each critical flow.
5. Use secure building blocks and shared validation logic instead of ad-hoc checks.
6. Add tests for both valid and invalid inputs, including misuse cases.
7. Review dependency and supply chain risk for any new libraries.
8. Run the automated security workflow before merge.

## What to review when designing new features

- Does the feature introduce any new data classification level (PII, credentials, business secrets)?
- Are all access checks defined by user identity and ownership rather than by client input alone?
- Can the user reach the same endpoint with a forged or manipulated request? If so, secure it server-side.
- Are all inputs validated and sanitized before use in any interpreter or storage layer?
- Are error messages generic for clients and detailed only in server logs?
- Are configuration values, secrets, and credentials handled outside of source code?

## How this repository supports secure design

- `package.json` includes `npm run audit` to detect known vulnerabilities.
- `.npmrc` enforces `package-lock` and exact dependency versions.
- `src/validation.ts` centralizes sanitization and input validation.
- `src/db.ts` enforces record ownership and prevents SQL injection with parameterized queries.
- `src/server.ts` centralizes security headers and HTTPS enforcement.
- `.github/workflows/security-check.yml` runs automated build and audit checks on every push.

## Software and Data Integrity

This project enforces additional software integrity controls to reduce supply-chain risk:

- CI uses `npm ci` to install packages from the lockfile and avoid on-the-fly resolution changes.
- A lockfile source verification script (`scripts/verify-lockfile-sources.js`) checks that `package-lock.json` references only approved hosts (for example `npmjs.org` and `github.com`). Run it locally with `npm run verify-lock-sources`.
- The CI workflow runs the [OSSF Scorecard action](https://github.com/ossf/scorecard-action) to scan for repository configuration issues and supply-chain best practices.
- Developers should prefer official registries and vetted internal mirrors for high-risk deployments.
- Avoid running auto-update mechanisms that download and execute unsigned artifacts. If auto-update is necessary, require signed updates and verify signatures before applying.

CI and PR checks should block merges when lockfile sources are unexpected or when the Scorecard flags critical findings. These controls help ensure code and artifacts used in builds are from known, vetted origins.

## Logging and Monitoring

This repository includes structured logging and append-only audit recording for important security events.

- A structured logger (`src/logger.ts`) emits JSON to stdout so logs can be collected by centralized log systems.
- An append-only `audit_logs` table in the application database records auditable events such as `login_success`, `login_failure`, `user_signup`, `logout`, and access control denials. The DB is used as an additional integrity-backed store for audit trails.
- The server records key events: authentication attempts, rate-limiting blocks, denied access attempts, and unhandled server errors. Developers should monitor these events and forward them to a SIEM or alerting pipeline.
- Logs avoid recording secrets (passwords). Callers are responsible for not including sensitive data in log metadata.
- Developers should wire hosting or container platform log forwarding to an external log management system, enable alerting on high rates of `login_failure` or other suspicious events, and periodically export audit logs for secure archival.

## Exception Handling

Exceptional conditions are handled centrally and fail closed to reduce the chance of ambiguous states.

- Route handlers use a shared async wrapper that catches unexpected exceptions, logs the failure, records an audit event, and returns a generic `500` response.
- Database writes for commission and user creation run inside explicit transactions and roll back on failure so partial state is not left behind.
- Validation and input sanitization remain the first line of defense; when validation fails, the application returns a `4xx` response without attempting risky downstream actions.
- Repeated failures, rate-limiting events, and blocked requests are logged as structured events so they can be monitored and alerted on.

## Ongoing maintenance

- Keep `package-lock.json` updated and review dependency upgrades before merge.
- Perform threat modeling whenever new features touch authentication, data access, or session management.
- Periodically review `SECURITY.md` and update the threat model with new risks.
- If you add a new public or admin-style endpoint, document its security requirements in the user story.
