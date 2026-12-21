import { content, challenges } from './lessons.js';
import { icon } from './icon.js';
import { blocks, escapeText as esc, heading, prose, checkAnswer, readChats } from './format.js';
import { api, events, contextFor, deviceState, installDevice, deviceChat } from './engine.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
const editor = $('#editor'),
  sheet = $('dialog'),
  panel = $('#panel'),
  thread = $('.rw-thread');
let toastTimer;
function notice(value) {
  const box = $('#toast');
  box.textContent = value;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.hidden = true), 4200);
}
const storage = {
  read(key, fallback = '') {
    try {
      return localStorage.getItem('studio.v1.' + key) ?? fallback;
    } catch {
      return fallback;
    }
  },
  write(key, value) {
    try {
      localStorage.setItem('studio.v1.' + key, value);
    } catch {
      notice(
        tr(
          'Storage is full or blocked. Changes will only last in this tab.',
          '无法保存。更改只能在此标签页中保留。',
        ),
      );
    }
  },
};
let lang = storage.read('lang') === 'zh-cn' ? 'zh-cn' : 'en',
  t = content[lang];
const tr = (en, zh) => (lang === 'zh-cn' ? zh : en);
let dark = storage.read('dark') === 'yes',
  name = storage.read('name'),
  mode = 'ask';
let chats = readChats(storage.read('chats')),
  current = null,
  pending = null,
  job = null,
  download = null;
let panelName = '',
  auth = { connected: false },
  device = 'unavailable',
  ready = false;
const drafts = new Map(),
  availableModes = ['ask', 'debug', 'explain', 'build'];
let choice = storage.read('choice');
const getModel = () =>
  choice === 'device' && device === 'available'
    ? 'device'
    : choice === 'remote' && auth.connected
      ? 'remote'
      : null;
