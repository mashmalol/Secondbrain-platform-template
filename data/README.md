# Your export lives here

The build reads from this folder and writes only to `public/brain/`. Nothing here is
ever modified.

## Folder layout

```
data/
├─ deepseek/                     # optional
│  ├─ chat_session_index.json
│  ├─ manifest.json              # optional
│  ├─ user.json                  # optional
│  └─ chat_sessions/
│     ├─ <session-id>.json
│     └─ <session-id>_files/     # attachments, if your export has them
└─ chatgpt/                      # optional
   ├─ conversations-000.json
   ├─ conversations-001.json
   ├─ library_files.json         # optional
   └─ <file-id>.dat              # attachments, if your export has them
```

You can use either source on its own, or both together. Missing files are skipped.

## Where to get each export

- **DeepSeek** — use the JSON export that contains `chat_session_index.json` and a
  `chat_sessions/` folder. Keep those two names.
- **ChatGPT** — use the `conversations.json` data export, split into
  `conversations-*.json` files, plus the attachment payloads (`.dat` files) and
  `library_files.json` when present.

Rename/move the folders so they match the layout above, or point
`brain.config.json` at wherever you keep them:

```json
{
  "deepseekDir": "/absolute/path/to/my-deepseek-export",
  "chatgptDir": "/absolute/path/to/my-chatgpt-export",
  "outDir": "public/brain"
}
```

Environment variables work too:

```bash
BRAIN_DEEPSEEK_DIR=~/exports/deepseek BRAIN_CHATGPT_DIR=~/exports/chatgpt npm run brain:build
```

## Sample data

`data/sample/` contains a tiny synthetic export used when `data/deepseek` and
`data/chatgpt` are empty. It lets a fresh clone run immediately. Delete or replace it
once your own export is in place.

## Privacy

Real exports are gitignored. Only `data/README.md` and `data/sample/` are tracked.
Keep it that way: never commit an export, a generated `public/brain/`, or `dist/`.
