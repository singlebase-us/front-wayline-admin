# Wayline Admin Frontend — Software Design Description

Status: Iterating during implementation
Last updated: 2026-11-03

## 1. Purpose

Wayline Admin is an internal React administration console for authenticated Admin Users. It
manages Hub Users, Admin Users, Organizations, Developer Profiles, and Delivery Requests through the
public Gateway of `../back-wayline-ts`.

The first release implements only operations present in the backend OpenAPI contract. Missing
operations are not simulated and do not appear as disabled or misleading controls.

## 2. Scope

| Area               | Included                                                       | Excluded for now                         |
| ------------------ | -------------------------------------------------------------- | ---------------------------------------- |
| Authentication     | Login, access refresh, logout, protected routes                | Password reset, multi-factor auth        |
| Hub Users          | Dedicated tab, search, status filter, create, read, update, delete | —                                   |
| Admin Users        | Dedicated tab, status/UUID filters, create, read, update, delete | Username/email search (API unavailable) |
| Organizations      | Search, status/owner filter, list, detail, delete, service-point balance/ledger, grant and adjustment | Create, update, membership management    |
| Developer Profiles | Search, create, read, update, avatar upload, delete            | Server-side category filter              |
| Delivery Requests  | Status/task/user/organization filters, independently editable display content, shared graph-version workspace, edit lease, version history/diff/restore, dual approval, task-graph viewer/editor, execution fields, per-node service-hour deduction and deduction history | Create, delete, Admin comment detail, deduction reversal |

## 3. Technology and upstream basis

- React 19, TypeScript, Vite and pnpm.
- shadcn-admin structure: feature folders, authenticated application shell, TanStack Router,
  TanStack Query, TanStack Table, React Hook Form and Zod.
- React Flow (`@xyflow/react`) supplies the graph interaction primitives; `@wayline/task-graph`
  (ELK.js underneath) supplies the deterministic, technology-tree style left-to-right layout.
- cybercore-css plus project-owned semantic tokens for the Cyberpunk 2077-inspired retro visual
  language. No game trademarks, logos, fonts, or copied visual assets are used.

## 4. Architecture

```text
Browser
  -> TanStack Router (public/protected routes)
  -> Feature pages and React Query hooks
  -> Dedicated Axios API client
  -> Runtime environment selector chooses an isolated session and Gateway base URL
       -> /user/api/v1/admin/*
       -> /hub/api/v1/admin/*
       -> /ai/api/v1/admin/*
```

The frontend does not call Worker services directly. Gateway service prefixes are part of each
endpoint path, while the runtime environment owns only the Gateway base URL and authentication
storage namespace.

## 5. Environment model

| Runtime environment | Development-build default                                  | Production-build default                                   | Token storage key                       |
| ------------------- | ---------------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------- |
| development         | `https://test.back.wayline.studio` | `https://test.back.wayline.studio` | `wayline-admin-session:development`     |
| production          | `https://back.wayline.studio` | `https://back.wayline.studio`                              | `wayline-admin-session:production`      |

`VITE_API_DEVELOPMENT_BASE_URL` and `VITE_API_PRODUCTION_BASE_URL` can replace either Gateway
default at build time. `VITE_OSS_DEVELOPMENT_BASE_URL` and `VITE_OSS_PRODUCTION_BASE_URL` select
the public Supabase Storage bucket used for relative media paths. These are public configuration,
never secrets. `VITE_API_BASE_URL` remains a legacy fallback for the build's matching environment.
Local backend development can still opt into the Vite `/gateway` proxy with
`VITE_API_DEV_PROXY_TARGET`.

The selected environment is stored in `localStorage`. Switching environments reloads the
application so the API client, router guards, query cache, media URL resolver, and authentication
state are all initialized against one consistent target.

## 6. Authentication

The access token, its expiry time, the refresh token, and minimal Admin User identity are kept in
environment-specific `localStorage` entries. This allows development and production sessions to
coexist without sending either environment's token to the other Gateway. A legacy single-environment
`sessionStorage` entry is migrated once into the selected environment. Tokens within 30 seconds of
expiry are not restored and instead use the refresh flow.

On a protected request returning 401, the API client performs one shared refresh request. Queued
requests await the same promise and retry at most once. Refresh failure clears the local session
and moves the user to `/sign-in`. Logout revokes the refresh token on the backend before clearing
local state; local state is still cleared when the network call fails.

## 7. Data interaction

