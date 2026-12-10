const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { parseHTML } = require('linkedom');
const qrHdrWhite = fs.readFileSync('src/qr-hdr-white.jpg');

function page() {
  const html = fs.readFileSync('src/ui.html', 'utf8').replace('__QR_HDR_WHITE__', qrHdrWhite.toString('base64'));
  const { window } = parseHTML(html);
  window.scrollTo = () => {};
  const source = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  vm.runInNewContext(source, { window, document: window.document });
  const answers = [];
  const render = model => {
    const result = window.Marchkov.render({ id: 7, ...model });
    assert.equal(result.ok, true);
  };
  const click = el => el.dispatchEvent(new window.Event('click'));
  return { window, document: window.document, get answers() {
    const raw = window.Marchkov.takeEvent();
    assert.equal(typeof raw, 'string');
    if (raw) {
      const answer = JSON.parse(raw);
      if (answer.action !== 'stalled') answers.push(answer);
    }
    return answers;
  }, render, click };
}

test('HTML home exposes every action and submits at most one event per screen', () => {
  const p = page();
  p.render({ kind: 'home', items: ['附近班次', '按日期查询', '我的预约', '待核实提交', '重新登录 / 更换账号', '清除登录信息'].map(label => ({ label })) });
  const buttons = p.document.querySelectorAll('button');
  assert.equal(buttons.length, 6);
  p.click(buttons[0]); p.click(buttons[0]);
  assert.equal(p.answers.length, 1); assert.equal(p.answers[0].action, 'select'); assert.equal(p.answers[0].value, 0);
  assert.equal(p.document.getElementById('busy').hidden, false);
  assert.equal([...buttons].every(button => button.disabled), true);
});

test('retry status preserves disabled controls and clears on the next screen', () => {
  const p = page();
  p.render({ kind: 'confirm', title: '确认预约？', action: '确认' });
  p.click(p.document.querySelector('.primary'));
  p.window.Marchkov.setStatus('连接不稳定，正在重试（1/1）…');
  assert.match(p.document.getElementById('busy-text').textContent, /重试/);
  assert.equal(p.document.querySelector('.primary').disabled, true);
  assert.equal(p.answers.length, 1);
  p.render({ id: 8, kind: 'message', title: '未完成', message: '等待超时，请返回后重试。' });
  assert.equal(p.document.getElementById('busy').hidden, true);
  assert.ok(!p.document.querySelector('.primary').disabled);
  p.click(p.document.querySelector('.primary'));
  assert.equal(p.document.getElementById('busy-text').textContent, '正在处理，请稍候');
});

test('HTML list renders all candidates without native sheets or pagination', () => {
  const p = page();
  p.render({ kind: 'list', title: '选择班次', items: Array.from({ length: 13 }, (_, i) => ({ label: String(i), time: '08:30', date: '2026-11-24', name: '线路 ' + i, meta: '余票 8' })) });
  const cards = p.document.querySelectorAll('.card'); assert.equal(cards.length, 13);
  p.click(cards[12]); assert.equal(p.answers[0].value, 12);
});

test('HTML confirmation is explicit and cancel never approves', () => {
  const p = page();
  p.render({ kind: 'confirm', title: '确认预约？', message: '线路\n日期', action: '确认预约' });
  assert.equal(p.answers.length, 0);
  p.click(p.document.querySelector('.secondary')); assert.equal(p.answers[0].action, 'cancel');
  p.render({ kind: 'confirm', title: '确认预约？', message: '线路\n日期', action: '确认预约' });
  p.click(p.document.querySelector('.primary')); assert.equal(p.answers[1].action, 'confirm');
});

