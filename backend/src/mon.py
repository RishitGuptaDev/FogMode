import os
import uuid
from datetime import datetime, timezone

import boto3

from risk import calcRisk, cfg, getFog, rankOf

tbl = boto3.resource('dynamodb').Table(os.environ.get('TRIPS_TABLE', 'TripsTable'))
sns = boto3.client('sns')
top = os.environ.get('ALERT_TOPIC_ARN', '')


def run(evt, ctx):
    pg = {}
    while True:
        sc = tbl.scan(**pg)
        for trip in sc.get('Items', []):
            if trip.get('simMode'):
                continue
            stn = cfg['stations'].get(trip.get('stnCode'))
            if stn:
                trip['visM'] = getFog(stn['lat'], stn['lon'])
            prev = rankOf(trip['status'])
            trip = calcRisk(trip, int(trip.get('visM', 1200)))
            new = rankOf(trip['status'])
            if new > prev and new >= 2:
                ts = datetime.now(timezone.utc).isoformat()
                trip.setdefault('alerts', []).append({'id': uuid.uuid4().hex[:8], 'status': trip['status'], 'msg': trip['reason'], 'ts': ts})
                cs = [f"{a['trainNo']} {a['name']} at {a['dep']}" for a in trip.get('altTrains', []) if a.get('catchable')]
                msg = trip['reason'] + (' Catchable: ' + ', '.join(cs) + '.' if cs else ' No catchable backups.')
                try:
                    if top:
                        sns.publish(TopicArn=top, Subject=f"Fog Mode {trip['status']}", Message=msg)
                except Exception:
                    pass
            tbl.put_item(Item=trip)
        if not sc.get('LastEvaluatedKey'):
            break
        pg = {'ExclusiveStartKey': sc['LastEvaluatedKey']}
    return {'ok': True}
