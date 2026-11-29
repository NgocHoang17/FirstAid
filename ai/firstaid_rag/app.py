import asyncio
import logging
import os
import secrets
from contextlib import asynccontextmanager
from pathlib import Path
from uuid import UUID, uuid4
from urllib.parse import urlparse

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .snapshot_sync import watch
from .corpus import load_artifact
from .engine import Engine
from .models import Query, Response
from .generation import GroundedGenerator
from .prompts import PROMPT_VERSION
from starlette.concurrency import run_in_threadpool
from pydantic import ValidationError

logger = logging.getLogger(__name__)


def create_app(*, token=None, index_path=None, max_review_days=None):
    secret = token if token is not None else os.getenv("AI_INTERNAL_TOKEN", "")
    path = Path(index_path or os.getenv("AI_INDEX_PATH", "data/index/corpus.json"))
    review_days = int(max_review_days or os.getenv("AI_MAX_REVIEW_DAYS", "180"))
    poll_seconds = int(os.getenv('AI_SNAPSHOT_POLL_SECONDS', '30'))
    if not 1 <= poll_seconds <= 300:
        raise ValueError('AI_SNAPSHOT_POLL_SECONDS must be between 1 and 300')
    if review_days < 1 or review_days > 365:
        raise ValueError("AI_MAX_REVIEW_DAYS must be between 1 and 365")
    snapshot_url = os.getenv('AI_PUBLIC_SNAPSHOT_URL', '')
    if snapshot_url:
        parsed = urlparse(snapshot_url)
        if parsed.scheme not in ('http', 'https') or not parsed.hostname or parsed.username or parsed.password or parsed.fragment:
            raise ValueError('AI_PUBLIC_SNAPSHOT_URL must be an HTTP(S) URL without credentials')

    @asynccontextmanager
    async def lifespan(app):
        if not 24 <= len(secret) <= 512 or not secret.isascii() or secret.strip() != secret:
            raise ValueError("Set AI_INTERNAL_TOKEN to a random secret of at least 24 characters")
        try:
            app.state.engine = Engine(load_artifact(path), review_days)
        except (OSError, ValueError, KeyError, TypeError):
            logger.error("Corpus unavailable; query responses will fail closed")
            app.state.engine = Engine()
        try:
            app.state.engine.generator = GroundedGenerator.from_environment()
        except (ValueError, TypeError):
            logger.error('Generation configuration unavailable; using source extraction')
        app.state.snapshot_sync = {'status': 'pending' if snapshot_url else 'disabled', 'last_success_at': None}
        app.state.generation_configured = os.getenv('AI_GENERATION_MODE', 'extractive')
        watcher = asyncio.create_task(watch(snapshot_url, app, path, review_days, poll_seconds)) if snapshot_url else None
        try:
            yield
        finally:
            if watcher:
                watcher.cancel()
                await asyncio.gather(watcher, return_exceptions=True)

    app = FastAPI(title="FirstAid internal retrieval", lifespan=lifespan,
                  docs_url=None, redoc_url=None, openapi_url=None)

    def authenticate(x_internal_token: str | None = Header(default=None)):
        if not x_internal_token or len(x_internal_token) > 512 or not secrets.compare_digest(x_internal_token.encode(), secret.encode()):
            raise HTTPException(status_code=401, detail="Unauthorized")

    @app.exception_handler(RequestValidationError)
    async def validation_error(request, exc):
        # Do not echo the user's potentially sensitive message in validation details.
        return JSONResponse(status_code=400, content={"detail": "Invalid query"})

    @app.middleware('http')
    async def response_headers(request, call_next):
        incoming = request.headers.get('X-Trace-Id', '')
        try:
            trace = str(UUID(incoming))
        except ValueError:
            trace = str(uuid4())
        response = await call_next(request)
        response.headers['X-Trace-Id'] = trace
        response.headers['Cache-Control'] = 'no-store'
        response.headers['X-Content-Type-Options'] = 'nosniff'
        return response

    @app.get('/health/live')
    async def live():
        return {'status': 'alive'}

    @app.get("/health", dependencies=[Depends(authenticate)])
    def health():
        engine = app.state.engine
        return JSONResponse(status_code=200 if engine.version else 503, content={
            "status": "ready" if engine.version else "unavailable",
            "mode": "grounded" if engine.generator else "extractive", "prompt_version": PROMPT_VERSION, "corpus_version": engine.version,
            "document_count": len(engine.documents), 'snapshot_sync': app.state.snapshot_sync,
            'generation_configured': app.state.generation_configured,
            'provider': ('gemini' if type(engine.generator).__name__ == 'GeminiGenerator' else 'ollama') if engine.generator else None,
            'model': engine.generator.model if engine.generator else None})

    from .image_query import image_router
    app.include_router(image_router(authenticate))

    @app.post("/internal/v1/query", response_model=Response, dependencies=[Depends(authenticate)])
    async def query(request: Request):
        if request.headers.get('content-type', '').split(';')[0].lower() != 'application/json':
            raise HTTPException(415, 'JSON_REQUIRED')
        raw = bytearray()
        async for chunk in request.stream():
            if len(raw) + len(chunk) > 64 * 1024:
                raise HTTPException(413, 'QUERY_TOO_LARGE')
            raw.extend(chunk)
        try:
            body = Query.model_validate_json(bytes(raw))
        except ValidationError:
            raise HTTPException(400, 'Invalid query') from None
        try:
            # Parsing and authentication remain async; retrieval/generation run
            # in a worker so provider latency does not block image or health I/O.
            return await run_in_threadpool(app.state.engine.query, body)
        except (ValueError, KeyError, TypeError):
            logger.error("Evidence validation failed; answer withheld")
            return Response(request_id=body.request_id, status="unavailable")

    return app
