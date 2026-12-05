# CAIO — Project Documentation

> **CAIO (Chief AI Officer)** is a document-grounded AI business advisor and audit platform. Companies upload their plans, financials, pitch decks, and SOPs into private workspaces, get a scored 7-factor business audit, and chat with an AI advisor that cites their actual documents and remembers key business facts over time.

---

## 1. What Is This Project About?

Most AI chatbots give generic advice because they don't know your business. **CAIO** solves this by creating an isolated, private knowledge base for each company ("workspace"):

1. **Upload or Write Documents**: Drop in PDFs, Word docs (`.docx`), Markdown, CSVs, JSON, or HTML files—or write notes directly inside CAIO's built-in Markdown editor.
2. **Scored Business Audits**: CAIO reads your uploaded corpus + business memory and generates a structured, versioned **Business Audit** scored from `0–100` across **7 mandatory sections** (`Revenue`, `Strategy`, `Finances`, `Operations`, `Marketing & Sales`, `Product`, `Risk`), complete with strengths, weaknesses, recommendations, consulting advice, and document citations.
3. **Citation-Backed AI Advisor**: Chat with an AI advisor that searches your company's documents before answering, cites the exact files it used, and automatically saves durable business facts, decisions, goals, and constraints into **Business Memory**.
4. **Workspace Isolation & Roles**: Supports multiple isolated workspaces per user with server-enforced roles (`owner`, `admin`, `member`).
5. **Credits & Payments**: Every workspace gets **1 free audit report**. Additional report packs (₹799 for 10 reports) can be purchased via **Razorpay**.

---

