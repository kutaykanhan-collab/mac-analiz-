"""Admin kimlik doğrulama ve API anahtarı şifreleme."""
from __future__ import annotations

import hmac

from cryptography.fernet import Fernet
from fastapi import Header, HTTPException, status

from .config import get_settings


def require_admin(authorization: str = Header(default="")) -> None:
    token = authorization.removeprefix("Bearer ").strip()
    if not token or not hmac.compare_digest(token, get_settings().admin_token):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Yetkisiz")


def _fernet() -> Fernet:
    key = get_settings().secret_key
    if not key:
        raise RuntimeError("SECRET_KEY tanımlı değil (python -m app.core.security ile üretin)")
    return Fernet(key.encode())


def encrypt(value: str) -> str:
    return _fernet().encrypt(value.encode()).decode()


def decrypt(token: str) -> str:
    return _fernet().decrypt(token.encode()).decode()


def mask(value: str) -> str:
    return value[:3] + "…" + value[-3:] if len(value) > 8 else "…"


if __name__ == "__main__":
    print(Fernet.generate_key().decode())