test('HTML credential form hides password and clears both fields immediately after submit', () => {
  const p = page();
  p.render({ kind: 'credentials', title: '登录', username: 'student' });
  const username = p.document.getElementById('username'), password = p.document.getElementById('password');
  assert.equal(password.type, 'password'); assert.equal(password.value, '');
  username.value = ' student '; password.value = ' p@ss word ';
  const form = p.document.querySelector('form'); form.reportValidity = () => true;
  form.dispatchEvent(new p.window.Event('submit', { cancelable: true }));
  assert.equal(p.answers[0].value.username, 'student'); assert.equal(p.answers[0].value.password, ' p@ss word ');
  assert.equal(username.value, ''); assert.equal(password.value, '');
  p.render({ kind: 'message', title: '完成', message: '登录完成' });
  assert.equal(p.document.querySelector('input'), null);
});

test('cancel and page dismissal clear entered secrets without submitting them', () => {
  for (const action of ['cancel', 'close']) {
    const p = page(); p.render({ kind: 'credentials', title: '登录', username: 'student' });
    const password = p.document.getElementById('password'); password.value = 'sensitive';
    if (action === 'cancel') p.click(p.document.querySelector('.secondary')); else p.window.Marchkov.close();
    assert.equal(password.value, ''); assert.equal(p.answers[0].value, undefined);
    assert.equal(p.answers[0].action, action === 'cancel' ? 'cancel' : 'closed');
  }
});

test('HTML date and verification forms retain input types and submit values', () => {
  for (const inputType of ['date', 'text']) {
    const p = page(); p.render({ kind: 'input', title: '输入', inputType, value: inputType === 'date' ? '2026-11-24' : '' });
    const input = p.document.querySelector('input'); assert.equal(input.type, inputType);
    input.value = inputType === 'date' ? '2026-11-25' : '012345';
    const form = p.document.querySelector('form'); form.reportValidity = () => true;
    form.dispatchEvent(new p.window.Event('submit', { cancelable: true }));
    assert.equal(p.answers[0].value, inputType === 'date' ? '2026-11-25' : '012345');
  }
});

test('HTML renders untrusted server text as text, including confirmation and route names', () => {
  const attack = '<img src=x onerror=alert(1)><script>bad()</script>';
  const p = page();
  p.render({ kind: 'confirm', title: attack, message: attack, action: '确认' });
  assert.equal(p.document.querySelector('#content img'), null); assert.equal(p.document.querySelector('#content script'), null);
  assert.equal(p.document.querySelector('h1').textContent, attack);
  p.render({ kind: 'list', title: '选择', items: [{ time: '08:30', date: '2026-11-24', name: attack, meta: attack }] });
  assert.equal(p.document.querySelector('#content img'), null);
});

test('QR screen keeps its SVG background if the local HDR image fails and clears both when leaving', () => {
  const p = page();
  p.render({ kind: 'qr', codeType: '乘车码', name: '线路', date: '2026-11-24', time: '08:30', fetchedAt: '08:00', svg: '<svg viewBox="0 0 10 10"><rect width="100%" height="100%" fill="white"/><path d="M2 2h6v6z" fill="black"/></svg>' });
  assert.equal(p.document.body.classList.contains('qr-page'), true);
  assert.equal(p.document.documentElement.classList.contains('qr-viewport'), true);
  assert.equal(p.document.body.textContent.includes('屏幕已调至最大亮度'), false);
  const qr = p.document.querySelector('.qr');
  const white = qr.querySelector('img');
  assert.equal(qr.querySelector('rect').getAttribute('fill'), 'white');
  assert.equal(qr.classList.contains('hdr-ready'), false);
  white.dispatchEvent(new p.window.Event('error'));
  assert.equal(qr.classList.contains('hdr-ready'), false);
  p.click(p.document.querySelector('.primary')); assert.equal(p.answers[0].action, 'confirm');
  p.render({ kind: 'message', title: '返回', message: '已收起' });
  assert.equal(p.document.body.classList.contains('qr-page'), false); assert.equal(p.document.querySelector('svg'), null);
  assert.equal(p.document.documentElement.classList.contains('qr-viewport'), false);
  assert.equal(p.document.querySelector('.qr-hdr-white'), null);
});

