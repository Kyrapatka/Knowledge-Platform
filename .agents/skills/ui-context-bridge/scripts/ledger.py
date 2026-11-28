#!/usr/bin/env python3
"""Read-only structural/semantic checks for the Bridge ledger; no repo access.
Requires Python 3 and jsonschema (Draft 2020-12). Does not prove evidence truth.
"""
import argparse
import json
import sys
from pathlib import Path
try:
    from jsonschema import Draft202012Validator
except ImportError:
    sys.exit('Missing optional dependency jsonschema; use manual checks or an approved environment.')
SCHEMA = Path(__file__).resolve().parents[1] / 'assets' / 'ledger.schema.json'

def validate(data):
    schema = json.loads(SCHEMA.read_text(encoding='utf-8'))
    errors = [f'{"/".join(map(str,e.absolute_path))}: {e.message}' for e in Draft202012Validator(schema).iter_errors(data)]
    if errors:
        return errors
    def require(ok, message):
        if not ok: errors.append(message)
    rev = data['revision']
    require(data['previous_revision'] == (rev - 1 if rev else None), 'Invalid revision chain')
    require(rev == 0 or bool(data['updated_at']), 'Updated revision needs timestamp')
    features = {f['id']: f for f in data['features']}
    decisions = {d['id']: d for d in data['decisions']}
    require(len(features) == len(data['features']), 'Duplicate feature IDs')
    require(len(decisions) == len(data['decisions']), 'Duplicate decision IDs')
    ac_ids = set()
    for d in decisions.values():
        require(d['id'].startswith('DEC-'), f"{d['id']}: expected DEC ID")
        require(d['feature_id'] in features, f"{d['id']}: unknown feature")
        require(d['revision'] <= rev, f"{d['id']}: future revision")
        prior = d['supersedes']
        if prior is not None:
            old = decisions.get(prior)
            require(bool(old and old['feature_id']==d['feature_id'] and old['revision'] < d['revision'] and old['status']=='SUPERSEDED'), f"{d['id']}: invalid supersession")
    for f in features.values():
        fid=f['id']; d=decisions.get(f['active_decision'])
        require(not fid.startswith('DEC-'), f'{fid}: reserved prefix')
        if f['approval']=='APPROVED':
            require(bool(d and d['feature_id']==fid and d['status']=='APPROVED'), f'{fid}: approved without active approved decision')
            require(bool(f['criteria']), f'{fid}: no acceptance criteria')
        if f['active_decision'] is not None:
            require(bool(d and d['feature_id']==fid and d['status']==f['approval']), f'{fid}: mismatched decision')
        for dep in f['dependencies']:
            require(dep in features and dep != fid, f'{fid}: invalid dependency {dep}')
        for c in f['criteria']:
            cid=c['id']; require(cid not in ac_ids and cid.startswith(fid+'-AC'), f'{cid}: duplicate or wrong feature prefix'); ac_ids.add(cid)
            for role in ('donor','production'):
                s=c[role]; snap=s['snapshot']; current=data['repositories'][role]['snapshot']
                supporting=[e for e in s['evidence'] if e['snapshot']==snap and e['type'] in ('SOURCE','TEST','RUNTIME')]
                if s['implementation'] in ('PRESENT','ABSENT','PARTIAL'):
                    require(bool(snap and supporting), f'{cid}/{role}: implementation claim lacks pinned evidence')
                if s['verification']=='PASS':
                    require(s['implementation']=='PRESENT' and bool(snap) and snap==current and any(e['type'] in ('TEST','RUNTIME') and e['outcome']=='PASS' for e in supporting), f'{cid}/{role}: PASS lacks current executed evidence')
                if s['verification']=='FAIL':
                    require(bool(snap) and snap==current and any(e['type'] in ('TEST','RUNTIME') and e['outcome']=='FAIL' for e in supporting), f'{cid}/{role}: FAIL lacks current executed evidence')
                if s['implementation']=='NOT_APPLICABLE' or s['verification']=='NOT_APPLICABLE':
                    require(s['implementation']==s['verification']=='NOT_APPLICABLE' and bool(s['reason']), f'{cid}/{role}: N/A needs reason and consistent status')
            st=c['strategy']; ready=c['readiness']
            if ready=='READY':
                require(f['approval']=='APPROVED' and st in ('DIRECT_PORT','ADAPT','REIMPLEMENT') and not c['blockers'] and bool(c['next_action']), f'{cid}: invalid readiness')
                require(c['donor']['verification']=='PASS' or (st=='REIMPLEMENT' and c['donor']['implementation']=='NOT_APPLICABLE' and bool(c['donor']['reason'])), f'{cid}: donor not verified or approved production-first exception not documented')
                p=c['production']; require(bool(p['snapshot']) and p['snapshot']==data['repositories']['production']['snapshot'] and any(e['snapshot']==p['snapshot'] and e['type'] in ('SOURCE','TEST','RUNTIME') for e in p['evidence']), f'{cid}: production compatibility not evidenced')
            if st in ('KEEP_PRODUCTION','NO_ACTION'):
                require(c['production']['implementation']=='PRESENT' and c['production']['snapshot']==data['repositories']['production']['snapshot'], f'{cid}: existing production behavior not currently evidenced')
            if st=='DONOR_ONLY':
                require(c['production']['implementation']=='NOT_APPLICABLE' and ready=='NOT_APPLICABLE', f'{cid}: donor-only needs explicit production exclusion')
            if ready=='BLOCKED' or st=='BLOCKED':
                require(bool(c['blockers']), f'{cid}: blocked without reason')
            terminal = c['production']['verification']=='PASS' or st=='DONOR_ONLY' or f['approval'] in ('REJECTED','SUPERSEDED')
            require(terminal or bool(c['next_action'] or c['blockers']), f'{cid}: missing next action')
    # Dependency cycle detection, iterative to avoid recursion on deep graphs.
    pending = {k:set(v['dependencies']) & features.keys() for k,v in features.items()}
    while pending:
        free={k for k,v in pending.items() if not v}
        if not free:
            errors.append('Dependency cycle: '+', '.join(sorted(pending))); break
        pending={k:v-free for k,v in pending.items() if k not in free}
    return errors

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('ledger', type=Path)
    args=parser.parse_args()
    try:
        data=json.loads(args.ledger.read_text(encoding='utf-8'))
        errors=validate(data)
    except (OSError, ValueError) as e:
        print(f'ERROR: {e}',file=sys.stderr); return 2
    if errors:
        print('\n'.join(errors),file=sys.stderr); return 1
    print(f'STRUCTURAL PASS: revision {data["revision"]}; {len(data["features"])} features; evidence truth NOT checked')
    return 0
if __name__=='__main__':
    sys.exit(main())
