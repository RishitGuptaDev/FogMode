import json
import os
import urllib.request
from datetime import datetime, timezone

with open(os.path.join(os.path.dirname(__file__), 'routesTesting.json')) as f:
    cfg = json.load(f)

stns = cfg['stations']
cors = cfg['corridors']


def toMin(hhmm):
    h, m = hhmm.split(':')
    return int(h) * 60 + int(m)


def gapMin(arr, dep):
    d = toMin(dep) - toMin(arr)
    if d < 0:
        d += 1440
    return d


def getFog(lat, lon):
    url = f'https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&current=visibility'
    try:
        with urllib.request.urlopen(url, timeout=3) as res:
            dat = json.loads(res.read().decode())
            vis = dat.get('current', {}).get('visibility')
            return int(vis) if vis is not None else 1200
    except Exception:
        return 1200


def rankOf(st):
    return {'SAFE': 0, 'WATCH': 1, 'AT_RISK': 2, 'LIKELY_MISSED': 3}[st]


def calcRisk(trip, visM):
    sc = trip.get('stnCode')
    stn = stns.get(sc, {})
    base = int(stn.get('baseWalkMin', 10))
    delayMin = int(trip.get('delayMin', 0))
    staleMin = int(trip.get('staleMin', 0))
    platDelta = int(trip.get('platDelta', 0))
    vis = int(visM)
    paceMul = 1.6 if trip.get('pace') == 'family' else 1.0
    walkMin = int(round((base + max(0, platDelta) * 1.1) * paceMul))
    staleBuf = int(round(min(30, staleMin * 0.35)))
    fogBuf = 18 if vis < 150 else (10 if vis < 400 else (4 if vis < 800 else 0))
    schedGap = gapMin(trip['leg1Arr'], trip['leg2Dep'])
    marginMin = int(schedGap - delayMin - walkMin - staleBuf - fogBuf)
    if marginMin >= 20:
        status = 'SAFE'
    elif marginMin >= 8:
        status = 'WATCH'
    elif marginMin >= 0:
        status = 'AT_RISK'
    else:
        status = 'LIKELY_MISSED'
    reason = f'Delay {delayMin}m, GPS stale {staleMin}m, visibility {vis}m, walk {walkMin}m at {sc}: margin {marginMin}m.'
    l2t = trip.get('leg2Train')
    cor = next((c for c in cors if c['stnCode'] == sc and (c['leg2Train'] == l2t or any(a['trainNo'] == l2t for a in c['altTrains']))), None)
    if not cor:
        cor = next((c for c in cors if c['stnCode'] == sc), None)
    if not cor:
        cor = next((c for c in cors if c['leg2Train'] == l2t), None)
    alts = []
    if cor:
        for a in cor['altTrains']:
            altGap = gapMin(trip['leg1Arr'], a['dep'])
            altMargin = int(altGap - delayMin - walkMin - staleBuf - fogBuf)
            alts.append({'trainNo': a['trainNo'], 'name': a['name'], 'dep': a['dep'], 'marginMin': altMargin, 'catchable': altMargin >= 5})
    out = dict(trip)
    out.update({'delayMin': delayMin, 'staleMin': staleMin, 'visM': vis, 'walkMin': walkMin, 'staleBuf': staleBuf, 'fogBuf': fogBuf, 'marginMin': marginMin, 'status': status, 'reason': reason, 'altTrains': alts, 'updatedAt': datetime.now(timezone.utc).isoformat()})
    return out
