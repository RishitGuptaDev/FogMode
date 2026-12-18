import copy
import json
import os
import sys
import types
from decimal import Decimal

store = {}
sent = []


def dec(v):
    if isinstance(v, bool):
        return v
    if isinstance(v, int):
        return Decimal(v)
    if isinstance(v, float):
        return Decimal(str(v))
    if isinstance(v, list):
        return [dec(x) for x in v]
    if isinstance(v, dict):
        return {k: dec(x) for k, x in v.items()}
    return v


class Tbl:
    def put_item(self, Item):
        store[Item['tripId']] = dec(copy.deepcopy(Item))

    def get_item(self, Key):
        it = store.get(Key['tripId'])
        return {'Item': copy.deepcopy(it)} if it else {}

    def scan(self, **kw):
        return {'Items': [copy.deepcopy(v) for v in store.values()]}


class Sns:
    def publish(self, **kw):
        sent.append(kw)
        print(f"SNS publish -> {kw['Subject']}: {kw['Message']}")
        return {'MessageId': str(len(sent))}

    def subscribe(self, **kw):
        print(f"SNS subscribe -> {kw['Protocol']}: {kw['Endpoint']}")
        return {'SubscriptionArn': 'local'}


class Db:
    def Table(self, name):
        return Tbl()


boto3 = types.ModuleType('boto3')
boto3.resource = lambda *a, **k: Db()
boto3.client = lambda *a, **k: Sns()
sys.modules['boto3'] = boto3
os.environ.setdefault('TRIPS_TABLE', 'TripsTable')
os.environ.setdefault('ALERT_TOPIC_ARN', 'arn:aws:sns:local:fog')
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'backend', 'src'))

import api
import mon


def ask(msg):
    return input(msg).strip()


def call(m, path, bdy=None):
    evt = {'httpMethod': m, 'path': path, 'body': json.dumps(bdy) if bdy is not None else None}
    r = api.run(evt, None)
    return r['statusCode'], json.loads(r['body'])


def routes():
    code, dat = call('GET', '/routes')
    return dat['corridors'] if code == 200 else []


def listCors():
    for i, c in enumerate(routes(), 1):
        print(f"{i}. {c['label']} | {c['leg1Train']} {c['leg1Name']} {c['leg1Arr']} -> {c['stnCode']} -> {c['leg2Train']} {c['leg2Name']} {c['leg2Dep']}")


def pick():
    cors = routes()
    listCors()
    while True:
        v = ask('Corridor number: ')
        try:
            i = int(v)
            if 1 <= i <= len(cors):
                return cors[i - 1]
        except Exception:
            pass
        print('Invalid choice')


def start():
    c = pick()
    pace = 'family' if ask('Pace (solo/family): ').lower() == 'family' else 'solo'
    email = ask('Alert email (optional): ')
    bdy = {'leg1Train': c['leg1Train'], 'leg1Arr': c['leg1Arr'], 'stnCode': c['stnCode'], 'leg2Train': c['leg2Train'], 'leg2Dep': c['leg2Dep'], 'pace': pace}
    if email:
        bdy['email'] = email
    code, t = call('POST', '/trips', bdy)
    if code != 201:
        print('POST /trips failed:', t)
        return None, None
    base = {'train': t['leg2Train'], 'dep': t['leg2Dep']}
    print(f"POST /trips -> {code} tripId={t['tripId']} visibility={t['visM']}m")
    return t, base


def show(t):
    print()
    print('=' * 76)
    print(f"Trip {t['tripId']} | {t['leg1Train']} {t['leg1Name']} arrives {t['stnCode']} {t['leg1Arr']}")
    print(f"Connect to {t['leg2Train']} {t['leg2Name']} departs {t['leg2Dep']} | pace {t['pace']} | simMode={t['simMode']}")
    print(f"Status: {t['status']} | Margin: {t['marginMin']}m | Walk: {t['walkMin']}m | Visibility: {t['visM']}m")
    print(f"Delay: {t['delayMin']}m | GPS stale: {t['staleMin']}m | Fog buffer: {t['fogBuf']}m | Stale buffer: {t['staleBuf']}m")
    print(f"Why: {t['reason']}")
    print('Backups:')
    for a in t['altTrains']:
        print(f"  {a['trainNo']} {a['name']} {a['dep']} | margin {a['marginMin']}m | {'catchable' if a['catchable'] else 'missed'}")
    if t.get('alerts'):
        print('Alerts:')
        for a in t['alerts']:
            print(f"  [{a['ts']}] {a['status']}: {a['msg']}")
    print('=' * 76)


def get(tid):
    code, t = call('GET', '/trips/' + tid)
    return t if code == 200 else None


def simulate(tid, bdy):
    code, t = call('POST', '/trips/' + tid + '/simulate', bdy)
    if code != 200:
        print('POST simulate failed:', t)
    return t if code == 200 else None


def sim(t, base):
    print()
    print('1 Delay  2 GPS blackout  3 Fog  4 Platform change  5 Switch leg 2  6 Reset  0 Back')
    k = ask('Choice: ')
    if k == '1':
        n = int(ask('Add delay minutes: ') or 0)
        return simulate(t['tripId'], {'delayMin': t['delayMin'] + n})
    if k == '2':
        return simulate(t['tripId'], {'staleMin': int(ask('GPS stale minutes: ') or 0)})
    if k == '3':
        return simulate(t['tripId'], {'visM': int(ask('Visibility meters: ') or 0)})
    if k == '4':
        return simulate(t['tripId'], {'platDelta': int(ask('Platform delta: ') or 0)})
    if k == '5':
        for i, a in enumerate(t['altTrains'], 1):
            print(f"  {i}. {a['trainNo']} {a['name']} {a['dep']} | {a['marginMin']}m | {'catchable' if a['catchable'] else 'missed'}")
        i = int(ask('Backup number: ') or 0)
        if 1 <= i <= len(t['altTrains']):
            a = t['altTrains'][i - 1]
            return simulate(t['tripId'], {'leg2Train': a['trainNo'], 'leg2Dep': a['dep']})
    if k == '6':
        return simulate(t['tripId'], {'reset': True, 'leg2Train': base['train'], 'leg2Dep': base['dep']})
    return t


def run():
    print('Fog Mode Backend CLI')
    print('1 Start trip  2 List corridors  0 Quit')
    k = ask('Choice: ')
    if k == '2':
        listCors()
        return run()
    if k != '1':
        return
    t, base = start()
    if not t:
        return
    while True:
        show(t)
        print('1 Simulate  2 Run monitor scan  3 New trip  4 List corridors  0 Quit')
        k = ask('Choice: ')
        if k == '1':
            t = sim(t, base) or t
        elif k == '2':
            mon.run({}, None)
            t = get(t['tripId']) or t
        elif k == '3':
            nt, nb = start()
            if nt:
                t, base = nt, nb
        elif k == '4':
            listCors()
        elif k == '0':
            return


if __name__ == '__main__':
    try:
        run()
    except (EOFError, KeyboardInterrupt):
        print()
