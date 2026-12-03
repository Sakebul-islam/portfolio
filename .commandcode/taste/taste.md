# Taste — Sakebul Islam

## Git & commits
- Never add a Co-Authored-By line (or credit Claude/Cursor) to commits — commits are author-only. Confidence: 0.95

## Workflow
- Do not modify code until explicitly told to proceed — deliver diagnosis/plan (e.g. a solution table) first and wait for the go-ahead. Confidence: 0.85

## Performance & data
- Prefers caching/on-demand revalidation over hitting the database on every visit — DB reads and bandwidth should be kept as low as possible (caching, fewer/costlier queries, bounded retention). Confidence: 0.6

## UI
- Avoid browser-native dialogs (`confirm()`, `prompt()`, `alert()`); build styled, custom in-app modal components instead. Confidence: 0.7
