# PlyForge — AI Composite Laminate Inverse Generative Design Platform

**RV College of Engineering — Theme 2: Smart & AI Materials**  
Team: **Sachin Philip**, **Shashank Reddy S**, **D Kartikeya**, **Harshith CP**

PlyForge is a full-stack inverse generative design platform for laminated fiber-reinforced composites. Given an arbitrary multi-axial load envelope $(N_x, N_y, N_{xy}, M_x, M_y, M_{xy})$ and manufacturability constraints (symmetry $[B]=0$, balance $+\theta/-\theta$, max contiguous plies), PlyForge synthesizes Pareto-optimal layups minimizing laminate weight while maximizing first-ply failure load capacity under the Tsai-Wu criterion.

---

## Architecture Overview

1. **Exact Classical Lamination Theory (CLT) Physics Engine (`backend/physics/`)**
   - Vectorized NumPy solver computing $[Q]$, $[\bar{Q}(\theta)]$, and $[A][B][D]$ stiffness matrices.
   - Combined in-plane $(N_x, N_y, N_{xy})$ and bending $(M_x, M_y, M_{xy})$ stress recovery across top/bottom ply faces with exact Tsai-Wu failure indices and Reserve Factors.
   - Built-in presets (`T300/5208 Carbon/Epoxy`, `E-Glass/Epoxy`) and custom orthotropic material dataclasses.

2. **Synthetic Physics Dataset & PyTorch MLP Surrogate (`backend/ml/`)**
   - 15,000-sample dataset (`backend/data/clt_dataset_15k.parquet`) across 8-, 16-, and 32-ply symmetric/balanced laminates with trigonometric $(\sin\theta, \cos\theta)$ ply sequence encoding.
   - Residual PyTorch MLP (`backend/models/mlp_surrogate.pt`) trained with Tsai-Pagano lamination parameter features (`overall_r2 = 0.98704`, `max_tsai_wu_r2 = 0.99874`, `failure_load_capacity_r2 = 0.97533`, `34.72×` CPU inference speedup over sequential exact CLT).

3. **NSGA-II Optimizer with Smart Routing & FastAPI (`backend/optimizer/`, `backend/api/`)**
   - **Smart Routing**: Standard presets with zero bending moments route to the PyTorch MLP surrogate (`pytorch_surrogate`); custom materials or non-zero bending moments route automatically to the vectorized NumPy CLT solver (`exact_clt_custom`).
   - All final Pareto frontier points are verified against exact CLT and compared against a Quasi-Isotropic `[0/45/-45/90]s` baseline.
   - Streams live progress over `WS /ws/optimize`, serves benchmarks & 150 parity samples at `GET /api/benchmarks`, and generates downloadable ReportLab PDF Engineering Reports at `POST /api/export-pdf`.

4. **Next.js + React Three Fiber Frontend (`frontend/`)**
   - `/` — Editorial WebGL hero, scroll-choreographed 3D ply explosion, 3-step architecture deck, and symmetric vs. asymmetric beam bento grid.
   - `/studio` — 3-zone interactive CAD cockpit wired to `WS /ws/optimize`, R3F 3D ply inspector with hover stress HUD, `[A][B][D]` tabs, clickable Pareto frontier, and JSON/CSV/PDF exports.
   - `/benchmarks` — Live surrogate vs. exact CLT parity scatter plot, latency comparison, and real NSGA-II vs. Quasi-Isotropic case studies.
   - `/about` — KaTeX governing mechanics equations, references (Tsai & Wu 1971, Jones 1999, Deb et al. 2002), and team credits.

---

## Running Locally (Backend + Frontend Simultaneously)

### 1. Backend (FastAPI + PyTorch + Uvicorn)

From the project root (`PlyForge/`):

```powershell
# (First-time setup, if dependencies are not already installed)
pip install -r backend/requirements.txt

# (Optional: regenerate 15k dataset & retrain surrogate)
python -m backend.ml.generate_dataset
python -m backend.ml.train_surrogate

# Start the FastAPI + WebSocket server on port 8000
uvicorn backend.api.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Frontend (Next.js App Router)

In a second terminal from `PlyForge/frontend/`:

```powershell
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser (`NEXT_PUBLIC_API_URL` defaults to `http://127.0.0.1:8000`).

---

## Verification Tests

```powershell
# Backend unit & integration tests (CLT physics, Smart Routing, Benchmarks, PDF)
python -m pytest backend/tests -v

# Live HTTP + WebSocket endpoint verification
python -m backend.tests.verify_api_live

# Frontend typecheck & production build
cd frontend; npx tsc --noEmit; npm run build
```
