# Kestra RBAC Gateway

**Fail-closed Role-Based Access Control (RBAC), User & Group Management, Namespace Isolation, Scoped API Tokens, and Audit Logging for [Kestra Open Source (OSS)](https://kestra.io).**

[![License: MIT](https://img.shields.io/badge/License-MIT-indigo.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933.svg)](https://nodejs.org/)
[![Kestra OSS](https://img.shields.io/badge/Kestra%20OSS-2.x%20(217%2F217%20API%20ops)-7c3aed.svg)](https://kestra.io)

Kestra OSS ships with flat Basic Auth only—multi-user RBAC, groups, and per-namespace permissions are gated to Enterprise. **`kestra-rbac-gateway`** is a lightweight, zero-native-dependency Node.js AuthZ gateway & UI bridge that sits in front of an isolated Kestra OSS container and enforces granular RBAC across **100% of Kestra's REST API (`217/217` OpenAPI operations)** without modifying Kestra itself.

---

## Screenshots

### 1. Proactive Soft-Locking & Centered Action Blocker Modal
Disallowed actions (**Execute**, **Save**, **Delete**, **Create**, **Kill/Replay**) are visually dimmed with an inline lock badge and intercepted cleanly with a centered native `<dialog>` explaining the exact missing permission—before any failing network call is sent.

![Centered RBAC Action Blocker Modal over Kestra Flow Editor](docs/screenshots/action-modal.png)

### 2. Seamless Page-Level Route Guard
Direct navigation to a restricted section (such as `/ui/main/kv` or another team's namespace) displays a centered frosted-glass guard showing the required permission, active role bindings, and quick escape actions—suppressing raw upstream error popups.

![Centered Frosted-Glass Route Guard on KV Store](docs/screenshots/route-guard.png)

### 3. Built-In RBAC Admin Console (`/gw-admin`)
Floating-sidebar **shadcn / Tailwind CSS v4** console with **Light & Dark mode**, Overview KPIs, live table search, modal creation dialogs, and management for **Users**, **Groups**, **Custom Roles**, **Namespace Bindings** (`team.*`, `data.etl`, `*`), **Scoped CI/CD API Tokens** (`krg_...`), and **Immutable Audit Logs**.

![Kestra RBAC Gateway Admin Console](docs/screenshots/admin-console.png)

---

## Key Features

- **Fail-Closed Full Kestra Coverage (`217/217` API Operations):** Every `/api/v1/*` and `/api/v1/main/*` endpoint is mapped in a declarative policy table ([`src/rbac/policyTable.js`](src/rbac/policyTable.js)). Any unmapped or unknown-tenant route automatically returns `403 Forbidden`.
- **Granular Namespace Isolation:** Bind Users or Groups to built-in or custom roles using exact namespaces (`data.etl`), prefix wildcards (`team-a.*` matches `team-a` and `team-a.etl`, never `team-a2`), or global (`*`).
- **Deep Payload & Response Inspection:**
  - **YAML Anti-Spoofing:** Parses `POST`/`PUT` flow YAML and blocks mismatches between URL `:namespace` and YAML `namespace`.
  - **ZIP Import / Export Guards:** Inspects `.zip` uploads entry-by-entry before forwarding and filters `.zip` exports to strip unauthorized namespaces.
  - **Search & List Filtering:** Filters `/flows/search`, `/executions/search`, `/triggers/search`, `/namespaces/search`, `/logs/search`, `/flows/distinct-namespaces`, and global `/kv` & `/secrets` responses per user.
  - **Automatic Dashboard Chart Scoping:** Injects Kestra `QueryFilter` namespace filters into `POST /api/v1/main/dashboards/charts/preview` so scoped users see real charts strictly for their own namespaces.
  - **Execution-ID Ownership Cache:** Resolves `executionId -> namespace` via an internal bounded LRU cache before allowing `GET`, `POST .../actions/kill`, `DELETE`, logs, outputs, or SSE `/follow` streams.
- **Locked Upstream System Endpoints:** Blocks non-admin plugin installation (`POST /api/v1/plugins/install`) and permanently blocks mutating Kestra's internal Basic Auth credentials (`POST /api/v1/main/basicAuth`).
- **Scoped API Tokens (`krg_...`):** Issue revocable Bearer tokens for GitHub Actions, GitLab CI, Terraform, or webhooks that inherit the owning user's RBAC bindings.
- **2-Layer Seamless UI Experience:** Combines client-side soft-locking + centered route guard + centered `<dialog>` blocker with strict server-side enforcement.
- **Zero Native Compilation:** Uses Node.js built-in `node:sqlite` (`DatabaseSync`)—no `node-gyp` or C++ toolchain needed, with a clean repository layer ([`src/db/repositories.js`](src/db/repositories.js)) ready to swap to PostgreSQL.

---

## Architecture

### Network & Component Topology

```mermaid
flowchart LR
    U["User Browser / CI-CD"] -->|"HTTPS / Session Cookie or Bearer krg_ Token"| GW

    subgraph Public["Public / Corporate Edge (:3000 / :3080)"]
        GW["kestra-rbac-gateway (Node.js 22 / Fastify)"]
        DB[("SQLite DB<br/>Users, Groups, Roles,<br/>Bindings, Tokens, Audit Logs")]
        GW <--> DB
    end

    subgraph Internal["Private Docker / K8s Network (NO public ports)"]
        K["Kestra OSS 2.x (:8080)<br/>Basic Auth Enabled"]
        PG[("PostgreSQL 16<br/>Kestra Storage")]
        K <--> PG
    end

    GW -->|"Private HTTP + Gateway Basic Auth<br/>(User creds & Sec-Fetch stripped)"| K
```

### Security Invariants
1. **Strict Network Isolation:** Kestra **never** exposes port `8080` to the host. Only `kestra-rbac-gateway` can reach `http://kestra:8080` on the internal Docker/K8s network.
2. **Gateway-Owned Credentials:** Users never receive Kestra's Basic Auth password. Incoming `Authorization`, `Cookie`, `Origin`, `Referer`, and `Sec-Fetch-*` headers are validated at the gateway and stripped before the private backend hop.
3. **Edge CSRF Protection:** Cookie-authenticated mutating calls enforce `Sec-Fetch-Site` (`same-origin`/`none`) and `Origin === Host` verification at the gateway.
4. **Zero Trust in Browser UI:** Soft-locking buttons and route overlays in [`src/public/ui-bridge.js`](src/public/ui-bridge.js) are purely for UX; bypassing them in DevTools still hits server-side `403 Forbidden`.

---

## Request & Authorization Flow

```mermaid
sequenceDiagram
    actor User as Browser / CLI
    participant GW as RBAC Gateway
    participant DB as SQLite RBAC DB
    participant K as Kestra OSS (Internal)

    User->>GW: HTTP Request (Cookie JWT or Bearer krg_ Token)
    GW->>DB: Authenticate Principal & Load Fresh User + Group Bindings
    alt Unauthenticated
        GW-->>User: 401 JSON (API) or 302 Redirect -> /auth/login (Browser)
    end

    GW->>GW: Edge CSRF Check (Origin + Sec-Fetch-Site on cookie mutations)
    GW->>GW: Match Route in Fail-Closed Policy Table (217/217 Kestra ops)
    alt Route Unmapped or Explicitly Blocked
        GW->>DB: Record DENY Audit Log
        GW-->>User: 403 Forbidden (X-KRG-Denied: 1)
    end

    GW->>GW: Resolve Target Namespace(s)<br/>(Path / Query / YAML / ZIP / Execution-ID Cache)
    alt Execution-ID Cache Miss
        GW->>K: GET /api/v1/main/executions/:id (Basic Auth)
        K-->>GW: { namespace } -> Cache
    end

    GW->>GW: Evaluate can(principal, resource, action, namespaces)
    alt Permission Denied
        GW->>DB: Record DENY Audit Log
        GW-->>User: 403 Forbidden -> Centered RBAC Modal
    end

    GW->>DB: Record ALLOW Audit Log (mutations & sensitive reads)
    GW->>K: Forward Request (Gateway Basic Auth + Scoped Chart Filter if needed)
    K-->>GW: Upstream Response (JSON / ZIP / SSE / HTML)
    GW->>GW: Filter Search/ZIP Responses by Allowed Namespaces<br/>(or Inject ui-bridge.js on HTML / Stream SSE unbuffered)
    GW-->>User: Authorized Response
```

---

## RBAC Permission Model

Permissions follow the format `RESOURCE:ACTION` across **15 Kestra & Gateway resources**:

| Resource | Supported Actions | Scope Controlled |
| :--- | :--- | :--- |
| `FLOWS` | `READ`, `CREATE`, `UPDATE`, `DELETE` | Flow YAML, revisions, validation, bulk ops, YAML/ZIP import & export |
| `EXECUTIONS` | `READ`, `CREATE`, `UPDATE`, `DELETE` | Runs, triggers/webhooks, `/actions/*` (kill/pause/resume/replay), outputs, concurrency limits, SSE `/follow` |
| `TRIGGERS` | `READ`, `UPDATE`, `DELETE` | Listing, unlock, restart, disable/enable, backfill management |
| `NAMESPACES` | `READ`, `CREATE`, `UPDATE`, `DELETE` | Namespace listing, autocomplete, metadata, secrets listing |
| `NAMESPACE_FILES` | `READ`, `CREATE`, `UPDATE`, `DELETE` | Namespace files read/upload/edit/delete/export |
| `KV_STORE` | `READ`, `CREATE`, `UPDATE`, `DELETE` | Namespace Key-Value store and global `/kv` search |
| `LOGS` | `READ`, `DELETE` | Execution log search, download, live SSE follow, deletion |
| `METRICS` | `READ` | Task/execution metrics and aggregated stats |
| `DASHBOARDS` | `READ`, `CREATE`, `UPDATE`, `DELETE` | Dashboard definitions, namespace-scoped chart previews, CRUD |
| `BLUEPRINTS` | `READ`, `CREATE`, `UPDATE`, `DELETE` | Community & custom blueprints |
| `PLUGINS` | `READ` | Plugin docs, JSON schemas, Pebble filters/functions |
| `TEMPLATES` | `READ`, `CREATE`, `UPDATE`, `DELETE` | Legacy/custom flow templates |
| `AI` | `READ`, `CREATE` | Kestra 2.x AI Copilot providers, flow generation, threads |
| `MCP` | `READ`, `CREATE`, `UPDATE`, `DELETE` | Kestra 2.x MCP server management |
| `GATEWAY_ADMIN` | `READ`, `CREATE`, `UPDATE`, `DELETE` | `/gw-admin` Users, Groups, Roles, Bindings, API Tokens, Audit Logs, Plugin Install |

### Built-In System Roles (Seeded Automatically)

| Role | Capabilities (within bound namespace pattern) |
| :--- | :--- |
| **`viewer`** | Read-only across flows, executions, triggers, namespaces, files, logs, metrics, dashboards, blueprints, plugins, templates. **No KV read, no execution trigger, no writes.** |
| **`operator`** | Everything in `viewer` + trigger/run, pause, resume, kill, restart, replay executions, and manage/unlock triggers. |
| **`developer`** | Everything in `operator` + create/edit/delete flows, files, KV store, dashboards, templates, logs, and AI Copilot. |
| **`namespace_admin`** | Complete Kestra control within bound namespaces including namespace lifecycle, trigger deletion, blueprints, and MCP. |
| **Superadmin (`is_superadmin`)** | Unrestricted access to all Kestra namespaces + full `/gw-admin` console. |

You can also create **custom roles** with any subset of permissions via `/gw-admin` or `POST /gw-admin/api/roles`.

### Namespace Binding Patterns
- `data.etl` — Exact namespace only.
- `team-a.*` — Matches `team-a`, `team-a.etl`, `team-a.etl.daily` (does **not** match `team-a2`).
- `*` — All namespaces (global scope).

---

## Quickstart (Docker Compose)

### 1. Clone & Configure Environment

```bash
git clone https://github.com/Ayash13/kestra-rbac-gateway.git
cd kestra-rbac-gateway
cp .env.example .env
```

Edit `.env` and set strong values for `JWT_SECRET`, `SEED_ADMIN_PASS`, `KESTRA_BASIC_PASS`, and `KESTRA_DB_PASS`.

### 2. Start the Isolated Stack

```bash
docker compose up -d --build
```

- **Kestra UI (via RBAC Gateway):** `http://localhost:3000` *(or whatever `PORT` you set in `.env`)*
- **RBAC Admin Console:** `http://localhost:3000/gw-admin`
- **Direct Kestra Port `8080`:** Intentionally **not exposed** to the host.

> **Plugin Image Tip:** `docker-compose.yml` defaults to `KESTRA_IMAGE=kestra/kestra:latest-no-plugins` for fast startup (~220 MB). To run with the full official Kestra plugin suite (Python, Docker, AWS, GCP, dbt, Postgres, etc.), set `KESTRA_IMAGE=kestra/kestra:latest` in `.env` and run `docker compose up -d kestra`.

---

## Using Scoped API Tokens (CI/CD & Webhooks)

1. Open `/gw-admin` → **API Tokens** → select a user (e.g., an `operator` bound to `team-a.*`) and generate a token (`krg_...`).
2. Call Kestra's REST API through the gateway using `Authorization: Bearer <token>`:

```bash
# Trigger a flow in an authorized namespace -> 200 OK
curl -X POST http://localhost:3000/api/v1/main/executions/team-a/hello_a \
  -H "Authorization: Bearer krg_your_token_here"

# Attempt to access an unauthorized namespace -> 403 Forbidden (logged to audit_logs)
curl http://localhost:3000/api/v1/main/flows/team-b/payroll \
  -H "Authorization: Bearer krg_your_token_here"
```

---

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` | Public port exposed by the gateway |
| `HOST` | `0.0.0.0` | Listen interface |
| `NODE_ENV` | `development` | Set to `production` to enforce strong secret checks |
| `KESTRA_URL` | `http://localhost:8080` | Internal upstream Kestra URL (`http://kestra:8080` in Compose) |
| `KESTRA_BASIC_USER` | `admin@kestra.io` | Kestra Basic Auth email (gateway-only credential) |
| `KESTRA_BASIC_PASS` | `Admin1234` | Kestra Basic Auth password (min 8 chars, mixed case + digit) |
| `JWT_SECRET` | *(dev default)* | **Required in prod (≥ 24 chars)** — signs gateway session JWTs |
| `COOKIE_SECURE` | `false` | Set `true` behind HTTPS / TLS reverse proxy |
| `SESSION_TTL_SECONDS` | `43200` | Session cookie lifetime (default 12 hours) |
| `DB_PATH` | `./data/gateway.db` | SQLite database file path (or `:memory:` for tests) |
| `SEED_ADMIN_EMAIL` | `superadmin@company.local` | Seeded superadmin email (created only when `users` table is empty) |
| `SEED_ADMIN_PASS` | `SuperAdmin123!` | Seeded superadmin password |
| `KESTRA_IMAGE` | `kestra/kestra:latest-no-plugins` | Docker Compose Kestra image override |
| `KESTRA_DB_PASS` | `kestra_secret_db_pass` | PostgreSQL password for Kestra |

---

## Testing & Verification

### Unit & Integration Tests (Mock Kestra Upstream)
```bash
npm install
npm test
```
Covers namespace pattern matching, RBAC evaluator, policy table fail-closed rules, `ui-bridge.js` syntax validation, YAML anti-spoofing, ZIP import/export boundaries, SSE streaming, header stripping, and audit logs.

### Live End-to-End Test (Against Running Docker Stack)
```bash
GATEWAY_URL=http://localhost:3000 node scripts/e2e-live.js
```

### OpenAPI Coverage Drift Check (Run After Any Kestra Upgrade)
```bash
docker exec kestra-rbac-gateway-gateway-1 node scripts/verify-openapi-coverage.js
```
Downloads the live OpenAPI spec from Kestra (`/swagger/kestra.yml`) and verifies every `/api/v1/*` operation against `src/rbac/policyTable.js`. Exits non-zero if a Kestra upgrade introduces unmapped endpoints.

---

## Project Structure

```text
kestra-rbac-gateway/
├── docker-compose.yml              # Isolated Postgres + Kestra OSS + Public Gateway
├── Dockerfile                      # Node 22 slim non-root container with /healthz
├── .env.example                    # Configuration template
├── docs/screenshots/               # Live UI screenshots for documentation
├── scripts/
│   ├── e2e-live.js                 # 10-step live E2E test suite against real Kestra
│   └── verify-openapi-coverage.js  # Live Kestra OpenAPI vs policyTable coverage check
├── src/
│   ├── server.js                   # Entrypoint + graceful shutdown
│   ├── app.js                      # Fastify factory (reused by tests)
│   ├── config.js                   # Env loader & production validation
│   ├── db/
│   │   ├── client.js               # node:sqlite connection + SQL migration runner
│   │   ├── migrations/001_init.sql # users, groups, roles, bindings, tokens, audit_logs
│   │   └── repositories.js         # Data access layer & default seeding
│   ├── auth/
│   │   ├── authMiddleware.js       # Cookie JWT, Bearer JWT, and krg_ API token resolver
│   │   ├── authRoutes.js           # /auth/login, /auth/logout, /api/v1/logout, /auth/me
│   │   └── password.js             # bcrypt hashing + SHA-256 API token generator
│   ├── rbac/
│   │   ├── permissions.js          # 15 Kestra resources + 4 system role presets
│   │   ├── namespaceMatcher.js     # Exact, prefix wildcard (team.*), and * matcher
│   │   ├── evaluator.js            # Core can() & canAllNamespaces() decision engine
│   │   ├── policyTable.js          # Fail-closed route table (217/217 Kestra 2.x ops)
│   │   ├── resolver.js             # Path, YAML, ZIP, Execution-ID, and Chart filter resolver
│   │   ├── responseFilter.js       # JSON list/search & ZIP export filtering
│   │   └── rbacMiddleware.js       # Enforcement orchestrator + audit logger
│   ├── admin/
│   │   └── adminRoutes.js          # /gw-admin/api/* CRUD endpoints
│   ├── proxy/
│   │   ├── kestraClient.js         # Upstream Basic Auth client + execution->ns LRU cache
│   │   ├── kestraProxy.js          # Streaming proxy, CSRF guard, SSE, HTML injection
│   │   └── uiBridge.js             # Serves src/public/ui-bridge.js
│   └── public/
│       ├── login.html              # Gateway sign-in UI
│       ├── admin.html              # RBAC Admin Console UI
│       └── ui-bridge.js            # Soft-lock, route guard, centered modal, session bar
└── test/
    ├── rbac.test.js                # Unit tests (matcher, evaluator, policy, bridge syntax)
    └── gateway.integration.test.js # Full HTTP integration tests with mock Kestra
```

---

## Production Hardening Checklist

- Place behind TLS/HTTPS (Nginx, Traefik, Caddy, or Cloud LB) and set `COOKIE_SECURE=true`.
- Rotate `JWT_SECRET` (≥ 32 random bytes), `SEED_ADMIN_PASS`, `KESTRA_BASIC_PASS`, and `KESTRA_DB_PASS`.
- Keep Kestra strictly on an internal private network (never bind port `8080` externally).
- Re-run `scripts/verify-openapi-coverage.js` whenever bumping the `kestra/kestra` Docker tag.
- For multi-replica horizontal scaling of the gateway, swap `src/db/client.js` & `src/db/repositories.js` to PostgreSQL.

---

## Disclaimer & License

This is an independent open-source project and is not affiliated with or endorsed by Kestra Technologies. It wraps Kestra Open Source strictly through documented Kestra HTTP APIs without modifying Kestra code or bypassing Enterprise licensing.

Licensed under the [MIT License](LICENSE).
