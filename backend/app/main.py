from pathlib import Path

from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import ValidationError

from app.models import CourseGraph

app = FastAPI(title="Brandeis Course Path", version="0.1.0")

CATALOG_PATH = (
    Path(__file__).resolve().parents[1] / "data" / "catalog.json"
)

FRONTEND_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",

]

app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET"],
    allow_headers=["*"],
)

@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}

@app.get("/api/catalog", response_model=CourseGraph)
def get_catalog() -> CourseGraph:
    try:
        catalog_text = CATALOG_PATH.read_text(encoding="utf-8")
    except FileNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Prepared course catalog is unavailable. "
                "Run `python -m app.prepare_catalog`."
            ),
        ) from None
    except OSError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Prepared course catalog could not be read.",
        ) from None

    try:
        return CourseGraph.model_validate_json(catalog_text)
    except ValidationError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Prepared course catalog is invalid. "
                "Refresh it with `python -m app.prepare_catalog`."
            ),
        ) from None
