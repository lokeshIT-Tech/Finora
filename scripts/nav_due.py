#!/usr/bin/env python3
"""Tells the scheduled NAV job whether there is anything left to fetch (prints due=true or due=false).

Funds publish a business day's NAV that night, a few (mostly international) only the next morning.
So a day is fetched until nearly all of it is in, topped up once after 10 am IST, and then left
alone until the next evening (or for 24 hours at weekends). If anything is unclear the answer is "due".
"""
import json, os, urllib.request
from datetime import date, datetime, time, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))
NIGHT, MOST, ALMOST = 21, 0.90, 0.99


def expected(now):
    """The newest weekday whose NAV should be out: today from 9 pm, otherwise the one before."""
    d = now.date() if now.hour >= NIGHT else now.date() - timedelta(days=1)
    while d.weekday() > 4:
        d -= timedelta(days=1)
    return d


def due(meta, now):
    fetched = datetime.fromisoformat(meta['updated'].replace('Z', '+00:00'))
    if now - fetched > timedelta(hours=24):     # once a day regardless: liquid funds have weekend NAVs too
        return True
    day = expected(now)
    counts = meta.get('counts') or {}
    usual = max((n for d, n in counts.items() if d < str(day) and date.fromisoformat(d).weekday() < 5), default=0)
    share = counts.get(str(day), 0) / usual if usual else 0
    if share < MOST:
        return True
    if share >= ALMOST:
        return False
    top_up = datetime.combine(day + timedelta(days=1), time(10), IST)
    return now >= top_up and fetched < top_up


def main():
    answer = True
    if os.environ.get('GITHUB_EVENT_NAME') == 'schedule':      # pushes and manual runs always build
        try:
            url = f"https://raw.githubusercontent.com/{os.environ['GITHUB_REPOSITORY']}/nav-data/meta.json"
            with urllib.request.urlopen(url, timeout=30) as r:
                answer = due(json.load(r), datetime.now(IST))
        except Exception as e:
            print('could not check, so building:', e)
    print('NAVs needed' if answer else 'Already have the latest NAVs: nothing to do')
    with open(os.environ.get('GITHUB_OUTPUT', os.devnull), 'a') as f:
        f.write(f"due={'true' if answer else 'false'}\n")


if __name__ == '__main__':
    main()
