/* ═══════════════════════════════════════════════════════════
   Curated Reads · 划词释义 + 点击词数
   ─ 划词：读 data/glossary/<date>.json 静态词表，选词即弹卡片
   ─ 计数：点正文任意词，右侧栏显示「从开头到这里共 N 词」
   ─ 兜底：词表没有的词，尝试 /api/glossary（需服务端代理，密钥不进前端）；
           未部署代理时显示「词表未收录」，不泄露密钥、不假装查到。
   ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var esc = window.CR && CR.esc ? CR.esc : function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  var dict = Object.create(null);   // 词 -> 中文释义
  var currentDate = '';
  var box = null;
  var card = null;
  var hideTimer = null;

  function loadDict(date) {
    dict = Object.create(null);
    currentDate = date;
    return fetch('data/glossary/' + encodeURIComponent(date) + '.json?t=' + Date.now(), { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (j && j.words && typeof j.words === 'object') {
          Object.keys(j.words).forEach(function (k) { dict[k.toLowerCase()] = String(j.words[k]); });
        }
        return j;
      })
      .catch(function () { return null; });
  }

  function norm(word) {
    return String(word || '').toLowerCase().replace(/^[’'\-]+|[’'\-]+$/g, '').trim();
  }

  function lookup(word) {
    var w = norm(word);
    if (!w) return null;
    if (dict[w]) return dict[w];
    // 简单词形还原：复数、过去式、进行时（只做高频规则，避免乱猜）
    var variants = [];
    if (/ies$/.test(w)) variants.push(w.slice(0, -3) + 'y');
    if (/s$/.test(w) && !/ss$/.test(w)) variants.push(w.slice(0, -1));
    if (/ing$/.test(w)) { variants.push(w.slice(0, -3)); variants.push(w.slice(0, -3) + 'e'); }
    if (/ed$/.test(w)) { variants.push(w.slice(0, -2)); variants.push(w.slice(0, -1)); }
    for (var i = 0; i < variants.length; i++) if (dict[variants[i]]) return dict[variants[i]];
    return null;
  }

  // 服务端代理兜底：站点未部署 /api/glossary 时静默降级，不暴露任何密钥
  function remoteLookup(word) {
    return fetch('/api/glossary?w=' + encodeURIComponent(word) + '&d=' + encodeURIComponent(currentDate), {
      headers: { 'Accept': 'application/json' }, signal: AbortSignal.timeout(8000)
    }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return j && (j.meaning || j.zh) ? String(j.meaning || j.zh) : null; })
      .catch(function () { return null; });
  }

  function ensureCard() {
    if (card) return card;
    card = document.createElement('div');
    card.className = 'gloss-card';
    card.setAttribute('role', 'dialog');
    card.style.cssText = 'position:fixed;z-index:9999;display:none;max-width:300px;padding:12px 14px;' +
      'background:var(--card,#fff);color:var(--body,#1a1a1a);border:1px solid var(--line,#ddd);' +
      'border-radius:10px;box-shadow:0 8px 28px rgba(0,0,0,.18);font-size:14px;line-height:1.6;pointer-events:none';
    document.body.appendChild(card);
    return card;
  }

  function showCard(word, meaning, x, y) {
    var c = ensureCard();
    c.innerHTML = '<div style="font-weight:600;margin-bottom:4px">' + esc(norm(word)) + '</div>' +
      '<div>' + esc(meaning) + '</div>';
    c.style.display = 'block';
    var pad = 12, w = c.offsetWidth, h = c.offsetHeight;
    var left = Math.min(Math.max(pad, x + 10), window.innerWidth - w - pad);
    var top = y - h - 10;
    if (top < pad) top = Math.min(y + 24, window.innerHeight - h - pad);
    c.style.left = left + 'px';
    c.style.top = top + 'px';
    clearTimeout(hideTimer);
  }

  function closeCard() {
    if (!card) return;
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function () { if (card) card.style.display = 'none'; }, 2200);
  }

  function updateCount(span) {
    var n = Number(span && span.dataset ? span.dataset.i : 0) || 0;
    var total = Number(box && box.dataset ? box.dataset.totalWords : 0) || 0;
    var num = document.getElementById('wcNum');
    var hint = document.getElementById('wcHint');
    if (!num || !hint) return;
    num.textContent = n ? String(n) : '—';
    hint.textContent = n
      ? '《' + (span.textContent || '') + '》是从开头第 ' + n + ' 个词｜全篇约 ' + total + ' 词（' + Math.round(n / total * 100) + '%）'
      : '点正文里任意一个单词，看从开头到这里共读了多少词';
    $$highlight(span);
  }

  function $$highlight(span) {
    var all = box ? box.querySelectorAll('.w.on') : [];
    for (var i = 0; i < all.length; i++) all[i].classList.remove('on');
    if (span) span.classList.add('on');
  }

  function bind(boxEl, date) {
    box = boxEl;
    if (!box) return;
    loadDict(date);

    // 点击单词 → 计数 + 直接查义弹卡
    // 2026-12-07 修：原来点击只做计数，翻译只有「划词松手」才触发，
    // 用户点一下单词当然没反应。现在单击单词就查义；划词仍走下面的 mouseup。
    box.addEventListener('click', function (e) {
      var span = e.target.closest ? e.target.closest('.w') : null;
      if (!span) return;
      updateCount(span);
      // 若有选区（划词），交给 mouseup 处理，避免重复弹卡/打断选区
      var sel = window.getSelection();
      if (sel && !sel.isCollapsed) return;
      var word = (span.dataset && span.dataset.w) || (span.textContent || '');
      if (!/^[A-Za-z]/.test(word)) return;
      var rect = span.getBoundingClientRect();
      var meaning = lookup(word);
      if (meaning) {
        showCard(word, meaning, rect.left, rect.top);
      } else {
        showCard(word, '词表未收录，查询中…', rect.left, rect.top);
        remoteLookup(word).then(function (m) {
          showCard(word, m || '该词未被本期词表覆盖', rect.left, rect.top);
        });
      }
    });

    // 划词 → 释义卡片
    box.addEventListener('mouseup', function (e) {
      var sel = window.getSelection();
      if (!sel || sel.isCollapsed) return;
      var raw = String(sel.toString() || '').trim();
      if (!raw || raw.length > 60) return;
      // 只处理选区基本落在词上的情况
      var word = raw.split(/\s+/)[0];
      if (!/^[A-Za-z]/.test(word)) return;
      var meaning = lookup(word);
      var rect = sel.getRangeAt(0).getBoundingClientRect();
      if (meaning) {
        showCard(word, meaning, rect.left, rect.top);
      } else {
        showCard(word, '词表未收录，查询中…', rect.left, rect.top);
        remoteLookup(word).then(function (m) {
          showCard(word, m || '词表未收录（该词未被本次词表覆盖；如需即时查义请部署 /api/glossary 代理）', rect.left, rect.top);
        });
      }
    });

    document.addEventListener('click', function (e) {
      if (card && e.target !== card && box && !box.contains(e.target)) closeCard();
    });
  }

  window.CRGloss = { bind: bind, lookup: lookup, loadDict: loadDict };
})();
