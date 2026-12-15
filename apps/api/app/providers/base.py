"""Tüm veri sağlayıcıları için ortak HTTP katmanı.

- Yeniden deneme (artan bekleme), zaman aşımı
- Sağlayıcı başına basit hız sınırı (istekler arası en az `min_interval` saniye)
- İsteğe bağlı önbellek (Redis ya da bellek) ve günlük kota sayacı
"""
from __future__ import annotations

import hashlib
import logging
import time
from typing import Protocol

import requests

log = logging.getLogger(__name__)

USER_AGENT = "SporAnalizPlatform/1.0 (statistics, low frequency)"  # HTTP başlıkları yalnızca ASCII olabilir


class Cache(Protocol):
    def get(self, key: str) -> bytes | None: ...
    def set(self, key: str, value: bytes, ttl: int) -> None: ...
    def incr_daily(self, key: str) -> int: ...


class MemoryCache:
    def __init__(self) -> None:
        self._d: dict[str, tuple[float, bytes]] = {}
        self._c: dict[str, int] = {}

    def get(self, key: str) -> bytes | None:
        v = self._d.get(key)
        if not v or v[0] < time.time():
            return None
        return v[1]

    def set(self, key: str, value: bytes, ttl: int) -> None:
        self._d[key] = (time.time() + ttl, value)

    def incr_daily(self, key: str) -> int:
        k = f"{key}:{time.strftime('%Y%m%d')}"
        self._c[k] = self._c.get(k, 0) + 1
        return self._c[k]


class QuotaExceeded(RuntimeError):
    pass


class HttpProvider:
    name = "base"
    min_interval = 1.0      # saniye
    daily_quota: int | None = None
    default_ttl = 600

    def __init__(self, cache: Cache | None = None, session: requests.Session | None = None,
                 headers: dict[str, str] | None = None) -> None:
        self.cache = cache or MemoryCache()
        self.session = session or requests.Session()
        self.session.headers.update({"User-Agent": USER_AGENT, "Accept": "application/json, text/csv, */*"})
        if headers:
            self.session.headers.update(headers)
        self._last = 0.0

    def _throttle(self) -> None:
        wait = self.min_interval - (time.monotonic() - self._last)
        if wait > 0:
            time.sleep(wait)
        self._last = time.monotonic()

    def get(self, url: str, params: dict | None = None, ttl: int | None = None, tries: int = 3) -> bytes | None:
        key = f"http:{self.name}:" + hashlib.sha1(f"{url}|{sorted((params or {}).items())}".encode()).hexdigest()
        ttl = self.default_ttl if ttl is None else ttl
        if ttl > 0:
            hit = self.cache.get(key)
            if hit is not None:
                return hit
        if self.daily_quota is not None and self.cache.incr_daily(f"quota:{self.name}") > self.daily_quota:
            raise QuotaExceeded(f"{self.name} günlük kotası doldu ({self.daily_quota})")
        for i in range(tries):
            self._throttle()
            try:
                r = self.session.get(url, params=params, timeout=30)
                if r.status_code == 200 and r.content:
                    if ttl > 0:
                        self.cache.set(key, r.content, ttl)
                    return r.content
                if r.status_code in (401, 403, 404):
                    log.warning("%s %s -> %s", self.name, url, r.status_code)
                    return None
                if r.status_code == 429:
                    time.sleep(10 * (i + 1))
                    continue
            except requests.RequestException as e:
                log.warning("%s istek hatası: %s", self.name, e)
            time.sleep(2 * (i + 1))
        return None