const robot = '<img width="36" height="36" src="assets/robot.svg" alt="" class="rw-logo">';
const exampleKeys = ['debug', 'ideas', 'database', 'code', 'learn', 'write'];
const exampleModes = {
  debug: 'debug',
  ideas: 'build',
  code: 'explain',
  database: 'explain',
  learn: 'explain',
  write: 'ask',
};
const active = () => !!(current || pending);
const put = (selector, html) => {
  $(selector).innerHTML = html;
};
function label(element, value) {
  element.title = value;
  element.setAttribute('aria-label', value);
}
const saveChats = () => storage.write('chats', JSON.stringify(chats));
function clearError() {
  $('.rw-alert').hidden = true;
}
function showError(message) {
  const box = $('.rw-alert');
  box.textContent = message;
  box.hidden = false;
}
function modelText() {
  return getModel() === 'remote'
    ? tr('OpenRouter · Free models', 'OpenRouter · 免费模型')
    : getModel() === 'device'
      ? tr('On-device AI', '设备端 AI')
      : tr('Connect AI', '连接 AI');
}
function connectionUI() {
  const status = $('.ai-status');
  status.innerHTML = icon(getModel() ? 'check' : 'link') + modelText();
  label($('.rw-insert'), modelText());
  $('.rw-insert').innerHTML =
    icon('layers') + '<span>' + (getModel() === 'remote' ? 'OpenRouter' : modelText()) + '</span>';
}
function updateHeader() {
  const h = new Date().getHours();
  $('#shell').classList.toggle('rw-night', dark);
  put(
    '.rw-salute',
    icon(h >= 18 ? 'moon' : 'day') +
      '<span>' +
      esc(h < 12 ? t.morning : h < 18 ? t.afternoon : t.evening) +
      (name ? tr(', ', '，') + esc(name.split(/\s+/)[0]) : '') +
      '</span>',
  );
  put('.rw-lang', icon('globe') + '<span>' + t.languageName + '</span>' + icon('chev'));
  put('.rw-theme', icon(dark ? 'sun' : 'moon'));
  put('.rw-hamburger', icon('menu'));
  $('.rw-avatar').textContent = Array.from(name || 'B')[0].toUpperCase();
  label($('.rw-hamburger'), t.menu);
  label($('.rw-theme'), dark ? t.light : t.dark);
  label($('.rw-account'), t.account + (name ? ' · ' + name : ''));
  label($('.rw-lang'), t.languageButton);
}
function renderControls() {
  const inCode = mode !== 'ask' || editor.value.includes('\n');
  const busy = !!job;
  for (const b of $$('.cs-modes button')) {
    b.setAttribute('aria-pressed', b.dataset.value === mode);
    b.disabled = busy;
  }
  editor.readOnly = busy;
  editor.placeholder = mode === 'ask' ? (active() ? t.follow : t.placeholder) : t.guide[mode];
  editor.classList.toggle('cs-input-code', inCode);
  editor.setAttribute('aria-description', inCode ? t.multiline : t.sendKey);
  $('.cs-help').hidden = !inCode;
  $('.rw-count').hidden = editor.value.length < 18000;
  $('.rw-count').textContent = editor.value.length + ' / 20000';
  const send = $('.rw-send');
  send.disabled = !busy && (!ready || !editor.value.trim());
  const sendText = tr('Send', '发送'),
    stop = tr('Stop', '停止');
  send.innerHTML = busy
    ? icon('stop') + stop
    : '<span class="rw-ask">' +
      (active() ? sendText : t.take) +
      '</span><span class="rw-ask-mini">' +
      (active() ? sendText : t.ask) +
      '</span>' +
      icon('send');
  send.dataset.action = busy ? 'stop' : 'send';
  for (const el of $$('[data-action="home"],[data-action="examples"],[data-action="connect"]'))
    el.disabled = busy;
}
function setPrompt(value, nextMode = mode) {
  editor.value = value;
  mode = availableModes.includes(nextMode) ? nextMode : 'ask';
  clearError();
  renderControls();
}
function tile(value, key, title, detail, action) {
  return (
    '<button class="rw-tile" data-action="' +
    action +
    '" data-value="' +
    esc(value) +
    '"><span class="rw-tile-icon">' +
    icon(key) +
    '</span><span class="rw-summary"><strong>' +
    esc(title) +
    '</strong><span>' +
    esc(detail) +
    '</span></span></button>'
  );
}
function recent() {
  const show = chats.length > 0;
  $('.rw-sectionhead h2').textContent = show ? t.recent : tr('Try an example', '试试示例');
  const view = $('.rw-all');
  view.dataset.action = show ? 'history' : 'examples';
  view.textContent = t.all;
  const date = (stamp) =>
    new Date(stamp).toLocaleString(tr('en-GB', 'zh-CN'), {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  const details = [
    tr('Python · IndexError', 'Python · 下标越界'),
    tr('Python · Project idea', 'Python · 项目灵感'),
    tr('SQL · WHERE and HAVING', 'SQL · WHERE 和 HAVING'),
  ];
  put(
    '.rw-recents',
    show
      ? chats
          .slice(0, 3)
          .map((row) =>
            tile(
              row.id,
              availableModes.includes(row.turns[0].mode) ? row.turns[0].mode : 'chat',
              row.title,
              date(row.time),
              'open',
            ),
          )
          .join('')
      : exampleKeys
          .slice(0, 3)
          .map((key, i) =>
            tile(key, ['debug', 'build', 'database'][i], t.starters[key], details[i], 'starter'),
          )
          .join(''),
  );
}
function view() {
  const chat = active();
  $('#shell').classList.toggle('rw-active', chat);
  for (const key of ['#intro', '.rw-lower']) $(key).hidden = chat;
  for (const key of ['#session', '.rw-log', '.rw-new']) $(key).hidden = !chat;
  const title = current?.title || heading(pending?.q ?? '');
  $('#session h1').textContent = title;
  $('.rw-mobile-title').textContent = title;
  $('.rw-cap').textContent = t.mode[pending?.mode || current?.turns.at(-1)?.mode] || t.chat;
  $('.rw-nav .rw-current').setAttribute('aria-current', chat ? 'false' : 'page');
  if (chat) renderThread();
  else {
    thread.replaceChildren();
    recent();
  }
  connectionUI();
  renderControls();
}
function translate() {
  t = content[lang];
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  for (const node of $$('[data-i]')) node.textContent = t[node.dataset.i];
  updateHeader();
  $('.rw-art img').alt = t.illustration;
  $('.cs-modes').setAttribute('aria-label', t.modes);
  put(
    '.cs-modes',
    availableModes
      .map(
        (value) =>
          '<button data-action="mode" data-value="' +
          value +
          '" title="' +
          esc(t.instruction[value] || t.placeholder) +
          '">' +
          icon(value) +
          t.mode[value] +
          '</button>',
      )
      .join(''),
  );
  put('.cs-examples', icon('code') + '<span>' + t.library + '</span>' + icon('chev'));
  put('.rw-back', icon('studio') + t.studio);
  put('.rw-new', icon('new') + t.newTab);
  put('.rw-mobile-new', icon('new') + tr('New chat', '新对话'));
  put('.rw-logsearch', icon('history'));
  label($('.rw-logsearch'), t.search);
  label($('dialog .rw-iconbtn'), t.close);
  put('dialog .rw-iconbtn', icon('close'));
  $('.cs-help').textContent = t.multiline;
  $('.rw-log').setAttribute('aria-label', t.answerLog);
  view();
}
function switchChat(next) {
  if (job) return;
  if (sheet.open) sheet.close();
  if (next !== current) drafts.set(current?.id || '', { text: editor.value, mode });
  current = next;
  const draft = drafts.get(next?.id || '');
  setPrompt(draft?.text || '', draft?.mode || 'ask');
  view();
  window.scrollTo(0, 0);
  editor.focus({ preventScroll: true });
}
function answerMarkup(text) {
  return blocks(text)
    .map((part) =>
      part.code
        ? '<div class="rw-code"><div class="cs-codehead"><span>' +
          esc(part.language || t.codeName) +
          '</span><button data-action="copy-code">' +
          icon('copy') +
          t.copyCode +
          '</button></div><pre><code>' +
          esc(part.text) +
          '</code></pre></div>'
        : '<p>' + prose(part.text) + '</p>',
    )
    .join('');
}
function renderThread() {
  const turns = current?.turns ?? [];
  const q = (text) =>
    '<div class="rw-question' +
    (text.includes('\n') ? ' cs-usercode' : '') +
    '"><span class="rw-sr">' +
    t.you +
    '</span>' +
    esc(text) +
    '</div>';
  thread.innerHTML = turns
    .map(
      ({ q: question, a, model, truncated, interrupted }, i) =>
        q(question) +
        '<article class="rw-message">' +
        answerMarkup(a) +
        '<div class="rw-meta"><button class="rw-copy" data-action="copy" data-value="' +
        i +
        '">' +
        icon('copy') +
        t.copy +
        '</button><span>' +
        esc(model) +
        (interrupted
          ? tr(' · Interrupted', ' · 已中断')
          : truncated
            ? tr(' · Length limit', ' · 长度限制')
            : '') +
        '</span></div></article>',
    )
    .join('');
  if (pending)
    thread.insertAdjacentHTML(
      'beforeend',
      q(pending.q) +
        '<article id="stream" class="rw-message"><div class="rw-thinking" role="status">' +
        robot +
        '<span>' +
        tr('Working on it', '正在思考') +
        '</span><i></i><i></i><i></i></div></article>',
    );
  const last = thread.querySelector('article:last-of-type');
  if (last) thread.scrollTop = Math.max(0, last.offsetTop - 30);
}

function errorMessage(error, deviceOnly) {
  if (error.name === 'TimeoutError' || error.message === '504')
    return tr('The reply timed out. Your question is still here.', '请求超时。问题仍保留在输入框中。');
  if (deviceOnly)
    return tr(
      'The on-device model could not answer. Try a shorter question or choose OpenRouter.',
      '设备端模型无法回答。请缩短问题或选择 OpenRouter。',
    );
  switch (error.message) {
    case '401':
      return tr('Your connection has expired. Reconnect to OpenRouter.', '请重新连接 OpenRouter。');
    case '400':
    case '413':
      return tr('Try a shorter question or start a new chat.', '请缩短问题或开始新对话。');
    case '429':
    case '503':
      return tr(
        'Free models are busy or the request limit has been reached. Try again later.',
        '免费模型繁忙或已达到请求限制，请稍后再试。',
      );
    case '402':
    case '403':
      return tr(
        'Check model access and privacy settings in OpenRouter. No paid model was selected.',
        '请检查 OpenRouter 的模型权限和隐私设置。',
      );
    default:
      return tr(
        'The connection stopped before the answer was complete. Try again or switch models.',
        '连接已断开，请重试或切换模型。',
      );
  }
}

async function send() {
  if (job || !ready || !editor.value.trim()) return;
  const engine = getModel();
  if (!engine) {
    connect();
    return;
  }
  const local = engine === 'device';
  const draft = editor.value,
    question = draft.trimEnd(),
    task = mode;
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(155000)]);
  const history = contextFor(current?.turns ?? [], question, local);
  job = controller;
  pending = { q: question, mode: task };
  clearError();
  setPrompt('', 'ask');
  view();
  let answer = '',
    result = { model: local ? 'On-device AI' : 'OpenRouter' },
    problem = '',
    broken = false;
  let repaint = 0;
  const onText = (piece) => {
    if (signal.aborted) return;
    if (answer.length + piece.length > 100000) throw Error('size');
    answer += piece;
    if (repaint) return;
    repaint = requestAnimationFrame(() => {
      repaint = 0;
      const stick = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 100;
      const box = $('#stream');
      if (box) {
        box.innerHTML = answerMarkup(answer);
        if (stick) thread.scrollTop = thread.scrollHeight;
      }
    });
  };
  try {
    if (local) {
      result = await deviceChat(
        { question, history, instruction: t.instruction[task] || 'Answer the question directly.' },
        signal,
        onText,
      );
    } else {
      const response = await api('chat', { question, mode: task, history, language: lang }, signal);
      result = await events(response.body, onText);
    }
    signal.throwIfAborted();
    if (!answer.trim()) throw Error('empty');
  } catch (error) {
    broken = true;
    if (!controller.signal.aborted) problem = errorMessage(signal.aborted ? signal.reason : error, local);
    if (error.message === '401' && !auth.configured) auth.connected = false;
  } finally {
    if (repaint) cancelAnimationFrame(repaint);
    if (answer.trim()) {
      if (!current) {
        drafts.delete('');
        current = { id: crypto.randomUUID(), title: heading(question), turns: [] };
      }
      current.turns.push({
        q: question,
        a: answer,
        mode: task,
        model: result.model,
        interrupted: broken,
        truncated: !!result.truncated,
      });
      current.time = Date.now();
      chats = [current, ...chats.filter((chat) => chat.id !== current.id)].slice(0, 60);
      drafts.delete(current.id);
      saveChats();
    }
    if (broken) setPrompt(draft, task);
    job = null;
    pending = null;
    view();
    if (problem) showError(problem);
    else if (broken) notice(tr('Stopped', '已停止'));
  }
}

