# llm_tutorial

TypeScript/Next.js API scaffold for an LLM-based learning app.

## Setup

```bash
npm install
cp .env.example .env.local
```

Fill `OPENAI_API_KEY` in `.env.local`. Do not commit `.env.local`.

## Development

```bash
npm run dev
```

API routes:

- `GET /api/health`
- `GET /api/models`
- `POST /api/chat`
- `POST /api/quiz/generate`
- `POST /api/answer/evaluate`
- `POST /api/embeddings`

## Verification

```bash
npm run typecheck
npm test
npm run smoke:llm
```
