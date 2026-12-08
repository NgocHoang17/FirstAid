"""Optional model-backed, evidence-bounded generation with extractive fallback.

Semantic checking reduces risk; it is not an independent clinical validation.
"""
import json
import logging
import os
import re
import time
from threading import BoundedSemaphore
from urllib.parse import urlparse
import httpx
from pydantic import BaseModel, ConfigDict, Field
from typing import Literal
from .prompts import SYSTEM_PROMPT, VERIFY_PROMPT, PROMPT_VERSION
from .models import AnswerBlock
from .retrieval import normalize
from .http_json import read_json
from .conversation import safety_focus

MAX_PROVIDER_BYTES = 256 * 1024
MAX_EVIDENCE_CHARS = 48000
STEP_LIST_MARKER = re.compile(r'(?m)^[ \t]*[1-9][0-9]?[.)][ \t]+(?=\S)')
NUMBER = re.compile(r'\d+(?:[.,]\d+)?')
logger = logging.getLogger(__name__)


def reject_draft(reason, *, stage='draft', status_code=None):
    logger.warning('Grounded generation fell back: stage=%s reason=%s http_status=%s',
                   stage, reason, status_code)
    return None

class GeneratedBlock(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    kind: Literal['paragraph','heading','steps']
    text: str = Field(min_length=1,max_length=2000)
    evidence_ids: list[str] = Field(min_length=1,max_length=30)

class RequiredRewrite(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    evidence_id: str
    text: str = Field(min_length=1, max_length=2000)

class Draft(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    supported: bool
    blocks: list[GeneratedBlock] = Field(max_length=12)
    required_rewrites: list[RequiredRewrite] = Field(default_factory=list, max_length=30)

class Verdict(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    supported: bool

class GroundedGenerator:
    def __init__(self, base_url, model, timeout=8, transport=None):
        parsed=urlparse(base_url)
        if parsed.scheme not in ('http','https') or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment:
            raise ValueError('Invalid model server URL')
        if not model.strip() or not 1 <= timeout <= 90:
            raise ValueError('Configure model name and a bounded timeout')
        self.url=base_url.rstrip('/')+'/api/chat'
        self.model=model
        self.timeout=timeout
        self.transport=transport
        self.slot=BoundedSemaphore(1)

    @classmethod
    def from_environment(cls):
        mode=os.getenv('AI_GENERATION_MODE','extractive')
        if mode=='extractive': return None
        if mode!='grounded': raise ValueError('Unknown AI_GENERATION_MODE')
        provider=os.getenv('AI_GENERATION_PROVIDER','gemini')
        if provider=='gemini':
            return GeminiGenerator(os.getenv('AI_GEMINI_MODEL','gemini-3.8-flash'),
                                   os.getenv('GEMINI_API_KEY',''),
                                   float(os.getenv('AI_GENERATION_TIMEOUT_SECONDS','30')))
        if provider!='ollama': raise ValueError('Unknown AI_GENERATION_PROVIDER')
        return cls(os.getenv('AI_OLLAMA_URL','http://127.0.0.1:11434'),
                   os.getenv('AI_OLLAMA_MODEL',''),float(os.getenv('AI_GENERATION_TIMEOUT_SECONDS','8')))

    def _chat(self, client, prompt, content, schema, deadline):
        remaining=deadline-time.monotonic()
        if remaining <= 0: raise ValueError('Generation budget exceeded')
        payload=read_json(client,'POST',self.url,max_bytes=MAX_PROVIDER_BYTES,deadline=deadline,json={
            'model':self.model,'stream':False,'think':False,'keep_alive':'5m',
            'messages':[{'role':'system','content':prompt},
                        {'role':'user','content':json.dumps(content,ensure_ascii=False)}],
            'format':schema.model_json_schema(),
            'options':{'temperature':0,'num_predict':1000,'num_ctx':8192},
        },timeout=remaining)
        if payload.get('done') is not True or payload.get('done_reason')=='length':
            raise ValueError('Incomplete model response')
        return schema.model_validate_json(payload['message']['content'])

    def generate(self, query, document, selected, citation_ids):
        # Send a complete bounded article; never truncate conditions to fit a model.
        if sum(len(text) for text in document['paragraphs']) > MAX_EVIDENCE_CHARS:
            return None
        if not self.slot.acquire(blocking=False): return None
        try: return self._generate(query,document,selected,citation_ids)
        finally: self.slot.release()

    def _generate(self, query, document, selected, citation_ids):
        deadline=time.monotonic()+self.timeout
        evidence={f'e{i+1}':text for i,text in enumerate(document['paragraphs'])}
        scope=document['paragraphs'][1]
        required = {'e2': ('paragraph', scope)}
        for section, kind in [('warnings', 'warning'), ('seek_help', 'help')]:
            for item in document['sections'][section]:
                key = next(key for key, value in evidence.items() if value == item)
                required.setdefault(key, (kind, item))
        required_sections = {key: kind for key, (kind, _) in required.items()}
        focus = safety_focus(query.message)
        # Send the complete reviewed article so omitted exceptions remain visible
        # to both model calls. The focused spans guide relevance, not the evidence.
        content={'prompt_version':PROMPT_VERSION,'QUESTION':query.message,
                 'HISTORY':query.context_messages,'AGE_GROUP':query.age_group,
                 'SCOPE':scope,'EVIDENCE':evidence,'FOCUS':selected,
                 'REQUIRED_SECTIONS': required_sections}
        stage = 'draft'
        try:
            with httpx.Client(timeout=self.timeout,trust_env=False,transport=self.transport,follow_redirects=False) as client:
                draft=self._chat(client,SYSTEM_PROMPT,content,Draft,deadline)
                if not draft.supported or not (draft.blocks or (focus and draft.required_rewrites)):
                    return reject_draft('empty_or_unsupported')
                rewrites = {}
                for rewrite in draft.required_rewrites:
                    key = rewrite.evidence_id
                    if key not in required or key in rewrites or not rewrite.text.strip():
                        return reject_draft('invalid_required_rewrite')
                    if set(NUMBER.findall(rewrite.text)) != set(NUMBER.findall(evidence[key])):
                        return reject_draft('changed_required_number')
                    rewrites[key] = rewrite.text
                evidence_pairs = [(text, evidence[key]) for key, text in rewrites.items()]
                for block in draft.blocks:
                    if len(set(block.evidence_ids)) != len(block.evidence_ids) or any(key not in evidence for key in block.evidence_ids):
                        return reject_draft('invalid_evidence_ids')
                    support='\n'.join(evidence[key] for key in block.evidence_ids)
                    # List markers are presentation. Check every number in the step itself.
                    claim_text = STEP_LIST_MARKER.sub('', block.text) if block.kind == 'steps' else block.text
                    evidence_pairs.append((claim_text, support))
                for claim_text, support in evidence_pairs:
                    if not set(NUMBER.findall(claim_text)).issubset(NUMBER.findall(support)):
                        return reject_draft('unsupported_number')
                    if any(term in claim_text for term in ('http://','https://','```','<script','**')):
                        return reject_draft('unsupported_format')
                    for action in ['uong thuoc','boi kem','khang sinh','tiem','ke don']:
                        if action in normalize(claim_text) and action not in normalize(support):
                            return reject_draft('unsupported_action')
                stage = 'verification'
                verdict=self._chat(client,VERIFY_PROMPT,{'QUESTION':query.message,'AGE_GROUP':query.age_group,'SCOPE':scope,'EVIDENCE':evidence,'DRAFT':draft.model_dump(),'REQUIRED_SECTIONS':required_sections},Verdict,deadline)
                if not verdict.supported:
                    return reject_draft('evidence_not_supported', stage=stage)
                # A required item always appears. A verified rewrite replaces its
                # source text once, and missing rewrites keep the original wording.
                included = {source_text for _, source_text in required.values()} | set(rewrites.values())
                blocks = [AnswerBlock(text=block.text, citation_ids=citation_ids, kind=block.kind)
                          for block in draft.blocks if block.text not in included]
                required_blocks = [AnswerBlock(text=rewrites.get(key, source_text),
                                               citation_ids=citation_ids, kind=kind)
                                   for key, (kind, source_text) in required.items()]
                if focus:
                    return ([block for block in required_blocks if block.kind == focus] + blocks
                            + [block for block in required_blocks if block.kind != focus])
                return blocks + required_blocks
        except httpx.HTTPStatusError as error:
            return reject_draft('provider_http_error', stage=stage, status_code=error.response.status_code)
        except httpx.TimeoutException:
            return reject_draft('provider_timeout', stage=stage)
        except (httpx.HTTPError, ValueError, KeyError, TypeError, IndexError, AttributeError):
            return reject_draft('invalid_provider_response', stage=stage)


class GeminiGenerator(GroundedGenerator):
    """Server-side Gemini REST adapter; uses the same evidence checks as local models."""

    def __init__(self, model, api_key, timeout=30, transport=None):
        if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,127}',model):
            raise ValueError('Invalid Gemini model ID')
        if not api_key.strip():
            raise ValueError('Set GEMINI_API_KEY on the AI server')
        super().__init__('https://generativelanguage.googleapis.com',model,timeout,transport)
        self.url=f'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent'
        self._api_key=api_key.strip()

    def _chat(self, client, prompt, content, schema, deadline):
        remaining=deadline-time.monotonic()
        if remaining<=0: raise ValueError('Generation budget exceeded')
        response_schema = schema.model_json_schema()
        if schema is Draft:
            # Gemini's schema compiler cannot combine both bounded block lists.
            # Pydantic still enforces the limit when parsing the response.
            del response_schema['properties']['required_rewrites']['maxItems']
        payload=read_json(client,'POST',self.url,max_bytes=MAX_PROVIDER_BYTES,deadline=deadline,headers={'x-goog-api-key':self._api_key},json={
            'systemInstruction':{'parts':[{'text':prompt}]},
            'contents':[{'role':'user','parts':[{'text':json.dumps(content,ensure_ascii=False)}]}],
            'generationConfig':{
                'temperature':0,'maxOutputTokens':4096,'candidateCount':1,
                'responseMimeType':'application/json',
                'responseJsonSchema':response_schema,
            },
        },timeout=remaining)
        if payload.get('promptFeedback',{}).get('blockReason'):
            raise ValueError('Provider blocked prompt')
        candidates=payload.get('candidates',[])
        if len(candidates)!=1 or candidates[0].get('finishReason')!='STOP':
            raise ValueError('Incomplete or blocked model response')
        parts=candidates[0]['content']['parts']
        text=''.join(part.get('text','') for part in parts if not part.get('thought'))
        return schema.model_validate_json(text)