function modal(type, title, markup) {
  panelName = type;
  $('#sheet-label').textContent = title;
  panel.innerHTML = markup;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
  const focus = panel.querySelector('input,select,button:enabled');
  (focus || $('dialog .rw-iconbtn')).focus({ preventScroll: true });
}
sheet.addEventListener('close', () => {
  if (sheet.open) return;
  panelName = '';
  download?.abort();
  panel.replaceChildren();
});
sheet.addEventListener('click', (event) => {
  if (event.target !== sheet) return;
  const { left, right, top, bottom } = sheet.getBoundingClientRect();
  if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom)
    sheet.close();
});
function actionButton(action, title, glyph = 'spark', className = 'rw-navitem', value = '') {
  return (
    '<button type="button" class="' +
    className +
    '" data-action="' +
    action +
    '" data-value="' +
    esc(value) +
    '">' +
    (glyph ? icon(glyph) : '') +
    esc(title) +
    '</button>'
  );
}
function choose(engine) {
  choice = engine;
  storage.write('choice', choice);
  sheet.close();
  connectionUI();
  clearError();
  editor.focus({ preventScroll: true });
}
const keysLink =
  '<a href="https://openrouter.ai/settings/keys" rel="noopener noreferrer" target="_blank">OpenRouter</a>';
