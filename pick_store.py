"""「今天吃什么」的使用记录和偏好，按账号分开（docs/today-pick-integration.md 第五节）。
记录只有本人能读写，同一家庭的其他人也看不到。口味记忆在手机上从记录算，服务器只负责存。"""
import json
import re
import time
from accounts import AccountError

AVOIDS = ('内脏', '生食', '发酵臭', '羊膻', '带骨带刺')
MAX_RUN = 200_000      # 一条记录的大小上限（字节）
MAX_LIST = 1000        # 一次最多取多少条


def initialize(db):
    db.executescript('''
        CREATE TABLE IF NOT EXISTS pick_runs (
            user_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL,
            household_id TEXT NOT NULL, started_at TEXT NOT NULL,
            updated_at REAL NOT NULL, data TEXT NOT NULL,
            PRIMARY KEY(user_id,id));
        CREATE TABLE IF NOT EXISTS pick_prefs (
            user_id TEXT PRIMARY KEY REFERENCES users(id),
            data TEXT NOT NULL, updated_at REAL NOT NULL);
    ''')
    db.execute('CREATE INDEX IF NOT EXISTS pick_runs_started ON pick_runs(user_id,started_at)')


def encoded(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':'))


def check_run(body):
    run = body.get('run')
    if not isinstance(run, dict):
        raise AccountError('记录格式不正确')
    identity, started = run.get('id'), run.get('startedAt')
    if not isinstance(identity, str) or not re.fullmatch(r'[A-Za-z0-9_-]{6,64}', identity):
        raise AccountError('记录编号无效')
    if not isinstance(started, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z', started):
        raise AccountError('记录时间无效')
    if not isinstance(run.get('dishes', []), list) or not isinstance(run.get('screens', []), list):
        raise AccountError('记录格式不正确')
    text = encoded(run)
    if len(text.encode()) > MAX_RUN:
        raise AccountError('记录过长')
    return identity, started, text


def check_prefs(body):
    prefs = body.get('prefs')
    if not isinstance(prefs, dict) or set(prefs) - {'occasion', 'scope', 'avoid', 'noAsk', 'forgetBefore'}:
        raise AccountError('偏好格式不正确')
    out = {}
    if prefs.get('occasion') is not None:
        if prefs['occasion'] not in ('简单', '丰盛'):
            raise AccountError('偏好格式不正确')
        out['occasion'] = prefs['occasion']
    if prefs.get('scope') is not None:
        if prefs['scope'] not in ('all', 'book'):
            raise AccountError('偏好格式不正确')
        out['scope'] = prefs['scope']
    for key in ('avoid', 'noAsk'):
        value = prefs.get(key, [])
        if not isinstance(value, list) or any(v not in AVOIDS for v in value):
            raise AccountError('偏好格式不正确')
        out[key] = [v for v in AVOIDS if v in value]
    forget = prefs.get('forgetBefore', 0)
    if type(forget) not in (int, float) or not 0 <= forget < 1e14:
        raise AccountError('偏好格式不正确')
    out['forgetBefore'] = forget
    return out


class Picks:
    def __init__(self, store):
        self.store = store

    def list(self, token, since=''):
        if since and not re.fullmatch(r'\d{4}-\d{2}-\d{2}T[\d:.]+Z', since):
            raise AccountError('时间格式不正确')
        with self.store.connect() as db:
            user = self.store.user(db, token)
            rows = db.execute('SELECT data FROM pick_runs WHERE user_id=? AND started_at>=? ORDER BY started_at DESC LIMIT ?',
                              (user['id'], since, MAX_LIST)).fetchall()
            prefs = db.execute('SELECT data FROM pick_prefs WHERE user_id=?', (user['id'],)).fetchone()
        return {'runs': [json.loads(row['data']) for row in reversed(rows)], 'prefs': json.loads(prefs['data']) if prefs else None}

    def save(self, token, body):
        identity, started, text = check_run(body)
        with self.store.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            user = self.store.user(db, token)
            db.execute('INSERT INTO pick_runs (user_id,id,household_id,started_at,updated_at,data) VALUES (?,?,?,?,?,?) '
                       'ON CONFLICT(user_id,id) DO UPDATE SET started_at=excluded.started_at,updated_at=excluded.updated_at,data=excluded.data',
                       (user['id'], identity, user['household'], started, time.time(), text))
        return {'ok': True, 'id': identity}

    def save_prefs(self, token, body):
        prefs = check_prefs(body)
        with self.store.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            user = self.store.user(db, token)
            db.execute('INSERT INTO pick_prefs (user_id,data,updated_at) VALUES (?,?,?) '
                       'ON CONFLICT(user_id) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at',
                       (user['id'], encoded(prefs), time.time()))
        return {'prefs': prefs}
