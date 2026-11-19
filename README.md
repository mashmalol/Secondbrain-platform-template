# Secondmash

A local-first second brain over your AI chat exports — a DeepSeek export and a
ChatGPT export. Browse 392 sessions, search 16,895 passages, read the reasoning
between the prompts and answers, and ask an OpenAI-compatible model questions
answered **only** from your own history — with citations that jump back to the
exact message. The **Dots** view draws every chat as a star, joined by lines to
the chats it shares topics with.

Everything runs in the browser. There is no backend, no telemetry, and no analytics.
The original export files are read-only inputs and are never modified.

---

## Screenshots

![The Dots view: every chat as a star, joined to the chats it shares topics with](docs/screenshots/dots.png)

*Dots — dot colour is the provider, brighter lines mean closer subjects, and the whole
map is laid out at build time so it never redraws while you explore.*

| Dashboard | Archive |
|---|---|
| ![Dashboard with archive stats, activity chart, and recent sessions](docs/screenshots/dashboard.png) | ![Archive timeline tree with provider filters and session list](docs/screenshots/archive.png) |

| Search | Session reader |
|---|---|
| ![Full-text search with highlighted snippets grouped by session](docs/screenshots/search.png) | ![Session reader with reasoning blocks and tool traces](docs/screenshots/session.png) |

---

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173
```

`npm run dev` first runs `scripts/build-brain.mjs`, which turns both exports into static
JSON under `public/brain/`, then starts Vite.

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

## What's in the archive

The build validates the DeepSeek export against `chat_session_index.json` and imports
every `conversations-*.json` shard from the ChatGPT export:

| | |
|---|---|
| Sessions | 392 (151 DeepSeek + 241 ChatGPT) |
| Messages | 5,100 (2,524 user / 2,576 assistant) |
| Date range | Feb 1, 2023 → Nov 13, 2026 |
| Text | ~13.1M characters / ~4.3M tokens |
| Reasoning blocks | 821 |
| Tool traces | 464 |
| Attachments | 46 copied (17 MB) |
| Retrieval passages | 16,895 |
| Document refs not shipped in the export | 81 (shown as notices) |

The pipeline writes:

```
public/brain/
├─ meta.json                # totals, activity by month, top terms, integrity
├─ sessions.json            # sidebar metadata for all sessions
├─ sessions/<id>.json       # normalized messages, thinking, tools, files
├─ chunks.json              # retrieval corpus (~16 MB)
├─ constellation.json       # chat-to-chat topic graph + layout (dots view)
└─ files/<sessionId>/…      # copied attachments
```

`public/brain/` and `dist/` are generated and gitignored.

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
| `/settings` | Provider/model/key, retrieval effort, toggles, backup import/export, archive stats, danger zone |

Routes use `HashRouter`, so the static build works on any host without rewrite rules.

---

## Connecting a model

Open **Settings → Model connection** (or the “Add API key” button).

Presets:

- **DeepSeek** — `https://api.deepseek.com/v1`, `deepseek-chat` / `deepseek-reasoner`
- **OpenAI** — `https://api.openai.com/v1`
- **OpenRouter** — `https://openrouter.ai/api/v1`
- **Custom** — any OpenAI-compatible `/chat/completions` endpoint

The key is sent directly from your browser to the base URL you configure. It is never
bundled or proxied. “Remember on this device” stores it in `localStorage`; turn it off
to keep the key in `sessionStorage` for the current tab only. The **Forget saved key**
button removes both.

If the provider does not allow browser (CORS) requests, the app shows a clear network
error. DeepSeek and OpenRouter allow direct browser calls; a local OpenAI-compatible
server may need CORS enabled.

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

Continuation turns live in `localStorage` under `secondmash.continuations.v1`, are
included in backups, and are cleared by **Danger zone → Erase everything** (or the chats
erase action). They are kept separately from the read-only export. **Open in Ask** still
jumps to `/brain?session=<id>` when you want to search the whole archive instead.

---

## How retrieval works

1. `build-brain.mjs` normalizes both exports. DeepSeek fragments become messages with
   thinking and tool traces; ChatGPT conversations follow `current_node` back to the
   root so abandoned branches stay out, and reasoning recaps plus audio transcripts are
   folded into the messages they belong to. Message text is split into ~1,200-character
   windows with 150-character overlap, aligned to paragraph/code boundaries. Thinking
   blocks are indexed separately.
2. `src/workers/search.worker.ts` loads `chunks.json` lazily, builds a document-frequency
   map, and ranks with a BM25-style score plus title boost and recency tiebreak.
3. Search UI debounces 280 ms and groups deduped passages by session.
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
   joined to its single closest neighbour — 827 lines across 392 chats, 193 between
   providers.
3. A seeded force simulation (420 iterations, `mulberry32(0x5eed)`) positions the
   chats. The dense middle is then opened up — a gentle radial expansion and a short
   repulsion-only pass that separates near-overlapping dots — so the lines between
   chats stay readable.
4. Coordinates are normalised to `0..1` and `constellation.json` stores only
   `{id, x, y, degree}` dots and `{a, b, w}` lines, so the client just draws them —
   no simulation runs in the browser.

Dot colour is the provider, line brightness and weight are similarity, and lines
between DeepSeek and ChatGPT are white. Nothing is random at runtime: the same
exports always draw the same map.

---

## Privacy

- The archive lives in `public/brain/`, generated from your export.
- Notes (`secondmash.notes.v1`), conversations (`secondmash.conversations.v1`), and
  chat continuations (`secondmash.continuations.v1`) are in `localStorage`.
- Settings (`secondmash.settings.v1`) and an optionally remembered key
  (`secondmash.api-key`) are in `localStorage`; a session-only key uses
  `secondmash.session-key` in `sessionStorage`.
- A question sent to a model includes the retrieved passages or the recent turns of the
  reader you are continuing, so those excerpts leave the browser and go to the provider
  you chose. Nothing else does.
- **Export notes & chats** downloads a JSON backup containing notes, conversations, and
  continuations — not the API key or settings.
- **Danger zone → Erase everything** clears notes, conversations, continuations, the key,
  and settings.

The original `chat_sessions/`, `open ai chat/`, `chat_session_index.json`, `manifest.json`,
`user.json`, and `ui prompts/` are never written to.

---

## Project structure

```
scripts/build-brain.mjs             # both exports → normalized static data + integrity report
src/
├─ main.tsx, App.tsx                # entry, providers, HashRouter routes, error boundary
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

---

## Troubleshooting

- **“The archive could not be loaded”** — run `npm run brain:build` and reload; check that
  `public/brain/meta.json` and `sessions.json` exist.
- **“The constellation could not be drawn”** — `public/brain/constellation.json` is missing
  or was generated after the dev server started. Run `npm run brain:build` and restart
  `npm run dev` so Vite re-reads the public directory.
- **Search stays on “Indexing…”** — `chunks.json` is ~16 MB. The first search loads it in
  a worker; later searches are fast. Hard-refresh if the worker crashed.
- **“The browser could not reach the API”** — check the base URL, the model name, and
  whether the provider allows CORS from your origin.
- **401/403 from the provider** — the key was rejected; replace it in Settings.
- **A document file is missing** — 81 document references were not included in the
  original export. The reader shows a notice instead of a broken attachment.