- Server-side search and filters are used whenever the API exposes them.
- Hub User and Admin User data are presented in separate tabs and never merged into one table.
- Admin User lists support server-side status filtering. Exact UUID lookup uses the detail API;
  username/email search is not presented because the list API does not expose a text query.
- Cursor pagination uses a client-side back-stack plus the returned `next_cursor`; the UI does not
  claim to know total pages.
- Search/filter changes reset the cursor stack.
- Delivery Request lists use server-side status classification plus exact task-ID and user-ID
  filters. Both identifiers are validated as UUIDs before a request is issued.
- Agent Analysis Result lists use server-side organization-ID and delivery-request-ID filters.
  Editing is limited to the output message and one graph payload, matching the backend contract;
  analysis input and relationship context remain read-only.
- Delivery Request detail pages embed a read-only task-graph viewer with pan, zoom, fit-view, and a
  minimap. `/tasks/:taskId/graph` opens the dedicated editor with draggable nodes, a node inspector,
  and automatic left-to-right layout. Edges are created through the explicit toolbar connection
  mode, which highlights valid targets and supports click-to-connect plus Escape cancellation.
  React Flow handles remain invisible positioning anchors rather than user-facing controls. The
  editor opens in an immersive shell mode that hides the sidebar and top bar; its toolbar can
  restore or hide both without remounting the graph canvas or changing the current viewport.
- Task-graph edits are saved as complete immutable `task-graph-version/v1` snapshots in the shared
  Current workspace. A saved Current Version may be submitted as the candidate for User/Admin
  confirmation; applying approval only changes which structural version is published. The editor
  enforces one terminal summary node, no summary outgoing edges, an acyclic graph, and a path from
  every task to that final objective before submission.
- Runtime status, priority, schedule, and assignee UUID arrays come from the separate
  `task-execution-document/v1`. They use node-level optimistic locking, can change without an edit
  lease or approval, and never get replaced when a structural version is published. A newly added
  node receives execution state as soon as its containing Current Version is saved.
- The task-node inspector edits planned start time with a browser-local datetime control and
  serializes it as an offset-aware ISO timestamp; clearing the control persists `null`.
- The task-node inspector assigns up to 20 Developer Profiles through a server-searched,
  cursor-paginated multi-select. The dropdown remains open while selecting multiple developers,
  and each selection change immediately updates the execution document's UUID array.
- Node and edge refs remain internal graph/AI identifiers. They are retained in API payloads and
  editor state but are never presented in the administrator-facing task-graph UI.
- Browser-created refs stay compact for reliable AI use: tasks use `n_T`, dependencies use `e_D`
  plus nine unambiguous random characters, and the summary prefers `n_SUMMARY`; full UUID strings
  are not used as graph refs.
- Task nodes resolve all unique assigned Developer Profiles in one cached batch request and show
  assignees as a compact avatar stack in both viewer and editor. Unassigned or unavailable profiles
  use a neutral placeholder avatar. The shared batch endpoint accepts both Hub User and Admin User
  trusted identities so the admin console can call it with its existing bearer session.
- Canvas coordinates are view state only: the current backend graph document stores topology and
  node attributes but no layout coordinates. Reopening or choosing auto-layout therefore uses ELK
  to derive a stable horizontal presentation.
- Task-node estimates remain stored as integer minutes. Cards display values through 60 minutes as
  minutes, values above 60 minutes through 24 hours as one-decimal `HOUR`, and values above 24
  hours as one-decimal `DAY`.
- Service points follow `prd-service-hour.md`: 1 point = 1 minute and every value stays an integer.
  Balances and minute values are shown as `12h 30m` next to the raw number. The organization detail
  dialog shows the balance, a cursor-paginated ledger filtered by `kind`, and a grant/adjustment
  form with a required note. The Delivery Request detail page drives deductions from
  `service-point-usage`: each deductible published task node opens a form for work minutes Y,
  `workday`/`weekend` and an optional note, previews `ceil(Y × multiplier)` points and the remaining
  quota, and blocks Y above the remaining quota or above the balance before submission. The client
  never sends a multiplier; the preview constants only mirror the server. Every write carries the
  account `lock_version`; a 409 (`423005`–`423008`) shows a specific message and refetches the
  account, usage and history so the administrator can retry. Node refs are mapped to published
  task titles and are not displayed; history on nodes removed from the published graph is labelled
  generically.
