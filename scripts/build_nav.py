#!/usr/bin/env python3
"""Builds Finora's NAV files from AMFI's official downloads (run by .github/workflows/nav.yml).

  meta.json    when it was built and the dates covered
  search.json  every scheme with its latest NAV (fund search)
  n/NN.json    scheme code % 50 -> latest NAV and the last 15 days (live price, orders)

The whole window is downloaded again on every run, so a missed run repairs itself.
Nothing is written unless both downloads look complete.
"""
import json, os, sys, time, urllib.request
from datetime import datetime, timedelta, timezone

DAYS, SHARDS = 15, 50
ALL = 'https://portal.amfiindia.com/spages/NAVAll.txt'
HIST = 'https://portal.amfiindia.com/DownloadNAVHistoryReport_Po.aspx?frmdt={}&todt={}'
MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()


def download(url):
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Finora NAV job)'})
            with urllib.request.urlopen(req, timeout=300) as r:
                return r.read().decode('utf-8-sig', 'replace')
        except Exception as e:
            if attempt == 2:
                raise
            print('retrying after', e)
            time.sleep(30)


def amfi_date(d):
    return f'{d.day:02d}-{MONTHS[d.month - 1]}-{d.year}'


def iso(text):
    day, month, year = text.strip().split('-')
    return f'{int(year):04d}-{MONTHS.index(month) + 1:02d}-{int(day):02d}'


def rows(text):
    """Yield one dict per NAV line. The two files order their columns differently, so go by the header."""
    head = None
    for line in text.splitlines():
        f = [x.strip() for x in line.split(';')]
        if head is None:
            if f[0] == 'Scheme Code':
                names = [x.lower().replace(' ', '') for x in f]
                col = lambda *keys: next(i for i, n in enumerate(names) if all(k in n for k in keys))
                head = {'code': 0, 'isin': col('isin', 'growth'), 'isin2': col('isin', 'reinvest'), 'name': col('schemename'),
                        'plan': names.index('plan'), 'option': names.index('option'), 'nav': col('netassetvalue'), 'date': col('date')}
            continue
        if len(f) <= max(head.values()) or not f[0].isdigit():
            continue
        r = {k: f[i] for k, i in head.items()}
        try:
            r['nav'], r['date'] = float(r['nav'].replace(',', '')), iso(r['date'])
        except ValueError:
            continue
        if r['nav'] <= 0:
            continue
        for k in ('isin', 'isin2'):
            r[k] = r[k] if r[k].startswith('IN') else ''
        yield r


def main(out):
    now = datetime.now(timezone.utc)
    today = (now + timedelta(hours=5, minutes=30)).date()
    start = today - timedelta(days=DAYS - 1)
    latest_rows = list(rows(download(ALL)))
    history = list(rows(download(HIST.format(amfi_date(start), amfi_date(today)))))
    codes = {r['code'] for r in history}
    newest = max((r['date'] for r in history), default='')
    print(f'NAVAll: {len(latest_rows)} schemes; history: {len(history)} rows, {len(codes)} schemes, newest {newest}')
    if len(latest_rows) < 8000 or len(history) < 20000 or len(codes) < 4000 or newest < str(today - timedelta(days=7)):
        sys.exit('Download looks incomplete: keeping the previous files.')

    funds, window = {}, {}
    for r in history:
        window.setdefault(r['code'], {})[r['date']] = r['nav']
    for r in history + latest_rows:            # the newest date wins; on the same date NAVAll wins
        if r['date'] > str(today):
            continue
        old = funds.get(r['code'])
        if not old or r['date'] >= old['date']:
            if old:
                r = {**r, 'plan': r['plan'] or old['plan'], 'option': r['option'] or old['option']}
            funds[r['code']] = r
    for r in latest_rows:
        if str(start) <= r['date'] <= str(today):
            window.setdefault(r['code'], {})[r['date']] = r['nav']

    counts = {}                                 # funds per NAV date, so nav_due.py can tell when a day is in
    for days_of in window.values():
        for d in days_of:
            counts[d] = counts.get(d, 0) + 1

    stamp = now.strftime('%Y-%m-%dT%H:%M:%SZ')
    os.makedirs(f'{out}/n', exist_ok=True)

    def save(path, data):
        with open(f'{out}/{path}', 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, separators=(',', ':'))

    order = sorted(funds, key=int)
    save('search.json', {'updated': stamp, 'funds': [[c, *(funds[c][k] for k in ('name', 'plan', 'option', 'isin', 'isin2', 'nav', 'date'))] for c in order]})
    shards = [{} for _ in range(SHARDS)]
    for c in order:
        r = funds[c]
        shards[int(c) % SHARDS][c] = {'i': r['isin'] or r['isin2'], 'n': r['nav'], 'd': r['date'], 'h': sorted(window.get(c, {}).items())}
    for i, shard in enumerate(shards):
        save(f'n/{i}.json', shard)
    save('meta.json', {'updated': stamp, 'from': str(start), 'to': str(today), 'latest': newest, 'funds': len(funds), 'source': 'AMFI',
                       'counts': dict(sorted(counts.items()))})
    print(f'Wrote {len(funds)} schemes, {start} to {today}')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'out')
