const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { Vault, Transport, ScriptableUI, Controller, withTimeout } = require('../src/marchkov.js');

const flush = () => new Promise(resolve => setImmediate(resolve));
function clock() {
  const timers = [];
  return {
    schedule(ms, repeats, callback) {
      assert.equal(repeats, false);
      const t = { ms, active: true, callback, invalidate() { this.active = false; } };
      timers.push(t); return t;
    },
    fire(ms) {
      const t = timers.find(t => t.active && t.ms === ms);
      assert.ok(t, 'Expected active timer for ' + ms);
      t.active = false; t.callback();
    },
    active: () => timers.filter(t => t.active),
  };
}
const readURL = 'https://wproc.pku.edu.cn/site/reservation/list-page?hall_id=1';
function network(factory, options = {}) {
  const timers = clock(); let stored = null, notices = 0;
  const vault = new Vault({ read: () => stored, write: value => { stored = value; } });
  const transport = new Transport(vault, factory, {
    timerFactory: timers.schedule, onRetry: async () => { notices++; }, ...options,
  });
  return { timers, vault, transport, notices: () => notices };
}

test('deadline cleans up on success, rejection and a permanently pending operation', async () => {
  const timers = clock();
  assert.equal(await withTimeout(async () => 42, 12000, timers.schedule), 42);
  assert.equal(timers.active().length, 0);
  await assert.rejects(withTimeout(async () => { throw Error('failed'); }, 12000, timers.schedule), /failed/);
  assert.equal(timers.active().length, 0);
  const pending = withTimeout(() => new Promise(() => {}), 12000, timers.schedule);
  const rejected = assert.rejects(pending, e => e.code === 'TIMEOUT');
  timers.fire(12000); await rejected;
  assert.equal(timers.active().length, 0);
});

test('hung read retries once; late first response cannot overwrite new cookies', async () => {
  let attempts = 0, late;
  const n = network(() => ({
    async loadString() {
      if (++attempts === 1) {
        await new Promise(resolve => { late = resolve; });
        this.response = { statusCode: 200, headers: { 'set-cookie': 'session=old; Path=/' } };
        return 'old-result';
      }
      this.response = { statusCode: 200, headers: { 'set-cookie': 'session=new; Path=/' } };
      return 'new-result';
    },
  }));
  const result = n.transport.send(readURL);
  await flush(); n.timers.fire(12000); await flush();
  assert.equal(n.notices(), 1); n.timers.fire(500);
  assert.equal(await result, 'new-result');
  late(); await flush();
  assert.equal(n.transport.jar.header(readURL), 'session=new');
  assert.equal(n.vault.data.cookies[0].value, 'new');
  assert.equal(attempts, 2); assert.equal(n.timers.active().length, 0);
});

test('two permanently hung reads return a timeout instead of waiting forever', async () => {
  let attempts = 0;
  const n = network(() => ({ loadString() { attempts++; return new Promise(() => {}); } }));
  const rejected = assert.rejects(n.transport.send(readURL), e => e.code === 'TIMEOUT');
  await flush(); n.timers.fire(12000); await flush(); n.timers.fire(500);
  await flush(); n.timers.fire(12000); await rejected;
  assert.equal(attempts, 2); assert.equal(n.notices(), 1);
  assert.equal(n.timers.active().length, 0);
});

test('network and gateway errors retry reads, but authentication and business errors do not', async () => {
  for (const failure of ['network', 502, 503, 504, 401, 'business']) {
    let attempts = 0;
    const n = network(() => ({
      async loadString() {
        attempts++;
        if (attempts === 1 && failure === 'network') throw Error('offline');
        this.response = { statusCode: attempts === 1 && typeof failure === 'number' ? failure : 200, headers: {} };
        return JSON.stringify({ e: failure === 'business' ? 9 : 0 });
      },
    }));
    const result = n.transport.json(readURL).catch(error => error);
    await flush();
    if (failure === 'network' || [502, 503, 504].includes(failure)) n.timers.fire(500);
    const value = await result;
    assert.equal(attempts, failure === 401 || failure === 'business' ? 1 : 2);
    if (failure === 401) assert.equal(value.code, 'AUTH');
    if (failure === 'business') assert.equal(value.e, 9);
  }
});

