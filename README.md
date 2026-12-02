# Second Brain

A local-first, static second-brain template built over your own AI chat exports.
Browse every conversation, search the whole archive, read the reasoning between the
prompts and answers, and ask a model questions answered **only** from your history —
with citations that jump back to the exact message. The **Dots** view turns every chat
into a star, joined by lines to the chats it shares topics with.

Everything runs in the browser. There is no backend, no telemetry, and no analytics.
The original export files are read-only inputs and are never modified.

Use it as a personal app, or as the starting point for your own second-brain product:
the branding, storage namespace, export paths, and sample data are all easy to swap.

---

## Screenshots

![Dashboard — archive stats, activity, and recent sessions](docs/screenshots/dashboard.jpg)

| Archive | Search |
|---|---|
| ![Archive timeline with provider filters and session list](docs/screenshots/archive.jpg) | ![Full-text search with highlighted snippets grouped by session](docs/screenshots/search.jpg) |

| Session reader | Ask your archive |
|---|---|
| ![Session reader with reasoning blocks and message actions](docs/screenshots/session.jpg) | ![Ask-your-archive demo answer with numbered citations and a sources rail](docs/screenshots/brain.jpg) |

![Constellation — every chat as a star, joined to the chats it shares topics with](docs/screenshots/dots.jpg)

*Dots — chat colour is the provider, line brightness is topic similarity, and the layout
is generated at build time. The screenshots above use the bundled synthetic sample
archive, not a real export.*

---

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173
```

A fresh clone runs against the bundled sample in `data/sample/`, so you can explore the
app before importing anything. `npm run dev` first runs `scripts/build-brain.mjs`, which
turns the export into static JSON under `public/brain/`, then starts Vite.

Production build and preview:

```bash
npm run build        # typecheck + regenerate public/brain/ + vite build
npm run preview      # serve dist/ locally
```

Other scripts:

```bash
npm run brain:build  # rebuild public/brain/ only
npm run typecheck    # tsc -b
```

Node 20+ is recommended (the data pipeline uses modern `fs` APIs).

---

## Add your own archive

Put your exports under `data/`:

```
data/
├─ deepseek/          # chat_session_index.json + chat_sessions/
└─ chatgpt/           # conversations-*.json + attachment .dat files
```

Either source works on its own; both together are merged into one archive. The build
falls back to `data/sample/` only when it finds no real export. See
[`data/README.md`](data/README.md) for the exact folder layout and export sources.

Once your files are in place:

```bash
npm run brain:build
npm run dev
```

The build prints an integrity check for each source. If the index and session files
disagree, it tells you which count is off.

### Configuration

`brain.config.json` controls where the build reads and writes:

```json
{
  "deepseekDir": "data/deepseek",
  "chatgptDir": "data/chatgpt",
  "outDir": "public/brain"
}
```

Relative paths resolve from the repo root; absolute paths are fine. The same values can
be overridden per run with `BRAIN_DEEPSEEK_DIR`, `BRAIN_CHATGPT_DIR`, and `BRAIN_OUT`.

The pipeline writes:

```
public/brain/
├─ meta.json                # totals, activity by month, top terms, integrity
├─ sessions.json            # sidebar metadata for all sessions
├─ sessions/<id>.json       # normalized messages, thinking, tools, files
├─ chunks.json              # retrieval corpus
├─ constellation.json       # chat-to-chat topic graph + layout (dots view)
└─ files/<sessionId>/…      # copied attachments
```

`public/brain/` and `dist/` are generated and gitignored. Real exports under `data/` are
gitignored too; only the sample is committed.

---

## Screens

| Route | What it does |
|---|---|
| `/` | Galaxy hero, archive stats, activity chart, recent sessions, recurring themes |
| `/archive` | Timeline tree by year/month, provider filter, filterable session list, media/branch indicators |
| `/dots` | Constellation: every chat as a dot, connected to the chats it shares language with; hover for neighbours, pan/zoom, search, provider filter |
| `/session/:id?m=` | Full reader: markdown, code copy, collapsible reasoning, tool traces, attachments, model label, in-session filter, save-to-note, deep-link flash, and a composer that continues the chat in place |
| `/search?q=` | Full-text search with role/provider/reasoning/date filters, highlighted snippets, grouped by session |
| `/brain` | Ask-your-archive chat with streaming, tool activity, citations, a sources rail, and persisted conversations |
| `/notes`, `/notes/:id` | Markdown notes with tags, autosave, source-message links, delete confirmation |
| `/settings` | OpenRouter model/key, retrieval effort, toggles, backup import/export, archive stats, danger zone |

Routes use `HashRouter`, so the static build works on any host without rewrite rules.

---

## Connecting a model

Open **Settings → Model connection** (or the “Add API key” button). OpenRouter is the
only provider; the endpoint is fixed at `https://openrouter.ai/api/v1`.

