// 古文文法テスト（ホーム画面アプリ版）
// iOS版 KobunQuiz・Streamlit 版と同じ出題規則をブラウザだけで動かす。サーバに個人データは送らない。
// 間違えた問題の記録だけを、その端末のブラウザ（localStorage）に残す。
'use strict';

const DATA_URL = 'questions.json';
const HONORIFIC_TYPES = ['尊敬語', '謙譲語', '丁寧語'];
const MAJOR_ORDER = ['助動詞', '助詞', '敬語', '文学史', '漢文'];
const DIFFICULTIES = ['基礎', '標準', '発展'];
const NUMS = '①②③④';
const WEAK_KEY = 'kobun-quiz.weak.v1';
const PREF_KEY = 'kobun-quiz.prefs.v1';
const WORK_ALIASES = {
  '古今集': '古今和歌集', '新古今集': '新古今和歌集', '拾遺集': '拾遺和歌集',
  '後撰集': '後撰和歌集', '後拾遺集': '後拾遺和歌集',
  '百人一首25番': '小倉百人一首', '百人一首84番': '小倉百人一首',
};

// ------------------------------------------------------------ 端末への保存（失敗しても動く）
function load(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 保存できない環境では記録しない */ }
}

// ------------------------------------------------------------ 問題データの整形（streamlit_app.py と同じ）
function workOf(q) {
  let name = q.source || '';
  for (const sep of ['・', '（', '／', ' ', '　']) if (name.includes(sep)) name = name.split(sep)[0];
  name = name.trim();
  return WORK_ALIASES[name] || name;
}
function displayTarget(q) {
  const t = q.target || '';
  return t.includes('（') ? t.split('（')[0] : t;
}
function honorificType(q) {
  return HONORIFIC_TYPES.find(h => (q.grammar || '').startsWith(h)) || null;
}
function styleOf(q) {
  if (q.historyPrompt && q.historyAnswer) return 'literaryHistory';
  if (q.meaning) return 'meaning';
  if (q.majorCategory === '敬語' && honorificType(q)) return 'honorificType';
  return 'identification';
}
function answerOf(q, s) {
  if (s === 'identification') return q.grammar;
  if (s === 'honorificType') return honorificType(q) || q.grammar;
  if (s === 'meaning') return q.meaning || q.grammar;
  return q.historyAnswer || q.grammar;
}
function promptOf(q, s) {
  if (q.promptText) return q.promptText;  // 設問文を問題ごとに持つ問題（iOS版と同じ）
  const t = displayTarget(q);
  if (s === 'identification') return `朱色の「${t}」の文法的説明として正しいものを選べ。`;
  if (s === 'honorificType') return `朱色の「${t}」は敬語のどれにあたるか。`;
  if (s === 'meaning') return `朱色の「${t}」の意味・用法として正しいものを選べ。`;
  return q.historyPrompt || '';
}

let QUESTIONS = [], BY_ID = new Map(), ANSWER_POOLS = new Map(), MEANING_POOLS = new Map(), QUIZZABLE = new Set();

