# Kas-Piverr

Full-stack skeleton project with **React + Vite**, **FastAPI**, **PostgreSQL**, and a **local Kaspa (`rusty-kaspad`) devnet node**, all orchestrated with Docker Compose.

## Services

| Service    | Stack                        | Local URL / Port                       |
| ---------- | ---------------------------- | -------------------------------------- |
| `frontend` | React 19 + Vite + TypeScript | http://localhost:5173                  |
| `backend`  | FastAPI + SQLAlchemy (async) | http://localhost:8000 (`/docs` for Swagger) |
| `postgres` | PostgreSQL 16                | `localhost:5432`                       |
| `kaspad`   | `kaspanet/rusty-kaspad` (devnet) | gRPC `16110`, wRPC Borsh `17110`, wRPC JSON `18110` |

## Quick Start

1. Copy the environment template (optional — sensible defaults are already set in `docker-compose.yml`):

   ```bash
   cp .env.example .env
   ```

2. Build and start all services:

   ```bash
   docker compose up --build
   ```

3. Open the app:
   - Frontend: http://localhost:5173
   - FastAPI Swagger UI: http://localhost:8000/docs
   - Combined health check (Postgres + Kaspa): http://localhost:8000/api/health
   - Kaspa node info: http://localhost:8000/api/kaspa/info

## Authentication

The app supports both **Email + Password (with Confirm Password)** and **Google Sign-In / Sign-Up** with JWT sessions backed by PostgreSQL:

- `POST /api/auth/signup` — Register with `email`, `password` (min 8 chars), `confirm_password`, and optional `name`
- `POST /api/auth/login` — Log in with `email` and `password`
- `POST /api/auth/google` — Verify a Google Identity Services ID token and sign in / register the user
- `GET /api/auth/me` — Fetch the currently authenticated user (`Authorization: Bearer <token>`)

### Enabling Google Sign-In

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create an **OAuth 2.0 Client ID** (Web application).
2. Add `http://localhost:5173` under **Authorized JavaScript origins**.
3. Set both `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID` in `.env` to your Client ID, then restart Docker Compose (`docker compose up --build`).

## Project Structure

```text
Kas-Piverr/
├── docker-compose.yml
├── .env.example
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   └── app/
│       ├── main.py       # FastAPI routes (/api/health, /api/kaspa/info, /api/items)
│       ├── config.py     # Environment settings
│       ├── database.py   # Async SQLAlchemy + asyncpg setup
│       ├── models.py     # Example Postgres table (items)
│       └── kaspa.py      # Async wRPC JSON WebSocket client for kaspad
└── frontend/
    ├── Dockerfile
    ├── package.json
    ├── vite.config.ts    # Proxies /api to FastAPI backend
    └── src/
        ├── App.tsx       # Starter dashboard (Postgres + Kaspa status & CRUD demo)
        ├── main.tsx
        └── index.css
```