function connect() {
  if (job) return;
  if (!ready) {
    notice(tr('Checking available models…', '正在检查可用模型…'));
    return;
  }
  const here = getModel();
  const installed = device === 'available';
  const canInstall = device === 'downloadable' || device === 'downloading';
  let remote = '';
  if (!auth.connected) {
    remote =
      '<p>' +
      tr(
        'Connect your account to ask a free model. BrumGPT requests a one-day key with a $0.01 limit. Review the settings before you approve.',
        '连接自己的账号并使用免费模型。BrumGPT 申请一天有效、限额为 0.01 美元的密钥。请在批准前核对设置。',
      ) +
      '</p>' +
      actionButton('authorise', tr('Connect OpenRouter', '连接 OpenRouter'), 'link', 'rw-primary');
  } else {
    remote =
      (here === 'remote'
        ? '<p class="selected">' + icon('check') + tr('Using free models', '正在使用免费模型') + '</p>'
        : actionButton('remote', tr('Use OpenRouter', '使用 OpenRouter'), 'layers', 'rw-primary')) +
      (auth.configured
        ? '<p class="rw-muted">' +
          tr('Connected through the local server.', '已通过本地服务器连接。') +
          '</p>'
        : actionButton(
            'disconnect',
            tr('Disconnect this browser', '断开本浏览器的连接'),
            'logout',
            'mini',
          ) +
          '<p class="rw-muted">' +
          tr('You can revoke the key on ', '可在此处撤销密钥 ') +
          keysLink +
          '.</p>');
  }
  let local = installed
    ? tr('Ask questions in English with a model on this device.', '使用设备端模型进行英语问答。')
    : canInstall
      ? tr(
          'The English model needs a download of several GB. Use Wi-Fi and keep this window open.',
          '英文模型需要下载数 GB 的文件。请连接 Wi-Fi 并保持此窗口打开。',
        )
      : tr(
          'This browser does not offer a built-in language model. You can still use Practice without an account.',
          '此浏览器没有内置语言模型。你仍然可以在无需账号的情况下使用编程练习。',
        );
  modal(
    'connect',
    tr('Connect AI', '连接 AI'),
    '<div class="provider"><h3>' +
      icon('spark') +
      'OpenRouter</h3>' +
      remote +
      '<p class="rw-muted">' +
      tr(
        'When you send, OpenRouter and the selected model provider receive your question and up to six recent exchanges. ',
        '发送时，OpenRouter 和模型提供商将收到问题及最多六轮近期对话。',
      ) +
      t.share +
      '</p></div>' +
      '<div class="provider"><h3>' +
      icon('lock') +
      tr('On-device AI', '设备端 AI') +
      '</h3><p>' +
      local +
      '</p>' +
      (installed
        ? here === 'device'
          ? '<p class="selected">' + icon('check') + tr('In use', '正在使用') + '</p>'
          : actionButton('device', tr('Use on-device AI', '使用设备端 AI'), 'check', 'mini')
        : canInstall
          ? actionButton('install', tr('Download model', '下载模型'), 'save', 'mini')
          : '') +
      '</div><p id="connection-error" role="alert"></p>',
  );
}
const resumeKey = 'studio.oauth.draft';
function connectionError(message) {
  if ($('#connection-error')) $('#connection-error').textContent = message;
  else notice(message);
}
async function authorise(button) {
  button.disabled = true;
  try {
    const target = new URL((await (await api('connect', {})).json()).url);
    if (target.origin !== 'https://openrouter.ai' || target.pathname !== '/auth') throw Error('target');
    if (!sheet.open || panelName !== 'connect' || !button.isConnected) return;
    sessionStorage.setItem(
      resumeKey,
      JSON.stringify({ text: editor.value, mode, id: current?.id || '', time: Date.now() }),
    );
    location.assign(target.href);
  } catch {
    button.disabled = false;
    connectionError(
      tr(
        'Could not start the connection. Check that cookies and tab storage are allowed, then try again.',
        '无法连接，请允许 Cookie 和标签页存储后重试。',
      ),
    );
  }
}
async function disconnect(button) {
  button.disabled = true;
  try {
    await api('disconnect', {});
    auth.connected = false;
    if (choice === 'remote') {
      choice = '';
      storage.write('choice', '');
    }
    connectionUI();
    if (button.isConnected) sheet.close();
    notice(tr('Disconnected from this browser.', '本浏览器已断开连接。'));
  } catch {
    button.disabled = false;
    connectionError(tr('Could not disconnect. Please try again.', '断开连接失败，请重试。'));
  }
}
async function install(button) {
  if (download) return;
  const task = new AbortController();
  download = task;
  button.disabled = true;
  button.textContent = tr('Preparing download…', '准备下载…');
  try {
    await installDevice(task.signal, (n) => (button.textContent = tr('Downloading ', '下载中 ') + n + '%'));
    if (!task.signal.aborted && button.isConnected) {
      device = 'available';
      choose('device');
    }
  } catch {
    if (!task.signal.aborted && button.isConnected) {
      button.disabled = false;
      button.textContent = t.again;
      connectionError(
        tr('Download failed. Check available space and try again.', '下载失败，请检查可用空间后重试。'),
      );
    }
  } finally {
    download = null;
  }
}

