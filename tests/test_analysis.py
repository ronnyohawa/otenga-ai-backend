import io
from datetime import date

import httpx
import numpy as np
import pytest
import tifffile

from app import http
from app.ai import context, providers, runner
from app.ai.imagery import FarmImage
from app.ai.report import FarmReport
from app.services import soil

REPORT = {
    "headline": "Soil is drying out; top-dress after the rain on Friday.",
    "overall_status": "watch",
    "summary": "Maize is 56 days old. Only 26 mm of rain fell in 30 days.",
    "answer": "Yes, but wait for the rain.",
    "sections": [{"topic": "water", "title": "Dry soil", "status": "watch",
                  "findings": "Soil moisture is 17.5%.", "image_refs": [1, 9]}],
    "actions": [{"priority": "high", "action": "Top-dress with CAN", "when": "after Friday's rain",
                 "why": "Nitrogen needs moisture to reach roots."}],
    "risks": [{"risk": "Fall armyworm", "likelihood": "medium", "timeframe": "next 2 weeks"}],
    "data_gaps": [],
}


def tiny_jpeg() -> bytes:
    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (8, 8), "green").save(buf, "JPEG")
    return buf.getvalue()


@pytest.fixture()
def fake_gather(monkeypatch):
    async def gather(db, farm):
        return ({"farm": {"name": farm.name}, "crops": [{"crop": "maize", "planted_on": date(2026, 10, 20)}]},
                [FarmImage("True colour", "caption", "true_color", date(2026, 12, 14), tiny_jpeg())],
                ["No crop photos uploaded"])
    monkeypatch.setattr(context, "gather", gather)


def test_analysis_completes(client, auth_headers, farm, fake_gather, monkeypatch):
    seen = {}

    async def model(system, prompt, images):
        seen["prompt"], seen["images"] = prompt, images
        return FarmReport.model_validate(REPORT), "ollama", "qwen3-vl:4b"
    monkeypatch.setattr(runner, "run_model", model)

    url = f"/api/farms/{farm['id']}/analyses"
    r = client.post(url, headers=auth_headers, json={"question": "Should I top-dress?"})
    assert r.status_code == 202 and r.json()["status"] == "pending"
    aid = r.json()["id"]

    a = client.get(f"{url}/{aid}", headers=auth_headers).json()
    assert a["status"] == "completed", a["error"]
    assert a["report"]["headline"].startswith("Soil is drying")
    assert a["report"]["sections"][0]["image_refs"] == [1]  # 9 doesn't exist, so it was dropped
    assert a["images"][0]["url"] == f"{url}/{aid}/images/1"
    assert a["data_gaps"] == ["No crop photos uploaded"]
    assert "Should I top-dress?" in seen["prompt"] and "Image 1: True colour" in seen["prompt"]
    assert len(seen["images"]) == 1

    img = client.get(f"{url}/{aid}/images/1", headers=auth_headers)
    assert img.status_code == 200 and img.headers["content-type"] == "image/jpeg"
    embedded = client.get(f"{url}/{aid}", headers=auth_headers, params={"embed_images": True}).json()
    assert embedded["images"][0]["data_url"].startswith("data:image/jpeg;base64,")

    listing = client.get(url, headers=auth_headers).json()
    assert listing[0]["overall_status"] == "watch" and "report" not in listing[0]
    assert client.delete(f"{url}/{aid}", headers=auth_headers).status_code == 204


def test_analysis_model_failure_is_reported(client, auth_headers, farm, fake_gather, monkeypatch):
    async def model(*args):
        raise providers.AnalysisModelError("Cannot reach the AI model server")
    monkeypatch.setattr(runner, "run_model", model)
    url = f"/api/farms/{farm['id']}/analyses"
    aid = client.post(url, headers=auth_headers, json={}).json()["id"]
    a = client.get(f"{url}/{aid}", headers=auth_headers).json()
    assert a["status"] == "failed" and "Cannot reach" in a["error"]
    assert a["images"]  # images were still saved


def test_analysis_private(client, farm, other_headers):
    assert client.post(f"/api/farms/{farm['id']}/analyses", headers=other_headers, json={}).status_code == 404


