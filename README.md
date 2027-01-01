# Travel Quest RPG (Travel Challenge App)

Gamifizierte Reise-Begleit-App mit RPG-Klassen, First-Claim-Quests, Live-Polaroid-Feed, echtem Loot-Inventar und Offline-Sync.

## Architektur
* **Backend:** FastAPI (Python 3.11+), SQLAlchemy 2.0 (async), PostgreSQL, Google Cloud Run (`talumi-dev`, `europe-west3`), Cloud SQL (`talumi-db`, logische DB `travel_quest`), Cloud Storage, Firebase FCM.
* **Frontend:** React Native / Expo (TypeScript), Zustand, TanStack Query, Expo SQLite (Offline-Cache & SyncQueue), Google Sign-In.

## Schnellstart (Lokal)

### 1. Backend
```powershell
cd backend
cp .env.example .env
# Option A: Docker Compose (Postgres + FastAPI)
docker compose up --build

# Option B: Lokales Python venv (SQLite Fallback oder lokales Postgres)
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### 2. Android Frontend (Expo)
```powershell
cd frontend
cp .env.example .env
npm install
npx expo start --android
```

### 3. Deployment auf Google Cloud Run (`talumi-dev`)
```powershell
.\deploy.ps1
```
Siehe [docs/PRD.md](docs/PRD.md) für die vollständige Produktspezifikation.
