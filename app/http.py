"""Shared outbound HTTP client and a small in-memory TTL cache."""

import time
from collections import OrderedDict
from typing import Any

import httpx

_client: httpx.AsyncClient | None = None

USER_AGENT = "otenga-ai-backend/0.3"


def get_client() -> httpx.AsyncClient:
    global _client
    if _client is None:
        _client = httpx.AsyncClient(
            timeout=httpx.Timeout(20.0, connect=10.0),
            headers={"User-Agent": USER_AGENT},
            follow_redirects=True,
        )
    return _client


def set_client(client: httpx.AsyncClient | None) -> None:
    """Swap the client (used by tests)."""
    global _client
    _client = client


async def close_client() -> None:
    global _client
    if _client is not None:
        await _client.aclose()
        _client = None


class TTLCache:
    """Least-recently-used cache whose entries expire after `ttl` seconds."""

    def __init__(self, ttl: float, max_items: int = 500) -> None:
        self.ttl = ttl
        self.max_items = max_items
        self._data: OrderedDict[Any, tuple[float, Any]] = OrderedDict()

    def get(self, key: Any) -> Any | None:
        item = self._data.get(key)
        if item is None:
            return None
        expires, value = item
        if expires < time.monotonic():
            del self._data[key]
            return None
        self._data.move_to_end(key)
        return value

    def set(self, key: Any, value: Any) -> None:
        self._data[key] = (time.monotonic() + self.ttl, value)
        self._data.move_to_end(key)
        while len(self._data) > self.max_items:
            self._data.popitem(last=False)

    def clear(self) -> None:
        self._data.clear()


class UpstreamError(Exception):
    """An external data provider failed or timed out."""

    def __init__(self, provider: str, message: str, timeout: bool = False) -> None:
        super().__init__(f"{provider}: {message}")
        self.provider = provider
        self.timeout = timeout


async def fetch(
    provider: str, url: str, params: dict[str, Any] | None = None, timeout: float | None = None
) -> httpx.Response:
    """GET a URL, raising UpstreamError on network errors and non-2xx responses."""
    try:
        if timeout is None:
            res = await get_client().get(url, params=params)
        else:
            res = await get_client().get(url, params=params, timeout=timeout)
    except httpx.TimeoutException as err:
        raise UpstreamError(provider, "timed out", timeout=True) from err
    except httpx.HTTPError as err:
        raise UpstreamError(provider, f"request failed: {err}") from err
    if res.status_code >= 400:
        raise UpstreamError(provider, f"HTTP {res.status_code}: {res.text[:200]}")
    return res
