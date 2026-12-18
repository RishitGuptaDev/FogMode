import json
import os
import uuid
from datetime import datetime, timezone
from decimal import Decimal

import boto3

from risk import calcRisk, cfg, getFog, rankOf

tbl = boto3.resource('dynamodb').Table(os.environ.get('TRIPS_TABLE', 'TripsTable'))
sns = boto3.client('sns')
top = os.environ.get('ALERT_TOPIC_ARN', '')

hdr = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
}


class Enc(json.JSONEncoder):
    def default(self, o):
        if isinstance(o, Decimal):
            return int(o) if o % 1 == 0 else float(o)
        return super().default(o)


def res(code, dat):
    return {'statusCode': code, 'headers': hdr, 'body': json.dumps(dat, cls=Enc)}


def clean(v):
    if isinstance(v, float):
        return int(round(v))
    if isinstance(v, dict):
        return {k: clean(x) for k, x in v.items()}
    if isinstance(v, list):
        return [clean(x) for x in v]
    return v


def num(v, d=0):
    try:
        return int(v)
    except Exception:
        return d


def okT(s):
    if not isinstance(s, str) or len(s) != 5 or s[2] != ':':
        return False
    try:
        return 0 <= int(s[:2]) < 24 and 0 <= int(s[3:]) < 60
    except Exception:
        return False


def now():
    return datetime.now(timezone.utc).isoformat()


def altMsg(t):
    cs = [f"{a['trainNo']} {a['name']} at {a['dep']}" for a in t.get('altTrains', []) if a.get('catchable')]
    if cs:
        return 'Catchable: ' + ', '.join(cs) + '.'
    return 'No catchable backups.'


def push(sub, msg):
    if not top:
        return
    try:
        sns.publish(TopicArn=top, Subject=sub, Message=msg)
    except Exception:
        pass


def alert(t):
    al = {'id': uuid.uuid4().hex[:8], 'status': t['status'], 'msg': t['reason'], 'ts': now()}
    t.setdefault('alerts', []).append(al)
    push(f"Fog Mode {t['status']}", f"{t['reason']} {altMsg(t)}")
    return al


def addTrip(bdy):
    for k in ('leg1Train', 'leg1Arr', 'stnCode', 'leg2Train', 'leg2Dep'):
        if not bdy.get(k):
            return res(400, {'error': f'missing {k}'})
    if not okT(bdy['leg1Arr']) or not okT(bdy['leg2Dep']):
        return res(400, {'error': 'bad time format'})
    sc = str(bdy['stnCode'])
    stn = cfg['stations'].get(sc)
    if not stn:
        return res(400, {'error': 'unknown station'})
    l1t = str(bdy['leg1Train'])
    l2t = str(bdy['leg2Train'])
    cor = next((c for c in cfg['corridors'] if c['stnCode'] == sc and c['leg2Train'] == l2t), None)
    if not cor:
        cor = next((c for c in cfg['corridors'] if c['leg2Train'] == l2t), None)
    email = str(bdy.get('email') or '').strip()
    visM = num(bdy['visM'], -1) if bdy.get('visM') not in (None, '') else -1
    if visM < 0:
        visM = getFog(stn['lat'], stn['lon'])
    trip = {
        'tripId': uuid.uuid4().hex[:8],
        'leg1Train': l1t,
        'leg1Name': str(bdy.get('leg1Name') or (cor['leg1Name'] if cor else f'Train {l1t}')),
        'leg1Arr': str(bdy['leg1Arr']),
        'stnCode': sc,
        'leg2Train': l2t,
        'leg2Name': str(bdy.get('leg2Name') or (cor['leg2Name'] if cor else f'Train {l2t}')),
        'leg2Dep': str(bdy['leg2Dep']),
        'email': email,
        'pace': 'family' if bdy.get('pace') == 'family' else 'solo',
        'delayMin': num(bdy.get('delayMin')),
        'staleMin': num(bdy.get('staleMin')),
        'platDelta': num(bdy.get('platDelta')),
        'simMode': False,
    }
    trip = calcRisk(trip, visM)
    trip['alerts'] = []
    if rankOf(trip['status']) >= 2:
        alert(trip)
    if email:
        try:
            sns.subscribe(TopicArn=top, Protocol='email', Endpoint=email)
        except Exception:
            pass
    tbl.put_item(Item=clean(trip))
    return res(201, trip)


def getTrip(tid):
    it = tbl.get_item(Key={'tripId': tid}).get('Item')
    if not it:
        return res(404, {'error': 'trip not found'})
    return res(200, it)


def simTrip(tid, bdy):
    it = tbl.get_item(Key={'tripId': tid}).get('Item')
    if not it:
        return res(404, {'error': 'trip not found'})
    trip = it
    for k in ('delayMin', 'staleMin', 'visM', 'platDelta'):
        if k in bdy and bdy[k] not in (None, ''):
            trip[k] = num(bdy[k])
    if bdy.get('leg2Train'):
        trip['leg2Train'] = str(bdy['leg2Train'])
    if bdy.get('leg2Dep'):
        if not okT(bdy['leg2Dep']):
            return res(400, {'error': 'bad time format'})
        trip['leg2Dep'] = str(bdy['leg2Dep'])
    if bdy.get('reset'):
        trip['delayMin'] = 0
        trip['staleMin'] = 0
        trip['platDelta'] = 0
        trip['visM'] = 1200
    trip['simMode'] = not bool(bdy.get('reset'))
    prev = rankOf(trip['status'])
    trip = calcRisk(trip, trip.get('visM', 1200))
    new = rankOf(trip['status'])
    if new > prev and new >= 2:
        alert(trip)
    tbl.put_item(Item=clean(trip))
    return res(200, trip)


def run(evt, ctx):
    m = evt.get('httpMethod', 'GET')
    if m == 'OPTIONS':
        return res(200, {'ok': True})
    pat = evt.get('path') or '/'
    if len(pat) > 1:
        pat = pat.rstrip('/')
    try:
        bdy = evt.get('body')
        bdy = json.loads(bdy) if isinstance(bdy, str) else (bdy or {})
    except Exception:
        return res(400, {'error': 'bad body'})
    if not isinstance(bdy, dict):
        return res(400, {'error': 'bad body'})
    segs = [s for s in pat.split('/') if s]
    if m == 'GET' and pat == '/routes':
        return res(200, cfg)
    if m == 'POST' and pat == '/trips':
        return addTrip(bdy)
    if m == 'GET' and len(segs) == 2 and segs[0] == 'trips':
        return getTrip(segs[1])
    if m == 'POST' and len(segs) == 3 and segs[0] == 'trips' and segs[2] == 'simulate':
        return simTrip(segs[1], bdy)
    return res(404, {'error': 'not found'})