1. Pick a model from the live OpenRouter catalogue. The list is fetched from
   `https://openrouter.ai/api/v1/models`; if that request fails, a short built-in list
   of common models is shown instead.
2. Paste an OpenRouter key (`sk-or-v1-…`). **Test connection** checks the key before
   saving.

The key is sent directly from your browser to OpenRouter. It is never bundled or
proxied. “Remember on this device” stores it in `localStorage`; turn it off to keep the
key in `sessionStorage` for the current tab only. The **Forget saved key** button removes
both.

### Demo mode

No key is required to use the app. Without one, `/brain` still retrieves the strongest
passages and returns an extractive answer with citations. Add a key for a synthesized,
streamed response.

### Continuing a chat

The session reader ends with a composer that picks the conversation up where the export
stopped, without leaving the reader. With a key connected, Send sends the last messages
of that session (up to 60 messages / 24,000 characters) as the prompt, followed by any
turns you have already added, and streams the model's reply as the next assistant turn.
The reply is told to match the original tone and length and to say when the answer
depends on something outside the transcript.

Continuation turns live in `localStorage` under `secondbrain.continuations.v1`, are
included in backups, and are cleared by **Danger zone → Erase everything** (or the chats
erase action). They are kept separately from the read-only export. **Open in Ask** still
jumps to `/brain?session=<id>` when you want to search the whole archive instead.

---

## How retrieval works

1. `build-brain.mjs` normalizes the exports. DeepSeek fragments become messages with
   thinking and tool traces; ChatGPT conversations follow `current_node` back to the
   root so abandoned branches stay out, and reasoning recaps plus audio transcripts are
   folded into the messages they belong to. Message text is split into ~1,400-character
   windows, aligned to paragraph/code boundaries. Thinking blocks are indexed separately.
2. `src/workers/search.worker.ts` loads `chunks.json` lazily, builds a document-frequency
   map, and ranks with a BM25-style score plus title boost and recency tiebreak.
3. Search UI debounces and groups deduped passages by session.
4. `/brain` retrieves passages for the question, registers them as numbered sources,
   optionally lets the model call tools (`search_history`, `get_session`,
   `list_sessions`, `save_note`), then streams the final answer with `[n]` citations.
5. Retrieval effort controls sources and output budget:

   | Effort | Passages | Output budget |
   |---|---|---|
   | Low | 5 | 1,200 |
   | Medium | 8 | 1,800 |
   | High | 12 | 2,600 |
   | Extra | 20 | 3,400 |
   | Max | 30 | 4,600 |

The model is instructed to answer only from the supplied sources, to say when something
is unknown, and to never invent citations. Citation chips navigate to
`/session/:id?m=<messageId>`.

---

## The constellation

The **Dots** view is generated by `build-brain.mjs` alongside the corpus:

1. Every session becomes a tf-idf vector built from its title and user prose.
2. Pairwise cosine similarity above `0.05` becomes a candidate line. The strongest
   lines are kept with a degree cap of five per chat, and any chat left alone is
   joined to its single closest neighbour.
3. A seeded force simulation (420 iterations, `mulberry32(0x5eed)`) positions the
   chats. A gentle radial expansion and a short repulsion-only pass then separate
   near-overlapping dots so the lines stay readable.
4. Coordinates are normalized to `0..1`, and `constellation.json` stores only
   `{id, x, y, degree}` dots and `{a, b, w}` lines, so the client just draws them —
   no simulation runs in the browser.

Dot colour is the provider, line brightness and weight are similarity, and lines
between DeepSeek and ChatGPT are white. Nothing is random at runtime: the same exports
always draw the same map.

---

## Privacy

- Real exports live under `data/` and are gitignored; the build only reads them.
- The normalized archive is generated into `public/brain/` and is gitignored.
- Notes (`secondbrain.notes.v1`), conversations (`secondbrain.conversations.v1`), and
  chat continuations (`secondbrain.continuations.v1`) are in `localStorage`.