def test_ollama_provider_parses_report(monkeypatch):
    sent = {}

    def handler(request: httpx.Request) -> httpx.Response:
        import json
        sent.update(json.loads(request.content))
        return httpx.Response(200, json={"message": {"content": json.dumps(REPORT)}})

    real = httpx.AsyncClient
    monkeypatch.setattr(providers.httpx, "AsyncClient",
                        lambda **kw: real(transport=httpx.MockTransport(handler), **kw))
    import asyncio
    report = asyncio.run(providers._ollama("sys", "prompt", [b"img"]))
    assert report.overall_status == "watch"
    assert sent["format"]["title"] == "FarmReport" and sent["messages"][1]["images"] == ["aW1n"]


def test_ollama_provider_errors(monkeypatch):
    import asyncio
    real = httpx.AsyncClient

    def use(handler):
        monkeypatch.setattr(providers.httpx, "AsyncClient",
                            lambda **kw: real(transport=httpx.MockTransport(handler), **kw))

    use(lambda req: httpx.Response(404, json={"error": "model not found"}))
    with pytest.raises(providers.AnalysisModelError, match="ollama pull"):
        asyncio.run(providers._ollama("s", "p", []))
    use(lambda req: httpx.Response(200, json={"message": {"content": "not json"}}))
    with pytest.raises(providers.AnalysisModelError, match="invalid report"):
        asyncio.run(providers._ollama("s", "p", []))

    def refuse(req):
        raise httpx.ConnectError("refused", request=req)
    use(refuse)
    with pytest.raises(providers.AnalysisModelError, match="Is Ollama running"):
        asyncio.run(providers._ollama("s", "p", []))


def test_soil_properties_from_map_tiles(client, auth_headers):
    def handler(request: httpx.Request) -> httpx.Response:
        prop = request.url.params["map"].split("/")[-1].removesuffix(".map")
        value = {"phh2o": 61, "clay": 460, "sand": 224, "silt": 308}.get(prop, 100)
        arr = np.full((9, 9), value, dtype=np.int16)
        arr[0, 0] = 0  # a no-data cell, ignored
        buf = io.BytesIO()
        tifffile.imwrite(buf, arr)
        return httpx.Response(200, content=buf.getvalue(), headers={"content-type": "image/tiff"})

    soil._cache.clear()
    http.set_client(httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    try:
        import asyncio
        result = asyncio.run(soil.properties(1.02, 35.0))
    finally:
        http.set_client(None)
    top = result["topsoil_0_30cm"]
    assert top["ph"] == 6.1 and top["clay_pct"] == 46.0 and top["texture"] == "clay"
    assert result["available"] is True


@pytest.mark.parametrize("clay,sand,silt,expected", [
    (5, 90, 5, "sand"), (20, 40, 40, "loam"), (46, 22, 32, "clay"), (30, 30, 40, "clay loam"),
    (10, 20, 70, "silt loam"),
])
def test_texture_class(clay, sand, silt, expected):
    assert soil.texture_class(clay, sand, silt) == expected


def test_claude_provider(monkeypatch):
    import asyncio
    from types import SimpleNamespace

    import app.claude as claude_mod

    sent = {}

    async def parse(**kwargs):
        sent.update(kwargs)
        return SimpleNamespace(stop_reason="end_turn", parsed_output=FarmReport.model_validate(REPORT))

    fake = SimpleNamespace(beta=SimpleNamespace(messages=SimpleNamespace(parse=parse)))
    monkeypatch.setattr(claude_mod, "client", fake)
    monkeypatch.setattr(claude_mod, "is_configured", lambda: True)
    report = asyncio.run(providers._claude("sys", "the prompt", [b"img1", b"img2"]))
    assert report.headline.startswith("Soil is drying")
    assert sent["model"] == "claude-opus-5-5" and sent["output_format"] is FarmReport
    content = sent["messages"][0]["content"]
    assert [c["type"] for c in content] == ["image", "image", "text"]
    assert content[0]["source"]["media_type"] == "image/jpeg"


def test_claude_provider_without_key(monkeypatch):
    import asyncio

    import app.claude as claude_mod

    monkeypatch.setattr(claude_mod, "is_configured", lambda: False)
    with pytest.raises(providers.AnalysisModelError, match="ANTHROPIC_API_KEY"):
        asyncio.run(providers._claude("s", "p", []))


def test_default_provider_is_claude():
    from app.config import get_settings

    assert get_settings().analysis_provider == "claude"
