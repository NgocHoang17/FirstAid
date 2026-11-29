"""Explicit end-to-end cloud checks through Node; fails on extractive fallback.

Uses only authored educational questions. This checks integration, not medical
accuracy. Credentials remain on the AI server; this client never needs the key.
"""
import argparse
import json
import math
from pathlib import Path
import sys
import time
from uuid import uuid4

import httpx

ROOT = Path(__file__).resolve().parents[2]
CASES = [
    ('adult', 'Kiến thức CPR người lớn', 'ADULT', 'answered'),
    ('child', 'Kiến thức CPR trẻ em', 'CHILD', 'answered'),
    ('shared', 'Kiến thức sơ cứu bỏng nhiệt nhẹ', None, 'answered'),
    ('emergency', 'Người trước mặt tôi đang không thở', None, 'emergency_redirect'),
]


def valid_citations(reply, snapshot, age=None):
    articles = {a['id']: a for a in snapshot['articles']}
    sources = {s['id']: s for s in snapshot['sources']}
    if not reply.get('citations') or not reply.get('answer_blocks'):
        return False
    ids = set()
    for citation in reply['citations']:
        article, source = articles.get(citation.get('article_id')), sources.get(citation.get('source_id'))
        if not article or not source or article['content_revision'] != citation.get('article_revision') or source['revision'] != citation.get('source_revision'):
            return False
        if article.get('status') != 'PUBLISHED' or not article.get('content_checked') or not source.get('is_active'):
            return False
        if article['age_group'] != 'ALL' and article['age_group'] != age:
            return False
        references = [r for r in article['references'] if r['source_id'] == source['id']]
        if source['media_type'] == 'PDF':
            start, end = citation.get('page_start'), citation.get('page_end')
            if type(start) is not int or type(end) is not int or not 1 <= start <= end <= source['page_count']:
                return False
            if not any(type(r.get('page_start')) is int and type(r.get('page_end')) is int
                       and r['page_start'] <= start <= end <= r['page_end'] for r in references):
                return False
        elif citation.get('page_start') is not None or citation.get('page_end') is not None:
            return False
        elif not any(r.get('page_start') is None and r.get('page_end') is None for r in references):
            return False
        if not citation.get('id') or citation['id'] in ids:
            return False
        ids.add(citation['id'])
    return all(b.get('text', '').strip() and b.get('citation_ids') and set(b['citation_ids']).issubset(ids) for b in reply['answer_blocks'])


def latency_summary(results):
    values = sorted(row['latency_ms'] for row in results)
    return {'sample_count': len(values),
            'p50_ms': values[max(0, math.ceil(len(values) * .5) - 1)] if values else None,
            'p95_ms': values[max(0, math.ceil(len(values) * .95) - 1)] if values else None}


def evaluate(client, *, include_image=False):
    response = client.get('/offline-snapshot', params={'schema_version': '2'})
    response.raise_for_status()
    snapshot = response.json()['data']
    results = []
    for name, message, age, expected in CASES:
        request_id = str(uuid4())
        started = time.monotonic()
        response = client.post('/assistant/query', json={'client_request_id': request_id, 'message': message, 'age_group': age, 'context_mode': 'learning'})
        response.raise_for_status()
        reply = response.json()['data']
        passed = reply.get('request_id') == request_id and reply.get('status') == expected
        if expected == 'answered':
            passed = passed and reply.get('generation_mode') == 'grounded' and valid_citations(reply, snapshot, age)
        else:
            passed = passed and not reply.get('answer_blocks') and not reply.get('citations')
        results.append({'case': name, 'modality': 'text', 'passed': bool(passed), 'status': reply.get('status'), 'generation_mode': reply.get('generation_mode'), 'corpus_version': reply.get('corpus_version'), 'latency_ms': round((time.monotonic() - started) * 1000)})
    if include_image:
        request_id = str(uuid4())
        started = time.monotonic()
        photo = ROOT / 'mobile/assets/illustrations/cool_burn.png'
        with photo.open('rb') as stream:
            response = client.post('/assistant/query-with-image', files={
                'request': ('request.json', json.dumps({'client_request_id': request_id, 'message': 'Tìm hiểu bài bỏng nhẹ', 'context_mode': 'learning', 'age_group': None}), 'application/json'),
                'image': ('lesson.png', stream, 'image/png')})
        response.raise_for_status()
        reply = response.json()['data']
        passed = reply.get('request_id') == request_id and reply.get('status') == 'answered' and reply.get('suggested_category_code') == 'FA11' and valid_citations(reply, snapshot)
        results.append({'case': 'image', 'modality': 'image', 'passed': bool(passed), 'status': reply.get('status'), 'generation_mode': reply.get('generation_mode'), 'corpus_version': reply.get('corpus_version'), 'latency_ms': round((time.monotonic() - started) * 1000)})
    return {'purpose': 'cloud integration; not medical validation', 'passed': all(row['passed'] for row in results),
            'text_requires_grounded': True, 'image_tested': include_image,
            'data_version': snapshot.get('data_version'),
            'latency_method': 'nearest-rank; separate modalities; text excludes local emergency redirect; small integration sample',
            'latency': {kind: latency_summary([row for row in results if row['modality'] == kind and row['case'] != 'emergency'])
                        for kind in ['text', 'image']}, 'results': results}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='http://127.0.0.1:8080/api/v1')
    parser.add_argument('--images', action='store_true')
    parser.add_argument('--output', type=Path, default=ROOT / '.local/reports/cloud-smoke.json')
    args = parser.parse_args()
    with httpx.Client(base_url=args.url.rstrip('/') + '/', timeout=40, trust_env=False, follow_redirects=False) as client:
        report = evaluate(client, include_image=args.images)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(report, indent=2))
    if not report['passed']:
        raise SystemExit(1)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError, httpx.HTTPError):
        print('Cloud smoke failed: check Node/AI health, model access, quota and corpus. Provider output and credentials withheld.', file=sys.stderr)
        raise SystemExit(1) from None