test('writes, SMS sends, temporary codes and one-time token exchanges never auto-retry', async () => {
  for (const [url, method] of [
    ['https://wproc.pku.edu.cn/site/reservation/launch', 'POST'],
    ['https://wproc.pku.edu.cn/site/reservation/single-time-cancel', 'POST'],
    ['https://iaaa.pku.edu.cn/iaaa/oauthlogin.do', 'POST'],
    ['https://iaaa.pku.edu.cn/iaaa/sendSMSCode.do', 'GET'],
    ['https://wproc.pku.edu.cn/site/login/cas-login?token=example', 'GET'],
    ['https://wproc.pku.edu.cn/site/reservation/get-sign-qrcode?type=1', 'GET'],
  ]) {
    let attempts = 0;
    const n = network(() => ({ loadString() { attempts++; return new Promise(() => {}); } }));
    const rejected = assert.rejects(n.transport.send(url, method), e => e.code === 'TIMEOUT');
    await flush(); n.timers.fire(12000); await rejected;
    assert.equal(attempts, 1); assert.equal(n.notices(), 0);
  }
});

test('closing the UI during retry delay prevents the second request', async () => {
  let closed = false, attempts = 0;
  const n = network(() => ({ async loadString() { attempts++; throw Error('offline'); } }), { isClosed: () => closed });
  const rejected = assert.rejects(n.transport.send(readURL), e => e.code === 'CANCEL');
  await flush(); closed = true; n.timers.fire(500); await rejected;
  assert.equal(attempts, 1);
});

test('timed-out booking stays protected even when its response arrives later', async () => {
  let late, attempts = 0;
  const n = network(() => ({ async loadString() {
    attempts++; await new Promise(resolve => { late = resolve; });
    this.response = { statusCode: 200, headers: {} }; return '{}';
  } }));
  const trip = { key: 'example', name: '线路', date: '2026-11-24', time: '08:30', departure: 1000, margin: 1 };
  const c = new Controller({ launch: () => n.transport.send('https://wproc.pku.edu.cn/site/reservation/launch', 'POST') },
    { confirm: async () => true }, n.vault, () => 0);
  const rejected = assert.rejects(c.handleTrip(trip), e => e.code === 'UNCERTAIN');
  await flush(); n.timers.fire(12000); await rejected;
  late(); await flush();
  assert.equal(n.vault.hasPending(trip), true); assert.equal(attempts, 1);
});

test('stalled HTML event evaluation reloads the same page without accepting a late confirmation', async () => {
  const timers = clock(); let loads = 0, reads = 0, late, model, dismiss;
  const view = {
    async loadHTML() { loads++; },
    present() { return new Promise(resolve => { dismiss = resolve; }); },
    async evaluateJavaScript(source) {
      if (source.startsWith('Boolean(')) return true;
      if (source === 'window.Marchkov.close()') return true;
      if (source === 'window.Marchkov.takeEvent()') {
        if (++reads <= 2) return new Promise(resolve => { late = () => resolve(JSON.stringify({ id: 1, action: 'confirm' })); });
        return JSON.stringify({ id: model.id, action: 'cancel' });
      }
      return vm.runInNewContext(source, { window: { Marchkov: { render(value) { model = value; return { ok: true }; } } } });
    },
  };
  const ui = new ScriptableUI({ view, html: '', brightness: { restore() {} }, timerFactory: timers.schedule, deadlineTimerFactory: timers.schedule });
  const result = ui.confirm('确认预约？', '线路', '确认');
  await flush(); timers.fire(100); await flush(); timers.fire(8000); await flush();
  // First timeout probes once without reloading; second consecutive timeout reloads.
  assert.equal(loads, 1);
  timers.fire(100); await flush(); timers.fire(8000); await flush();
  assert.equal(loads, 2); assert.equal(model.id, 2);
  late(); await flush(); timers.fire(100);
  assert.equal(await result, false);
  dismiss(); await ui.finish(); assert.equal(timers.active().length, 0);
});