function examples() {
  modal(
    'examples',
    t.library,
    '<p class="rw-muted">' +
      t.exampleHint +
      '</p><div class="rw-suggestions">' +
      exampleKeys
        .map(
          (key) =>
            '<button class="rw-suggestion" data-action="starter" data-value="' +
            key +
            '">' +
            icon(key) +
            '<span><strong>' +
            esc(t.starters[key]) +
            '</strong><span class="cs-sample">' +
            esc(t.prompts[key].split('\n')[0]) +
            '</span></span></button>',
        )
        .join('') +
      '</div>',
  );
}
function showHistory() {
  modal(
    'history',
    t.search,
    '<label class="rw-filter">' +
      icon('search') +
      '<input id="search" type="search" aria-label="' +
      t.searchLabel +
      '" placeholder="' +
      t.searchLabel +
      '"></label><div class="rw-found"></div>',
  );
  const search = $('#search');
  function filter() {
    const query = search.value.trim().toLowerCase();
    const rows = chats.filter(
      (c) =>
        c.title.toLowerCase().includes(query) ||
        c.turns.some(({ q, a }) => q.toLowerCase().includes(query) || a.toLowerCase().includes(query)),
    );
    put(
      '.rw-found',
      rows.length
        ? rows
            .map(
              (c) =>
                '<div class="history-item"><button class="rw-navitem rw-row" data-action="open" data-value="' +
                esc(c.id) +
                '">' +
                icon('chat') +
                '<span>' +
                esc(c.title) +
                '</span><small>' +
                esc(
                  new Date(c.time).toLocaleDateString(tr('en-GB', 'zh-CN'), {
                    day: 'numeric',
                    month: 'short',
                  }),
                ) +
                '</small></button><button class="rw-iconbtn" aria-label="' +
                esc(tr('Delete ', '删除 ') + c.title) +
                '" data-action="remove" data-value="' +
                esc(c.id) +
                '">' +
                icon('trash') +
                '</button></div>',
            )
            .join('')
        : '<p class="rw-muted">' +
            (chats.length ? tr('No chats match your search.', '未找到匹配的对话。') : t.noRecent) +
            '</p>',
    );
  }
  search.oninput = filter;
  filter();
}
function confirmDelete(id) {
  const item = chats.find((c) => c.id === id);
  if (!item) return;
  modal(
    'confirm',
    tr('Delete this chat?', '删除此对话？'),
    '<p>' +
      esc(item.title) +
      '</p><p class="rw-muted">' +
      tr(
        'This will remove the conversation from this browser. You cannot undo it.',
        '将从此浏览器删除该对话。此操作无法撤销。',
      ) +
      '</p><div class="controls">' +
      actionButton('history', tr('Cancel', '取消'), 'close', 'mini') +
      actionButton('delete', tr('Delete chat', '删除对话'), 'trash', 'rw-primary', id) +
      '</div>',
  );
}
function removeChat(id) {
  if (current?.id === id) switchChat(null);
  drafts.delete(id);
  chats = chats.filter((c) => c.id !== id);
  saveChats();
  view();
  showHistory();
}
function profile() {
  modal(
    'profile',
    tr('Your studio', '你的工作室'),
    '<label for="name">' +
      tr('Display name', '显示名称') +
      '</label><div class="controls"><label class="rw-filter"><input id="name" maxlength="32" value="' +
      esc(name) +
      '" placeholder="' +
      tr('Your first name', '你的名字') +
      '"></label>' +
      actionButton('rename', tr('Save', '保存'), 'check', 'rw-primary') +
      '</div><p class="rw-muted">' +
      tr('Your name stays in this browser.', '你的名字保留在此浏览器中。') +
      '</p>' +
      actionButton('connect', modelText(), 'layers') +
      actionButton('language', t.language, 'globe') +
      actionButton('privacy', t.privacy, 'lock'),
  );
  $('#name').onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) $('#panel [data-action="rename"]').click();
  };
}
function privacy() {
  modal(
    'privacy',
    t.privacy,
    '<div class="provider"><h3>' +
      tr('In this browser', '在此浏览器中') +
      '</h3><p>' +
      tr(
        'Your last 60 chats, practice progress and preferences are saved in this browser. Anyone using this browser profile could read them. To remove a chat, use the bin in History. Clearing site data removes everything stored here.',
        '最近 60 条对话、练习进度和偏好保存在此浏览器中。使用同一浏览器配置的人可以阅读它们。在历史记录中可删除单个对话，清除网站数据即可删除全部本地数据。',
      ) +
      '</p></div>' +
      '<div class="provider"><h3>' +
      tr('When you ask BrumGPT', '当你提问时') +
      '</h3><p>' +
      tr(
        'Practice and on-device replies run locally. When OpenRouter is selected, your question and up to six previous exchanges go through the studio server to OpenRouter and a model provider. This can include code from earlier messages. Their data policies apply. ',
        '练习和设备端回答都在本地运行。使用 OpenRouter 时，问题和最多六轮近期对话（包括代码）将通过工作室服务器发送给 OpenRouter 和模型提供商，并适用其数据政策。',
      ) +
      '<a href="https://openrouter.ai/privacy" target="_blank" rel="noopener noreferrer">' +
      tr('Read OpenRouter’s policy', '阅读 OpenRouter 隐私政策') +
      '</a></p><p>' +
      t.share +
      '</p></div>' +
      '<div class="provider"><h3>' +
      tr('Your connection', '你的连接') +
      '</h3><p>' +
      tr(
        'Connecting temporarily saves your draft in the tab. A session cookie keeps the OpenRouter key for up to a day. Disconnect to clear that cookie. You can also revoke the key on ',
        '连接时，草稿临时保存在标签页中。Cookie 最多保留密钥一天。断开连接即可清除 Cookie，也可在这里撤销密钥 ',
      ) +
      keysLink +
      '.</p></div>',
  );
}

