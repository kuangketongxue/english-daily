#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""gen_glossary.py —— 为一期文章生成「逐词中文释义」词表 data/glossary/<date>.json

背景（2026-12-07）：
  页面 gloss.js 点击/划词要读 data/glossary/<date>.json，但这个文件只在 12-02 前手工产过，
  daily.mjs 只把 6 个重点词写进 post 的 analysis.vocab，从未落成全文词表 ⇒ 新文章点单词
  全是「词表未收录」。本脚本从正文抽词、调 AI 批量出释义、写成与历史同格式的词表。

用法：
  AI_API_KEY=... AI_BASE_URL=https://api.agnes-ai.cn/v1 AI_MODEL=agnes-3.0-flash \\
    python scripts/gen_glossary.py 2026-12-07
  可传多个日期；--limit N 控制每期取多少词（默认 280）。
"""
import json, os, re, sys, urllib.request, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
POSTS = ROOT / 'data' / 'posts'
GLOSS = ROOT / 'data' / 'glossary'

AI_KEY = os.environ.get('AI_API_KEY', '')
AI_BASE = (os.environ.get('AI_BASE_URL', '') or '').rstrip('/')
AI_MODEL = os.environ.get('AI_MODEL', 'agnes-3.0-flash')
AI_URL = AI_BASE + '/chat/completions' if not AI_BASE.endswith('/chat/completions') else AI_BASE

STOP = set(("a an the and or but if then than that this these those to of in on at by for with from as is are was were be been being it its he she they them his her their we you i me my your our not no nor do does did done have has had will would shall should can could may might must about into over after before between under above again further once here there when where why how all any both each few more most other some such only own same so too very s t just also now new one two three said says say get got make made take took use used using like well back out up off down".split()))
NAV = set("accessibility help skip navigation main content footer menu search share subscribe sign login privacy terms cookie cookies policy contact".split())

def load_words(date, limit):
    p = POSTS / f'{date}.json'
    if not p.exists():
        raise SystemExit(f'缺 post：{p}')
    d = json.loads(p.read_text(encoding='utf-8'))
    body = d.get('body') or []
    txt = ' '.join(str(x) for x in body) if isinstance(body, list) else str(body)
    raw = re.findall(r"\b[A-Za-z][A-Za-z'-]*\b", txt)
    freq = {}
    for w in raw:
        lw = w.lower().strip("'-")
        if len(lw) < 3 or lw.isdigit() or lw in STOP or lw in NAV:
            continue
        freq[lw] = freq.get(lw, 0) + 1
    # 先按频率、再按长度排（高频且长的更像难词）
    ordered = sorted(freq.keys(), key=lambda w: (-freq[w], -len(w), w))
    return ordered[:limit], d

def ask(words):
    prompt = ('把下面这批英文单词给出简洁中文释义，只输出 JSON 对象，键是原单词（小写），'
              '值是中文释义（1~2 个义项，用；分隔，不加例句）。不确定的词给空字符串。单词：\n'
              + ' '.join(words))
    body = json.dumps({
        'model': AI_MODEL,
        'messages': [
            {'role': 'system', 'content': '你是词典编辑，只输出 JSON，不要代码块、不要解释。'},
            {'role': 'user', 'content': prompt},
        ],
        'temperature': 0.2,
        'max_tokens': 4000,
    }).encode('utf-8')
    req = urllib.request.Request(AI_URL, data=body, method='POST', headers={
        'Authorization': f'Bearer {AI_KEY}', 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=120) as r:
        j = json.loads(r.read().decode('utf-8'))
    content = j['choices'][0]['message']['content'].strip()
    content = re.sub(r'^```(?:json)?|```$', '', content).strip()
    s, e = content.find('{'), content.rfind('}')
    if s < 0:
        return {}
    try:
        return json.loads(content[s:e+1])
    except Exception:
        return {}

def make(date, limit):
    words, post = load_words(date, limit)
    # 补上 post 里已有的重点词汇（保证 6 个精选词一定有）
    extra = [v.get('w', '').lower() for v in ((post.get('analysis') or {}).get('vocab') or []) if v.get('w')]
    allw = []
    seen = set()
    for w in extra + words:
        if w and w not in seen:
            seen.add(w); allw.append(w)
    result = {}
    B = 55
    for i in range(0, len(allw), B):
        batch = allw[i:i+B]
        got = ask(batch)
        for w in batch:
            zh = got.get(w)
            if isinstance(zh, str) and zh.strip():
                result[w] = zh.strip()
        print(f'  批 {i//B+1}: 请求 {len(batch)} 词 → 得 {sum(1 for w in batch if w in result)}', flush=True)
        time.sleep(0.6)
    GLOSS.mkdir(parents=True, exist_ok=True)
    out = {'date': date, 'generated': time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime()),
           'source': 'AI', 'count': len(result), 'words': result}
    (GLOSS / f'{date}.json').write_text(json.dumps(out, ensure_ascii=False, indent=0), encoding='utf-8')
    print(f'✓ {date}: 写出 {len(result)} 词 → data/glossary/{date}.json')

if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    limit = 280
    for a in sys.argv[1:]:
        if a.startswith('--limit='):
            limit = int(a.split('=', 1)[1])
    if not args:
        raise SystemExit('用法: gen_glossary.py <date> [date...] [--limit=280]')
    if not AI_KEY or not AI_BASE:
        raise SystemExit('缺 AI_API_KEY / AI_BASE_URL 环境变量')
    for d in args:
        make(d, limit)