function buildBank(questions) {
  for (const q of questions) {
    q._style = styleOf(q);
    q._answer = answerOf(q, q._style);
    q._prompt = promptOf(q, q._style);
    q._work = workOf(q);
    q._target = displayTarget(q);
  }
  // 選択肢プール：同じ小分類・同じ見た目の語が取りうる解答だけ
  for (const q of questions) {
    if (q._style === 'identification') {
      const k = q.subCategory + '\u0000' + q._target;
      if (!ANSWER_POOLS.has(k)) ANSWER_POOLS.set(k, new Set());
      ANSWER_POOLS.get(k).add(q._answer);
    } else if (q._style === 'meaning' && !q.promptText) {
      // 設問文つきの問題（書き下し文を選ぶ問題など）の正解は、ほかの問題の誤答に回さない（iOS版と同じ）
      if (!MEANING_POOLS.has(q.subCategory)) MEANING_POOLS.set(q.subCategory, new Set());
      MEANING_POOLS.get(q.subCategory).add(q.meaning);
    }
  }
  for (const q of questions) {
    const req = q.requiredDistractors || [];
    let ok;
    if (q._style === 'honorificType') ok = true;
    else if (q._style === 'literaryHistory') ok = req.length >= 3;
    else if (q._style === 'meaning') ok = (MEANING_POOLS.get(q.subCategory) || new Set()).size >= 2 || req.length > 0;
    else ok = (ANSWER_POOLS.get(q.subCategory + '\u0000' + q._target) || new Set()).size >= 2 || req.length > 0;
    if (ok) QUIZZABLE.add(q.id);
  }
  QUESTIONS = questions;
  BY_ID = new Map(questions.map(q => [q.id, q]));
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 正解 → 確定誤答 → プールから補充、の順に選択肢を組む（iOS版・Streamlit版と同じ手順）
function makeChoices(q, count = 4) {
  let pool = [];
  if (q._style === 'honorificType') pool = HONORIFIC_TYPES.slice();
  else if (q._style === 'meaning') pool = [...(MEANING_POOLS.get(q.subCategory) || [])];
  else if (q._style === 'identification') pool = [...(ANSWER_POOLS.get(q.subCategory + '\u0000' + q._target) || [])];
  const chosen = [q._answer];
  for (const d of q.requiredDistractors || []) {
    if (d !== q._answer && !chosen.includes(d) && chosen.length < count) chosen.push(d);
  }
  for (const d of shuffle(pool.filter(p => !chosen.includes(p)))) {
    if (chosen.length >= count) break;
    chosen.push(d);
  }
  return shuffle(chosen);
}

// ------------------------------------------------------------ 表示の部品
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// 漢文の返り点（Unicode の漢文記号）は、漢字と同じ大きさだと「一」「二」が漢数字に見えるので、小さく下げて描く（DESIGN.md 4章）
function kaeri(html) {
  return html.replace(/[\u3191-\u319F]+/g, m => `<span class="kaeri">${m}</span>`);
}
// 対象語は targetStart／targetLength の実位置で朱色にする（同じ語が2回出る本文があるため。DESIGN.md 4章）
function highlighted(q) {
  const text = q.text || '';
  const chars = Array.from(text);  // JSON の位置は文字単位（Swift・Python と同じ数え方）
  const s = q.targetStart, n = q.targetLength;
  if (s == null || n == null || s < 0 || n <= 0 || s + n > chars.length) return kaeri(esc(text));
  return kaeri(esc(chars.slice(0, s).join(''))) + '<span class="target">' + kaeri(esc(chars.slice(s, s + n).join(''))) + '</span>' + kaeri(esc(chars.slice(s + n).join('')));
}
function textCard(q, small) {
  if (!q.text) return '';
  return `<div class="text-card${small ? ' small' : ''}">${highlighted(q)}` +
    (q.source && !small ? `<div class="source">（${esc(q.source)}）</div>` : '') + '</div>';
}

const app = document.getElementById('app');
const state = { stage: 'select', queue: [], idx: 0, choices: [], selected: null, results: [], title: '' };
const prefs = Object.assign({ mode: 'major', major: '助動詞', sub: '', work: '', levels: DIFFICULTIES.slice(), count: 10 }, load(PREF_KEY, {}));

function weakIds() { return load(WEAK_KEY, []).filter(id => QUIZZABLE.has(id)); }
function recordWeak(id, correct) {
  const set = new Set(load(WEAK_KEY, []));
  if (correct) set.delete(id); else set.add(id);
  save(WEAK_KEY, [...set]);
}

// ------------------------------------------------------------ 出題設定
function renderSelect() {
  const pool = QUESTIONS.filter(q => QUIZZABLE.has(q.id));
  const weak = weakIds();
  const modes = [['major', '分野・小分類から'], ['work', '作品から'], ['all', '全分野ランダム']];
  if (weak.length) modes.push(['weak', `苦手な問題（${weak.length}問）`]);
  if (!modes.some(m => m[0] === prefs.mode)) prefs.mode = 'major';

  let html = '<fieldset><legend>出題範囲</legend><div class="seg">' +
    modes.map(([v, l]) => `<label><input type="radio" name="mode" value="${v}"${prefs.mode === v ? ' checked' : ''}><span>${l}</span></label>`).join('') +
    '</div></fieldset>';

  let target = [], title = '';
  if (prefs.mode === 'major') {
    const majors = MAJOR_ORDER.filter(m => pool.some(q => q.majorCategory === m));
    if (!majors.includes(prefs.major)) prefs.major = majors[0];
    const subs = [...new Set(pool.filter(q => q.majorCategory === prefs.major).map(q => q.subCategory))].sort();
    if (prefs.sub && !subs.includes(prefs.sub)) prefs.sub = '';
    html += `<label class="label" for="major">分野</label><select id="major">${majors.map(m => `<option${m === prefs.major ? ' selected' : ''}>${esc(m)}</option>`).join('')}</select>`;
    html += `<label class="label" for="sub">小分類</label><select id="sub"><option value="">（この分野すべて）</option>${subs.map(s => `<option${s === prefs.sub ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select>`;
    target = pool.filter(q => prefs.sub ? q.subCategory === prefs.sub : q.majorCategory === prefs.major);
    title = prefs.sub || `${prefs.major}（全体）`;
  } else if (prefs.mode === 'work') {
    const counts = {};
    for (const q of pool) counts[q._work] = (counts[q._work] || 0) + 1;
    const works = Object.keys(counts).filter(w => w && counts[w] >= 3).sort((a, b) => counts[b] - counts[a]);
    if (!works.includes(prefs.work)) prefs.work = works[0];
    html += `<label class="label" for="work">作品</label><select id="work">${works.map(w => `<option value="${esc(w)}"${w === prefs.work ? ' selected' : ''}>${esc(w)}（${counts[w]}問）</option>`).join('')}</select>`;
    target = pool.filter(q => q._work === prefs.work);
    title = prefs.work;
  } else if (prefs.mode === 'weak') {
    const ids = new Set(weak);
    target = pool.filter(q => ids.has(q.id));
    title = '苦手な問題';
  } else {
    target = pool;
    title = '全分野ランダム';
  }

  html += '<fieldset><legend>難易度</legend><div class="chk">' +
    DIFFICULTIES.map(d => `<label><input type="checkbox" name="lv" value="${d}"${prefs.levels.includes(d) ? ' checked' : ''}><span>${d}</span></label>`).join('') +
    '</div></fieldset>';
  target = target.filter(q => prefs.levels.includes(q.difficulty));

  if (!target.length) {
    html += '<p class="note">条件に合う問題がありません。難易度の選択を広げてください。</p>';
  } else {
    const max = Math.min(30, target.length), min = Math.min(5, max);
    const n = Math.max(min, Math.min(prefs.count, max));
    html += `<label class="label" for="count">出題数</label>
      <input type="range" id="count" min="${min}" max="${max}" value="${n}">
      <div class="count-row"><span id="count-val">${n} 問</span><span>この条件で出題できるのは ${target.length} 問</span></div>
      <button class="btn primary" id="start">開始する</button>`;
  }
  html += installHint();
  app.innerHTML = html;

  app.querySelectorAll('input[name=mode]').forEach(el => el.onchange = () => { prefs.mode = el.value; savePrefs(); renderSelect(); });
  const bind = (id, key, reset) => { const el = document.getElementById(id); if (el) el.onchange = () => { prefs[key] = el.value; if (reset) prefs[reset] = ''; savePrefs(); renderSelect(); }; };
  bind('major', 'major', 'sub'); bind('sub', 'sub'); bind('work', 'work');
  app.querySelectorAll('input[name=lv]').forEach(el => el.onchange = () => {
    prefs.levels = [...app.querySelectorAll('input[name=lv]:checked')].map(x => x.value); savePrefs(); renderSelect();
  });
  const range = document.getElementById('count');
  if (range) range.oninput = () => { prefs.count = +range.value; document.getElementById('count-val').textContent = `${range.value} 問`; savePrefs(); };
  const start = document.getElementById('start');
  if (start) start.onclick = () => startQuiz(target.map(q => q.id), title, +range.value);
}
function savePrefs() { save(PREF_KEY, prefs); }

function installHint() {
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone) return '';
  return '<p class="install-hint">ホーム画面に置くと、アプリのように開けます。iPhone は Safari の共有ボタン →「ホーム画面に追加」、Android は Chrome のメニュー →「ホーム画面に追加」。</p>';
}

// ------------------------------------------------------------ 出題中
function startQuiz(ids, title, limit) {
  ids = shuffle(ids.slice());
  if (limit) ids = ids.slice(0, limit);
  Object.assign(state, { stage: 'quiz', queue: ids, idx: 0, results: [], selected: null, title });
  state.choices = makeChoices(BY_ID.get(ids[0]));
  render();
  window.scrollTo(0, 0);
}

function renderQuiz() {
  const q = BY_ID.get(state.queue[state.idx]);
  const total = state.queue.length;
  let html = `<div class="progress-text">${esc(state.title)}　${state.idx + 1} / ${total} 問</div>
    <div class="progress"><div style="width:${(state.idx / total) * 100}%"></div></div>`;
  html += textCard(q);
  html += `<p class="prompt">${kaeri(esc(q._prompt))}</p>`;

  const answered = state.selected !== null;
  html += state.choices.map((c, i) => {
    let cls = 'choice', mark = '';
    if (answered) {
      if (c === q._answer) { cls += ' correct'; mark = '　✓ 正解'; }
      else { cls += ' wrong'; if (c === state.selected) mark = '　← あなたの解答'; }
    }
    return `<button class="${cls}" data-i="${i}"${answered ? ' disabled' : ''}>${NUMS[i]} ${esc(c)}${mark}</button>`;
  }).join('');

  if (answered) {
    const ok = state.selected === q._answer;
    html += `<div class="verdict ${ok ? 'ok' : 'ng'}">${ok ? '正解' : '不正解'}</div>`;
    html += `<div class="explanation">${esc(q.explanation)}</div>`;
    if (q.supplement) html += `<details><summary>補足</summary><div>${esc(q.supplement)}</div></details>`;
    html += `<button class="btn primary" id="next">${state.idx + 1 >= total ? '結果を見る' : '次の問題へ'}</button>`;
  }
  html += '<button class="btn quiet" id="quit">中断してもどる</button>';
  app.innerHTML = html;

  app.querySelectorAll('.choice:not([disabled])').forEach(b => b.onclick = () => {
    const c = state.choices[+b.dataset.i];
    state.selected = c;
    const ok = c === q._answer;
    state.results.push([q.id, ok, c]);
    recordWeak(q.id, ok);
    renderQuiz();
  });
  const next = document.getElementById('next');
  if (next) {
    next.onclick = () => {
      state.idx += 1; state.selected = null;
      if (state.idx >= total) state.stage = 'result';
      else state.choices = makeChoices(BY_ID.get(state.queue[state.idx]));
      render();
      window.scrollTo(0, 0);
    };
    next.focus({ preventScroll: true });
  }
  document.getElementById('quit').onclick = () => { state.stage = 'select'; render(); };
}

// ------------------------------------------------------------ 結果
function renderResult() {
  const n = state.results.length, ok = state.results.filter(r => r[1]).length;
  const wrong = state.results.filter(r => !r[1]);
  let html = `<h2>${esc(state.title)}　の結果</h2>
    <div class="score"><div><b>${ok} / ${n}</b><span>正答数</span></div>
    <div><b>${n ? Math.round(ok / n * 100) : 0} %</b><span>正答率</span></div>
    <div><b>${n - ok} 問</b><span>誤答</span></div></div>`;
  if (wrong.length) {
    html += '<h3>間違えた問題</h3>';
    for (const [id, , sel] of wrong) {
      const q = BY_ID.get(id);
      html += `<details class="wrong-item"><summary>「${esc(q._target || q.historyPrompt)}」（${esc(q.subCategory)}）</summary><div>
        ${textCard(q, true)}
        <ul><li>あなたの解答：<b>${esc(sel)}</b></li><li>正解：<b>${esc(q._answer)}</b></li></ul>
        <div class="explanation">${esc(q.explanation)}</div></div></details>`;
    }
    html += '<button class="btn primary" id="retry">間違えた問題だけ解き直す</button>';
  } else {
    html += '<p class="verdict ok">全問正解です。</p>';
  }
  html += '<button class="btn" id="back">出題設定にもどる</button>';
  app.innerHTML = html;
  const retry = document.getElementById('retry');
  if (retry) retry.onclick = () => startQuiz(wrong.map(r => r[0]), '間違えた問題の解き直し');
  document.getElementById('back').onclick = () => { state.stage = 'select'; render(); window.scrollTo(0, 0); };
}

function render() {
  if (state.stage === 'quiz') renderQuiz();
  else if (state.stage === 'result') renderResult();
  else renderSelect();
}

// ------------------------------------------------------------ 起動
async function main() {
  try {
    const res = await fetch(DATA_URL, { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.status);
    buildBank(await res.json());
    document.getElementById('subtitle').textContent = `助動詞・助詞・敬語の識別／文学史／漢文句法（全 ${QUIZZABLE.size} 問）`;
    render();
  } catch (e) {
    app.innerHTML = '<p class="note">問題を読み込めませんでした。通信のできる場所で、もう一度開いてください。</p>';
  }
}
main();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