test('QR screen enables the embedded white JPEG with an SDR base and HDR gain map after it loads', () => {
  const p = page();
  p.render({ kind: 'qr', codeType: '临时码', svg: '<svg><rect fill="white"/><path fill="black"/></svg>' });
  const qr = p.document.querySelector('.qr');
  const white = qr.firstElementChild;
  assert.equal(white.alt, '');
  assert.match(white.src, /^data:image\/jpeg;base64,/);
  const jpeg = Buffer.from(white.src.split(',')[1], 'base64');
  assert.deepEqual(jpeg.subarray(0, 2), Buffer.from([0xff, 0xd8]));
  assert.ok(jpeg.includes('<HDRToneMap:BaseRenditionIsHDR>0</HDRToneMap:BaseRenditionIsHDR>'));
  assert.ok(jpeg.includes('urn:com:apple:photo:2020:aux:hdrgainmap'));
  white.dispatchEvent(new p.window.Event('load'));
  assert.equal(qr.classList.contains('hdr-ready'), true);
  assert.equal(qr.querySelector('path').getAttribute('fill'), 'black');
});

test('QR HDR control switches between the gain-map image and the original SVG white', () => {
  const p = page();
  const model = { kind: 'qr', svg: '<svg><rect fill="white"/><path fill="black"/></svg>' };
  p.render(model);
  const toggle = () => p.document.querySelector('.qr-hdr-toggle');
  assert.equal(toggle().textContent, '关闭 HDR');
  p.click(toggle());
  assert.equal(p.answers[0].action, 'toggle-hdr');
  p.render({ ...model, hdrEnabled: false });
  assert.equal(p.document.querySelector('.qr img'), null);
  assert.equal(p.document.querySelector('.qr rect').getAttribute('fill'), 'white');
  assert.equal(toggle().textContent, '开启 HDR');
  p.click(toggle());
  assert.equal(p.answers[1].action, 'toggle-hdr');
});

test('first screen renders without a callback and an early tap is queued', () => {
  const p = page();
  assert.equal(p.window.Marchkov.render({ id: 8, kind: 'confirm', title: '确认预约？', action: '确认预约' }).ok, true);
  assert.equal(p.document.querySelector('h1').textContent, '确认预约？');
  p.click(p.document.querySelector('.primary'));
  assert.equal(p.answers.length, 1); assert.equal(p.answers[0].id, 8); assert.equal(p.answers[0].action, 'confirm');
});

test('rendering failure returns immediately and leaves a visible diagnostic', () => {
  const p = page();
  const result = p.window.Marchkov.render({ id: 8, kind: 'home', items: null });
  assert.equal(result.ok, false);
  assert.match(p.document.getElementById('content').textContent, /UI-RENDER/);
});

test('closing bridge does not erase the last visible page', () => {
  const p = page(); p.render({ kind: 'message', title: '可见页面', message: '内容' });
  assert.equal(p.window.Marchkov.close(), true);
  assert.match(p.document.getElementById('content').textContent, /可见页面/);
});

test('WKWebView bridge methods always return primitive JSON-safe values without undefined fields', () => {
  const p = page(); p.render({ kind: 'confirm', title: '确认？', action: '确认' });
  assert.equal(p.window.Marchkov.takeEvent(), '');
  p.click(p.document.querySelector('.primary'));
  assert.equal(p.window.Marchkov.setStatus('重试中'), true);
  const raw = p.window.Marchkov.takeEvent();
  assert.equal(typeof raw, 'string');
  const parsed = JSON.parse(raw);
  assert.equal(parsed.action, 'confirm');
  assert.equal('value' in parsed, false);
  // Polling again after an event was already popped reports stalled so the host can recover.
  assert.deepEqual(JSON.parse(p.window.Marchkov.takeEvent()), { action: 'stalled' });
});