- Mutations invalidate the corresponding list and detail query keys.
- Delete operations require explicit confirmation; storage-level deletion semantics are not
  exposed in user-facing copy.
- Persisted media fields are resolved through the shared `objectContentUrl` helper. Absolute
  HTTP(S), blob, and data URLs pass through; OSS object paths are encoded and joined to the active
  environment's public Supabase Storage bucket base URL. New OSS binary
  uploads carry a backend-configured browser cache lifetime; existing objects retain their stored
  Supabase cache metadata until re-uploaded.

## 8. Visual system

The interface is a dense dark operations terminal. Yellow is the primary action color, cyan is
informational, magenta is destructive, and green is success. Angular panels, restrained scanlines,
monospace metadata, and numbered section labels supply the retro-futuristic character.

Animations are decorative only and disabled by `prefers-reduced-motion`. Body text, data tables,
keyboard focus, and form validation retain conventional accessible behavior.

## 9. Error handling

The API layer normalizes both Worker errors (`{code,message,...}`) and Gateway errors
(`{error:{code,message,request_id}}`) into one `ApiError`. User-facing notifications show the
message; request IDs remain visible for support correlation.

## 10. Verification plan

- TypeScript strict build.
- ESLint and unit tests for URL/query/error helpers.
- Production Vite build using the production base URL.
- Manual browser verification for login, responsive layout, each list/filter, form validation,
  write feedback, cursor navigation, expired-session handling, graph pan/zoom, node editing,
  version restore, independent execution updates, and left-to-right layout.

## 11. Implementation record

- 2026-10-20: SDD created; scope aligned to the current backend OpenAPI rather than planned APIs.
- 2026-10-20: Project baseline and environment model established.
- 2026-10-20: Authentication, shared cursor table, Hub User CRUD, Organization CRUD,
  Developer Profile CRUD/avatar flow, and Delivery Request read/status/revision flows implemented.
- 2026-10-20: Feature routes split into lazy bundles; task graph was intentionally deferred at this
  stage.
- 2026-10-20: Organization governance narrowed to list/search/detail/delete; Admin create and
  update controls and client methods were removed with the corresponding backend routes.
- 2026-10-20: Development API base changed to the hosted development Cloudflare Gateway; the
  production same-origin `/api-gateway` base remains unchanged.
- 2026-10-20: Gateway CORS contract added for all origins, with preflight handling and exposed
  request IDs; credentialed cross-origin cookies remain disabled.
- 2026-10-20: Identity management split into Hub User and Admin User tabs. Admin creation uses its
  dedicated endpoint; unsupported Admin directory/update/delete operations remain absent.
- 2026-10-20: Session recovery now persists the access token with an expiry timestamp, preventing
  reloads from depending on an immediate refresh request while preserving refresh fallback.
- 2026-10-20: Developer Profile avatars are rendered in the list and form preview through the
  reusable environment-aware object content URL resolver, with initials as an error fallback.
- 2026-10-20: Delivery Request filtering was aligned to operations needs: the list now filters by
  exact task ID and user ID, backed by server-side query support instead of page-local matching.
- 2026-10-20: A runtime DEV/PROD switch was added to the admin channel and sign-in screen. Gateway
  URLs and persisted authentication sessions are selected and isolated per environment.
- 2026-10-20: Agent Prompt management was added against the AI Worker API, including namespace and
  content search, creation, version appends, history, rollback, and deletion.
- 2026-10-20: Frontend contracts were synchronized with backend commits `fe9f671`, `5d97484`, and
  `8f72605`: full Admin User management, organization names in task lists, and Agent Analysis
  Result management were added.
- 2026-10-20: OSS binary uploads now persist a configurable `Cache-Control: max-age` policy in
  Supabase object metadata; the admin frontend continues to consume stable Gateway object URLs.
- 2026-10-21: Delivery task graphs were added to the task detail view and a dedicated editor route.
  React Flow provides viewport/node/edge interaction and ELK.js generates a layered left-to-right
  layout.
- 2026-10-21: Task-graph estimate labels now adapt from minutes to decimal `HOUR` and `DAY` values
  while keeping the API payload in integer minutes.
- 2026-10-21: Internal node and edge refs were removed from task-graph cards and inspector panels;
  refs remain available to the graph protocol and AI workflows only.
- 2026-10-23: Browser-created graph refs were shortened from UUID-derived strings to compact,
  type-marked identifiers so AI workflows can reference large graphs reliably.
