#!/usr/bin/env python3
"""Synthetic fixtures only; no real project state or model behavior tested."""
import copy
import json
import unittest
from pathlib import Path
from ledger import validate

BASE=Path(__file__).resolve().parents[1]
D='git:'+'a'*40
P='git:'+'b'*40

def fixture():
    x=json.loads((BASE/'assets/ledger-template.json').read_text())
    x.update(revision=1,previous_revision=0,updated_at='2026-11-25T00:00:00Z')
    x['repositories']['donor']['snapshot']=D
    x['repositories']['production']['snapshot']=P
    x['decisions']=[dict(id='DEC-001',feature_id='TRAIN-001',status='APPROVED',statement='Synthetic approved carousel',source='Fixture approval only',revision=1,supersedes=None,reason=None)]
    ev=lambda t,s,o: dict(type=t,snapshot=s,locator='fixture',observation='Synthetic evidence',outcome=o)
    donor=dict(implementation='PRESENT',verification='PASS',snapshot=D,evidence=[ev('RUNTIME',D,'PASS')],reason=None)
    prod=dict(implementation='ABSENT',verification='NOT_RUN',snapshot=P,evidence=[ev('SOURCE',P,'NOT_RUN')],reason=None)
    x['features']=[dict(id='TRAIN-001',title='Synthetic carousel',approval='APPROVED',active_decision='DEC-001',dependencies=[],aliases=[],criteria=[dict(id='TRAIN-001-AC01',requirement='Swipe',donor=donor,production=prod,strategy='ADAPT',readiness='READY',next_action='Connect real API',blockers=[])],next_action='Plan transfer')]
    return x

class LedgerTests(unittest.TestCase):
    def setUp(self):
        self.x=fixture(); self.f=self.x['features'][0]; self.c=self.f['criteria'][0]
    def test_empty(self): self.assertEqual(validate(json.loads((BASE/'assets/ledger-template.json').read_text())),[])
    def test_valid_ready(self): self.assertEqual(validate(self.x),[])
    def test_duplicate_feature(self):
        self.x['features'].append(copy.deepcopy(self.f)); self.assertTrue(validate(self.x))
    def test_approval_missing(self):
        self.x['decisions']=[]; self.assertTrue(validate(self.x))
    def test_report_not_proof(self):
        self.c['donor']['evidence'][0]['type']='REPORT'; self.assertTrue(validate(self.x))
    def test_stale_pass(self):
        self.x['repositories']['donor']['snapshot']='git:'+'c'*40; self.assertTrue(validate(self.x))
    def test_stale_allowed(self):
        self.x['repositories']['donor']['snapshot']='git:'+'c'*40; self.c['donor']['verification']='STALE'; self.c['readiness']='NOT_READY'; self.assertEqual(validate(self.x),[])
    def test_blocked_without_reason(self):
        self.c.update(strategy='BLOCKED',readiness='BLOCKED'); self.assertTrue(validate(self.x))
    def test_donor_only_wrong(self):
        self.c.update(strategy='DONOR_ONLY',readiness='NOT_APPLICABLE'); self.assertTrue(validate(self.x))
    def test_donor_only_valid(self):
        self.c.update(strategy='DONOR_ONLY',readiness='NOT_APPLICABLE',next_action=None); self.c['production']=dict(implementation='NOT_APPLICABLE',verification='NOT_APPLICABLE',snapshot=None,evidence=[],reason='Preview tooling'); self.assertEqual(validate(self.x),[])
    def test_revision(self):
        self.x['previous_revision']=5; self.assertTrue(validate(self.x))
    def test_bad_dependency(self):
        self.f['dependencies']=['MISSING-01']; self.assertTrue(validate(self.x))
    def test_cycle(self):
        other=copy.deepcopy(self.f); other.update(id='LIB-001',approval='PROPOSED',active_decision=None,criteria=[],dependencies=['TRAIN-001']); self.x['features'].append(other); self.f['dependencies']=['LIB-001']; self.assertTrue(any('cycle' in e for e in validate(self.x)))
    def test_no_action_absent(self):
        self.c.update(strategy='NO_ACTION',readiness='NOT_APPLICABLE'); self.assertTrue(validate(self.x))
    def test_partial_not_verified(self):
        self.c['donor']['implementation']='PARTIAL'; self.assertTrue(validate(self.x))
    def test_dependency_unresolved(self):
        self.c['blockers']=['Missing API']; self.assertTrue(validate(self.x))
    def test_invalid_fingerprint(self):
        self.x['repositories']['donor']['snapshot']='latest'; self.assertTrue(validate(self.x))
    def test_invalid_criterion_prefix(self):
        self.c['id']='LIB-001-AC01'; self.assertTrue(validate(self.x))
    def test_production_pass_without_run(self):
        self.c['production'].update(implementation='PRESENT',verification='PASS'); self.assertTrue(validate(self.x))
    def test_supersession(self):
        self.x['revision']=2; self.x['previous_revision']=1; self.x['decisions'][0]['status']='SUPERSEDED'; d=copy.deepcopy(self.x['decisions'][0]); d.update(id='DEC-002',status='APPROVED',revision=2,supersedes='DEC-001'); self.x['decisions'].append(d); self.f['active_decision']='DEC-002'; self.c['donor']['verification']='STALE'; self.c['readiness']='NOT_READY'; self.assertEqual(validate(self.x),[])

if __name__=='__main__': unittest.main(verbosity=2)
