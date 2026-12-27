import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

ENV = os.getenv("ENV", os.getenv("APP_ENV", "development")).strip().lower()
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./twiggy.db")
DEFAULT_JWT_SECRET = "CHANGE-ME-IN-PRODUCTION"
JWT_SECRET = os.getenv("JWT_SECRET", DEFAULT_JWT_SECRET)
CONFIRM_TTL_SECONDS = max(30, int(os.getenv("CONFIRM_TTL_SECONDS", "300")))
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
    if origin.strip()
]

if ENV == "production" and (JWT_SECRET == DEFAULT_JWT_SECRET or len(JWT_SECRET) < 16):
    raise RuntimeError("A strong JWT_SECRET (at least 16 characters) is required when ENV=production.")
