'use strict';

const icons = {
  headphones:'<path d="M3 14v-3a9 9 0 0 1 18 0v3M3 14a2 2 0 0 1 2-2h2v8H5a2 2 0 0 1-2-2zm18 0a2 2 0 0 0-2-2h-2v8h2a2 2 0 0 0 2-2z"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  'hard-drive':'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 13h18m-5 3h2"/>',
  keyboard:'<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M6 9h.1m4 0h.1m4 0h.1m4 0h.1M6 13h.1m4 0h.1m4 0h.1m4 0h.1M8 16h8"/>',
  audio:'<path d="M3 10v4m4-7v10m5-14v18m5-14v10m4-7v4"/>',
  repeat:'<path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15m-14 16-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3"/>',
  previous:'<path d="M5 5v14m14-14L8 12l11 7z"/>',
  next:'<path d="M19 5v14M5 5l11 7-11 7z"/>',
  play:'<path fill="currentColor" stroke="none" d="m8 4 13 8-13 8z"/>',
  pause:'<path d="M9 5v14m6-14v14" stroke-width="3"/>',
  list:'<path d="M9 5h12M9 12h12M9 19h12M3 5h1m-1 7h1m-1 7h1"/>',
  pen:'<path d="m14 6 4 4m-13 5-1 5 5-1L20 8a2.8 2.8 0 0 0-4-4z"/>',
  book:'<path d="M12 5C9 3 5 3 2 4v15c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1zm0 0v15"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  dialogue:'<path d="M20 11c0 4-3.6 7-8 7H9l-5 3v-5a6 6 0 0 1-2-5c0-4 4-7 9-7s9 3 9 7zM7 11h.1m4 0h.1m4 0h.1"/>',
  mic:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v4m-3 0h6"/>',
};
const types = ['长对话', '短文', '讲座'];
const typeIcon = {'长对话':'dialogue', '短文':'book', '讲座':'mic'};
const $ = id => document.getElementById(id);
const pad = number => String(number).padStart(2, '0');
function clock(seconds) {
  const whole = Math.max(0, Math.floor(seconds || 0));
  return pad(Math.floor(whole / 60)) + ':' + pad(whole % 60);
}
function icon(name) {
  return '<svg viewBox="0 0 24 24" aria-hidden="true">' + icons[name] + '</svg>';
}
function labelIcon(element, name) {
  element.innerHTML = icon(name);
}
document.querySelectorAll('[data-icon]').forEach(element => labelIcon(element, element.dataset.icon));
const audio = $('audio');
const timingAudio = $('timing-audio');
const storageKey = 'listen-closely-v1';
let preferences = {};
try { preferences = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch {}

let library = [...CET6_PRACTICE, ...EXAMPLES];
let current = library[0];
let filter = '全部';
let active = 0;
let mode = 'write';
let scope = 'track';
let looping = false;
let objectUrl;
let pendingPosition;
let timingIndex = 0;
let waveBars = [];
let comparing = false;
let gapFields = [];
let storageWarning = false;
const progress = preferences.progress || {};
const speed = $('speed');
if ([...speed.options].some(option => option.value === preferences.speed)) speed.value = preferences.speed;

function status(message) {
  $('status').textContent = message;
}
function saveProgress() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ track: current.id, speed: speed.value, progress }));
  } catch {
    if (!storageWarning) status('浏览器无法保存练习记录。本次仍可继续练习。');
    storageWarning = true;
  }
}
function trackProgress() {
  return progress[current.id] ??= { active: 0, lines: {} };
}
function lineProgress() {
  return trackProgress().lines[active] ??= {};
}
function clipStart() { return current.clipStart ?? 0; }
function clipEnd() { return current.clipEnd ?? current.duration; }
function activeCue() { return current.cues[active]; }
function isTimed(cue) { return cue && Number.isFinite(cue.start) && Number.isFinite(cue.end); }