- 2026-10-21: Task nodes now display their assigned Developer Profile as a compact avatar in both
  the read-only viewer and graph editor, resolved through the Developer Profile batch API.
- 2026-10-21: Read-only graph nodes now carry explicit React Flow dimensions from the ELK layout,
  allowing MiniMap to render them without relying on editable-node measurement callbacks.
- 2026-10-21: Graph viewport fitting is limited to the editor's first installation and the explicit
  “定位全图” action; adding, deleting, relayout, draft restore, and source synchronization preserve
  the administrator's current pan and zoom position.
- 2026-10-21: The graph editor now defaults to an immersive workspace without the application
  sidebar or top bar. A toolbar control toggles the persistent shell chrome without remounting the
  graph, while all routes outside the editor continue to use the normal administration layout.
  Responsive safe-area padding keeps the expanded editor visually separated from browser edges.
- 2026-10-21: The task workflow moved to the shared n8n-like Version model. The editor acquires and
  renews a 60-second edit lease, saves immutable task-graph snapshots, and submits a fixed candidate
  Version for User/Admin confirmation. Delivery Request title and description save independently of
  graph versions, leases, and approval. Version history supports graph diff and restore. Task
  execution state is loaded from a separate request-wide document and can be updated immediately
  for every node registered by a saved Current Version, including nodes that are not yet published.
- 2026-10-21: The frontend adopted `graph-document/v3` and the independent
  `task-execution-document/v1`. Graph versions contain only task structure and estimates;
  status, priority, schedule, and Developer Profile UUID arrays use node-level optimistic locking
  and remain unchanged when a candidate graph version is approved.
- 2026-10-21: Delivery Request detail pages allow administrators to switch explicitly between
  `planning`, `developing`, and `completed` with optimistic concurrency protection.
- 2026-10-21: Active approvals provide a read-only React Flow preview built from the published
  graph and the candidate Version diff. Added nodes and edges use green overlays, removed graph
  elements remain visible in red, and updated candidate values use yellow field highlights. The
  preview merges request-wide execution data for context without treating execution fields as
  versioned approval changes.
- 2026-10-21: Legacy requirement revisions, Graph Mutations, private graph drafts, integer graph
  revisions, and the removed Agent Analysis Result CRUD screen were deleted from the frontend.
- 2026-10-21: Deleting a task node now cascades to every incoming and outgoing edge without
  synthesizing a replacement edge. Any temporarily disconnected predecessor is surfaced by graph
  validation and must be reconnected explicitly by the administrator. Deletion operates directly
  on the current React Flow elements, preserving every surviving node coordinate and the viewport;
  node deletion therefore does not invoke ELK layout.
- 2026-10-21: Adding a predecessor is now an incremental canvas operation: the new task is placed
  in a free lane to the left of its target while existing node coordinates and the viewport remain
  unchanged. Full ELK recomputation remains available through the explicit “自动布局” action.
- 2026-10-21: Edge creation now has an explicit toolbar mode.
  Selecting a source task highlights only valid targets; clicking a target creates the edge, while
  clicking the canvas or pressing Escape cancels. Edge creation enforces cycle, duplicate,
  direction, and self-connection validation.
- 2026-10-21: Graph nodes retain invisible, non-interactive React Flow handles because the renderer
  uses their measured bounds as edge anchors. Both editor and read-only canvases hide these
  implementation details visually without removing the elements or suppressing edges.
- 2026-10-28: Synchronized with backend `e56181d` and `31f283b`. Version history lists now
  receive `DeliveryRequestVersionSummary` without `version_payload`, so the graph-size column was
  removed. Agent Prompt management was deleted together with the AI Worker; the Gateway no longer
  routes `/ai`.
- 2026-10-28: Task-graph layout moved to the public MIT package `@wayline/task-graph`
  (`wayline-task-graph` repository), shared with `front-wayline-user`. Tasks sit in the earliest
  column their dependencies allow, the final objective is pinned to the last column, and node order
  is derived from a ref-tie-broken topological sort so the same graph always yields the same layout. Edges follow ELK's orthogonal routes with rounded bends and fall
  back to smoothstep once an endpoint is dragged, until the next auto layout.
- 2026-10-28: The detail viewer, approval preview, and editor render through one `TaskGraphFlow`
  shell that owns node/edge types, background, controls, minimap, and zoom limits. Each surface
  only adds its own interaction (dragging, selection, edge clicks) and keeps the cyberpunk palette.
