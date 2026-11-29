FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY requirements-runtime-lock.txt ./
RUN pip install --no-cache-dir -r requirements-runtime-lock.txt \
    && groupadd --gid 10001 firstaid \
    && useradd --uid 10001 --gid firstaid --no-create-home firstaid \
    && mkdir /app/data && chown firstaid:firstaid /app/data
COPY firstaid_rag ./firstaid_rag
USER firstaid
EXPOSE 8001
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD python -c "import os,urllib.request; r=urllib.request.Request('http://127.0.0.1:8001/health',headers={'X-Internal-Token':os.environ['AI_INTERNAL_TOKEN']}); urllib.request.urlopen(r,timeout=3).close()"
CMD ["python", "-m", "uvicorn", "firstaid_rag.app:create_app", "--factory", "--host", "0.0.0.0", "--port", "8001", "--no-access-log"]
