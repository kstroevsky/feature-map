# Feature Map — Complete Architecture Modernization & Migration Plan

**Project:** [kstroevsky/feature-map](https://github.com/kstroevsky/feature-map)\
**Objective:** Transform Feature Map into a scalable, modular, AI-native product-management application while preserving and strengthening its Claude ecosystem integrations.

---

# 1. Vision and architectural principles

## 1.1. The objective

Feature Map should evolve from a Claude Artifact containing a complex, increasingly difficult-to-maintain HTML application into a professional product-management workspace.

Its purpose is to provide a structured, continuously synchronized representation of a product, combining:

- Product features and their maturity.
- User journeys and workflows.
- Relationships and dependencies between features.
- Design references, variants and previews.
- Product decisions, approvals and unresolved questions.
- Roadmaps and priorities.
- Evidence from Claude Design, conversations, specifications and source code.
- AI-assisted analysis and agent task management.

The application should support increasingly sophisticated visualization and interaction without making the underlying architecture increasingly difficult to understand.

## 1.2. The most important architectural decision

**Separate the application from Claude's runtime, but preserve Claude as a first-class product integration.**

Feature Map should have one shared application architecture with three execution environments:

1. **Claude Artifact:** native Claude capabilities wherever supported.
2. **Standalone web:** independent deployment, authentication and storage.
3. **Local development:** complete application functionality using mock services and deterministic fixtures.

The application must not require Claude to render, navigate, calculate relationships or manage its domain state.

However, it should exploit Claude capabilities whenever they are available.

In particular, preserve:

- Claude-powered reasoning within the application.
- Claude identity and permissions.
- Shared Artifact persistence and real-time updates.
- Claude comments and anchored task handoff, where supported.
- Claude Code integration.
- Claude Design synchronization.
- The existing Feature Map CLI and plugin.
- Existing project data and binding formats.

## 1.3. Architectural principles

| Principle                         | Application                                                  |
| --------------------------------- | ------------------------------------------------------------ |
| Modular monolith                  | One application, clearly separated modules                   |
| Vertical feature slices           | Organize code around product functionality                   |
| Functional core, imperative shell | Domain calculations independent of runtime                   |
| Ports and adapters                | Claude, storage and graph engines are interchangeable        |
| Single source of truth            | One canonical product model                                  |
| Explicit state transitions        | Commands instead of arbitrary mutations                      |
| Provenance                        | Every important extracted fact can be traced to its source   |
| Progressive enhancement           | Host capabilities enhance rather than define the application |
| Incremental migration             | Preserve working behavior and existing data                  |
| Agent-friendly development        | Clear boundaries, contracts and independent testability      |

Do not introduce microservices, a graph database, CRDTs, Kubernetes or other infrastructure without a demonstrated requirement.

---

# 2. Existing implementation: preserve and improve

The current `main` branch at commit `5cf2831146a214cfe83ecf02fec9e2aa8ee795e4` is the migration baseline.

The primary architectural problem is the concentration of responsibilities in `tool/panel/panel.html`.

It currently combines:

- HTML and styling.
- Product data and normalization.
- UI state.
- Product-management logic.
- Graph calculations and rendering.
- Relationship derivation.
- Lists and filters.
- Persistence and synchronization.
- Claude integrations.
- Navigation and interactions.

Other parts of the repository are already substantially more modular.

## 2.1. Preserve existing components

| Component           | Action                                           |
| ------------------- | ------------------------------------------------ |
| `tool/lib/`         | Preserve and progressively migrate to TypeScript |
| `tool/bind.mjs`     | Preserve CLI interface                           |
| `tool/schemas/`     | Preserve and strengthen                          |
| `tool/runtime/`     | Preserve verified runtime versions               |
| `tool/viewer.js`    | Preserve initially; gradually modularize         |
| `tool/viewer.css`   | Refactor into preview-specific styles            |
| `.claude-plugin/`   | Preserve                                         |
| `hooks/`            | Preserve existing automation behavior            |
| `agents/`           | Preserve specialized agent responsibilities      |
| `skills/`           | Preserve existing workflows                      |
| `docs/workspace.md` | Retain as a product specification and evolve     |
| `tool/test/`        | Preserve as regression protection                |
| `hooks/*.test.ts`   | Preserve                                         |

The current CLI and plugin should remain independently usable.

Do not force them to depend on the React application or its npm dependency tree.

## 2.2. Preserve the existing project format

Existing projects should continue using their established structure, including:

- `feature-map/config.json`
- `product/features.json`
- `product/project.json`
- `plan/*.json`
- `bindings/bindings.json`
- `decisions/`
- `log/`
- `schemas/`

Existing bindings, design references, hashes, synchronization markers and project-specific decisions must remain compatible.

New data fields should be introduced through explicit, reversible migrations.

Never require every existing consumer project to regenerate its data simply because the application frontend has changed.

---

# 3. Technology stack

Use mature, widely adopted technologies with strong ecosystems and good support from both Claude Code and Codex.

Exact package versions should be selected and pinned during implementation, based on the latest stable releases and actual Artifact compatibility. Do not blindly use `latest`.

| Area                     | Recommended technology                                |
| ------------------------ | ----------------------------------------------------- |
| Frontend                 | React                                                 |
| Language                 | TypeScript, strict mode                               |
| Build                    | Vite + Rolldown                                       |
| Package manager          | pnpm                                                  |
| Workspace                | pnpm workspaces                                       |
| Application state        | Zustand                                               |
| UI primitives            | Base UI                                               |
| Styling                  | CSS Modules + CSS variables                           |
| Graph visualization      | Existing AntV G6                                      |
| Flow editor              | React Flow, when justified                            |
| Graph algorithms         | Graphology where useful                               |
| Graph layout             | Existing layout + selective ELK.js                    |
| Runtime validation       | Ajv                                                   |
| Data contracts           | Existing JSON Schema                                  |
| Unit testing             | Vitest                                                |
| Browser testing          | Playwright                                            |
| Component development    | Storybook                                             |
| Tables                   | TanStack Table                                        |
| Virtualization           | TanStack Virtual                                      |
| Localization             | i18next                                               |
| Icons                    | Lucide                                                |
| State machines           | TypeScript state unions; XState for complex workflows |
| Local persistence        | IndexedDB/Dexie, when needed                          |
| Architecture enforcement | ESLint restrictions + dependency-cruiser              |

### Framework decision

Use React rather than introducing a less familiar frontend framework.

React offers the strongest overall ecosystem for the combination of complex inspectors, interactive editors, graph integrations, accessible UI primitives and development tooling.

Next.js is unnecessary at this stage. Feature Map does not require SSR, SEO or server-side React components.

Vite is a better fit for a client-side application with multiple distribution targets.

---

# 4. Target repository structure

Use a lightweight monorepo, separating the application, shared domain logic, infrastructure and existing plugin.

```
feature-map/
│
├── apps/
│   └── panel/
│       ├── src/
│       │   ├── app/
│       │   │   ├── App.tsx
│       │   │   ├── bootstrap.ts
│       │   │   ├── providers.tsx
│       │   │   ├── routing.ts
│       │   │   └── shell/
│       │   │
│       │   ├── entries/
│       │   │   ├── development.tsx
│       │   │   ├── artifact.tsx
│       │   │   └── standalone.tsx
│       │   │
│       │   ├── modules/
│       │   │   ├── workspace/
│       │   │   ├── feature-catalog/
│       │   │   ├── feature-inspector/
│       │   │   ├── overview/
│       │   │   ├── roadmap/
│       │   │   ├── user-flows/
│       │   │   ├── decisions/
│       │   │   ├── lists/
│       │   │   ├── design-preview/
│       │   │   ├── design-library/
│       │   │   ├── activity/
│       │   │   └── ai-assistance/
│       │   │
│       │   ├── platform/
│       │   │   ├── capabilities/
│       │   │   ├── adapters/
│       │   │   └── bootstrap/
│       │   │
│       │   ├── state/
│       │   ├── ui/
│       │   │   ├── primitives/
│       │   │   ├── patterns/
│       │   │   ├── tokens/
│       │   │   └── styles/
│       │   └── i18n/
│       │
│       └── package.json
│
├── packages/
│   ├── contracts/
│   │   ├── schemas/
│   │   ├── generated/
│   │   ├── validation/
│   │   └── migrations/
│   │
│   ├── domain/
│   │   ├── features/
│   │   ├── areas/
│   │   ├── relationships/
│   │   ├── flows/
│   │   ├── decisions/
│   │   ├── lists/
│   │   └── readiness/
│   │
│   ├── application/
│   │   ├── commands/
│   │   ├── queries/
│   │   ├── projections/
│   │   └── workflows/
│   │
│   ├── graph-core/
│   │   ├── projection/
│   │   ├── aggregation/
│   │   ├── layout/
│   │   └── algorithms/
│   │
│   └── test-fixtures/
│
├── integrations/
│   ├── claude-code/
│   │   ├── task-bridge/
│   │   └── mcp-server/
│   │
│   ├── claude-design/
│   │   └── import/
│   │
│   └── agent-protocol/
│
├── adapters/
│   ├── claude-artifact/
│   ├── standalone/
│   └── development/
│
├── tool/                         # Existing CLI
├── .claude-plugin/
├── agents/
├── hooks/
├── skills/
├── docs/
│   ├── architecture.md
│   ├── data-contracts.md
│   ├── workspace.md
│   ├── testing.md
│   └── adr/
│
├── tests/
│   ├── integration/
│   ├── e2e/
│   ├── visual/
│   └── performance/
│
├── scripts/
│   ├── build-artifact.ts
│   ├── package-tool.ts
│   └── verify-distribution.ts
│
├── AGENTS.md
├── CLAUDE.md
├── package.json
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

This is the target organization, not a requirement to create every directory immediately.

Introduce modules when their functionality is migrated.

---

# 5. Domain model and canonical product representation

This is the most important architectural improvement.

The product model must exist independently of the frontend, graph renderer, Claude runtime and persistence provider.

## 5.1. Separate entities

The core model should contain distinct entities:

- Feature.
- Area.
- User flow.
- Flow step.
- Relationship.
- Decision.
- Design binding.
- Design variant.
- Screen.
- Evidence reference.
- Product assessment.
- Feature list.
- Roadmap phase.
- Agent task.

Features should have stable IDs and should not be defined by their position in a particular UI.

Example:

```
interface ProductSnapshot {
  schemaVersion: number;
  revision: string;

  features: Record<FeatureId, Feature>;
  areas: Record<AreaId, Area>;
  screens: Record<ScreenId, Screen>;
  flows: Record<FlowId, UserFlow>;
  decisions: Record<DecisionId, Decision>;
  bindings: Record<BindingId, DesignBinding>;
  variants: Record<VariantId, DesignVariant>;
  relationships: Record<RelationshipId, Relationship>;
}
```

Human-controlled product-management decisions should be stored separately:

```
interface ProductDecisions {
  assessments: Record<FeatureId, FeatureAssessment>;
  priorities: Record<FeatureId, Priority>;
  variantChoices: Record<FeatureId, VariantChoice>;
  lists: Record<ListId, FeatureList>;
  manualRelationships: Record<RelationshipId, Relationship>;
}
```

The effective product representation is calculated from these inputs.

```
const effectiveProduct = reconcileProduct(
  importedSnapshot,
  productDecisions
);
```

This prevents AI-extracted information, human decisions and calculated values from being confused.

## 5.2. Separate maturity dimensions

Do not represent product maturity through one overloaded status.

Use independent dimensions:

| Dimension         | Example values                        |
| ----------------- | ------------------------------------- |
| Design maturity   | Missing, partial, complete            |
| Decision maturity | Open, unresolved, resolved            |
| Approval          | Not reviewed, approved, rejected      |
| Exploration       | Experimental, committed               |
| Design freshness  | Current, changed, outdated            |
| Implementation    | Not started, in progress, implemented |
| Verification      | Untested, passed, failed              |
| Priority          | Must, should, could, won't            |
| Roadmap phase     | Current, next, later                  |

The UI can derive simplified statuses from these dimensions.

Define precedence rules centrally and test them.

An approved feature should not silently lose its approval merely because its design has changed. Instead, it should become outdated and require re-review.

## 5.3. Provenance and evidence

Every important extracted fact should be traceable.

```
interface EvidenceReference {
  sourceId: string;
  sourceRevision: string;
  locator: string;
  extractedAt: string;

  kind:
    | "design"
    | "conversation"
    | "specification"
    | "human"
    | "repository";

  confidence?: number;
}
```

This enables:

- Understanding why a feature exists.
- Distinguishing human decisions from AI interpretations.
- Finding contradictory requirements.
- Detecting outdated information.
- Understanding the impact of design changes.
- Reviewing the evidence behind readiness assessments.

Provenance should be part of the domain model, not an optional UI annotation.

---

# 6. Application state and command architecture

Use Zustand with separate stores and selective subscriptions.

Do not replace the current global variables with one giant reactive store.

## 6.1. State ownership

| Store                 | Responsibility                            |
| --------------------- | ----------------------------------------- |
| Product snapshot      | Imported product information              |
| PM decision store     | Approvals, priorities and notes           |
| Workspace store       | Selection, filters, active layers         |
| Preferences store     | Theme, density and view preferences       |
| Inspector store       | Drawer state and selected tabs            |
| Assistant runtime     | Per-feature prompts, streamed answers, and handoff status |
| Command history       | Undo/redo                                 |
| Synchronization state | Pending operations and conflicts          |
| Graph runtime         | Camera and transient pointer interactions |
| Preview runtime       | Active board and walkthrough state        |

Frequently changing graphical state should not cause unrelated components to rerender.

For example, pointer coordinates and drag positions should remain within the graph interaction subsystem.

## 6.2. Unified commands

All product-changing actions should go through a command layer.

```
type ProductCommand =
  | {
      type: "feature.approve";
      featureIds: FeatureId[];
    }
  | {
      type: "feature.setPriority";
      featureIds: FeatureId[];
      priority: Priority;
    }
  | {
      type: "feature.moveToPhase";
      featureIds: FeatureId[];
      phaseId: PhaseId;
    }
  | {
      type: "relationship.create";
      relationship: Relationship;
    }
  | {
      type: "list.reorder";
      listId: ListId;
      orderedIds: FeatureId[];
    };
```

Commands should own:

- Validation.
- Permission checks.
- Optimistic updates.
- Undo information.
- Persistence.
- Conflict detection.
- Audit metadata.

The same command must be callable from the UI, keyboard shortcuts, agent tools and future automation.

Undo should not blindly restore stale values over newer remote changes. Check expected revisions and report conflicts.

---

# 7. Claude ecosystem integration architecture

This section is a central part of the new plan.

Claude must remain a first-class integration, but application code must not directly depend on undocumented or environment-specific global APIs.

## 7.1. Capability-based host integration

Introduce a host capability contract.

```
interface HostCapabilities {
  identity: IdentityProvider;
  decisions: DecisionRepository;
  ai: AIProvider;
  comments: CommentProvider;
  agentTasks: AgentTaskProvider;
  designSources: DesignSourceProvider;
  publishing: PublishingProvider;
}
```

The application receives implementations during initialization.

The actual capabilities should be detected and verified, not assumed.

### Claude Artifact adapter

Wrap the existing interfaces:

- `window.claude.use("db")`
- `window.claude.use("user")`
- `window.claude.use("sample")`
- `window.claude.use("comments")`

Keep these references inside the Artifact adapter only.

The adapter should translate them into the application's internal interfaces.

Do not expose `window.claude` to domain logic or React components.

Important: the availability and compatibility of these legacy APIs in newer Artifact environments must be established through a real integration test. Do not assume that modern Artifact templates expose identical interfaces.

### Development adapter

Provide complete in-memory implementations:

- Mock identity.
- Mock database.
- Real-time subscriptions.
- Mock permissions.
- Mock Claude responses.
- Mock comments and task handoff.

Local development should not require an active Claude session.

### Standalone adapter

Prepare interfaces for:

- Own authentication.
- Own persistence.
- AI provider.
- Agent task transport.
- Optional hosted synchronization.

Do not implement an entire standalone backend during the initial frontend migration.

Only build it when independent deployment becomes an actual requirement.

## 7.2. Capability detection

The UI should distinguish between:

- Available.
- Unavailable.
- Unsupported.
- Requires authorization.
- Temporarily disconnected.
- Read-only.

For example, if the user can inspect features but cannot write decisions, the application should remain functional in read-only mode.

Do not interpret a failed permission lookup as permission to write.

## 7.3. Native Claude functionality to preserve

| Functionality           | Integration strategy                |
| ----------------------- | ----------------------------------- |
| Current user identity   | Claude Artifact adapter             |
| User profiles           | Claude Artifact adapter             |
| Shared PM database      | Claude Artifact adapter             |
| Real-time updates       | Claude Artifact adapter             |
| Permission checking     | Claude Artifact adapter             |
| Claude reasoning        | Native Artifact provider            |
| Streaming responses     | Native Artifact provider            |
| Anchored comments       | Comments adapter                    |
| Claude Code handoff     | Comments adapter or task bridge     |
| Design source retrieval | Claude Code/plugin integration      |
| Publishing              | Existing plugin publishing workflow |

The old Artifact adapter should remain supported until a replacement is verified.

Do not replace native Claude inference with API calls by default. This would change usage billing and introduce API credential management.

API access should be an explicit standalone option.

## 7.4. Modern Artifact compatibility investigation

Before the main migration, build a small React compatibility prototype.

Test:

1. React bundle execution.
2. CSS and asset loading.
3. Persistent storage.
4. Database reads and writes.
5. Real-time subscriptions.
6. User identity.
7. Permission checks.
8. Claude invocation.
9. Streaming responses.
10. Comment creation and anchoring.
11. Claude Code handoff.
12. Artifact publishing and updating.
13. Data persistence across application releases.
14. Worker and iframe behavior.
15. Actual storage and execution limits.

Run these tests against the currently working Artifact environment and the intended newer Artifact environment separately.

Do not assume that features, storage limits or APIs from one environment are available in the other.

**Compatibility with Claude is a release gate, not a future optimization.**

---

# 8. Claude Code, Codex and agent integration

Feature Map should evolve into a structured interface between human product managers and coding agents.

The application should not simply display AI-generated product information. It should enable agents to retrieve context, propose changes and report results through controlled interfaces.

## 8.1. Agent task protocol

Introduce a shared task model.

```
interface AgentTask {
  id: string;
  featureIds: FeatureId[];

  instruction: string;
  context: ProductContext;

  status:
    | "pending"
    | "accepted"
    | "running"
    | "completed"
    | "failed"
    | "cancelled";

  assignee?: string;
  result?: AgentResult;

  createdAt: string;
  updatedAt: string;
}
```

## 8.2. Task transport

Support several transports:

1. Existing Claude anchored comments.
2. Local task bridge for development.
3. MCP integration.
4. Optional authenticated backend queue.

The user experience should not depend on which transport is used.

The existing workflow should remain recognizable:

- Open a feature.
- Write a request.
- Send it to Claude.
- Track execution.
- Receive the result.
- Review proposed changes.
- Accept or reject them.

## 8.3. MCP interface

Create a dedicated Feature Map MCP server for Claude Code and other compatible agents.

Potential tools:

```
feature_map.get_project_context
feature_map.get_feature
feature_map.search_features
feature_map.get_relationships
feature_map.get_user_flows
feature_map.get_decisions
feature_map.get_design_evidence

feature_map.propose_feature_change
feature_map.propose_relationship
feature_map.propose_decision
feature_map.submit_task_result
```

The server should provide structured context and controlled mutation proposals.

Do not expose unrestricted database writes.

AI-proposed changes should be distinguishable from accepted human decisions.

MCP is an integration protocol, not a replacement for the application's own command layer.

Claude Code can connect to MCP servers through project-level or user-level configuration. See the [official Claude Code and MCP guidance](https://www.anthropic.com/research/claude-code-best-practices).

## 8.4. Shared agent instructions

Use a root `AGENTS.md` for common instructions.

Use a minimal `CLAUDE.md` to reference the shared instructions where needed.

Document:

- Architecture.
- Module ownership.
- Data contracts.
- Testing requirements.
- Prohibited dependency directions.
- Build commands.
- Migration conventions.
- Definition of done.

Use separate worktrees and branches for concurrent tasks.

---

# 9. Graph visualization architecture

Preserve AntV G6 initially.

The current workspace contains significant custom functionality that would be expensive and risky to reproduce during the frontend migration.

Do not replace the graph renderer simultaneously with the framework migration.

## 9.1. Separate graph semantics from rendering

Use the following pipeline:

```
Canonical product relationships
          ↓
Graph projection
          ↓
Aggregation and semantic zoom
          ↓
Layout calculation
          ↓
Graph scene
          ↓
Renderer adapter
          ↓
AntV G6
```

The graph core must be testable independently of G6 and React.

## 9.2. Renderer abstraction

```
interface GraphRenderer {
  mount(container: HTMLElement): void;
  update(scene: GraphScene): void;

  updateInteraction(state: InteractionState): void;

  getViewport(): Viewport;
  setViewport(viewport: Viewport): void;

  subscribe(
    listener: GraphEventHandler
  ): () => void;

  destroy(): void;
}
```

Keep this interface limited to capabilities actually used by Feature Map.

Do not build a speculative universal graph-renderer framework.

## 9.3. Technology decisions

| Technology   | Intended use                                     |
| ------------ | ------------------------------------------------ |
| AntV G6      | Main relationship workspace                      |
| React Flow   | Dedicated flow editing                           |
| ELK.js       | Directional workflows and dependency diagrams    |
| Graphology   | Graph algorithms and indexes                     |
| Sigma.js     | Possible future high-density WebGL visualization |
| Cytoscape.js | Alternative for specialized graph analysis       |

Use the existing pinned G6 runtime initially. Any upgrade requires checking package provenance, dependencies and behavioral compatibility.

## 9.4. Relationship layers

Support independently switchable layers such as:

- User flows.
- Dependencies.
- Navigation.
- Shared screens.
- Shared components.
- Decisions.
- Alternatives.
- Data dependencies.
- Implementation links.
- Change impact.

A feature may participate in several relationships simultaneously.

The graph should not be restricted to one hierarchy.

Avoid creating a direct edge between every pair of features sharing a common screen or component. Use hubs or aggregation where appropriate.

## 9.5. Semantic zoom and stable layout

The graph should have different levels of detail:

- Areas.
- Feature groups.
- Individual features.
- Relationship details.

Preserve positions where possible.

Use incremental layout, persistent positions, deterministic calculations, cached results and explicit rearrangement commands.

Do not automatically rearrange the entire workspace after every product change.

Mental-map stability is more important than minimizing edge crossings in every update.

---

# 10. Persistence and synchronization

Keep Claude Artifact persistence as the first production adapter.

Do not immediately introduce an independent backend.

However, improve the internal persistence model significantly.

## 10.1. Separate confirmed and pending state

Maintain:

- Confirmed remote state.
- Pending local operations.
- Optimistic application projection.
- Conflict state.

Each operation should have:

```
interface DecisionOperation {
  id: string;
  actorId: string;

  targetType: string;
  targetId: string;

  changes: Record<string, unknown>;

  expectedRevision?: string;
  createdAt: string;

  status:
    | "pending"
    | "submitted"
    | "confirmed"
    | "conflicted"
    | "failed";
}
```

Use unique operation IDs and idempotent retries.

Do not lose the original operation when retrying a failed write.

## 10.2. Concurrency

The existing implementation uses whole-document writes and per-document promise queues.

This should be improved through:

- Explicit operation intent.
- Revision checking where supported.
- Conflict detection.
- Idempotency.
- Reconciliation.
- Clear error states.

The adapter must expose the actual guarantees of its underlying backend.

Do not promise transactional writes or compare-and-swap behavior unless the host supports them.

## 10.3. Audit history

Keep the existing change-history concept.

Improve it with:

- Operation IDs.
- Actor identity.
- Before/after values.
- Timestamps.
- Origin (human, AI or import).
- References to related tasks.
- Reconciliation status.

The application should distinguish a proposed change, an accepted change and a successfully persisted change.

## 10.4. What not to introduce yet

- CRDT synchronization.
- Event sourcing for the entire product.
- Neo4j or another graph database.
- A custom distributed synchronization engine.

These may become useful later, but current product-management operations do not justify them.

---

# 11. Design-preview architecture and security

Treat the existing `viewer.js` as a separate execution subsystem.

It handles more than rendering: iframe management, runtime injection, bindings, highlighting, variant selection and walkthrough execution.

Preserve its behavior initially.

Then extract:

```
design-preview/
├── PreviewPanel.tsx
├── PreviewToolbar.tsx
├── VariantComparison.tsx
│
├── engine/
│   ├── PreviewEngine.ts
│   ├── FrameManager.ts
│   ├── BindingResolver.ts
│   ├── HighlightLayer.ts
│   ├── WalkthroughPlayer.ts
│   ├── RuntimeLoader.ts
│   └── PreviewBridge.ts
│
└── adapters/
    └── legacy-viewer.ts
```

## 11.1. Isolate imported executable HTML

The existing preview system creates iframes using imported HTML and directly accesses their documents.

This creates a security boundary that should be improved.

The target architecture should use:

- Sandboxed preview iframes.
- Separate preview execution contexts.
- Restricted communication through `postMessage`.
- Message schema validation.
- Per-session nonces.
- Content Security Policy.
- Controlled network access.
- Explicit permissions for preview interactions.

Do not let imported design scripts inherit unrestricted access to the parent application's storage or runtime.

Moving to a sandbox requires changing the current direct DOM access model. Implement it incrementally and preserve existing walkthrough functionality through a dedicated bridge.

---

# 12. UI and design-system architecture

Build a small, consistent design system.

Use Base UI for accessible primitives and CSS Modules for component-specific styling.

Use shared CSS tokens for:

- Surfaces.
- Typography.
- Borders.
- Spacing.
- Density.
- Status colors.
- Graph relationship colors.
- Animation.
- Panel dimensions.

Prefer native CSS capabilities:

- Container queries.
- CSS Grid.
- Custom properties.
- Cascade layers.
- Subgrid.
- Logical properties.
- Reduced-motion preferences.

## 12.1. Shared interaction patterns

Build reusable patterns for:

- Feature inspectors.
- Resizable panels.
- Property rows.
- Context menus.
- Selection bars.
- Command palettes.
- Search and filtering.
- Empty states.
- Confirmation dialogs.
- Status indicators.

Do not build every screen as a separate design system.

## 12.2. Complex interaction states

Use explicit state machines selectively.

Good candidates:

- Dragging and connecting graph elements.
- Multi-step feature creation.
- Preview walkthroughs.
- Asynchronous AI workflows.
- Conflict resolution.
- Bulk operations.

Do not introduce XState for every ordinary UI toggle.

---

# 13. Performance architecture

Establish benchmarks before attempting premature optimization.

Suggested test datasets:

| Fixture | Features | Purpose            |
| ------- | -------- | ------------------ |
| Small   | 100      | Basic interactions |
| Medium  | 500      | Normal workspace   |
| Large   | 2,000    | Stress testing     |
| Extreme | 10,000   | Scalability limits |

Initial performance targets:

| Operation          | Target                                  |
| ------------------ | --------------------------------------- |
| Selection feedback | Under 50 ms                             |
| Inspector opening  | Under 100 ms                            |
| Layer switching    | Under 100 ms for typical datasets       |
| Filtering          | Under 100 ms for typical datasets       |
| Graph interaction  | Approximately 60 FPS on target hardware |

These are engineering targets, not existing measured performance.

Prioritize:

1. Selective state subscriptions.
2. Incremental graph updates.
3. Precomputed relationship indexes.
4. Cached graph projections.
5. Virtualized tables.
6. Lazy-loaded design previews.
7. Worker-based expensive calculations where supported.

Keep synchronous or cooperatively scheduled fallbacks for environments that restrict workers.

Do not introduce Rust/WASM until profiling identifies a specific bottleneck.

---

# 14. Testing and quality assurance

Preserve existing tests and expand them into a comprehensive test architecture.

| Test type              | Responsibility                              |
| ---------------------- | ------------------------------------------- |
| Domain tests           | Maturity, priorities and reconciliation     |
| Property-based tests   | Graph invariants and reversible commands    |
| Graph projection tests | Nodes, edges, aggregation and layers        |
| Layout tests           | Determinism and position stability          |
| Adapter tests          | Claude, standalone and mock implementations |
| Component tests        | Interactions and accessibility              |
| Integration tests      | Commands, stores and persistence            |
| E2E tests              | Complete PM workflows                       |
| Visual tests           | Graph, inspector, dialogs and previews      |
| Artifact tests         | Actual packaged application                 |
| Performance tests      | Representative and extreme datasets         |

Use Vitest and Playwright.

Use Storybook for important UI scenarios.

## 14.1. Differential migration tests

This is especially important.

The legacy and new implementations should process identical project fixtures.

Compare:

- Effective feature statuses.
- Priorities.
- Relationship derivation.
- Flow membership.
- List ordering.
- Variant selection.
- Filtering.
- Readiness calculations.
- Design binding resolution.

Do not rely only on tests created during the rewrite.

Existing behavior must be independently captured before replacing it.

## 14.2. Development fixtures

Maintain realistic fixtures:

- Empty project.
- Mature product.
- Early-stage product.
- Large product.
- Conflicting designs.
- Missing bindings.
- Offline state.
- Read-only user.
- Concurrent modification.
- Broken preview runtime.
- Long localized labels.
- Narrow viewport.

Agents should be able to develop against these scenarios without connecting to a real Claude Artifact.

---

# 15. Distribution and build architecture

One source application should generate several distribution targets.

```
React + TypeScript source
          ↓
      Vite build
          ↓
   Distribution layer
          │
          ├── Development build
          │
          ├── Claude Artifact build
          │
          └── Standalone web build
```

## 15.1. Claude Artifact packaging

Preserve the existing publishing workflow.

The distribution process should:

1. Compile the application.
2. Embed project configuration and required data.
3. Package styles and runtime dependencies.
4. Generate deterministic build identifiers.
5. Calculate hashes.
6. Verify all published assets.
7. Produce a host-compatible artifact.
8. Publish using the existing plugin workflow.

An IIFE or single-bundle format is an option, not an assumed requirement. The exact output format must be determined by the compatibility spike.

Do not assume workers, external assets or dynamic imports are permitted by every Artifact environment.

## 15.2. Standalone web build

Generate an ordinary web application using the same domain and UI code.

Initially, standalone deployment may use mock services or read-only data.

Introduce an independent backend only when there is a concrete need for independent collaboration, persistence or authentication.

## 15.3. Preserve self-contained project installation

The current `setup.mjs` vendors the tool into consumer projects.

Preserve this property.

The consumer project should not need to install the full React development dependency tree.

Compile the application when releasing Feature Map, then distribute the compiled application alongside the CLI, runtime, schemas and required assets.

Keep the existing CLI compatible with its documented Node.js requirements. Do not force a frontend runtime upgrade to break existing CLI installations.

---

# 16. Concrete migration roadmap

Use incremental replacement rather than a big-bang rewrite.

## Phase 0 — Baseline and compatibility spike

**Goal:** Establish current behavior and verify Claude runtime compatibility.

Tasks:

- Freeze the current implementation as the reference.
- Record the current production build.
- Capture representative screenshots.
- Build a complete set of project fixtures.
- Document all current Claude APIs and capabilities.
- Test legacy Artifact integration.
- Test the intended modern Artifact environment separately.
- Verify persistence across application updates.
- Test Claude inference and streaming.
- Test anchored comments.
- Test publishing.
- Test iframe and worker restrictions.

**Exit criteria:** A small React application successfully demonstrates the required capabilities in the intended hosting environment, or the remaining limitations are explicitly documented with a fallback strategy.

Do not begin the full migration until this phase is complete.

## Phase 1 — Development infrastructure

**Goal:** Establish a modern development environment.

Tasks:

- Initialize pnpm workspace.
- Configure TypeScript strict mode.
- Configure Vite.
- Configure linting and formatting.
- Configure Vitest.
- Configure Playwright.
- Configure Storybook.
- Configure dependency boundaries.
- Create development and mock entrypoints.
- Add CI validation.

Keep the existing CLI and plugin working.

**Exit criteria:** Local development works independently of Claude, with automated tests and reproducible builds.

## Phase 2 — Domain extraction

**Goal:** Separate product logic from the legacy interface.

Extract:

- Feature normalization.
- Project configuration.
- Maturity calculations.
- Relationship derivation.
- Lists and ordering.
- Flow calculations.
- Variant resolution.
- Readiness calculations.
- Graph projections.
- Layout algorithms.

Create canonical typed contracts.

Validate all external data through schemas.

**Exit criteria:** The extracted domain reproduces the existing application's important calculations using regression fixtures.

## Phase 3 — Commands and state architecture

**Goal:** Introduce controlled state transitions.

Implement:

- Domain commands.
- Query functions.
- Zustand stores.
- Selectors.
- Command history.
- Undo/redo.
- Validation.
- Optimistic state.
- Conflict detection.

**Exit criteria:** All product-changing operations go through the command layer.

## Phase 4 — Platform adapters

**Goal:** Isolate external dependencies.

Implement:

- Claude Artifact adapter.
- In-memory development adapter.
- Standalone adapter interfaces.
- Identity provider.
- Decision repository.
- AI provider.
- Comment provider.
- Agent task provider.
- Capability detection.

Wrap existing Claude functionality rather than rewriting it.

**Exit criteria:** The application can run using either mock services or the existing Claude environment without changing domain logic or UI components.

## Phase 5 — React application shell

**Goal:** Establish the new presentation architecture.

Implement:

- Application shell.
- Navigation.
- Routing.
- Design tokens.
- Base UI primitives.
- Resizable panels.
- Common inspector patterns.
- Command palette.
- Localization.

Start with the feature catalog and inspector.

Do not migrate the entire graph workspace yet.

**Exit criteria:** The new application can display and interact with the real product model.

## Phase 6 — Graph workspace migration

**Goal:** Rebuild the complex workspace around the new architecture.

Tasks:

- Introduce the G6 adapter.
- Migrate node and edge styling.
- Migrate graph projection.
- Migrate layers.
- Migrate selection.
- Migrate filters.
- Migrate area territories.
- Migrate semantic zoom.
- Migrate layout.
- Migrate viewport controls.
- Preserve existing interactions.

**Exit criteria:** Existing workspace behavior is preserved, and new graph functionality can be implemented without modifying domain logic.

## Phase 7 — Remaining product-management views

Migrate independently:

- Overview.
- Feature inspector.
- Roadmap.
- User flows.
- Decisions.
- Lists and boards.
- Activity.
- Design library.

Introduce React Flow only if a dedicated flow editor is required.

**Exit criteria:** All important existing workflows are available in the new application.

## Phase 8 — Design-preview subsystem

**Goal:** Modernize `viewer.js` without losing existing functionality.

Tasks:

- Introduce PreviewEngine.
- Extract frame management.
- Extract binding resolution.
- Extract highlighting.
- Extract walkthrough playback.
- Introduce a restricted messaging bridge.
- Implement preview isolation.
- Verify all existing board types and runtimes.

**Exit criteria:** Existing design previews and walkthroughs work in the new application with a stronger security boundary.

## Phase 9 — Agent integration

**Goal:** Make Feature Map a structured control plane for AI agents.

Implement:

- Agent task model.
- Task transport.
- MCP server.
- Claude Code integration.
- Codex-compatible tools.
- Structured task results.
- Proposed changes.
- Human approval.
- Agent activity history.

Preserve the existing Claude comment handoff where available.

**Exit criteria:** Agents can retrieve product context, propose changes and report completed work through controlled interfaces.

## Phase 10 — Distribution and production cutover

**Goal:** Replace the legacy frontend safely.

Tasks:

- Build Artifact distribution.
- Build standalone distribution.
- Verify all runtime capabilities.
- Verify schema migrations.
- Verify database compatibility.
- Verify existing project upgrades.
- Verify publishing hashes.
- Run visual regression.
- Run E2E workflows.
- Run performance benchmarks.
- Deploy to a test project.
- Perform production cutover.

Keep the legacy application available as a temporary rollback option.

Retire it only after behavioral and data compatibility have been verified.

---

# 17. Architecture decisions to avoid

The following should not be introduced during the initial migration without explicit justification.

| Proposal                                | Decision                          |
| --------------------------------------- | --------------------------------- |
| Microservices                           | Avoid                             |
| Next.js                                 | Unnecessary currently             |
| Graph database                          | Not required                      |
| GraphQL                                 | Not required                      |
| Full event sourcing                     | Excessive                         |
| CRDTs                                   | Premature                         |
| Custom WebGL renderer                   | Premature                         |
| Rust/WASM                               | Benchmark first                   |
| Nx/Turborepo                            | Not necessary initially           |
| Universal plugin architecture           | Wait for concrete extension needs |
| One global application store            | Avoid                             |
| One component per graph primitive       | Avoid                             |
| Simultaneous G6 replacement             | Avoid                             |
| Simultaneous CLI rewrite                | Avoid                             |
| Independent backend before requirements | Avoid                             |

The objective is a highly maintainable application, not the largest possible technology stack.

---

# 18. Definition of done

The migration is complete when the following conditions are satisfied.

### Architecture

- No monolithic frontend file.
- Domain logic is independent of React and Claude.
- Clear module boundaries.
- No unrestricted global state.
- All product mutations go through commands.
- Runtime integrations are isolated behind adapters.

### Product functionality

- Feature catalog works.
- Feature inspector works.
- Relationship layers work.
- User flows work.
- Decisions and approvals work.
- Lists and roadmap work.
- Design previews work.
- Provenance is available.
- Existing project data is preserved.

### Claude ecosystem

- Claude Artifact functionality is verified.
- User identity and permissions work.
- Shared persistence works.
- Real-time synchronization works.
- Claude inference works where supported.
- Existing comment/task handoff is preserved where supported.
- Claude Code integration works.
- Design synchronization remains functional.
- Publishing remains reproducible.

### Development

- Local development works without Claude.
- Mock services are complete.
- Unit and integration tests pass.
- E2E tests pass.
- Visual regression is acceptable.
- Performance targets are measured.
- CI enforces architecture boundaries.
- Claude Code and Codex can work independently on different modules.

### Distribution

- Artifact build works.
- Standalone build works.
- Existing projects can upgrade safely.
- CLI remains compatible.
- Build hashes and publishing checks work.
- Rollback is possible.

---

# 19. Final architectural recommendation

The most important outcome is not replacing `panel.html` with React.

It is creating three independent but connected layers:

**1. Product intelligence**

The canonical domain model, evidence, relationships, decisions, readiness calculations and graph algorithms.

**2. Application experience**

The React interface, workspace, inspectors, graph renderer, flow editor, previews and interactions.

**3. Execution and integration**

Claude Artifact, Claude Code, Codex, design synchronization, persistence, agent task transport and standalone hosting.

These layers should evolve independently.

The result should be an application that:

- Can be developed locally without Claude.
- Can exploit Claude's native capabilities when hosted in Claude.
- Can eventually run independently.
- Can support multiple AI coding agents.
- Can manage increasingly complex product structures.
- Can introduce new visualization paradigms without changing the domain model.
- Can retain existing project data and integrations.
- Can evolve without repeatedly rewriting the application architecture.

**The strategic direction is not to leave Claude. It is to stop being architecturally dependent on Claude while becoming much more deeply integrated with its ecosystem.**

That is the foundation I would use for the next several years of Feature Map development.

---

# 20. Implementation rules for Claude Code and Codex

The migration must be executed incrementally.

Before implementing any phase:

1. Read the relevant architecture and data-contract documents.
2. Inspect the existing implementation and tests.
3. Identify the exact responsibilities being migrated.
4. Define the expected behavior and acceptance criteria.
5. Implement the smallest cohesive change.
6. Add regression tests.
7. Run the relevant tests and build.
8. Review dependency boundaries.
9. Update documentation and ADRs when architecture decisions change.
10. Report any unverified assumptions or unsupported host capabilities.

Do not:

- Rewrite unrelated modules.
- Delete legacy behavior before proving parity.
- Introduce abstractions without a concrete use case.
- Duplicate domain calculations.
- Bypass schemas.
- Make components access Claude globals directly.
- Modify production data during testing.
- Upgrade external runtimes without compatibility and security review.
- Claim an integration works without testing it in its actual environment.

Parallelize only independent workstreams with agreed contracts and separate worktrees.

The migration should be considered successful when the architecture makes future development easier, not merely when the old application has been replaced.

## **One important recommendation before implementation**

I would make **Phase 0 a separate, independently reviewed task**, not let Claude Code immediately start implementing the entire plan.

There are three particularly important unknowns:

1. Whether the current and newer Claude Artifact environments support the same persistence, identity, inference and comments capabilities.
2. Whether the compiled React application can preserve the existing preview runtime and publishing workflow.
3. Whether the existing PM data can be migrated without changing the behavior of already-published projects.

Resolving these first prevents a technically beautiful rewrite from accidentally removing the functionality that makes Feature Map valuable.

The plan deliberately treats unverified Artifact APIs as compatibility questions rather than assuming that modern and legacy environments are interchangeable. For the agent integration, the [official Claude Code/MCP documentation](https://www.anthropic.com/research/claude-code-best-practices?utm_source=chatgpt.com) is a useful implementation reference.