- 2026-10-28: The production build now calls `https://back.wayline.studio` directly instead of the
  same-origin `/api-gateway` path. The Cloudflare Worker only serves static assets, so `/api-gateway`
  requests reached the asset handler and sign-in failed with HTTP 405; the Gateway's open CORS
  makes the cross-origin call safe because sessions are bearer tokens, not cookies.

- 2026-11-03: Organization service points were added against Hub `423xxx` endpoints: balance and
  ledger in the organization detail dialog, grant/adjustment with optimistic locking, and a
  per-task service-hour panel with node deduction, preview and deduction history on the Delivery
  Request detail page. No UUID-addressed request sends `organization_id`; it remains only a filter
  on the Delivery Request list.

## 12. Implemented API mapping

| Feature                      | Gateway operation                                                                |
| ---------------------------- | -------------------------------------------------------------------------------- |
| Login / refresh / logout     | `POST /user/api/v1/admin/{login,token/refresh,logout}`                           |
| Hub User list/create         | `GET/POST /user/api/v1/admin/hub-users`                                          |
| Hub User read/update/delete  | `GET/PATCH/DELETE /user/api/v1/admin/hub-users/{id}`                             |
| Admin User list/create       | `GET/POST /user/api/v1/admin/users`                                              |
| Admin User read/update/delete | `GET/PATCH/DELETE /user/api/v1/admin/users/{id}`                                |
| Organization list/search     | `GET /hub/api/v1/admin/organizations`                                            |
| Organization detail/delete   | `GET/DELETE /hub/api/v1/admin/organizations/{id}`                                |
| Developer list/create        | `GET/POST /hub/api/v1/admin/developer-profiles`                                  |
| Developer read/update/delete | `GET/PATCH/DELETE /hub/api/v1/admin/developer-profiles/{id}`                     |
| Developer avatar             | `POST /hub/api/v1/admin/developer-profiles/avatar`, then `PATCH .../{id}/avatar` |
| Developer batch read         | `POST /hub/api/v1/developer-profiles/batch`                                     |
| Delivery Request list/read   | `GET /hub/api/v1/admin/delivery-requests[/{id}]`                                 |
| Delivery status              | `PATCH /hub/api/v1/admin/delivery-requests/{id}`                                 |
| Delivery display content     | `PATCH /hub/api/v1/admin/delivery-requests/{id}/content`                         |
| Task graph read              | `GET /hub/api/v1/admin/delivery-requests/{id}/task-graph`                        |
| Task execution read          | `GET /hub/api/v1/admin/delivery-requests/{id}/task-execution`                    |
| Task execution update        | `PATCH /hub/api/v1/admin/delivery-requests/{id}/task-execution/nodes/{nodeRef}`  |
| Version workspace            | `GET /hub/api/v1/admin/delivery-requests/{id}/workspace`                         |
| Edit lease                   | `POST/PUT/DELETE /hub/api/v1/admin/delivery-requests/{id}/edit-lease`            |
| Version save/history/restore | `POST/GET .../{id}/versions`, `POST .../versions/{versionId}/restore`            |
| Version diff                 | `GET /hub/api/v1/admin/delivery-requests/{id}/version-diff`                      |
| Change approval              | `POST/GET .../{id}/changes`, `GET .../changes/{changeId}` and command endpoint  |
| Service point account        | `GET /hub/api/v1/admin/organizations/{id}/service-point-account`                 |
| Service point ledger         | `GET/POST /hub/api/v1/admin/organizations/{id}/service-point-entries`            |
| Service point usage          | `GET /hub/api/v1/admin/delivery-requests/{id}/service-point-usage`               |
| Task deductions              | `GET /hub/api/v1/admin/delivery-requests/{id}/deductions`, `GET/POST .../task-graph/nodes/{nodeRef}/deductions` |

## 13. Source organization

```text
src/components       shared shadcn-style primitives, application shell, cursor data table
src/features         auth, users, organizations, developers, tasks, service-points
src/hooks            debounce and cursor back-stack
src/lib/api          environment validation, HTTP client, error normalization, service modules
src/stores           tab-scoped authentication state
src/styles           Cybercore overrides and Wayline semantic visual system
```

Feature route chunks are loaded lazily. The shared application shell, authentication client, and
design system remain in the entry bundle so navigation after sign-in is immediate. The lazy-route
Suspense boundary lives inside the workspace content area, keeping the sidebar and top navigation
mounted and visible while a destination chunk loads.
