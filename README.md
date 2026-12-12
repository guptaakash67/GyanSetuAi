# GyanSetu

GyanSetu is a full-stack scripture-guided chat platform. It uses Retrieval Augmented Generation (RAG) to retrieve relevant passages and generate grounded, conversational guidance across supported religious traditions.

## Features

- Scripture-guided AI chat
- Tradition and scripture-specific conversations
- Browser-local chat history, search, and deletion
- Light and dark interface themes
- JWT authentication with OTP email verification
- Password reset through SMTP
- Semantic scripture search
- Responsive desktop and mobile interface
- FastAPI Swagger UI with GyanSetu branding

## Tech Stack

### Client

- React 19
- Vite
- React Router
- Tailwind CSS
- Axios

### Server

- Python 3.11+
- FastAPI
- SQLAlchemy 2
- PostgreSQL or SQLite
- Redis
- JWT and bcrypt
- Groq ChatGroq
- LangChain LCEL
- Pinecone
- Hugging Face sentence-transformers
- SMTP email delivery

## Repository Structure

```text
GyanSetu/
├── client/
│   ├── src/
│   │   ├── components/
│   │   ├── context/
│   │   ├── data/
│   │   ├── hooks/
│   │   ├── lib/
│   │   ├── pages/
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── package.json
│   └── vite.config.js
├── server/
│   ├── app/
│   │   ├── ai/
│   │   ├── core/
│   │   ├── models/
│   │   ├── routes/
│   │   └── static/
│   ├── data/
│   ├── .env.example
│   └── requirements.txt
└── README.md
```

## Prerequisites

- Node.js 18 or newer
- Python 3.11 or newer
- PostgreSQL for the recommended deployment database
- Redis
- Groq API credentials
- Pinecone API credentials and an existing vector index
- An SMTP provider account for OTP and password-reset emails

SQLite is supported for local development and testing.

## Local Setup

### 1. Configure the backend

```bash
cd server
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
```

macOS/Linux:

```bash
source venv/bin/activate
cp .env.example .env
```

Update `server/.env` with your service credentials. PostgreSQL is recommended for normal development.

```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DATABASE
REDIS_URL=redis://HOST:6379/0
JWT_SECRET=replace-with-a-long-random-secret
CORS_ORIGINS=http://localhost:5173,http://localhost:3000

SMTP_EMAIL=your-email@example.com
SMTP_APP_PASSWORD=replace-with-your-smtp-app-password

GROQ_API_KEY=replace-with-your-groq-api-key
GROQ_MODEL=openai/gpt-oss-20b
PINECONE_API_KEY=replace-with-your-pinecone-api-key
PINECONE_INDEX=gyansetu
HF_HOME=/tmp/huggingface
```

For a local SQLite database:

```env
DATABASE_URL=sqlite:///./gyansetu.db
REDIS_URL=redis://localhost:6379/0
```

Optional PostgreSQL pool settings:

```env
DB_POOL_SIZE=5
DB_MAX_OVERFLOW=10
DB_POOL_RECYCLE=1800
```

Database URLs beginning with `postgres://` are normalized to `postgresql://` automatically.

### 2. Initialize and start the backend

```bash
cd server
python -m uvicorn app.main:app --reload --port 8000
```

Database tables are created during application startup.

- API documentation: `http://localhost:8000/`
- OpenAPI schema: `http://localhost:8000/openapi.json`
- Health endpoint: `http://localhost:8000/health`

### 3. Configure and start the frontend

```bash
cd client
npm install
```

Create `client/.env`:

```env
VITE_API_URL=http://localhost:8000
```

Start the client:

```bash
npm run dev
```

## RAG Pipeline

```text
User question
  -> retrieve scripture passages from Pinecone
  -> assemble concise grounded context
  -> generate a response with Groq through LangChain
  -> return the answer and source metadata
```

Defaults for models, retrieval limits, response limits, and prompt behavior are maintained in `server/data/runtime_config.json`. Secrets must remain in environment variables and must not be committed.

To rebuild the vector index after changing scripture data:

```bash
cd server
python -m app.ai.ingest
```

## API Overview

### Authentication

| Method | Endpoint | Access | Description |
|---|---|---|---|
| POST | `/auth/signup` | Public | Register and send an OTP |
| POST | `/auth/verify-otp` | Public | Verify OTP and return a JWT |
| POST | `/auth/signin` | Public | Sign in |
| POST | `/auth/forgot-password` | Public | Request a password-reset OTP |
| POST | `/auth/reset-password` | Public | Reset a password |
| GET | `/auth/me` | JWT | Get the current user |

### Library

| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/library/traditions` | Public | List traditions |
| GET | `/library/traditions/{slug}` | Public | Get tradition details |
| GET | `/library/traditions/{slug}/texts` | Public | Get tradition scripture texts |
| GET | `/library/stats` | Public | Library statistics |

### Chat and Search

| Method | Endpoint | Access | Description |
|---|---|---|---|
| POST | `/wisdom/search` | Public | Semantically search scripture passages |
| POST | `/chat/{tradition}` | JWT | Chat within a tradition |
| POST | `/chat/scripture/{id}` | JWT | Chat within a specific scripture |

## Client Routes

| Route | Behavior |
|---|---|
| `/` | Redirects authenticated users to `/chat/hindu` |
| `/welcome` | Public welcome and sign-in entry |
| `/sign-in` | Sign-in page |
| `/sign-up` | Registration page |
| `/chat/hindu` | Hindu scripture chat |
| `/chat/{tradition}` | Tradition chat |
| `/chat/{tradition}/{textId}` | Scripture-specific chat |

Chat history is stored locally in the browser and scoped by signed-in email. It is limited to 20 recent conversations per browser profile.

## Database Configuration

The SQLAlchemy engine is defined in `server/app/core/database.py`.

- Hosted PostgreSQL URLs may use `postgres://` or `postgresql://`
- PostgreSQL connections use pool pre-ping, recycling, pool size, and overflow settings
- SQLite is configured for local development
- Database sessions are closed after every request
- Table metadata is initialized during FastAPI startup

## Frontend and Backend Validation

```bash
cd client
npm run lint
npm run build
```

```bash
cd server
python -m compileall -q app
python -m uvicorn app.main:app --port 8000
```

## Deployment

Set all runtime secrets and service URLs through the deployment platform. Never commit `.env`, database credentials, API keys, SMTP passwords, or JWT secrets.

Required production values include:

- `DATABASE_URL`
- `REDIS_URL`
- `JWT_SECRET`
- `CORS_ORIGINS`
- `GROQ_API_KEY`
- `GROQ_MODEL`
- `PINECONE_API_KEY`
- `PINECONE_INDEX`
- `SMTP_EMAIL`
- `SMTP_APP_PASSWORD`

The frontend API URL should point to the deployed backend or use same-origin rewrites configured in `client/vercel.json`.

## Security

- Protected endpoints require a JWT bearer token
- Passwords are hashed with bcrypt
- OTP and password-reset values are short-lived
- CORS origins must be explicitly configured
- SMTP credentials and API keys remain outside source control

## Contributing

1. Create a focused feature branch
2. Keep frontend, backend, and README changes aligned
3. Run the smallest relevant validation suite
4. Commit with a clear conventional message
5. Open a pull request

Suggested commit prefixes:

- `feat:` new functionality
- `fix:` bug fixes
- `refactor:` maintainability improvements
- `docs:` documentation changes
- `chore:` tooling or configuration updates