## 2. Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend Framework** | React 19, TypeScript, TanStack Start + TanStack Router |
| **Styling & UI** | Tailwind CSS v4, custom shadcn-style primitives, Lucide icons, Streamdown (Markdown rendering), light/dark theme |
| **Backend & Database** | [Convex](https://convex.dev) (database, reactive queries, mutations, actions, HTTP router, file storage) |
| **Authentication** | `@convex-dev/auth` (Password provider with email + password reset flow) |
| **Vector Search / RAG** | `@convex-dev/rag` (per-workspace namespaces) + OpenAI `text-embedding-3-small` (1536 dims) |
| **AI / LLM** | Vercel AI SDK (`ai`, `@ai-sdk/react`) routed through **OpenRouter** (`@openrouter/ai-sdk-provider`, default model `anthropic/claude-sonnet-4.5`) |
| **Document Parsing** | `unpdf` (PDF), `mammoth` (DOCX), built-in text/HTML stripping |
| **Payments** | Razorpay Checkout + HMAC-SHA256 signature verification |
| **Deployment** | Vercel (via `vite build` + `scripts/vercel-output.mjs`) |

---

## 3. How Does It Work? (Core Workflows)

### A. Authentication & User Sync
1. Protected routes (`/app/*`, `/onboarding`) are wrapped in `<AuthGate>` (`src/components/app/auth-gate.tsx`).
2. Users sign in, sign up, or reset their password using email + password via `@convex-dev/auth`.
3. Once authenticated, `<AuthGate>` calls `api.users.ensureCurrentUser` to sync the user's record in the `users` table.

### B. Workspaces & RBAC
- Users can belong to multiple workspaces (`memberships` table).
- Every public Convex query/mutation/action checks authentication (`requireUser` or `internal.guards.workspaceAccess`) and verifies the minimum required role (`member < admin < owner`) via `convex/lib/rbac.ts`.
- Creating a workspace (`api.workspaces.create`) automatically creates:
  - An `owner` membership
  - An empty `businessProfiles` record
  - A `creditAccounts` record seeded with **1 free report credit**

### C. Document Upload & Ingestion Pipeline
1. In `/onboarding` or `/app/$workspaceId/documents`, an admin/owner drops files into `<UploadDropzone>`.
2. Client requests a Convex storage upload URL (`api.documents.generateUploadUrl`), `POST`s the file directly to Convex storage, and creates a DB record (`api.documents.createUploadRecord`) with status `processing`.
3. Convex schedules `internal.ingest.processDocument` (a Node.js action in `convex/ingest.ts`):
   - Downloads the file blob from Convex storage.
   - Extracts text (`unpdf` for PDF, `mammoth` for DOCX, tag-stripping for HTML, raw text for TXT/MD/CSV/JSON).
   - Splits text into chunks using `defaultChunker`, saves them in `documentChunks`, and indexes them into Convex RAG under namespace `workspace:<workspaceId>`.
   - Updates document status to `ready` (or `failed` with `statusReason`).
4. **Audit Invalidation**: Whenever a document becomes `ready` (or a written note is indexed), any `current` audit versions in that workspace are automatically marked `outdated`.

### D. In-App Markdown Notes ("Write")
- At `/app/$workspaceId/write`, admins/owners can write Markdown documents directly on the platform and embed images (stored in Convex file storage).
- Saving a note (`api.notes.create` / `api.notes.update`) schedules `internal.notes.indexNote`, which indexes the note into the same workspace RAG namespace so the advisor and audits treat it just like an uploaded file.

### E. AI Advisor Chat
1. At `/app/$workspaceId/chat`, the UI uses `@ai-sdk/react`'s `useChat` with `DefaultChatTransport` pointing to Convex's HTTP endpoint `POST /api/chat` (`convex/http.ts`), passing the user's auth token in `Authorization: Bearer <token>`.
2. `convex/http.ts` verifies the user, checks workspace membership, loads `businessProfiles` + active `memoryFacts`, and persists the user message.
3. It runs an up-front RAG search (`rag.search`) on the user's message to guarantee grounding and citations.
4. It checks `modelSupportsTools()` (via OpenRouter's endpoints API):
   - **If tool-capable**: gives the model `searchDocuments` (RAG search) and `saveMemoryFact` (writes to `memoryFacts`).
   - **If not tool-capable**: relies on the up-front RAG context and schedules `internal.ai.extractMemoryFromExchange` after the turn finishes.
5. Streams the response back to the client and persists the assistant message + deduplicated citations on finish.

### F. Business Audit Engine & Billing
1. At `/app/$workspaceId/audit` (or `/onboarding`), an admin/owner clicks **Run audit**, calling `api.ai.runAudit`.
2. `runAudit` deducts **1 credit** up-front (`internal.billing.consumeReportCredit`). If the balance is `0`, it throws `ConvexError('NO_CREDITS')`, triggering the Razorpay `<PaywallDialog>` in the UI. If generation fails, the credit is automatically refunded (`internal.billing.refundReportCredit`).
3. `generateAuditReport` runs **6 targeted RAG probe queries** (revenue, strategy, financials, operations, marketing/sales, product/risks) + loads business memory, then calls `generateObject` with a Zod schema.
4. `normalizeSections` guarantees all 7 required sections (`Revenue` first) appear in order, and scores are clamped to `0–100`.
5. `internal.audits.internalCreateVersion` saves an immutable `auditVersions` row, marks prior `current` versions `outdated`, and updates `audits.latestVersionId`.
6. **Razorpay Flow**: `api.billing.createOrder` creates a Razorpay order (₹799 for 10 credits); after checkout, `api.billing.verifyPayment` verifies the HMAC-SHA256 signature and credits the workspace idempotently.

---

## 4. What File Does What

### Root Configuration & Scripts
| File | Purpose |
| :--- | :--- |
| `package.json` | Dependencies and npm/bun scripts (`dev`, `build`, `build:vercel`, `test`, `lint`, `format`, `check`, `deploy`). |
| `vite.config.ts` | Vite configuration with Tailwind CSS v4, TanStack Start, React, and TanStack Devtools. |
| `tsconfig.json` | TypeScript strict config with `#/*` and `@/*` path aliases pointing to `./src/*`. |
| `tsr.config.json` | TanStack Router config (`target: "react"`). |
| `vercel.json` | Sets Vercel build command to `bun run build:vercel`. |
| `scripts/vercel-output.mjs` | Packages `dist/client` + bundles `dist/server/server.js` into `.vercel/output` (Vercel Build Output API v3). |
| `wrangler.jsonc` | Legacy Cloudflare Workers config (comment in `vite.config.ts` notes Cloudflare target was dropped in favor of Vercel). |
| `AGENTS.md` / `CLAUDE.md` | Agent instructions (requires reading `convex/_generated/ai/guidelines.md` before editing Convex code). |

### Backend (`convex/`)
| File | Purpose |
| :--- | :--- |
| `convex/convex.config.ts` | Registers the `@convex-dev/rag` component. |
| `convex/schema.ts` | Defines all database tables, indexes, and shared validators (`workspaceRole`, `documentStatus`, `messageRole`, `memoryFactType`). |
| `convex/auth.config.ts` | Configures JWT auth provider (`CONVEX_SITE_URL`, `applicationID: "convex"`). |
| `convex/auth.ts` | Sets up `@convex-dev/auth` with the `Password` provider, normalizes auth errors into `ConvexError` codes, and includes a one-time `deleteAuthForEmail` bootstrap mutation. |
| `convex/http.ts` | Convex HTTP router: mounts auth routes and `POST /api/chat` (streaming AI advisor with CORS, RAG, tools, and message persistence). |
| `convex/guards.ts` | Internal queries (`workspaceAccess`, `chatContext`) used by actions/HTTP actions to check membership and load workspace memory. |
| `convex/rag.ts` | Instantiates `RAG` with OpenAI `text-embedding-3-small` and defines `workspaceNamespace(workspaceId)`. |
| `convex/prompts.ts` | Prompt builders: `formatBusinessMemory`, `advisorSystemPrompt`, `REQUIRED_AUDIT_SECTIONS`, `auditInstructions`. |
| `convex/ai.ts` | AI actions: `retrieveWorkspaceContext`, `runAudit` (7-section structured audit + credit handling), and `extractMemoryFromExchange` (post-turn memory extraction). |
| `convex/ingest.ts` | `'use node'` action `processDocument`: extracts text from PDF/DOCX/TXT/MD/CSV/JSON/HTML, chunks it, stores chunks, and indexes into RAG. |
| `convex/users.ts` | `me`, `ensureCurrentUser`, `getById`. |
| `convex/workspaces.ts` | `listMine`, `create` (seeds owner membership, business profile, and 1 free credit), `update`, `listMembers`, `setMemberRole`. |
| `convex/documents.ts` | `list`, `generateUploadUrl`, `createUploadRecord` (schedules `processDocument`), `remove`, plus internal helpers (`internalGet`, `internalSetStatus`, `internalReplaceChunks`). |
| `convex/notes.ts` | CRUD for in-app Markdown notes (`list`, `get`, `create`, `update`, `remove`), image upload helpers, and `indexNote` RAG indexing action. |
| `convex/conversations.ts` | `list`, `create`, `messages`, `addMessage`, and `internalAddMessage` (auto-titles new conversations from first user message). |
| `convex/memory.ts` | Business profile (`getBusinessProfile`, `updateBusinessProfile`) and memory facts (`listFacts`, `upsertFact`, `internalRecordFact`, `deactivateFact`). |
| `convex/audits.ts` | `list`, `createVersion`, `internalCreateVersion` (handles versioning and marks previous `current` versions `outdated`). |
| `convex/billing.ts` | `status` (checks if `balance > 0`), `createOrder` (Razorpay), `verifyPayment` (HMAC verification), and internal credit/payment mutations. |
| `convex/admin.ts` | Platform admin queries/mutations (`listUsers`, `listWorkspaces`, `listPayments`, `grantCredits`, `listInvites`, `topUpAdminWorkspace`) gated to a hardcoded `ADMIN_EMAIL`. |
| `convex/lib/auth.ts` | `requireUser` and `userProfileFromIdentity`. |
| `convex/lib/rbac.ts` | `requireMembership` and `requireRole` (`member < admin < owner`). |
| `convex/lib/credits.ts` | `FREE_REPORT_CREDITS` (1), `REPORT_PACK` (₹799 / 10 credits), `getCreditAccount`, `ensureCreditAccount`, `adjustCredits`. |
| `convex/lib/llm.ts` | OpenRouter provider setup (`modelSlug`, `chatModel`) and `modelSupportsTools()` check with per-isolate caching. |
| `convex/lib/ids.ts` | `uuid()` and `now()` helpers. |

### Frontend (`src/`)
| File | Purpose |
| :--- | :--- |
| `src/router.tsx` | Creates the TanStack Router instance using generated `routeTree.gen.ts`. |
| `src/styles.css` | Global Tailwind CSS v4 theme variables (light & dark), typography (`Fraunces` & `Manrope`), and landing page styles. |
| `src/integrations/convex/provider.tsx` | Wraps the app in `ConvexAuthProvider` using `VITE_CONVEX_URL`. |
| `src/lib/theme.tsx` | `ThemeProvider`, `useTheme`, `ThemeToggle`, and `themeInitScript` (prevents flash of wrong theme). |
| `src/lib/consulting.ts` | Consulting CTA config (`CONSULTING_NAME`, `CONSULTING_PHONE`, `CONSULTING_WHATSAPP_URL`). |
| `src/lib/razorpay.ts` | Lazy-loads `https://checkout.razorpay.com/v1/checkout.js` and opens the checkout modal. |
| `src/lib/utils.ts` | `cn()` Tailwind class-merging helper. |
| `src/components/app/auth-gate.tsx` | `<AuthGate>` + sign-in / sign-up / password-reset UI. |
| `src/components/app/app-shell.tsx` | `<AppShell>` sidebar/mobile nav, workspace switcher, user info, sign-out, `<PageHeader>`, `<PageScroll>`. |
| `src/components/app/document-upload.tsx` | `useDocumentUpload` hook and `<UploadDropzone>` drag-and-drop uploader. |
| `src/components/app/doc-status.tsx` | `<DocStatusBadge>` for `uploading`, `processing`, `ready`, `failed`. |
| `src/components/ui/*` | Reusable UI primitives: `badge.tsx`, `button.tsx`, `card.tsx`, `input.tsx`, `label.tsx`, `separator.tsx`, `table.tsx`. |
| `src/routes/__root.tsx` | Root HTML document shell, meta tags, stylesheet, `ThemeProvider`, and `ConvexProvider`. |
| `src/routes/index.tsx` | Public marketing landing page (`/`). |
| `src/routes/onboarding.tsx` | 3-step onboarding wizard (`/onboarding`): create workspace → upload docs → run first audit. |
| `src/routes/app/route.tsx` | Auth-protected layout for `/app/*`. |
| `src/routes/app/index.tsx` | Workspace picker (`/app`); redirects to `/onboarding` if user has no workspaces. |
| `src/routes/app/$workspaceId/route.tsx` | Wraps workspace sub-routes in `<AppShell>`. |
| `src/routes/app/$workspaceId/chat.tsx` | Advisor chat UI (`/app/$workspaceId/chat`) with conversation sidebar, streaming responses, tool badges, and citations. |
| `src/routes/app/$workspaceId/documents.tsx` | Document manager (`/app/$workspaceId/documents`) with upload dropzone, status table, and delete action. |
| `src/routes/app/$workspaceId/write.tsx` | Markdown editor (`/app/$workspaceId/write`) with toolbar, image upload, and live preview. |
| `src/routes/app/$workspaceId/audit.tsx` | Business Audit dashboard (`/app/$workspaceId/audit`) with score gauge, 7 section bars, findings, consulting CTA, citations, and Razorpay paywall. |
| `src/routes/app/$workspaceId/settings.tsx` | Workspace settings (`/app/$workspaceId/settings`): editable Business Profile, Business Memory facts list, and Members table. |
| `src/routes/admin/index.tsx` | Admin dashboard (`/admin`) for viewing users, workspaces, payments, invites, and granting/topping up credits. |

---

## 5. Database Schema Overview (`convex/schema.ts`)

- **Auth & Users**: `users`, `authSessions`, `authAccounts`, `authRefreshTokens`, `authVerificationCodes`, `authVerifiers`, `authRateLimits`
- **Multi-Tenancy**: `workspaces`, `memberships` (`owner` | `admin` | `member`)
- **Knowledge Corpus**: `documents` (file metadata + status), `documentChunks` (extracted text chunks + citation labels), `notes` (in-app Markdown docs)
- **Advisor & Memory**: `conversations`, `messages` (with `citations`), `businessProfiles`, `memoryFacts`
- **Audits**: `audits`, `auditVersions` (immutable scored reports, `current` | `outdated`)
- **Billing**: `creditAccounts`, `creditLedger`, `payments` (Razorpay orders)

---

## 6. How to Run Locally

### Prerequisites
- **Node.js** (v22+ recommended; `v24.16.0` is installed on this machine) or **Bun** (`package.json` and `README.md` use `bun`, though `npm`/`npx` also work if Bun isn't installed).
- A **Convex** account/project.
- API keys for **OpenRouter** (LLM) and **OpenAI** (embeddings).
- *(Optional)* **Razorpay** test/live keys if testing paid report packs.

### Step 1: Install Dependencies
```bash
bun install
# or if bun is not installed:
npm install
```

### Step 2: Configure Local Environment Variables
Create a `.env.local` file in the project root with your Convex URLs:
```env
CONVEX_DEPLOYMENT=dev:your-deployment-name
VITE_CONVEX_URL=https://your-deployment.convex.cloud
VITE_CONVEX_SITE_URL=https://your-deployment.convex.site
# Optional: override WhatsApp consulting number
# VITE_CONSULTING_PHONE=+919876543210
```

### Step 3: Set Convex Deployment Environment Variables
Set the backend secrets in your Convex deployment:
```bash
npx convex env set OPENROUTER_API_KEY "your-openrouter-key"
npx convex env set OPENAI_API_KEY "your-openai-key"
# Optional (defaults to anthropic/claude-sonnet-4.5):
npx convex env set CAIO_CHAT_MODEL "anthropic/claude-sonnet-4.5"
# Optional (for Razorpay billing):
npx convex env set RAZORPAY_KEY_ID "your-razorpay-key-id"
npx convex env set RAZORPAY_KEY_SECRET "your-razorpay-key-secret"
```

### Step 4: Start Convex & Frontend Dev Servers
Run Convex in one terminal:
```bash
npx convex dev
# (or: bunx --bun convex dev)
```

Run the Vite frontend in a second terminal:
```bash
npm run dev
# (or: bun --bun run dev)
```

The app will be available at **`http://localhost:5173`**.

### Useful Commands
```bash
npm run build   # Production build
npm run lint    # Run ESLint
npm run check   # Check Prettier formatting
npm run test    # Run Vitest
```