function openLibrary() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('listen-closely-library', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('tracks', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function libraryOperation(mode, operation) {
  const database = await openLibrary();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction('tracks', mode);
      const request = operation(transaction.objectStore('tracks'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally { database.close(); }
}
const storeTrack = track => libraryOperation('readwrite', store => store.put(track));

function drawLibrary() {
  const filters = ['全部', ...types];
  $('count').textContent = library.length + ' 段';
  const buttons = filters.map(type => {
    const button = document.createElement('button');
    button.textContent = type;
    button.setAttribute('aria-pressed', String(filter === type));
    button.onclick = () => { filter = type; drawLibrary(); };
    return button;
  });
  $('filters').replaceChildren(...buttons);
  const nav = $('library');
  const groups = new Map();
  for (const track of library.filter(track => filter === '全部' || filter === track.type)) {
    const name = track.series || (track.file ? '已导入' : '入门示例');
    if (!groups.has(name)) {
      const group = document.createElement('section');
      group.className = 'library-group';
      const title = document.createElement('h2');
      title.textContent = name;
      group.append(title);
      groups.set(name, group);
    }
    const button = document.createElement('button');
    button.className = 'library-item';
    button.setAttribute('aria-current', String(track.id === current.id));
    button.innerHTML = '<span class="item-icon" data-icon="item">' + icon(typeIcon[track.type]) +
      '</span><span><strong class="item-name"></strong><small class="item-meta"></small></span>';
    button.querySelector('strong').textContent = track.title;
    button.querySelector('small').textContent = track.slot || track.type + ' · ' + track.source;
    button.onclick = () => selectTrack(track);
    groups.get(name).append(button);
  }
  if (groups.size === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty-library';
    empty.textContent = '这个题型还没有语料。';
    nav.replaceChildren(empty);
    return;
  }
  const scrollTop = nav.scrollTop;
  const scrollLeft = nav.scrollLeft;
  nav.replaceChildren(...groups.values());
  nav.scrollTop = scrollTop;
  nav.scrollLeft = scrollLeft;
}

function selectTrack(track) {
  status('');
  audio.pause();
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = track.file ? URL.createObjectURL(track.file) : undefined;
  current = track;
  active = Math.min(Math.max(0, trackProgress().active || 0), track.cues.length - 1);
  mode = 'write';
  scope = 'track';
  looping = false;
  comparing = false;
  pendingPosition = isTimed(activeCue()) ? activeCue().start : clipStart();
  audio.src = objectUrl || track.url;
  audio.playbackRate = Number(speed.value);
  $('title').textContent = track.title;
  $('subtitle').textContent = track.zh || track.file?.name || '';
  $('meta').innerHTML = '<span class="type-pill"></span><span></span>';
  $('meta').firstChild.textContent = track.slot || track.type;
  $('meta').lastChild.textContent = track.source;
  $('open-quiz').hidden = !track.questions?.length;
  if (track.questions?.length) {
    const first = track.questions[0].number;
    const last = track.questions.at(-1).number;
    $('quiz-label').textContent = '配套选择题 ' + first + '–' + last;
  }
  const levels = track.wave || Array(120).fill(.17);
  waveBars = levels.map(level => {
    const bar = document.createElement('i');
    bar.style.setProperty('--height', (4 + level * 49) + 'px');
    return bar;
  });
  $('wave').replaceChildren(...waveBars);
  drawLibrary();
  drawSentenceList();
  drawExercise();
  drawTransport();
  drawTime(pendingPosition);
  saveProgress();
}

function drawSentenceList() {
  const list = $('sentences');
  const scroll = list.scrollTop;
  const heading = $('sentence-count');
  heading.replaceChildren();
  if (current.file) {
    const edit = document.createElement('button');
    edit.className = 'plain';
    edit.textContent = '标记时间';
    edit.onclick = showTiming;
    heading.append(edit);
  } else {
    heading.textContent = current.cues.length + ' 句';
  }
  list.replaceChildren(...current.cues.map((cue, index) => {
    const row = $('sentence-template').content.firstElementChild.cloneNode(true);
    const mastered = Boolean(trackProgress().lines[index]?.mastered);
    row.setAttribute('aria-current', String(index === active));
    row.querySelector('.sentence-index').textContent = pad(index + 1);
    row.querySelector('strong').textContent = mode === 'read' ? (cue.text || '无原文') : '第 ' + (index + 1) + ' 句';
    row.querySelector('small').textContent = cue.speaker ? '说话人 ' + cue.speaker : current.type;
    const end = row.querySelector('.sentence-end');
    if (mastered) end.insertAdjacentHTML('afterbegin', icon('check'));
    end.append(isTimed(cue) ? clock(cue.start - clipStart()) : '未标记');
    row.onclick = () => chooseLine(index, { play: true });
    return row;
  }));
  list.scrollTop = scroll;
  keepLineVisible();
}
function keepLineVisible() {
  const list = $('sentences');
  const row = list.children[active];
  if (!row) return;
  const viewport = list.getBoundingClientRect();
  const bounds = row.getBoundingClientRect();
  if (bounds.top < viewport.top) list.scrollTop -= viewport.top - bounds.top;
  if (bounds.bottom > viewport.bottom) list.scrollTop += bounds.bottom - viewport.bottom;
}
function updateSelectedRow() {
  const rows = $('sentences').children;
  for (const [index, row] of Array.from(rows).entries()) row.setAttribute('aria-current', String(index === active));
  keepLineVisible();
}
function drawExercise() {
  document.querySelectorAll('#tabs button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
  for (const name of ['listen', 'write', 'read']) $(name + '-pane').hidden = name !== mode;
  $('position').textContent = '第 ' + (active + 1) + ' / ' + current.cues.length + ' 句';
  const cue = activeCue();
  if (mode === 'write') drawGaps(cue, lineProgress());
  $('original').textContent = cue.text || '这段语料还没有原文。';
  $('translation').textContent = cue.translation || '';
  $('translation').hidden = true;
  $('toggle-translation').hidden = !cue.translation;
  $('toggle-translation').textContent = '显示译文';
  $('toggle-translation').setAttribute('aria-expanded', 'false');
  $('next-practice').disabled = active === current.cues.length - 1;
  $('play-line').disabled = $('write-play').disabled = $('shadow').disabled = !isTimed(cue);
  const listenMessage = document.querySelector('.listen-pane p');
  listenMessage.textContent = isTimed(cue) ? '播放当前句，尝试复述听到的内容。' : '可先播放整段，或在句子列表中标记时间。';
  drawMastery();
}
function drawMastery() {
  const entry = lineProgress();
  const mastered = current.cues.filter((_, index) => trackProgress().lines[index]?.mastered).length;
  $('master').setAttribute('aria-pressed', String(Boolean(entry.mastered)));
  $('master-text').textContent = entry.mastered ? '已掌握' : '标为已掌握';
  $('progress').textContent = mastered + '/' + current.cues.length;
  $('progress-bar').max = current.cues.length;
  $('progress-bar').value = mastered;
}
function chooseLine(index, options = {}) {
  if (index < 0 || index >= current.cues.length) return;
  if (index !== active) {
    active = index;
    comparing = false;
    trackProgress().active = active;
    updateSelectedRow();
    drawExercise();
    saveProgress();
  }
  if (options.play) playLine();
  if (options.seek) {
    audio.pause();
    scope = 'track';
    looping = false;
    if (isTimed(activeCue())) seekTo(activeCue().start);
    drawTransport();
  }
}

function seekTo(time) {
  if (audio.readyState === 0) pendingPosition = time;
  else audio.currentTime = time;
  drawTime(time);
}
function drawTime(position = audio.currentTime) {
  const duration = clipEnd() - clipStart();
  const elapsed = Math.min(duration, Math.max(0, position - clipStart()));
  $('duration').textContent = clock(duration);
  $('elapsed').textContent = clock(elapsed);
  const seek = $('seek');
  seek.max = duration || 1;
  seek.value = elapsed;
  seek.setAttribute('aria-valuetext', clock(elapsed) + ' / ' + clock(duration));
  const played = elapsed / (duration || 1);
  waveBars.forEach((bar, index) => bar.classList.toggle('played', (index + .5) / waveBars.length <= played));
}
function drawTransport() {
  $('repeat').disabled = !isTimed(activeCue());
  $('repeat').setAttribute('aria-pressed', String(looping));
  $('mode-label').textContent = (looping ? '单句循环' : scope === 'line' ? '单句播放' : '整段播放') + ' ▾';
  $('mode-label').disabled = scope === 'track' && !isTimed(activeCue());
  $('previous').disabled = active === 0;
  $('next').disabled = active === current.cues.length - 1;
  labelIcon($('play'), audio.paused ? 'play' : 'pause');
  $('play').setAttribute('aria-label', audio.paused ? '播放' : '暂停');
}
function beginPlayback() {
  audio.play().catch(error => {
    if (error.name !== 'AbortError') status('音频无法播放，请检查文件格式或改用 Edge / Chrome。');
  });
}
function playLine() {
  const cue = activeCue();
  if (!isTimed(cue)) {
    audio.pause();
    looping = false;
    scope = 'track';
    drawTransport();
    status('本句还没有时间标记。可先播放整段，或点击「标记时间」。');
    return;
  }
  status('');
  scope = 'line';
  seekTo(cue.start);
  beginPlayback();
  drawTransport();
}
function togglePlayback() {
  if (!audio.paused) { audio.pause(); return; }
  const position = pendingPosition ?? audio.currentTime;
  if (scope === 'line' && isTimed(activeCue())) {
    const cue = activeCue();
    if (position >= cue.end || position < cue.start) seekTo(cue.start);
  } else if (position >= clipEnd() - .01 || position < clipStart()) {
    seekTo(clipStart());
  }
  beginPlayback();
}
function toggleLoop(force = false) {
  if (!isTimed(activeCue())) return;
  looping = force || !looping;
  if (looping) playLine();
  drawTransport();
}
function followAudio(position) {
  const index = current.cues.findIndex(cue => isTimed(cue) && position >= cue.start && position < cue.end);
  if (index !== -1 && index !== active) {
    chooseLine(index);
    drawTransport();
  }
}
function playbackTick() {
  if (audio.paused || audio.seeking) return;
  const end = scope === 'line' && isTimed(activeCue()) ? activeCue().end : clipEnd();
  if (audio.currentTime >= end) {
    if (looping && scope === 'line') seekTo(activeCue().start);
    else {
      audio.pause();
      seekTo(end);
    }
    return;
  }
  if (scope === 'track') followAudio(audio.currentTime);
  drawTime();
}
audio.addEventListener('loadedmetadata', () => {
  if (pendingPosition !== undefined) {
    const target = pendingPosition;
    pendingPosition = undefined;
    seekTo(target);
  }
  audio.playbackRate = Number(speed.value);
});
audio.addEventListener('timeupdate', playbackTick);
audio.addEventListener('play', drawTransport);
audio.addEventListener('pause', drawTransport);
audio.addEventListener('ended', () => {
  if (scope === 'line' && looping && isTimed(activeCue())) playLine();
  else drawTime(clipEnd());
});
setInterval(playbackTick, 32);

function normalize(word) {
  return word.toLowerCase().replace(/[’‘]/gu, "'");
}
const wordPattern = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’‘][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu;
const discoursePhrases = [
  'as a result', 'as a consequence', 'for example', 'for instance', 'in fact', 'in other words',
  'on the other hand', 'on the contrary', 'by contrast', 'in contrast', 'at the same time',
  'in addition', 'at first', 'first of all', 'above all', 'after all', 'so far', 'up to now',
  'even though', 'even if', 'and if', 'as long as', 'as soon as', 'rather than', 'instead of',
  'because of', 'due to', 'thanks to', 'in order to', 'provided that', 'so that',
  'not only', 'but also', 'not yet', 'at least', 'at most', 'no longer', 'no matter',
  'not particularly', 'what exactly', 'how exactly', 'and then', 'every day',
].map(phrase => phrase.split(' '));
const discourseWords = new Set((
  'actually additionally admittedly afterwards almost already alternatively anyway apparently approximately ' +
  'barely basically briefly certainly clearly consequently conversely currently definitely directly early ' +
  'effectively especially eventually exactly finally first frankly frequently generally gradually hardly ' +
  'hence however immediately indeed initially instead just last lately later likewise mainly meanwhile ' +
  'merely moreover mostly nearly nevertheless next normally nonetheless obviously occasionally often ' +
  'only originally otherwise particularly perhaps previously primarily probably quite rarely really ' +
  'recently relatively roughly safely secondly separately shortly simply slightly slowly sometimes ' +
  'soon specifically still suddenly surely technically then thereafter therefore thus together ' +
  'today tomorrow tonight unfortunately usually yet yesterday now again ' +
  'monday tuesday wednesday thursday friday saturday sunday'
).split(' '));
const clauseMarkers = new Set((
  'after although and before because but even if nor once or since so than though till unless until ' +
  'what when whenever where whereas whether which while who whom whose why how as'
).split(' '));
const structureMarkers = new Set((
  'am are at been can could did do does from had has have in is may might must of on ought should ' +
  "that to was were will with within would can't couldn't don't wasn't won't wouldn't"
).split(' '));
function words(text) {
  return text.match(wordPattern) || [];
}
function hintSpans(text, tokens) {
  if (tokens.length < 2) return [];
  const terms = tokens.map(token => normalize(token[0]));
  const candidates = [];
  const fallback = [];
  for (const [start, word] of terms.entries()) {
    if (discourseWords.has(word)) candidates.push({ start, end: start + 1, rank: 3 });
    else if (clauseMarkers.has(word)) candidates.push({ start, end: start + 1, rank: 2 });
    else if (structureMarkers.has(word)) fallback.push({ start, end: start + 1, rank: 1 });
    for (const phrase of discoursePhrases) {
      if (phrase.length > Math.floor(tokens.length / 2) || phrase[0] !== word) continue;
      const matches = phrase.every((part, offset) => {
        if (terms[start + offset] !== part) return false;
        if (!offset) return true;
        const previous = tokens[start + offset - 1];
        const current = tokens[start + offset];
        return /^\s+$/u.test(text.slice(previous.index + previous[0].length, current.index));
      });
      if (matches) candidates.push({ start, end: start + phrase.length, rank: 5 });
    }
  }
  if (!candidates.length) {
    const center = (tokens.length - 1) / 2;
    const closest = fallback.reduce((best, span) =>
      !best || Math.abs(span.start - center) < Math.abs(best.start - center) ? span : best, null);
    return closest ? [closest] : [];
  }
  const limit = Math.min(4, Math.max(1, Math.round(tokens.length / 6)));
  const budget = Math.floor(tokens.length / 2);
  const picked = [];
  let revealed = 0;
  for (let slot = 0; slot < limit; slot++) {
    const target = (slot + .5) * tokens.length / limit - .5;
    const options = candidates.filter(span => span.end - span.start + revealed <= budget &&
      picked.every(hint => span.end < hint.start || hint.end < span.start));
    if (!options.length) break;
    const best = options.reduce((previous, span) => {
      const score = option => option.rank * 6 - Math.abs((option.start + option.end - 1) / 2 - target);
      return score(span) > score(previous) ? span : previous;
    });
    picked.push(best);
    revealed += best.end - best.start;
  }
  return picked;
}
function makeCloze(text) {
  const tokens = [...text.matchAll(wordPattern)];
  const hints = new Map(hintSpans(text, tokens).map(span => [span.start, span.end]));
  const pieces = [];
  let offset = 0;
  let index = 0;
  while (index < tokens.length) {
    const first = tokens[index];
    if (first.index > offset) pieces.push({ type: 'text', value: text.slice(offset, first.index) });
    if (hints.has(index)) {
      index = hints.get(index);
      const last = tokens[index - 1];
      offset = last.index + last[0].length;
      pieces.push({ type: 'hint', value: text.slice(first.index, offset) });
      continue;
    }
    const start = index++;
    while (index < tokens.length && !hints.has(index)) index++;
    const last = tokens[index - 1];
    pieces.push({ type: 'gap', start, end: index, words: tokens.slice(start, index).map(token => token[0]) });
    offset = last.index + last[0].length;
  }
  if (offset < text.length) pieces.push({ type: 'text', value: text.slice(offset) });
  return pieces;
}
function alignment(expected, written) {
  const columns = written.length + 1;
  const costs = Array.from({ length: expected.length + 1 }, () => new Uint16Array(columns));
  for (let row = 0; row <= expected.length; row++) costs[row][0] = row;
  for (let column = 0; column < columns; column++) costs[0][column] = column;
  for (let row = 1; row <= expected.length; row++) {
    for (let column = 1; column < columns; column++) {
      const same = normalize(expected[row - 1]) === normalize(written[column - 1]);
      costs[row][column] = Math.min(costs[row - 1][column] + 1, costs[row][column - 1] + 1,
        costs[row - 1][column - 1] + (same ? 0 : 1));
    }
  }
  const parts = [];
  let row = expected.length;
  let column = written.length;
  let matches = 0;
  while (row || column) {
    if (row && column && normalize(expected[row - 1]) === normalize(written[column - 1])) {
      parts.push(['span', expected[--row]]);
      column--;
      matches++;
    } else if (row && column && costs[row][column] === costs[row - 1][column - 1] + 1) {
      parts.push(['ins', expected[--row]], ['del', written[--column]]);
    } else if (row && costs[row][column] === costs[row - 1][column] + 1) {
      parts.push(['ins', expected[--row]]);
    } else {
      parts.push(['del', written[--column]]);
    }
  }
  return { matches, parts: parts.reverse() };
}
function clearGapFeedback() {
  $('comparison').hidden = true;
  for (const { input } of gapFields) {
    delete input.dataset.result;
    input.removeAttribute('aria-invalid');
  }
}
function drawGaps(cue, entry) {
  const pieces = makeCloze(cue.text);
  const sentence = $('gap-sentence');
  gapFields = [];
  sentence.replaceChildren();
  const oldGaps = Object.values(entry.gaps || {}).filter(value => value.trim()).join(' / ');
  const oldDraft = [oldGaps, entry.draft].filter(Boolean).join('\n');
  $('previous-draft').hidden = !oldDraft;
  $('previous-draft').open = false;
  $('previous-draft').querySelector('p').textContent = oldDraft;
  for (const piece of pieces) {
    if (piece.type === 'text') {
      sentence.append(piece.value);
    } else if (piece.type === 'hint') {
      const hint = document.createElement('span');
      hint.className = 'gap-hint';
      hint.textContent = piece.value;
      sentence.append(hint);
    } else {
      const index = gapFields.length;
      const size = piece.words.length;
      const key = piece.start + ':' + piece.end;
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'gap-input';
      input.placeholder = size + ' 词';
      input.setAttribute('aria-label', '第 ' + (index + 1) + ' 空，' + size + ' 个词');
      input.autocomplete = 'off';
      input.autocapitalize = 'off';
      input.spellcheck = false;
      input.maxLength = Math.min(14000, Math.max(60, size * 24));
      input.style.setProperty('--gap-width', Math.min(20, Math.max(4.5, size * 3.1)) + 'ch');
      input.value = entry.locatorGaps?.[key] ?? '';
      input.oninput = () => {
        entry.locatorGaps ??= {};
        entry.locatorGaps[key] = input.value;
        comparing = false;
        clearGapFeedback();
        saveProgress();
      };
      input.onkeydown = event => {
        if (event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        const next = gapFields[index + 1];
        if (next) next.input.focus();
        else checkGaps();
      };
      gapFields.push({ input, expected: piece.words });
      sentence.append(input);
    }
  }
  const hasGaps = gapFields.length > 0;
  sentence.hidden = !hasGaps;
  $('check').disabled = !hasGaps;
  $('gap-instructions').textContent = !hasGaps
    ? '本句缺少可用于填空的原文。你可以播放录音练习盲听。'
    : pieces.some(piece => piece.type === 'hint')
      ? '蓝色词帮你定位。听录音，填出横线上的词。'
      : '本句没有合适的定位词。听录音，填出横线上的词。';
  clearGapFeedback();
  if (comparing && hasGaps) drawComparison();
}
function gapAnswer(expected, written) {
  const correct = expected.length === written.length &&
    expected.every((token, index) => normalize(token) === normalize(written[index]));
  const parts = !correct && expected.length <= 1000 && written.length <= 1000
    ? alignment(expected, written).parts
    : null;
  return { correct, parts };
}
function drawQuiz() {
  const { questions } = current;
  const answers = trackProgress().quiz ??= {};
  $('quiz-heading').textContent = current.slot + ' · 选择题';
  $('quiz-result').hidden = true;
  const fields = questions.map(question => {
    const field = document.createElement('fieldset');
    field.className = 'quiz-question';
    field.lang = 'en';
    const legend = document.createElement('legend');
    legend.textContent = question.number + '. ' + question.prompt;
    field.append(legend);
    for (const [index, choice] of question.choices.entries()) {
      const label = document.createElement('label');
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'question-' + question.number;
      radio.value = index;
      radio.checked = answers[question.number] === index;
      radio.onchange = () => {
        answers[question.number] = index;
        $('quiz-result').hidden = true;
        fields.forEach(group => group.querySelectorAll('[data-result]').forEach(option => {
          delete option.dataset.result;
          option.querySelector('input').removeAttribute('aria-description');
        }));
        saveProgress();
      };
      const text = document.createElement('span');
      text.textContent = String.fromCharCode(65 + index) + '. ' + choice;
      label.append(radio, text);
      field.append(label);
    }
    return field;
  });
  $('quiz-questions').replaceChildren(...fields);
}
function gradeQuiz(event) {
  event.preventDefault();
  const answers = trackProgress().quiz || {};
  let correct = 0;
  let unanswered = 0;
  const solutions = [];
  for (const [index, question] of current.questions.entries()) {
    const answer = answers[question.number];
    if (answer === question.answer) correct++;
    if (answer === undefined) unanswered++;
    solutions.push(question.number + ' ' + String.fromCharCode(65 + question.answer));
    const field = $('quiz-questions').children[index];
    [...field.querySelectorAll('label')].forEach((label, choice) => {
      const radio = label.querySelector('input');
      if (choice === question.answer) {
        label.dataset.result = 'correct';
        radio.setAttribute('aria-description', '正确答案');
      } else if (choice === answer) {
        label.dataset.result = 'incorrect';
        radio.setAttribute('aria-description', '选错');
      }
    });
  }
  const result = $('quiz-result');
  result.textContent = '答对 ' + correct + ' / ' + current.questions.length + ' 题' +
    (unanswered ? '，未答 ' + unanswered + ' 题' : '') + '。答案 ' + solutions.join('、') + '。';
  result.hidden = false;
}
function checkGaps() {
  if (!gapFields.length) return;
  comparing = true;
  drawComparison();
}
function drawComparison() {
  const feedback = [];
  let correctCount = 0;
  for (const [index, { input, expected }] of gapFields.entries()) {
    const written = words(input.value);
    const { correct, parts } = gapAnswer(expected, written);
    input.dataset.result = correct ? 'correct' : 'incorrect';
    input.setAttribute('aria-invalid', String(!correct));
    if (correct) { correctCount++; continue; }
    const row = document.createElement('p');
    const label = document.createElement('span');
    label.className = 'gap-feedback-label';
    label.textContent = '第 ' + (index + 1) + ' 空';
    row.append(label, '  ');
    if (!written.length || !parts) {
      const answer = document.createElement('ins');
      answer.lang = 'en';
      answer.textContent = expected.join(' ');
      row.append(answer);
    } else {
      for (const [tag, value] of parts) {
        const word = document.createElement(tag);
        word.lang = 'en';
        word.textContent = value;
        row.append(word, ' ');
      }
    }
    feedback.push(row);
  }
  const heading = document.createElement('strong');
  heading.textContent = '填对 ' + correctCount + ' / ' + gapFields.length + ' 空';
  const box = $('comparison');
  box.hidden = false;
  box.replaceChildren(heading, ...feedback);
}

function timestamp(text) {
  const parts = text.replace(',', '.').split(':').map(Number);
  return parts.reduce((seconds, value) => seconds * 60 + value, 0);
}
function parseTranscript(text, clip) {
  const readable = text.replace(/^\uFEFF/u, '').replace(/\r/g, '').trim();
  if (!readable) return [{ start: clip.start, end: clip.end, text: '' }];
  const cues = [];
  const timecode = /(\d{1,3}:\d{2}(?::\d{2})?[.,]\d{1,3})\s*-->\s*(\d{1,3}:\d{2}(?::\d{2})?[.,]\d{1,3})/;
  const isCaption = readable.includes('-->') || readable.startsWith('WEBVTT');
  if (isCaption) {
    for (const block of readable.split(/\n[\t ]*\n/)) {
      const lines = block.split('\n');
      const marker = lines.findIndex(line => timecode.test(line));
      if (marker < 0) continue;
      const [, from, to] = lines[marker].match(timecode);
      const start = Math.max(clip.start, timestamp(from));
      const end = Math.min(clip.end, timestamp(to));
      const sentence = lines.slice(marker + 1).join(' ').replace(/<[^>]*>/g, '').trim();
      if (end > start && sentence) cues.push({ start, end, text: sentence });
    }
    if (!cues.length) throw new Error('本段范围内没有可用字幕，请检查字幕格式和音频时间。');
    return cues.sort((a, b) => a.start - b.start);
  }
  const lines = readable.split('\n').map(line => line.trim()).filter(Boolean);
  if (lines.length === 1) return [{ start: clip.start, end: clip.end, text: lines[0] }];
  return lines.map(line => ({ text: line }));
}
function inspectAudio(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const probe = new Audio();
    const finish = (duration, message) => {
      clearTimeout(timeout);
      probe.onloadedmetadata = probe.onerror = null;
      probe.removeAttribute('src');
      probe.load();
      URL.revokeObjectURL(url);
      if (message) reject(new Error(message));
      else resolve(duration);
    };
    const timeout = setTimeout(() => finish(0, '读取音频超时，请尝试 MP3 或 WAV。'), 10000);
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => {
      const valid = Number.isFinite(probe.duration) && probe.duration > 0;
      finish(probe.duration, valid ? '' : '无法读取有限的音频时长。');
    };
    probe.onerror = () => finish(0, '浏览器无法识别这个音频，请尝试 MP3 或 WAV。');
    probe.src = url;
  });
}

async function importTrack(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type=submit]');
  $('import-error').textContent = '';
  submit.disabled = true;
  try {
    const file = $('import-audio').files[0];
    const title = $('import-title').value.trim();
    if (!title || !file) throw new Error('请填写标题并选择音频。');
    const duration = await inspectAudio(file);
    const start = $('clip-start').valueAsNumber || 0;
    const end = $('clip-end').value === '' ? duration : $('clip-end').valueAsNumber;
    if (!(start >= 0 && end > start && end <= duration)) {
      throw new Error('请填写有效的起止时间。音频总长 ' + duration.toFixed(2) + ' 秒。');
    }
    const transcriptFile = $('import-text').files[0];
    const pasted = $('import-paste').value.trim();
    if (transcriptFile && pasted) throw new Error('请只使用一种原文来源。');
    const transcript = transcriptFile ? await transcriptFile.text() : pasted;
    const cues = parseTranscript(transcript, { start, end });
    const track = {
      id: 'local-' + Date.now() + '-' + Math.random().toString(36).slice(2),
      title, duration, file, cues, clipStart: start, clipEnd: end,
      source: '本地导入', type: $('import-type').value,
    };
    let persisted = true;
    try { await storeTrack(track); }
    catch { persisted = false; }
    library.push(track);
    filter = '全部';
    form.reset();
    $('import-dialog').close();
    selectTrack(track);
    if (!persisted) status('浏览器未能保存音频，刷新后需重新导入。');
    else if (cues.some(cue => !isTimed(cue))) status('语料已导入。可先听整段，再使用「标记时间」进行逐句精听。');
    else status('语料已导入。');
  } catch (error) {
    $('import-error').textContent = error.message;
  } finally { submit.disabled = false; }
}

function drawTiming() {
  const cue = current.cues[timingIndex];
  $('timing-position').textContent = (timingIndex + 1) + ' / ' + current.cues.length;
  $('timing-text').textContent = cue.text || '无原文';
  $('timing-prev').disabled = timingIndex === 0;
  $('timing-next').disabled = timingIndex === current.cues.length - 1;
  $('timing-start').value = cue.start ?? '';
  $('timing-end').value = cue.end ?? '';
  $('timing-error').textContent = '';
}
function showTiming() {
  audio.pause();
  timingIndex = active;
  timingAudio.src = objectUrl;
  const position = isTimed(activeCue()) ? activeCue().start : Math.max(clipStart(), audio.currentTime);
  timingAudio.onloadedmetadata = () => { timingAudio.currentTime = position; };
  $('timing-clip').textContent = '本段范围 ' + clipStart().toFixed(2) + '–' + clipEnd().toFixed(2) + ' 秒';
  drawTiming();
  $('timing-dialog').showModal();
}
async function saveTiming(event) {
  event.preventDefault();
  const submit = event.submitter;
  const start = $('timing-start').valueAsNumber;
  const end = $('timing-end').valueAsNumber;
  if (!(start >= clipStart() && end > start && end <= clipEnd())) {
    $('timing-error').textContent = '请让开始时间小于结束时间，且都位于本段范围内。';
    return;
  }
  const track = current;
  const index = timingIndex;
  const previous = track.cues[index - 1];
  const next = track.cues[index + 1];
  if ((isTimed(previous) && previous.end > start + .001) || (isTimed(next) && next.start < end - .001)) {
    $('timing-error').textContent = '本句时间与相邻句重叠，请调整起止点。';
    return;
  }
  submit.disabled = true;
  track.cues[index] = { ...track.cues[index], start, end };
  try {
    await storeTrack(track);
    if (current === track && timingIndex === index) $('timing-error').textContent = '本句时间已保存。';
  } catch {
    if (current === track && timingIndex === index) $('timing-error').textContent = '本次练习可用。浏览器未能永久保存时间标记。';
  } finally {
    submit.disabled = false;
    if (current === track) {
      drawSentenceList();
      drawExercise();
      drawTransport();
    }
  }
}

$('play').onclick = togglePlayback;
$('previous').onclick = () => chooseLine(active - 1, { play: true });
$('next').onclick = () => chooseLine(active + 1, { play: true });
$('next-practice').onclick = () => chooseLine(active + 1, { seek: true });
$('repeat').onclick = () => toggleLoop();
$('mode-label').onclick = () => {
  if (scope === 'track') { playLine(); return; }
  scope = 'track';
  looping = false;
  seekTo(clipStart());
  beginPlayback();
  drawTransport();
};
$('shadow').onclick = () => toggleLoop(true);
$('play-line').onclick = $('write-play').onclick = playLine;
$('speed').onchange = () => { audio.playbackRate = Number(speed.value); saveProgress(); };
$('seek').oninput = event => {
  scope = 'track';
  looping = false;
  const position = Number(event.target.value) + clipStart();
  seekTo(position);
  followAudio(position);
  drawTransport();
};
$('tabs').onclick = event => {
  const tab = event.target.closest('[data-mode]');
  if (!tab) return;
  mode = tab.dataset.mode;
  drawSentenceList();
  drawExercise();
};
$('toggle-translation').onclick = () => {
  const translation = $('translation');
  translation.hidden = !translation.hidden;
  $('toggle-translation').textContent = translation.hidden ? '显示译文' : '隐藏译文';
  $('toggle-translation').setAttribute('aria-expanded', String(!translation.hidden));
};
$('check').onclick = checkGaps;
$('master').onclick = () => {
  const entry = lineProgress();
  entry.mastered = !entry.mastered;
  saveProgress();
  drawMastery();
  const end = $('sentences').children[active]?.querySelector('.sentence-end');
  if (entry.mastered) end?.insertAdjacentHTML('afterbegin', icon('check'));
  else end?.querySelector('svg')?.remove();
};
$('add').onclick = () => $('import-dialog').showModal();
$('help').onclick = () => $('help-dialog').showModal();
$('open-quiz').onclick = () => {
  drawQuiz();
  $('quiz-dialog').showModal();
};
$('quiz-form').addEventListener('submit', gradeQuiz);
document.querySelectorAll('[data-close]').forEach(button => {
  button.onclick = () => button.closest('dialog').close();
});
$('import-form').addEventListener('submit', importTrack);
$('timing-form').addEventListener('submit', saveTiming);
$('timing-prev').onclick = () => { timingIndex--; drawTiming(); };
$('timing-next').onclick = () => { timingIndex++; drawTiming(); };
$('timing-dialog').addEventListener('close', () => {
  timingAudio.pause();
  timingAudio.removeAttribute('src');
  timingAudio.load();
});
document.querySelectorAll('[data-capture]').forEach(button => {
  button.onclick = () => {
    const position = Math.max(clipStart(), Math.min(clipEnd(), timingAudio.currentTime));
    $('timing-' + button.dataset.capture).value = Math.max(clipStart(), Math.min(clipEnd(), Number(position.toFixed(3))));
  };
});
document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || document.querySelector('dialog[open]')) return;
  if (event.target.closest('input,textarea,select,[contenteditable]')) return;
  const actions = {
    ' ': event.target.closest('button') ? null : togglePlayback,
    ArrowLeft: () => chooseLine(active - 1, { play: true }),
    ArrowRight: () => chooseLine(active + 1, { play: true }),
    r: playLine,
    l: toggleLoop,
  };
  const action = actions[event.key] || actions[event.key.toLowerCase()];
  if (!action) return;
  event.preventDefault();
  if (!event.repeat) action();
});

async function initialize() {
  const selectedId = preferences.track;
  selectTrack(library.find(track => track.id === selectedId) || library[0]);
  try {
    const tracks = await libraryOperation('readonly', store => store.getAll());
    library.push(...tracks);
    const selected = tracks.find(track => track.id === selectedId);
    if (selected && current === library[0] && audio.paused) selectTrack(selected);
    else drawLibrary();
  } catch {
    status('浏览器无法读取本地语料库。已加载内置示例。');
  }
}
initialize();