- Settings (`secondbrain.settings.v1`) and an optionally remembered key
  (`secondbrain.api-key`) are in `localStorage`; a session-only key uses
  `secondbrain.session-key` in `sessionStorage`.
- A question sent to a model includes the retrieved passages or the recent turns of the
  reader you are continuing, so those excerpts leave the browser and go to OpenRouter.
  Nothing else does.
- **Export notes & chats** downloads a JSON backup containing notes, conversations, and
  continuations — not the API key or settings.
- **Danger zone → Erase everything** clears notes, conversations, continuations, the key,
  and settings.

Never commit a real export or a built `public/brain/` directory. The `.gitignore` is set
up to prevent both.

---

## Make it yours

- **Branding and storage namespace** — edit `src/lib/config.ts` (`APP_NAME`,
  `BRAND_LEAD`, `BRAND_ACCENT`, `STORAGE_PREFIX`). Then update the title and description
  in `index.html`.
- **Package name** — edit `name` in `package.json`.
- **Export locations** — edit `brain.config.json` or use the `BRAIN_*` env vars.
- **Sample archive** — replace `data/sample/` with your own tiny demo dataset, or delete
  it and rely on a real export.
- **Visual system** — the design tokens are in `src/styles/tokens.css`; page styles are
  in `src/styles/pages.css` and `src/styles/layout.css`.

---

## Project structure

```
scripts/build-brain.mjs             # export → normalized static data + integrity report
data/
├─ README.md                        # export layout and privacy notes
├─ sample/                          # bundled synthetic demo archive
├─ deepseek/                        # your export (gitignored)
└─ chatgpt/                         # your export (gitignored)
src/
├─ main.tsx, App.tsx                # entry, providers, HashRouter routes, error boundary
├─ lib/config.ts                    # template name + storage namespace
├─ components/
│  ├─ reactbits/                    # Galaxy, MagicBento, Dock, BranchedMenu, PromptBar
│  ├─ layout/                       # AppShell, DockNav
│  ├─ ui/                           # Bits, Modal, ConfirmDialog
│  ├─ Markdown.tsx                  # markdown + code copy + citation buttons
│  ├─ ProviderForm.tsx, KeyDialog.tsx
├─ pages/                           # Dashboard, Archive, Constellation, Session, Search, Brain, Notes, Settings
├─ hooks/                           # useAsync, useSettings
├─ lib/                             # brain, search, llm, chatEngine, notes, conversations, backup, format, storage, constellation
├─ workers/search.worker.ts         # lazy BM25 index
├─ styles/                          # tokens, base, layout, markdown, pages
└─ types/brain.ts
```

---

## Deploying

`npm run build` produces a fully static `dist/`. Upload it to Netlify, Vercel, GitHub
Pages, S3, or any static server. Because routing is hash-based, no SPA rewrite is needed.
If you deploy under a subpath, set Vite's `base` in `vite.config.ts`; `brainUrl()` and
attachment URLs follow `import.meta.env.BASE_URL` automatically.

Do not deploy a build that was generated from an export you do not want to publish: the
normalized archive in `dist/brain/` contains your message text.

---

## Troubleshooting

- **“The archive could not be loaded”** — run `npm run brain:build` and reload; check
  that `public/brain/meta.json` and `sessions.json` exist.
- **Still seeing the sample** — the build did not find a real export. Check the folder
  names under `data/` (or the paths in `brain.config.json`); the console prints which
  directories it used.
- **“The constellation could not be drawn”** — `public/brain/constellation.json` is
  missing or was generated after the dev server started. Rebuild and restart so Vite
  re-reads the public directory.
- **Search stays on “Indexing…”** — the first search loads `chunks.json` in a worker;
  later searches are fast. Hard-refresh if the worker crashed.
- **“The browser could not reach the API”** — check the selected model and that
  `openrouter.ai` is reachable from your network.
- **401/403 from OpenRouter** — the key was rejected; replace it in Settings.
- **A document file is missing** — some document references are not included in the
  export. The reader shows a notice instead of a broken attachment.
- **Integrity check fails** — the export's index and session files disagree. Re-export
  or check that every session JSON listed in `chat_session_index.json` is present.
