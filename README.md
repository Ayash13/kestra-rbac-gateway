# Kestra RBAC Gateway

**Fail-closed Role-Based Access Control (RBAC), User & Group Management, Namespace Isolation, Scoped API Tokens, and Audit Logging for [Kestra Open Source (OSS)](https://kestra.io).**

[![License: MIT](https://img.shields.io/badge/License-MIT-18181b.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22.13%2B-339933.svg)](https://nodejs.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-v4-06b6d4.svg)](https://tailwindcss.com/)
[![Kestra OSS](https://img.shields.io/badge/Kestra%20OSS-2.x%20(217%2F217%20API%20ops)-7c3aed.svg)](https://kestra.io)

Kestra Open Source ships with flat Basic Auth only—multi-user RBAC, groups, and per-namespace permissions require Kestra Enterprise. **`kestra-rbac-gateway`** is a self-hosted Node.js gateway that sits in front of a network-isolated Kestra OSS instance and enforces granular RBAC across **100% of Kestra's REST API (`217/217` OpenAPI operations)** without modifying Kestra source code.

---

## Table of Contents

- [Screenshots](#screenshots)
- [How It Works (Architecture & Flow)](#how-it-works-architecture--flow)
- [Prerequisites](#prerequisites)
- [Setup Option A: All-in-One Docker Compose (Recommended)](#setup-option-a-all-in-one-docker-compose-recommended)
- [Setup Option B: Attach to an Existing Kestra Instance](#setup-option-b-attach-to-an-existing-kestra-instance)
- [Setup Option C: Local Development (Node.js)](#setup-option-c-local-development-nodejs)
- [5-Minute First-Time Walkthrough](#5-minute-first-time-walkthrough)
- [RBAC Permission Model & Namespace Wildcards](#rbac-permission-model--namespace-wildcards)
- [Using Scoped API Tokens (CI/CD & Webhooks)](#using-scoped-api-tokens-cicd--webhooks)
- [Environment Variables Reference](#environment-variables-reference)
- [Testing & Upgrading Kestra Safely](#testing--upgrading-kestra-safely)
- [Troubleshooting FAQ](#troubleshooting-faq)
- [Production Hardening Checklist](#production-hardening-checklist)
- [Project Structure](#project-structure)
- [Disclaimer & License](#disclaimer--license)

---

## Screenshots

### 1. Proactive Soft-Locking & Centered RBAC Modal
Disallowed controls (**Execute**, **Save**, **Delete**, **Create**, **Kill/Replay**) are automatically dimmed with a lock icon and intercepted cleanly with a centered native `<dialog>` showing the exact missing permission—before any failing request is made.

![Centered RBAC Action Blocker Modal over Kestra Flow Editor](docs/screenshots/action-modal.png)

### 2. Seamless Page-Level Route Guard
Direct navigation to a restricted area (such as `/ui/main/kv` or another team's namespace) displays a centered frosted-glass guard showing the required permission, active role bindings, and quick escape actions—suppressing raw upstream error popups.

![Centered Frosted-Glass Route Guard on KV Store](docs/screenshots/route-guard.png)

### 3. Built-In RBAC Admin Console (`/gw-admin`)
Clean **Tailwind CSS v4 + shadcn** console featuring a **collapsible floating sidebar**, **Light & Dark mode toggle**, **Overview KPIs**, **full-height Audit Logs**, **live search**, and **modal creation dialogs** for Users, Groups, Custom Roles, Namespace Bindings, and Scoped API Tokens.

![Kestra RBAC Gateway Admin Console](docs/screenshots/admin-console.png)

---

## How It Works (Architecture & Flow)

### 1. Network Isolation Topology

```mermaid
flowchart LR
    U["User Browser / CI-CD"] -->|"HTTP(S) · Session Cookie or Bearer krg_ Token"| GW

    subgraph Public["Public / Corporate Entrypoint (:3000 or :3080)"]
        GW["kestra-rbac-gateway<br/>(Node.js 22 · Fastify · node:sqlite)"]
        DB[("SQLite RBAC DB<br/>Users · Groups · Roles · Bindings · Tokens · Audit")]
        GW <--> DB
    end

    subgraph Internal["Private Docker / K8s Network (NO public host ports)"]
        K["Kestra OSS 2.x (:8080)<br/>Basic Auth Enabled"]
        PG[("PostgreSQL 16<br/>Kestra Repository & Queue")]
        K <--> PG
    end

    GW -->|"Private Network + Gateway Basic Auth<br/>(User auth & browser Sec-Fetch headers stripped)"| K
```

### 2. Step-by-Step Request Lifecycle

```mermaid
sequenceDiagram
    actor User as Browser / CLI
    participant GW as RBAC Gateway
    participant DB as SQLite RBAC DB
    participant K as Kestra OSS (Internal)

    User->>GW: Request (HttpOnly JWT Cookie or Bearer krg_ Token)
    GW->>DB: Authenticate Principal & Load Fresh User + Group Bindings
    alt Unauthenticated
        GW-->>User: 401 JSON (API) or 302 -> /auth/login (Browser)
    end

    GW->>GW: Edge CSRF Guard (Origin + Sec-Fetch-Site on cookie mutations)
    GW->>GW: Match Route in Fail-Closed Policy Table (217/217 Kestra ops)
    alt Route Unmapped or Blocked (e.g. /basicAuth)
        GW->>DB: Write DENY Audit Log
        GW-->>User: 403 Forbidden (X-KRG-Denied: 1)
    end

    GW->>GW: Resolve Target Namespace(s)<br/>(Path / Query / YAML / ZIP / Execution-ID Cache)
    alt Execution-ID Cache Miss
        GW->>K: GET /api/v1/main/executions/:id (Gateway Basic Auth)
        K-->>GW: { namespace } -> Cached in LRU
    end

    GW->>GW: Evaluate can(principal, resource, action, namespaces)
    alt Permission Denied
        GW->>DB: Write DENY Audit Log
        GW-->>User: 403 Forbidden -> Centered RBAC Modal
    end

    GW->>DB: Write ALLOW Audit Log (mutations & sensitive reads)
    GW->>K: Forward Request (Gateway Basic Auth + Scoped Dashboard Filter if needed)
    K-->>GW: Upstream Response (JSON / ZIP / SSE / HTML)
    GW->>GW: Filter Search/ZIP Responses by Allowed Namespaces<br/>(or Inject ui-bridge.js on HTML / Flush SSE unbuffered)
    GW-->>User: Authorized Response
```

### Key Security Guarantees
1. **Un-bypassable Network Boundary:** Kestra **never** publishes port `8080` to the host. Users can only reach Kestra through the gateway.
2. **Fail-Closed Default:** Every `/api/v1/*` and `/api/v1/main/*` endpoint must match [`src/rbac/policyTable.js`](src/rbac/policyTable.js). Unknown endpoints or spoofed tenants immediately return `403 Forbidden`.
3. **Zero Trust in Browser UI:** Soft-locked buttons and route guards in [`src/public/ui-bridge.js`](src/public/ui-bridge.js) improve UX only—modifying the DOM in DevTools still hits server-side `403 Forbidden`.
4. **Payload & Response Guards:**
   - **YAML Anti-Spoofing:** Rejects (`400`) `PUT /api/v1/main/flows/:ns/:id` if the YAML `namespace` field differs from the URL `:ns`.
   - **ZIP Inspection:** Validates every YAML inside uploaded `.zip` flow imports before forwarding, and removes unauthorized namespaces from exported `.zip` archives.
   - **Search & Global List Filtering:** Filters `/flows/search`, `/executions/search`, `/triggers/search`, `/namespaces/search`, `/logs/search`, `/flows/distinct-namespaces`, and global `/kv` & `/secrets` per user.
   - **Automatic Dashboard Chart Scoping:** Injects Kestra `QueryFilter` namespace filters into `POST /api/v1/main/dashboards/charts/preview` so non-admin users see real charts strictly scoped to their namespaces.
   - **Locked System Routes:** Blocks mutating upstream Kestra credentials (`POST /api/v1/main/basicAuth`) permanently and restricts plugin installation (`POST /api/v1/plugins/install`) to `GATEWAY_ADMIN:UPDATE`.

---

## Prerequisites

- **Docker Setup (Recommended):** Docker Engine / Docker Desktop with Compose v2 (`docker compose version`).
- **Local Development Setup:** Node.js `>= 22.13.0` (uses built-in `node:sqlite`, zero native C++ compilation needed).

---

## Setup Option A: All-in-One Docker Compose (Recommended)

This spins up **PostgreSQL 16**, **Kestra OSS (internal network only)**, and **`kestra-rbac-gateway` (public port)** with persistent volumes in 3 steps.

### Step 1: Clone & Create `.env`

```bash
git clone https://github.com/Ayash13/kestra-rbac-gateway.git
cd kestra-rbac-gateway
cp .env.example .env
```

### Step 2: Configure `.env`

Open `.env` and update the secrets (and `PORT` if `3000` is already in use on your machine):

```env
# Public port for the RBAC Gateway (change to 3080 if 3000 is busy)
PORT=3000

# Gateway JWT signing secret (MUST be >= 24 chars in production)
JWT_SECRET=replace-with-a-long-random-32-char-secret-string

# Initial Superadmin account (seeded once on first boot)
SEED_ADMIN_EMAIL=superadmin@company.local
SEED_ADMIN_PASS=SuperAdmin123!

# Internal Kestra Basic Auth (used ONLY between Gateway -> Kestra)
# Must be a valid email + password >= 8 chars (upper, lower, digit)
KESTRA_BASIC_USER=admin@kestra.io
KESTRA_BASIC_PASS=Admin1234

# Internal Postgres password for Kestra
KESTRA_DB_PASS=kestra_secret_db_pass

# Optional: switch to full Kestra plugins image (Python, Docker, AWS, SQL, etc.)
# Default is kestra/kestra:latest-no-plugins (~220 MB, fast startup)
# KESTRA_IMAGE=kestra/kestra:latest
```

### Step 3: Build & Start the Stack

```bash
docker compose up -d --build
```

Verify all 3 containers are running and healthy:

```bash
docker compose ps
```

Wait ~15–20 seconds for Kestra's JVM to finish booting, then open:
- **Kestra UI (protected by RBAC):** `http://localhost:3000` *(or your custom `PORT`)*
- **RBAC Admin Console:** `http://localhost:3000/gw-admin`
- **Health Check:** `http://localhost:3000/healthz` → `{"status":"ok"}`

Confirm Kestra is properly isolated (this should **fail / connection refused**):

```bash
curl http://localhost:8080/api/v1/configs
```

---

## Setup Option B: Attach to an Existing Kestra Instance

Already running Kestra OSS in Docker or Kubernetes? You can place `kestra-rbac-gateway` directly in front of it:

1. **Remove Kestra's public port** (`ports: ["8080:8080"]` in Docker Compose, or change Kubernetes Service from `LoadBalancer`/`NodePort` to `ClusterIP`).
2. **Ensure Kestra Basic Auth is configured** (mandatory in Kestra `>= 0.24` / `2.x`):
   ```yaml
   kestra:
     server:
       basic-auth:
         username: "gateway-svc@internal.local"
         password: "StrongServicePass123"
   ```
3. **Run the gateway container on the same private network** pointing `KESTRA_URL` at your internal Kestra service:
   ```bash
   docker build -t kestra-rbac-gateway .
   docker run -d --name kestra-rbac-gateway \
     --network <your-kestra-private-network> \
     -p 3000:3000 \
     -v gateway_data:/app/data \
     -e NODE_ENV=production \
     -e KESTRA_URL=http://<kestra-service-name>:8080 \
     -e KESTRA_BASIC_USER=gateway-svc@internal.local \
     -e KESTRA_BASIC_PASS=StrongServicePass123 \
     -e JWT_SECRET="<32+ char random secret>" \
     -e SEED_ADMIN_EMAIL=admin@yourcompany.com \
     -e SEED_ADMIN_PASS="<strong admin password>" \
     kestra-rbac-gateway
   ```

---

## Setup Option C: Local Development (Node.js)

Requires **Node.js `>= 22.13.0`**.

```bash
npm install

# Compile Tailwind CSS v4 + shadcn design tokens -> src/public/assets/ui.css
npm run build:ui

# Run unit & mock-Kestra integration tests
npm test

# Start gateway locally with watch mode (requires KESTRA_URL in .env)
npm run dev
```

---

## 5-Minute First-Time Walkthrough

Follow this quick flow after booting the stack to see RBAC isolation in action:

1. **Sign in as Superadmin**
   - Visit `http://localhost:3000` (redirects automatically to `/auth/login`).
   - Sign in with your `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASS`.
2. **Create Two Sample Flows in Kestra**
   - In Kestra UI, create flow `hello_a` in namespace `team-a`, and flow `hello_b` in namespace `team-b`.
3. **Open the RBAC Admin Console**
   - Click **RBAC Admin** in the bottom-center session pill (or go to `/gw-admin`).
   - Toggle **Light / Dark mode** or **collapse/expand the floating sidebar** using the top icons.
4. **Provision a Scoped User**
   - Go to **Users** → click **+ New User** → create `alice@company.com` (leave *Superadmin* unchecked).
   - Go to **Bindings** → click **+ Assign Binding**:
     - Subject: `User` → `alice@company.com`
     - Role: `viewer`
     - Namespace Pattern: `team-a.*`
5. **Verify Live RBAC Isolation**
   - Click **Sign Out** in the sidebar footer, then sign in as `alice@company.com`.
   - Open **Flows**: only `team-a / hello_a` is visible (`team-b / hello_b` is completely filtered out).
   - Open `hello_a`: **Save** and **Execute** are soft-locked with gold lock badges; clicking **Execute** opens the centered **Execute Restricted** dialog (`Requires EXECUTIONS:CREATE on "team-a"`).
   - Visit **KV Store** (`/ui/main/kv`): the frosted-glass **KV Store is Restricted** route guard blocks the page cleanly.
   - Sign back in as Superadmin → open `/gw-admin` → **Audit Logs** to inspect every recorded `ALLOW` / `DENY` event.

---

## RBAC Permission Model & Namespace Wildcards

Permissions follow the canonical format `RESOURCE:ACTION` across **15 resources**:

| Resource | Actions | What It Controls |
| :--- | :--- | :--- |
| `FLOWS` | `READ`, `CREATE`, `UPDATE`, `DELETE` | Flow YAML, revisions, validation, bulk ops, YAML/ZIP import & export |
| `EXECUTIONS` | `READ`, `CREATE`, `UPDATE`, `DELETE` | Runs, triggers/webhooks, `/actions/*` (kill/pause/resume/replay), outputs, concurrency limits, SSE `/follow` |
| `TRIGGERS` | `READ`, `UPDATE`, `DELETE` | Listing, unlock, restart, disable/enable, backfill management |
| `NAMESPACES` | `READ`, `CREATE`, `UPDATE`, `DELETE` | Namespace listing, autocomplete, metadata, secrets listing |
| `NAMESPACE_FILES` | `READ`, `CREATE`, `UPDATE`, `DELETE` | Namespace files read, upload, edit, delete, export |
| `KV_STORE` | `READ`, `CREATE`, `UPDATE`, `DELETE` | Namespace Key-Value store and global `/kv` search |
| `LOGS` | `READ`, `DELETE` | Execution log search, download, live SSE follow, deletion |
| `METRICS` | `READ` | Task/execution metrics and aggregated stats |
| `DASHBOARDS` | `READ`, `CREATE`, `UPDATE`, `DELETE` | Dashboard definitions, namespace-scoped chart previews, CRUD |
| `BLUEPRINTS` | `READ`, `CREATE`, `UPDATE`, `DELETE` | Community & custom blueprints |
| `PLUGINS` | `READ` | Plugin docs, JSON schemas, Pebble filters/functions |
| `TEMPLATES` | `READ`, `CREATE`, `UPDATE`, `DELETE` | Flow templates |
| `AI` | `READ`, `CREATE` | Kestra 2.x AI Copilot providers, flow generation, threads |
| `MCP` | `READ`, `CREATE`, `UPDATE`, `DELETE` | Kestra 2.x MCP server management |
| `GATEWAY_ADMIN` | `READ`, `CREATE`, `UPDATE`, `DELETE` | `/gw-admin` Users, Groups, Roles, Bindings, API Tokens, Audit Logs, Plugin Install |

### Built-In System Roles

| Role | Summary of Permissions (within bound namespace pattern) |
| :--- | :--- |
| **`viewer`** | Read-only across flows, executions, triggers, namespaces, files, logs, metrics, dashboards, blueprints, plugins, templates. **Cannot read KV, trigger runs, or mutate anything.** |
| **`operator`** | Everything in `viewer` + trigger/run, pause, resume, kill, restart, replay executions, and manage/unlock triggers. **Cannot edit flow YAML or KV/files.** |
| **`developer`** | Everything in `operator` + create/edit/delete flows, files, KV store, dashboards, templates, logs, and AI Copilot. |
| **`namespace_admin`** | Full Kestra control within bound namespaces including namespace lifecycle, trigger deletion, blueprints, and MCP. |
| **Superadmin** (`is_superadmin`) | Unrestricted access across all Kestra namespaces + full `/gw-admin` console. |

You can also create **custom roles** (e.g., `kv-auditor`, `trigger-ops`, `dashboard-only`) from `/gw-admin` → **Roles** → **+ Custom Role**.

### Namespace Pattern Matching Rules

| Pattern | Matches `team-a` | Matches `team-a.etl` | Matches `team-a.etl.daily` | Matches `team-a2` | Matches `team-b` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `team-a` (exact) | ✅ | ❌ | ❌ | ❌ | ❌ |
| `team-a.*` (prefix) | ✅ | ✅ | ✅ | ❌ | ❌ |
| `*` (global) | ✅ | ✅ | ✅ | ✅ | ✅ |

---

## Using Scoped API Tokens (CI/CD & Webhooks)

1. Open `/gw-admin` → **API Tokens** → click **+ Generate Token**.
2. Pick the owning user (the token automatically inherits all of that user's direct + group bindings).
3. Copy the one-time `krg_...` token and send it in `Authorization: Bearer`:

```bash
# Trigger a flow in an allowed namespace -> 200 OK
curl -X POST http://localhost:3000/api/v1/main/executions/team-a/hello_a \
  -H "Authorization: Bearer krg_your_token_here"

# Search flows -> returns ONLY namespaces allowed for this token's user
curl http://localhost:3000/api/v1/main/flows/search \
  -H "Authorization: Bearer krg_your_token_here"

# Inspect your current identity and bindings
curl http://localhost:3000/auth/me \
  -H "Authorization: Bearer krg_your_token_here"

# Attempt access to another team's namespace -> 403 Forbidden (logged to audit_logs)
curl http://localhost:3000/api/v1/main/flows/team-b/hello_b \
  -H "Authorization: Bearer krg_your_token_here"
```

---

## Environment Variables Reference

| Variable | Default | Required in Prod | Description |
| :--- | :--- | :---: | :--- |
| `PORT` | `3000` | No | Public host/container port exposed by the gateway |
| `HOST` | `0.0.0.0` | No | Bind interface inside the container |
| `NODE_ENV` | `development` | Yes (`production`) | Enables strict secret validation on startup |
| `LOG_LEVEL` | `info` | No | Fastify Pino log level (`debug`, `info`, `warn`, `error`) |
| `KESTRA_URL` | `http://localhost:8080` | Yes | Internal upstream Kestra URL (`http://kestra:8080` in Compose) |
| `KESTRA_BASIC_USER` | `admin@kestra.io` | Yes | Upstream Kestra Basic Auth email (gateway-only credential) |
| `KESTRA_BASIC_PASS` | `Admin1234` | Yes | Upstream Kestra Basic Auth password |
| `JWT_SECRET` | *(dev default)* | **Yes (≥ 24 chars)** | Secret signing gateway session cookies / JWTs |
| `COOKIE_SECURE` | `false` | Yes (under HTTPS) | Sets `Secure` flag on session cookies when behind TLS |
| `SESSION_TTL_SECONDS` | `43200` | No | Session cookie & JWT lifetime in seconds (default 12h) |
| `DB_PATH` | `./data/gateway.db` | No | SQLite database file path (`/app/data/gateway.db` in Docker) |
| `SEED_ADMIN_EMAIL` | `superadmin@company.local` | No | Initial superadmin email (seeded only if `users` table is empty) |
| `SEED_ADMIN_PASS` | `SuperAdmin123!` | Yes | Initial superadmin password |
| `KESTRA_IMAGE` | `kestra/kestra:latest-no-plugins` | No | Docker Compose Kestra image (`kestra/kestra:latest` for all plugins) |
| `KESTRA_DB_PASS` | `kestra_secret_db_pass` | Yes | PostgreSQL password used by Kestra in Docker Compose |

---

## Testing & Upgrading Kestra Safely

### 1. Automated Unit & Integration Suite (No Docker Required)
```bash
npm test
```
Runs Vitest against an in-memory SQLite DB and a local mock Kestra server (`13` test cases covering wildcard matching, RBAC evaluation, YAML spoofing, ZIP import/export boundaries, SSE follow streaming, header stripping, UI bridge syntax, and audit logging).

### 2. Live End-to-End Test (Against Running Docker Stack)
```bash
GATEWAY_URL=http://localhost:3000 node scripts/e2e-live.js
```
Creates real flows (`team-a`, `team-b`), real KV entries, real users/groups/API tokens, executes a real Kestra flow, and verifies 10 security invariants end-to-end.

### 3. OpenAPI Coverage Drift Check (Run After Upgrading Kestra)
Whenever you bump the `kestra/kestra` image version, run:

```bash
docker exec kestra-rbac-gateway-gateway-1 node scripts/verify-openapi-coverage.js
```

This fetches Kestra's live OpenAPI spec (`/swagger/kestra.yml`) and verifies every `/api/v1/*` operation against [`src/rbac/policyTable.js`](src/rbac/policyTable.js). If a new Kestra release adds endpoints, the script lists them and exits non-zero so you can add explicit RBAC rules (unmapped endpoints remain fail-closed `403` in the meantime).

---

## Troubleshooting FAQ

- **Port `3000` is already in use:**
  Set `PORT=3080` (or any free port) in `.env`, then run `docker compose up -d`.
- **I need Python, Docker, Postgres, AWS, or dbt plugins in Kestra:**
  `docker-compose.yml` defaults to `kestra/kestra:latest-no-plugins` so first boot takes seconds instead of downloading ~4.6 GB. Set `KESTRA_IMAGE=kestra/kestra:latest` in `.env` and run `docker compose up -d kestra`.
- **Why does `kestra` use `user: "root"` in `docker-compose.yml`?**
  Docker initializes fresh named volumes (`/app/storage`) owned by `root:root`, which otherwise causes Kestra to fail with `AccessDeniedException: /app/storage/plugins`. This matches Kestra's official standalone Docker Compose setup.
- **Behind Nginx / Traefik / Caddy HTTPS proxy:**
  Set `COOKIE_SECURE=true` in `.env` and ensure your reverse proxy forwards `Host`, `X-Forwarded-Host`, and `X-Forwarded-Proto` headers, and disables buffering on SSE endpoints (`/api/v1/*/follow`).
- **How do I reset the seeded Superadmin?**
  Stop the gateway, delete the SQLite volume (`docker compose down -v` — warning: wipes Kestra & gateway data) or update the user row directly in `/app/data/gateway.db`.

---

## Production Hardening Checklist

- [ ] Terminate TLS (HTTPS) in front of the gateway and set `COOKIE_SECURE=true`.
- [ ] Replace all default secrets in `.env` (`JWT_SECRET`, `SEED_ADMIN_PASS`, `KESTRA_BASIC_PASS`, `KESTRA_DB_PASS`).
- [ ] Verify Kestra port `8080` is unreachable from outside the internal Docker/Kubernetes network.
- [ ] Back up `/app/data/gateway.db` (SQLite WAL) and Kestra's PostgreSQL volume regularly.
- [ ] Run `scripts/verify-openapi-coverage.js` in CI whenever upgrading Kestra.
- [ ] For multi-replica HA deployments of the gateway, swap [`src/db/client.js`](src/db/client.js) and [`src/db/repositories.js`](src/db/repositories.js) to PostgreSQL.

---

## Project Structure

```text
kestra-rbac-gateway/
├── docker-compose.yml              # Isolated Postgres + Kestra OSS + Public Gateway
├── Dockerfile                      # Node 22 slim non-root container with /healthz
├── .env.example                    # Environment configuration template
├── LICENSE                         # MIT License
├── docs/screenshots/               # Live UI screenshots
├── scripts/
│   ├── e2e-live.js                 # 10-step live E2E test suite against real Kestra
│   └── verify-openapi-coverage.js  # Live Kestra OpenAPI vs policyTable coverage check
├── src/
│   ├── server.js                   # Server entrypoint & graceful shutdown
│   ├── app.js                      # Fastify factory (reused by tests)
│   ├── config.js                   # Env loader & production validation
│   ├── styles/ui.css               # Tailwind CSS v4 + shadcn design tokens source
│   ├── db/
│   │   ├── client.js               # node:sqlite connection + SQL migration runner
│   │   ├── migrations/001_init.sql # users, groups, roles, bindings, tokens, audit_logs
│   │   └── repositories.js         # Data access layer & default seeding
│   ├── auth/
│   │   ├── authMiddleware.js       # Cookie JWT, Bearer JWT, and krg_ API token resolver
│   │   ├── authRoutes.js           # /auth/login, /auth/logout, /api/v1/logout, /auth/me, /auth/assets/*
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
│   │   └── adminRoutes.js          # /gw-admin & /gw-admin/api/* CRUD endpoints
│   ├── proxy/
│   │   ├── kestraClient.js         # Upstream Basic Auth client + execution->ns LRU cache
│   │   ├── kestraProxy.js          # Streaming proxy, CSRF guard, SSE flush, HTML injection
│   │   └── uiBridge.js             # Serves src/public/ui-bridge.js
│   └── public/
│       ├── assets/ui.css           # Compiled Tailwind CSS v4 + shadcn stylesheet
│       ├── assets/ui-kit.js        # Reusable theme controller, confirm dialog, toast kit
│       ├── login.html              # Gateway sign-in UI (Light & Dark)
│       ├── admin.html              # Floating-sidebar RBAC Admin Console (Light & Dark)
│       └── ui-bridge.js            # Soft-lock, route guard, centered modal, session bar
└── test/
    ├── rbac.test.js                # Unit tests (matcher, evaluator, policy, client JS syntax)
    └── gateway.integration.test.js # Full HTTP integration tests with mock Kestra
```

---

## Disclaimer & License

This is an independent open-source project and is not affiliated with or endorsed by Kestra Technologies. It wraps Kestra Open Source strictly through documented Kestra HTTP APIs without modifying Kestra code or bypassing Enterprise licensing.

Licensed under the [MIT License](LICENSE).
