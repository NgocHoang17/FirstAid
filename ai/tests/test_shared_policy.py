import json
from pathlib import Path

from firstaid_rag.policy import decide


def test_gateway_and_ai_share_incident_routing_contract():
    cases = json.loads((Path(__file__).resolve().parents[2] /
                        'contracts/assistant-emergency-cases.json').read_text(encoding='utf-8'))
    for case in cases:
        assert (decide(case['message']) == 'emergency_redirect') == case['emergency'], case['message']