let solved = [];
try {
  const saved = JSON.parse(storage.read('solved', '[]'));
  if (Array.isArray(saved)) solved = challenges.map((_, i) => i).filter((i) => saved.includes(i));
} catch {}
let step = 0;
function practice(index) {
  const next = challenges.findIndex((_, i) => !solved.includes(i));
  step = Number.isInteger(index) && challenges[index] ? index : Math.max(next, 0);
  const q = challenges[step],
    info = t.puzzles[step];
  modal(
    'practice',
    t.practice,
    '<div class="cs-level"><label class="cs-pick">' +
      icon('code') +
      '<select aria-label="' +
      esc(t.checkLabel) +
      '" id="exercise">' +
      challenges
        .map(
          ({ lang }, i) =>
            '<option value="' +
            i +
            '"' +
            (step === i ? ' selected' : '') +
            '>' +
            lang +
            ' · ' +
            t.topics[i] +
            (solved.includes(i) ? ' ✓' : '') +
            '</option>',
        )
        .join('') +
      '</select>' +
      icon('chev') +
      '</label><span id="progress"></span></div><div class="cs-question"><p>' +
      esc(info.title) +
      '</p><pre><code>' +
      esc(q.code) +
      '</code></pre></div><div class="cs-answers">' +
      q.options.map((option, i) => actionButton('answer', option, '', 'answer', String(i))).join('') +
      '</div><div class="cs-explain" aria-live="polite"></div><div class="cs-practice-actions"></div>',
  );
  $('#exercise').onchange = (e) => practice(Number(e.target.value));
  feedback();
}
function feedback(attempt) {
  const done = solved.includes(step),
    complete = solved.length === challenges.length;
  const info = t.puzzles[step],
    q = challenges[step];
  $('#progress').textContent = complete
    ? t.finished
    : solved.length + ' / ' + challenges.length + ' ' + t.solved;
  for (const [i, button] of $$('.cs-answers button').entries()) {
    button.disabled = done;
    button.classList.toggle('cs-incorrect', !done && attempt === i);
    if (done && i === q.correct) {
      button.classList.add('cs-correct');
      button.innerHTML = icon('check') + esc(q.options[i]);
    }
  }
  if (done) {
    $('#exercise').selectedOptions[0].textContent = q.lang + ' · ' + t.topics[step] + ' ✓';
    put('.cs-explain', '<p><strong>' + t.correct + '</strong> ' + esc(info.answer) + '</p>');
    put(
      '.cs-practice-actions',
      complete
        ? actionButton('restart', t.redo, 'history', 'rw-primary')
        : actionButton('next', t.next, 'practice', 'rw-primary'),
    );
    if (attempt !== undefined) $('.cs-practice-actions button').focus();
  } else {
    put(
      '.cs-explain',
      (attempt !== undefined ? '<p>' + t.wrong + '</p>' : '') +
        actionButton('hint', t.hint, 'ideas', 'cs-hint') +
        '<p id="hint" hidden>' +
        esc(info.hint) +
        '</p>',
    );
  }
}
function answer(index) {
  if (solved.includes(step)) return;
  if (checkAnswer(solved, challenges, step, index)) storage.write('solved', JSON.stringify(solved));
  feedback(index);
}
function menu() {
  modal(
    'menu',
    t.menu,
    actionButton('home', t.studio, 'studio') +
      actionButton('practice', t.practice, 'practice') +
      actionButton('history', t.search, 'history') +
      actionButton('connect', modelText(), 'layers') +
      actionButton('profile', t.account, 'settings') +
      actionButton('language', t.language, 'globe'),
  );
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    notice(t.copied);
  } catch {
    notice(t.copyFailed);
  }
}
document.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button || button.disabled) return;
  const { action, value } = button.dataset;
  if (
    job &&
    ![
      'stop',
      'copy',
      'copy-code',
      'theme',
      'close',
      'practice',
      'hint',
      'answer',
      'next',
      'restart',
    ].includes(action)
  ) {
    notice(tr('Stop the reply first or wait for it to finish.', '请先停止回答或等待回答完成。'));
    return;
  }
  switch (action) {
    case 'close':
      sheet.close();
      break;
    case 'menu':
      menu();
      break;
    case 'home':
      if (!current) {
        sheet.close();
        editor.focus();
      } else switchChat(null);
      break;
    case 'mode':
      setPrompt(editor.value, value);
      editor.focus();
      break;
    case 'examples':
      examples();
      break;
    case 'starter':
      if (!exampleKeys.includes(value)) break;
      sheet.close();
      setPrompt(t.prompts[value], exampleModes[value]);
      editor.focus();
      editor.setSelectionRange(editor.value.length, editor.value.length);
      editor.scrollTop = 0;
      break;
    case 'connect':
      connect();
      break;
    case 'authorise':
      authorise(button);
      break;
    case 'disconnect':
      disconnect(button);
      break;
    case 'device':
    case 'remote':
      choose(action);
      break;
    case 'install':
      install(button);
      break;
    case 'send':
      send();
      break;
    case 'stop':
      job?.abort();
      break;
    case 'copy':
      copy(current.turns[Number(value)].a);
      break;
    case 'copy-code':
      copy(button.closest('.rw-code').querySelector('code').textContent);
      break;
    case 'history':
      showHistory();
      break;
    case 'open': {
      const item = chats.find((row) => row.id === value);
      if (item === current) sheet.close();
      else if (item) switchChat(item);
      break;
    }
    case 'remove':
      confirmDelete(value);
      break;
    case 'delete':
      removeChat(value);
      break;
    case 'theme':
      dark = !dark;
      storage.write('dark', dark ? 'yes' : 'no');
      updateHeader();
      break;
    case 'language':
      modal(
        'language',
        t.language,
        ['en', 'zh-cn']
          .map((code) =>
            actionButton(
              'translate',
              content[code].languageName,
              code === lang ? 'check' : 'globe',
              'rw-navitem',
              code,
            ),
          )
          .join(''),
      );
      break;
    case 'translate':
      lang = value === 'zh-cn' ? value : 'en';
      storage.write('lang', lang);
      sheet.close();
      clearError();
      translate();
      break;
    case 'profile':
      profile();
      break;
    case 'rename':
      name = $('#name').value.trim();
      storage.write('name', name);
      sheet.close();
      updateHeader();
      break;
    case 'privacy':
      privacy();
      break;
    case 'practice':
      practice();
      break;
    case 'answer':
      answer(Number(value));
      break;
    case 'next': {
      const index = challenges.findIndex((_, i) => i > step && !solved.includes(i));
      practice(index);
      break;
    }
    case 'restart':
      solved = [];
      storage.write('solved', '[]');
      practice(0);
      break;
    case 'hint': {
      const hint = $('#hint');
      hint.hidden = !hint.hidden;
      button.innerHTML = icon('ideas') + (hint.hidden ? t.hint : t.hideHint);
      button.setAttribute('aria-expanded', String(!hint.hidden));
      break;
    }
  }
});
editor.addEventListener('input', () => {
  clearError();
  renderControls();
});
editor.addEventListener('keydown', (event) => {
  if (
    event.key === 'Enter' &&
    !event.isComposing &&
    !event.shiftKey &&
    ((mode === 'ask' && !editor.value.includes('\n')) || event.ctrlKey || event.metaKey)
  ) {
    event.preventDefault();
    if (!event.repeat) send();
  }
});
document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !job && !sheet.open) {
    event.preventDefault();
    showHistory();
  }
});
async function start() {
  const result = new URL(location.href).searchParams.get('connection');
  if (result) history.replaceState(null, '', location.pathname);
  else {
    try {
      sessionStorage.removeItem(resumeKey);
    } catch {}
  }
  translate();
  const [info, model] = await Promise.all([
    api('status', undefined, AbortSignal.timeout(7000))
      .then((r) => r.json())
      .catch(() => null),
    deviceState(),
  ]);
  if (info) auth = info;
  name = storage.read('name', auth.defaultName || '');
  device = model;
  if (result) {
    try {
      const draft = JSON.parse(sessionStorage.getItem(resumeKey));
      sessionStorage.removeItem(resumeKey);
      if (draft && Date.now() - draft.time < 3600000 && !editor.value && !current) {
        current = chats.find((row) => row.id === draft.id) || null;
        setPrompt(draft.text || '', draft.mode);
      }
    } catch {}
    if (result === 'ok' && auth.connected) {
      choice = 'remote';
      storage.write('choice', choice);
      notice(tr('Connected. You can send your question now.', '连接成功，可以发送问题了。'));
    } else {
      showError(
        tr(
          'OpenRouter did not connect. Return to Connect AI to try again.',
          'OpenRouter 未连接，请重新尝试。',
        ),
      );
    }
  } else if (!choice) {
    if (auth.connected) choice = 'remote';
    else if (device === 'available') choice = 'device';
  }
  ready = true;
  updateHeader();
  view();
  if (!info)
    notice(tr('Your server is unavailable. Practice still works.', '服务器不可用，仍可进行编程练习。'));
}
start();