test('repeated iOS background suspension timeouts keep the live page without wiping inputs or failing UI-BRIDGE', async () => {
  const timers = clock(); let loads = 0, reads = 0, model, dismiss;
  const view = {
    async loadHTML() { loads++; },
    present() { return new Promise(resolve => { dismiss = resolve; }); },
    async evaluateJavaScript(source) {
      if (source.startsWith('Boolean(')) return true;
      if (source === 'window.Marchkov.close()') return true;
      if (source === 'window.Marchkov.takeEvent()') {
        reads++;
        // Simulate three separate background suspensions on the same page.
        if (reads === 1 || reads === 3 || reads === 5) return new Promise(() => {});
        if (reads === 6) return JSON.stringify({ id: model.id, action: 'submit', value: '123456' });
        return '';
      }
      return vm.runInNewContext(source, { window: { Marchkov: { render(value) { model = value; return { ok: true }; } } } });
    },
  };
  const ui = new ScriptableUI({ view, html: '', brightness: { restore() {} }, timerFactory: timers.schedule, deadlineTimerFactory: timers.schedule });
  const result = ui.input('短信验证码', '请输入验证码');
  for (let i = 0; i < 3; i++) {
    await flush(); timers.fire(100); await flush(); timers.fire(8000);
    await flush(); timers.fire(100);
  }
  assert.equal(await result, '123456');
  assert.equal(loads, 1);
  assert.equal(ui.failed, undefined);
  dismiss(); await ui.finish(); assert.equal(timers.active().length, 0);
});

test('generated app returns from permanently hung reads to an actionable error page and home', async () => {
  let homeCount = 0, requests = 0, completed = false;
  const messages = [], statuses = [];
  let stored = JSON.stringify({ username: 'example', pending: {}, cookies: [] });
  class View {
    async loadHTML() {}
    present() { return new Promise(resolve => { this.dismiss = resolve; }); }
    async evaluateJavaScript(source) {
      if (source.startsWith('Boolean(')) return true;
      if (source === 'window.Marchkov.close()') return;
      if (source === 'window.Marchkov.takeEvent()') {
        if (this.model.kind === 'home') {
          if (homeCount++ === 0) return { id: this.model.id, action: 'select', value: 2 };
          this.dismiss(); return;
        }
        assert.equal(this.model.kind, 'message');
        messages.push(this.model.message);
        return { id: this.model.id, action: 'confirm' };
      }
      return vm.runInNewContext(source, { window: { Marchkov: {
        render: model => { this.model = model; return { ok: true }; },
        setStatus: message => { statuses.push(message); },
      } } });
    }
  }
  const sandbox = {
    config: { runsInApp: true }, WebView: View,
    Device: { screenBrightness() { throw Error('Unexpected QR'); } },
    Keychain: { contains: () => true, get: () => stored, set: (_, value) => { stored = value; } },
    Timer: { schedule(ms, repeats, callback) {
      let active = true;
      // The 8-second UI watchdog remains pending; actual requests never resolve.
      if (ms !== 8000) setImmediate(() => { if (active) callback(); });
      return { invalidate() { active = false; } };
    } },
    Request: class { loadString() { requests++; return new Promise(() => {}); } },
    Script: { complete() { completed = true; } },
  };
  await vm.runInNewContext('(async () => {' + fs.readFileSync('Marchkov.js', 'utf8') + '})()', sandbox);
  assert.equal(requests, 2); assert.equal(statuses.length, 1);
  assert.equal(messages.length, 1); assert.match(messages[0], /超时/);
  assert.equal(homeCount, 2); assert.equal(completed, true);
});
