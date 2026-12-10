const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { parseHTML } = require('linkedom');
const {
  AppError, BusinessError, CookieJar, Vault, Transport, Auth, API, Controller,
  normalizeSchedules, normalizeReservations, matchingReservations, nearby,
  beijingDate, normalizeDate, form, resolveRedirect,
  ScreenBrightness, ScriptableUI, readTimetable, settledReads,
} = require('../src/marchkov.js');
const NOW = Date.parse('2026-11-24T08:00:00+08:00');
const slot = (time = '08:30', extra = {}) => ({ date: '2026-11-24', yaxis: time, time_id: 11, sub_id: 0, row: { margin: 8 }, ...extra });
const route = (id = 2, name = '新燕园校区→燕园校区', slots = [slot()]) => ({ id, name, table: { a: slots } });
const trip = () => normalizeSchedules([route()])[0];
const reservation = () => ({ id: '10', dataId: '20', name: trip().name, date: trip().date, time: trip().time, resourceId: '2' });
function memoryVault(initial = {}) {
  let stored = JSON.stringify({ cookies: [], pending: {}, ...initial });
  const store = { read: () => stored, write: s => { stored = s; } };
  return { vault: new Vault(store), reload: () => new Vault(store), stored: () => stored };
}
function setup(options = {}) {
  const calls = [];
  const { vault, reload } = memoryVault({ username: 'test-account' });
  const api = {
    reservations: async () => { calls.push('reservations'); return []; },
    schedules: async () => { calls.push('schedules'); return [trip()]; },
    launch: async t => { calls.push(['launch', t]); return { id: 10, hall_appointment_data_id: 20 }; },
    qr: async r => { calls.push(['qr', r]); return 'test-code'; },
    temporary: async t => { calls.push(['temp', t]); return 'temporary-code'; },
    cancel: async r => { calls.push(['cancel', r]); },
    ...options.api,
  };
  const ui = {
    confirm: async (...args) => { calls.push(['confirm', ...args]); return options.confirm === undefined ? true : options.confirm; },
    choose: async (title, message, items) => { calls.push(['choose', title]); return options.chooseCancel ? null : items[items.length - 1]; },
    showQR: async (...args) => { calls.push(['showQR', ...args]); },
    message: async (...args) => { calls.push(['message', ...args]); },
    ...options.ui,
  };
  return { api, ui, vault, reload, calls, controller: new Controller(api, ui, vault, options.now || (() => NOW)) };
}
const writes = calls => calls.filter(c => Array.isArray(c) && c[0] === 'launch');

test('timetable dates and reservations start in parallel and duplicate dates are fetched once', async () => {
  const started = [], release = [];
  const deferred = (name, result) => {
    started.push(name);
    return new Promise(resolve => release.push(() => resolve(result)));
  };
  const result = readTimetable({
    schedules: date => deferred(date, [trip()]),
    reservations: () => deferred('reservations', [reservation()]),
  }, ['2026-11-24', '2026-11-25', '2026-11-24']);
  assert.deepEqual(started, ['2026-11-24', '2026-11-25', 'reservations']);
  release.forEach(resolve => resolve());
  assert.deepEqual(await result, { trips: [trip()], reservations: [reservation()] });
});

test('failed parallel reads drain before reauthentication can replace cookies', async () => {
  let release, finished = false;
  const request = new Promise(resolve => { release = resolve; });
  const result = settledReads([Promise.reject(new AppError('expired', 'AUTH')), request])
    .catch(error => { finished = true; return error; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(finished, false);
  release([]);
  assert.equal((await result).code, 'AUTH');
});

test('unchanged Keychain data is not rewritten, but changes and failed writes remain durable', () => {
  let writes = 0, fail = false;
  const v = new Vault({ read: () => JSON.stringify({ cookies: [], pending: {} }), write: () => {
    writes++;
    if (fail) throw Error('Keychain unavailable');
  } });
  v.save(); assert.equal(writes, 0);
  v.data.password = 'example'; v.save(); v.save(); assert.equal(writes, 1);
  v.data.cookies = [{ host: 'wproc.pku.edu.cn', path: '/', name: 'session', value: 'new' }];
  fail = true; assert.throws(() => v.save(), /Keychain unavailable/);
  fail = false; v.save(); v.save(); assert.equal(writes, 3);
  v.markPending(trip()); assert.equal(writes, 4);
  v.clearPending(trip()); assert.equal(writes, 5);
});

test('all table columns are parsed, normalized, deduplicated and sorted', () => {
  const r = route(); r.table.b = [slot('9:00', { time_id: '12', date: undefined, abscissa: '2026-11-24' }), slot(), slot('07:30', { time_id: 13 })];
  assert.deepEqual(normalizeSchedules([r]).map(t => t.time), ['07:30', '08:30', '09:00']);
});
test('same time with different routes or periods remains selectable', () => {
  assert.equal(normalizeSchedules([route(), route(4), route(2, '线路', [slot('08:30', { time_id: 12 })])]).length, 3);
});
test('invalid dates/times/IDs/sub-resources are not booked', () => {
  const list = normalizeSchedules([route(2, '路线', [slot('24:00'), slot('12:60'), slot('08:30', { date: '2026-02-30' }), slot('08:30', { time_id: 'bad' }), slot('08:30', { sub_id: 1 })])]);
  assert.equal(list.length, 0);
  assert.equal(normalizeDate('2026-02-30'), null);
});
test('Beijing time and nearby window work across midnight independently of device timezone', () => {
  const now = Date.parse('2026-11-24T23:55:00+08:00');
  assert.equal(beijingDate(now + 60 * 60000), '2026-11-25');
  const buses = normalizeSchedules([route(2, '路线', [slot('23:50'), slot('00:20', { date: '2026-11-25', time_id: 12 }), slot('01:00', { date: '2026-11-25', time_id: 13 })])]);
  assert.equal(nearby(buses, now).length, 2);
});
test('reservation matches require full date and resource identity', () => {
  assert.equal(matchingReservations(trip(), [reservation()]).length, 1);
  assert.equal(matchingReservations(trip(), [{ ...reservation(), date: '2026-11-25' }, { ...reservation(), resourceId: '4' }]).length, 0);
  assert.equal(normalizeReservations([{ id: 10, status: 7, hall_appointment_data_id: 20, appointment_tim: '2026-11-24 8:30:00 ', resource_name: '路线' }], NOW)[0].time, '08:30');
});
test('malformed current reservations fail closed rather than appearing empty', () => {
  assert.throws(() => normalizeReservations([{ id: 1 }]), /预约记录/);
  assert.throws(() => normalizeReservations([{ id: 1, status: 7, hall_appointment_data_id: 2, appointment_tim: 'bad' }], NOW), /预约时间/);
  assert.throws(() => normalizeReservations([{ id: 1, status: 7, appointment_tim: '2026-11-24 08:30' }], NOW), /预约记录缺少标识/);
});
test('non-bus hall and time-range reservations are ignored without failing bus queries', () => {
  const list = normalizeReservations([
    { id: 1, hall_id: 5, appointment_tim: '2026-11-24 14:00-16:00', resource_name: '研讨室' },
    { id: 2, status: 7, hall_appointment_data_id: 3, appointment_tim: '2026-11-24 14:00~16:00', resource_name: '体育馆' },
    { id: 10, status: 7, hall_id: 1, hall_appointment_data_id: 20, appointment_tim: '2026-11-24 08:30', resource_name: '新燕园校区→燕园校区' },
  ], NOW);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, '10');
});
test('recent reservations require status 7 and a strictly future Beijing departure', () => {
  const record = { id: 10, status: 7, hall_id: 1, periodList: [{ id: 20 }], appointment_tim: '2026-11-24 08:30' };
  const list = normalizeReservations([
    record,
    { ...record, id: 11, status: '7', status_name: '未签到' },
    { ...record, id: 12, status: 2 },
    { ...record, id: 13, status: 0 },
    { ...record, id: 14, appointment_tim: '2026-11-24 08:00' },
    { ...record, id: 15, appointment_tim: '2026-11-23 08:30', periodList: [] },
  ], NOW);
  assert.deepEqual(list.map(r => [r.id, r.dataId]), [['10', '20'], ['11', '20']]);
});
test('status=0 reservations supply period IDs for QR and cancellation without rebooking', async () => {
  const requests = [];
  const api = new API({ json: async (url, method, body) => {
    requests.push({ url: new URL(url), method, body });
    if (url.includes('my-list-time')) return { e: 0, d: { data: [{
      id: 10, status: 7, status_name: '未签到', hall_id: 1, resource_id: 2,
      resource_name: trip().name, appointment_tim: '2026-11-24 08:30',
      periodList: [{ id: 20 }], hall_appointment_data_id: 99,
    }] } };
    if (url.includes('get-sign-qrcode')) return { e: 0, d: { code: 'reserved-code' } };
    if (url.includes('single-time-cancel')) return { e: 0, d: {} };
    assert.fail('Unexpected request: ' + url);
  } }, () => NOW);
  const items = await api.reservations();
  assert.deepEqual(items, [reservation()]);
  const s = setup();
  s.controller.api = api;
  await s.controller.handleTrip({ ...trip(), margin: 0 }, items);
  assert.equal(s.calls.find(c => c[0] === 'showQR')[1], 'reserved-code');
  await api.cancel(items[0]);
  assert.equal(requests[1].url.searchParams.get('id'), '10');
  assert.equal(requests[1].url.searchParams.get('hall_appointment_data_id'), '20');
  assert.equal(requests[2].body['data_id[0]'], '20');
  assert.equal(requests.length, 3);
});
test('recent reservation query uses the Beijing date window across year boundaries', async () => {
  let query;
  const api = new API({ json: async url => {
    query = new URL(url).searchParams;
    return { e: 0, d: { data: [] } };
  } }, () => Date.parse('2026-12-31T16:01:00Z'));
  await api.reservations();
  assert.deepEqual(Object.fromEntries(query), {
    p: '1', page_size: '0', status: '0', sort_time: 'true', sort: 'desc',
    date_sta: '2027-01-01', date_end: '2027-01-07',
  });
});
test('single match still requires confirmation; decline causes no mutation', async () => {
  const s = setup({ confirm: false }); await s.controller.selectTrip([trip()], []);
  assert.equal(writes(s.calls).length, 0);
  assert.equal(s.calls.filter(c => c[0] === 'confirm').length, 1);
});
test('multiple matches require selection, and cancellation submits nothing', async () => {
  const s = setup({ chooseCancel: true });
  await s.controller.selectTrip([trip(), { ...trip(), resourceId: '4' }], []);
  assert.equal(s.calls[0][0], 'choose'); assert.equal(writes(s.calls).length, 0);
});
test('selection alone is insufficient: selected route still needs a final confirmation', async () => {
  const second = normalizeSchedules([route(4, '另一条线路')])[0];
  const s = setup({ api: { schedules: async () => [trip(), second] } });
  await s.controller.selectTrip([trip(), second], []);
  assert.equal(s.calls[0][0], 'choose');
  const confirmation = s.calls.find(c => c[0] === 'confirm');
  assert.match(confirmation[2], /另一条线路/);
  assert.equal(writes(s.calls).length, 1); assert.equal(writes(s.calls)[0][1].resourceId, '4');
});
test('existing reservation retrieves QR without booking, even with zero seats', async () => {
  const s = setup({ api: { reservations: async () => [reservation()] } });
  await s.controller.handleTrip({ ...trip(), margin: 0 }, [reservation()]);
  assert.equal(writes(s.calls).length, 0); assert.ok(s.calls.some(c => c[0] === 'qr'));
});
test('confirmation submits displayed trip without rechecking schedules or reservations', async () => {
  const s = setup({ ui: { confirm: async () => {
    assert.deepEqual(s.calls, []);
    return true;
  } } });
  await s.controller.selectTrip([trip()], []);
  assert.deepEqual(s.calls.map(c => c[0]), ['launch', 'qr', 'showQR']);
});
test('server rejection of stale availability falls back without automatic refresh or retry', async () => {
  let attempts = 0;
  const s = setup({ api: { launch: async () => { attempts++; throw new BusinessError('余票不足', '9'); } } });
  await assert.rejects(s.controller.selectTrip([trip()], []), /余票不足/);
  assert.equal(attempts, 1);
  assert.equal(s.calls.includes('schedules'), false);
  assert.equal(s.calls.includes('reservations'), false);
  assert.equal(s.vault.hasPending(trip()), false);
});
test('departure while confirmation is open does not submit', async () => {
  let now = NOW;
  const s = setup({ now: () => now, ui: { confirm: async () => { now = trip().departure; return true; } } });
  await assert.rejects(s.controller.handleTrip(trip()), /已发车/); assert.equal(writes(s.calls).length, 0);
});
test('ambiguous network failure persists protection across script restarts', async () => {
  const s = setup({ api: { launch: async () => { throw new AppError('timeout', 'NETWORK'); } } });
  await assert.rejects(s.controller.handleTrip(trip()), /结果未能确认/);
  assert.equal(s.reload().hasPending(trip()), true);
  const restarted = new Controller(s.api, s.ui, s.reload(), () => NOW);
  await assert.rejects(restarted.handleTrip(trip()), /待核实/);
});
test('definitive business rejection clears protection without retrying', async () => {
  let attempts = 0;
  const s = setup({ api: { launch: async () => { attempts++; throw new BusinessError('已满', '9'); } } });
  await assert.rejects(s.controller.handleTrip(trip()), /已满/);
  assert.equal(attempts, 1); assert.equal(s.vault.hasPending(trip()), false);
});
test('successful booking with QR failure reports success and never rebooks', async () => {
  const s = setup({ api: { qr: async () => { throw new AppError('network'); } } });
  await s.controller.handleTrip(trip());
  assert.equal(writes(s.calls).length, 1);
  assert.ok(s.calls.some(c => c[0] === 'message' && c[1] === '预约已成功'));
});
test('launch without returned IDs matches the complete reservation date', async () => {
  const s = setup({ api: { launch: async () => ({}), reservations: async () => [{ ...reservation(), date: '2026-11-25' }, reservation()] } });
  await s.controller.handleTrip(trip());
  assert.equal(s.calls.find(c => c[0] === 'qr')[1].date, '2026-11-24');
});
test('temporary code requires consent and never launches a reservation', async () => {
  const t = { ...trip(), time: '07:55', departure: NOW - 5 * 60000 };
  const s = setup(); await s.controller.handleTrip(t);
  assert.equal(writes(s.calls).length, 0); assert.equal(s.calls.filter(c => c[0] === 'temp').length, 1);
  const declined = setup({ confirm: false }); await declined.controller.handleTrip(t);
  assert.equal(declined.calls.filter(c => c[0] === 'temp').length, 0);
});
test('previous day temporary code is never requested with the date-less API', async () => {
  const now = Date.parse('2026-11-25T00:02:00+08:00');
  const s = setup({ now: () => now });
  await assert.rejects(s.controller.handleTrip({ ...trip(), time: '23:58', departure: now - 4 * 60000 }), /临时码/);
});
test('cancel reservation has its own confirmation', async () => {
  const s = setup({ confirm: false, api: { reservations: async () => [reservation()] } });
  await s.controller.myReservations(); assert.equal(s.calls.filter(c => c[0] === 'cancel').length, 0);
});
test('reentrant requests cannot double submit while a prompt is open', async () => {
  let release;
  const prompt = new Promise(resolve => { release = resolve; });
  const s = setup({ ui: { confirm: () => prompt } });
  const first = s.controller.handleTrip(trip());
  await s.controller.handleTrip(trip()); release(true); await first;
  assert.equal(writes(s.calls).length, 1);
});
test('pending records remain isolated by account and survive credential clearing', () => {
  const { vault } = memoryVault({ username: 'alice', password: 'secret' });
  vault.markPending(trip()); vault.forget();
  assert.equal(vault.data.password, undefined);
  vault.data.username = 'bob'; assert.equal(vault.hasPending(trip()), false);
  vault.data.username = 'alice'; assert.equal(vault.hasPending(trip()), true);
});

test('cookie jar retains HttpOnly cookies and restricts host/path', () => {
  const jar = new CookieJar();
  jar.absorb('https://iaaa.pku.edu.cn/iaaa/oauth.jsp', { cookies: [{ name: 'JSESSIONID', value: 'iaaa', domain: 'iaaa.pku.edu.cn', path: '/iaaa', httpOnly: true }] });
  assert.equal(jar.header('https://iaaa.pku.edu.cn/iaaa/oauthlogin.do'), 'JSESSIONID=iaaa');
  assert.equal(jar.header('https://iaaa.pku.edu.cn/iaaa-other'), '');
  assert.equal(jar.header('https://wproc.pku.edu.cn/site/reservation/launch'), '');
});
test('cookie expiry, combined headers and rotation are respected', () => {
  const jar = new CookieJar(); const url = 'https://wproc.pku.edu.cn/site/login/cas-login';
  jar.absorb(url, { headers: { 'Set-Cookie': 'session=old; Path=/; Expires=Wed, 01 Dec 2038 00:00:00 GMT, other=2; Path=/' } });
  assert.equal(jar.header(url), 'session=old; other=2');
  jar.absorb(url, { headers: { 'set-cookie': 'session=new; Path=/' } });
  assert.match(jar.header(url), /session=new/);
  jar.absorb(url, { cookies: [{ name: 'session', value: '', path: '/' }], headers: { 'set-cookie': 'session=; Path=/; Max-Age=0' } });
  assert.equal(jar.header(url), 'other=2');
  jar.absorb(url, { headers: { 'set-cookie': 'other=deleted; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT' } });
  assert.equal(jar.header(url), '');
});
test('redirects cannot leak auth cookies/token to arbitrary hosts or insecure HTTP', () => {
  const url = 'https://wproc.pku.edu.cn/site/login/cas-login';
  for (const target of ['https://evil.test/', 'http://wproc.pku.edu.cn/', '//evil.test/', 'https://wproc.pku.edu.cn.evil.test/']) {
    assert.throws(() => resolveRedirect(url, target));
  }
  assert.equal(resolveRedirect(url, '/v2/site/index'), 'https://wproc.pku.edu.cn/v2/site/index');
});
test('transport manually follows redirects, retains cookies, and stores only WProc cookies', async () => {
  const { vault } = memoryVault(); const calls = [];
  const t = new Transport(vault, url => ({
    async loadString() {
      calls.push({ url, headers: this.headers });
      assert.equal(this.onRedirect({}), null);
      this.response = calls.length === 1 ? { statusCode: 302, headers: { Location: '/v2/site/index', 'Set-Cookie': 'session=test; Path=/; HttpOnly' } } : { statusCode: 200 };
      return 'ok';
    },
  }));
  t.jar.absorb('https://iaaa.pku.edu.cn/iaaa/oauth.jsp', { headers: { 'set-cookie': 'JSESSIONID=secret; Path=/' } });
  await t.send('https://wproc.pku.edu.cn/site/login/cas-login', 'GET', null, true);
  assert.equal(calls[1].headers.Cookie, 'session=test');
  assert.equal(vault.data.cookies.length, 1); assert.equal(vault.data.cookies[0].host, 'wproc.pku.edu.cn');
});
test('API uses POST forms for booking and cancel, accepts numeric/string e', async () => {
  const calls = [];
  const api = new API({ json: async (...args) => { calls.push(args); return { e: '0', d: {} }; } });
  await api.launch(trip()); await api.cancel(reservation());
  assert.equal(calls[0][1], 'POST');
  assert.deepEqual(JSON.parse(calls[0][2].data), [{ date: '2026-11-24', period: 11, sub_resource_id: 0 }]);
  assert.equal(calls[1][2]['data_id[0]'], '20');
  assert.match(form(calls[0][2]), /resource_id=2&data=%5B/);
});
test('business errors and missing success flags cannot be mistaken for success', async () => {
  for (const data of [{ e: 10042 }, { e: '9', m: '失败' }, { m: '操作成功' }]) {
    const api = new API({ json: async () => data });
    await assert.rejects(api.launch(trip()));
  }
});

function authSetup({ challenge = { success: true, isMobileAuthen: false }, login = { success: true, token: 'one-time-token' }, initial = {}, exchangeError, confirm = true, publicKey = { success: true, key: 'public-key' } } = {}) {
  const { vault, stored } = memoryVault(initial); const calls = [];
  const t = {
    jar: new CookieJar(initial.cookies || []),
    persist() { vault.data.cookies = this.jar.items.filter(c => c.host === 'wproc.pku.edu.cn'); vault.save(); },
    async send(url) {
      calls.push(['send', url]);
      if (url.includes('cas-login?') && url.startsWith('https://wproc')) {
        if (exchangeError) throw exchangeError;
        this.jar.absorb(url, { headers: { 'set-cookie': 'session=authenticated; Path=/' } });
      }
    },
    async json(url, method, data) {
      calls.push(['json', url, method, data]);
      if (url.includes('isShowCode')) return { success: false };
      if (url.includes('getPublicKey')) return publicKey;
      if (url.includes('isMobileAuthen')) return challenge;
      if (url.includes('sendSMSCode')) return { success: true };
      if (url.includes('oauthlogin')) return login;
      throw Error('Unexpected endpoint');
    },
  };
  const ui = {
    credentials: async () => { calls.push(['credentials']); return { username: 'student', password: 'raw-password' }; },
    confirm: async () => { calls.push(['confirm']); return confirm; },
    input: async () => { calls.push(['input']); return '123456'; },
  };
  const encrypt = async (password, key) => { assert.equal(password, 'raw-password'); assert.equal(key, 'public-key'); return 'RSA-ciphertext'; };
  return { auth: new Auth(t, vault, ui, encrypt), calls, vault, stored, t };
}
test('valid persisted session skips password prompt and IAAA entirely', async () => {
  const s = authSetup({ initial: { username: 'student', password: 'raw-password', cookies: [{ host: 'wproc.pku.edu.cn', path: '/', name: 'session', value: 'existing' }] } });
  let reads = 0;
  await s.auth.read(async () => { reads++; return []; });
  assert.equal(reads, 1); assert.equal(s.calls.length, 0);
});
test('fresh login encrypts password and persists password + reusable cookies, never IAAA token', async () => {
  const s = authSetup(); await s.auth.login();
  const request = s.calls.find(c => c[0] === 'json' && c[1].includes('oauthlogin'));
  assert.equal(request[3].password, 'RSA-ciphertext');
  assert.equal(Object.hasOwn(request[3], 'keyVersion'), false);
  assert.equal(s.vault.data.password, 'raw-password');
  assert.equal(s.vault.data.cookies[0].value, 'authenticated');
  assert.equal(s.stored().includes('one-time-token'), false);
});
test('each login submits the version returned with its RSA key', async () => {
  const publicKey = { success: true, key: 'public-key', version: '202612' };
  const s = authSetup({ publicKey });
  await s.auth.login();
  publicKey.version = '202701';
  await s.auth.login();
  const submissions = s.calls.filter(c => c[0] === 'json' && c[1].includes('oauthlogin'));
  assert.deepEqual(submissions.map(c => c[3].keyVersion), ['202612', '202701']);
});
test('expired session renews only after a real request fails, then retries that read once', async () => {
  let reads = 0;
  const s = authSetup({ initial: { username: 'student', password: 'raw-password', cookies: [{ host: 'wproc.pku.edu.cn', path: '/', name: 'session', value: 'expired' }] } });
  const result = await s.auth.read(async () => {
    if (++reads === 1) { assert.equal(s.calls.length, 0); throw new AppError('expired', 'AUTH'); }
    return ['result'];
  });
  assert.deepEqual(result, ['result']);
  assert.equal(s.calls.some(c => c[0] === 'credentials'), false); assert.equal(reads, 2);
});
test('a request is attempted even without stored cookies; no preflight login', async () => {
  const s = authSetup();
  assert.equal(await s.auth.read(async () => 'ok'), 'ok');
  assert.equal(s.calls.length, 0);
});
test('authentication failure after renewal is not retried in a loop', async () => {
  const s = authSetup(); let reads = 0;
  await assert.rejects(s.auth.read(async () => { reads++; throw new AppError('expired', 'AUTH'); }), e => e.code === 'AUTH');
  assert.equal(reads, 2);
  assert.equal(s.calls.filter(c => c[0] === 'credentials').length, 1);
});
test('network outage on actual read does not clear saved password or attempt login', async () => {
  const s = authSetup({ initial: { password: 'raw-password', cookies: [{ host: 'wproc.pku.edu.cn', path: '/', name: 'session', value: 'existing' }] } });
  await assert.rejects(s.auth.read(async () => { throw new AppError('network', 'NETWORK'); }));
  assert.equal(s.calls.length, 0); assert.equal(s.vault.data.password, 'raw-password');
});
test('SMS is sent only after consent; declining sends no code or login request', async () => {
  const s = authSetup({ challenge: { success: true, isMobileAuthen: true, authenMode: 'SMS' }, confirm: false });
  await assert.rejects(s.auth.login(), e => e.code === 'CANCEL');
  assert.equal(s.calls.some(c => c[1] && /sendSMSCode|oauthlogin/.test(c[1])), false);
});
test('OTP and SMS use the right form fields without bypassing verification', async () => {
  for (const mode of ['OTP', 'SMS']) {
    const s = authSetup({ challenge: { success: true, isMobileAuthen: true, authenMode: mode } });
    await s.auth.login();
    const login = s.calls.find(c => c[0] === 'json' && c[1].includes('oauthlogin'))[3];
    assert.equal(login[mode === 'OTP' ? 'otpCode' : 'smsCode'], '123456');
    assert.equal(s.calls.some(c => c[1] && c[1].includes('sendSMSCode')), mode === 'SMS');
  }
});
test('unknown verification mode fails without submitting login', async () => {
  const s = authSetup({ challenge: { success: true, isMobileAuthen: true, authenMode: 'NEW' } });
  await assert.rejects(s.auth.login(), /未支持/);
  assert.equal(s.calls.some(c => c[1] && c[1].includes('oauthlogin')), false);
});
test('invalid stored password is cleared after E01', async () => {
  const s = authSetup({ initial: { username: 'student', password: 'raw-password' }, login: { success: false, errors: { code: 'E01' } } });
  await assert.rejects(s.auth.login(), /账号或密码/); assert.equal(s.vault.data.password, undefined);
});
test('failed WProc exchange never saves newly entered credentials or mismatched cookies', async () => {
  const s = authSetup({ initial: { username: 'old-account', password: 'old-password' }, exchangeError: new AppError('bad session', 'AUTH') });
  await assert.rejects(s.auth.login(true));
  assert.equal(s.vault.data.username, 'old-account'); assert.equal(s.vault.data.password, 'old-password'); assert.deepEqual(s.vault.data.cookies, []);
});
test('WProc exchange landing back on IAAA login fails instead of pretending success', async () => {
  const s = authSetup({ initial: { username: 'old-account', password: 'old-password' } });
  s.t.send = async url => { if (url.includes('cas-login?')) return '<form action="oauthlogin.do">'; };
  await assert.rejects(s.auth.login(true), e => e.code === 'AUTH');
  assert.equal(s.vault.data.username, 'old-account');
});
test('cancelling relogin keeps existing session cookies and resolvePending reauthenticates expired sessions', async () => {
  const artifact = fs.readFileSync('Marchkov.js', 'utf8');
  let homeCount = 0, listCalls = 0, loginCalls = 0, completed = false;
  let saved = JSON.stringify({
    username: 'student', password: 'secret',
    cookies: [{ host: 'wproc.pku.edu.cn', path: '/', name: 'session', value: 'valid-cookie' }],
    pending: { 'student:2|2026-11-24|11|08:30': trip() },
  });
  const { MockWebView } = webViewHarness((model, view) => {
    if (model.kind === 'home') {
      if (homeCount === 0) { homeCount++; return { action: 'select', value: 4 }; } // 重新登录 / 更换账号
      if (homeCount === 1) { homeCount++; return { action: 'select', value: 3 }; } // 待核实提交
      view.dismiss(); return;
    }
    if (model.kind === 'credentials') return { action: 'cancel' };
    if (model.kind === 'list') return { action: 'select', value: 0 };
    if (model.kind === 'confirm') return { action: 'cancel' };
    return { action: 'confirm' };
  });
  const sandbox = {
    config: { runsInApp: true }, WebView: class extends MockWebView {
      async evaluateJavaScript(source, callback) {
        if (source.includes('new JSEncrypt()')) return 'encrypted-pw';
        return super.evaluateJavaScript(source, callback);
      }
    }, Timer: fastTimer,
    Device: { screenBrightness: () => 0.5, setScreenBrightness() {} },
    Keychain: { contains: () => true, get: () => saved, set: (_, v) => { saved = v; } },
    Request: class {
      constructor(url) { this.url = url; }
      async loadString() {
        this.response = { statusCode: 200, headers: {} };
        if (this.url.includes('my-list-time')) {
          listCalls++;
          if (listCalls === 1) {
            assert.equal(this.headers.Cookie, 'session=valid-cookie');
            return JSON.stringify({ e: 10042 });
          }
          assert.equal(this.headers.Cookie, 'session=renewed');
          return JSON.stringify({ e: 0, d: { data: [] } });
        }
        if (this.url.includes('oauth.jsp')) return 'ok';
        if (this.url.includes('isShowCode')) return JSON.stringify({ success: false });
        if (this.url.includes('getPublicKey')) return JSON.stringify({ success: true, key: 'pk' });
        if (this.url.includes('isMobileAuthen')) return JSON.stringify({ success: true, isMobileAuthen: false });
        if (this.url.includes('oauthlogin')) { loginCalls++; return JSON.stringify({ success: true, token: 'tok' }); }
        if (this.url.includes('cas-login')) {
          this.response = { statusCode: 200, headers: { 'set-cookie': 'session=renewed; Path=/' } };
          return 'ok';
        }
        throw Error('Unexpected URL: ' + this.url);
      }
    },
    Script: { complete() { completed = true; } },
  };
  await vm.runInNewContext('(async () => {' + artifact + '})()', sandbox);
  assert.equal(listCalls, 2);
  assert.equal(loginCalls, 1);
  assert.equal(JSON.parse(saved).cookies[0].value, 'renewed');
  assert.equal(completed, true);
});

test('bundled RSA encrypts UTF-8 passwords with valid PKCS#1 v1.5 padding', () => {
  const sandbox = { crypto: crypto.webcrypto, navigator: { appName: 'Netscape' }, console };
  sandbox.window = sandbox; sandbox.self = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('vendor/jsencrypt.min.js', 'utf8'), sandbox);
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  sandbox.pem = publicKey.export({ type: 'spki', format: 'pem' }); sandbox.password = '测试 p@ss+&字';
  const encrypted = vm.runInContext('var enc = new JSEncrypt(); enc.setPublicKey(pem); enc.encrypt(password)', sandbox);
  const padded = crypto.privateDecrypt({ key: privateKey, padding: crypto.constants.RSA_NO_PADDING }, Buffer.from(encrypted, 'base64'));
  assert.equal(padded[0], 0); assert.equal(padded[1], 2);
  const separator = padded.indexOf(0, 2); assert.ok(separator >= 10);
  assert.equal(padded.subarray(separator + 1).toString('utf8'), sandbox.password);
});
test('bundled QR encoder handles Chinese payloads without a network service', () => {
  const sandbox = {}; vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('vendor/qrcode.js', 'utf8') + '\n' + fs.readFileSync('vendor/qrcode_UTF8.js', 'utf8'), sandbox);
  const svg = vm.runInContext('var qr = qrcode(0, "M"); qr.addData("测试乘车码 / abc123", "Byte"); qr.make(); qr.createSvgTag({cellSize:4,margin:16,scalable:true})', sandbox);
  assert.match(svg, /<svg/); assert.match(svg, /<path/);
  assert.equal(svg.includes('<script'), false);
});
test('standalone artifact parses as a Scriptable top-level-await script', () => {
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  assert.doesNotThrow(() => new AsyncFunction(fs.readFileSync('Marchkov.js', 'utf8')));
});
test('widget launches make zero network or Keychain accesses', async () => {
  const artifact = fs.readFileSync('Marchkov.js', 'utf8');
  for (const config of [{ runsInWidget: true }, { runsInAccessoryWidget: true }]) {
    let complete = false;
    const sandbox = {
      config,
      Request: class { constructor() { throw Error('Unexpected network'); } },
      Keychain: { contains() { throw Error('Unexpected credentials access'); } },
      ListWidget: class { addText() {} addSpacer() {} },
      URLScheme: { forRunningScript: () => 'scriptable:///run' },
      Script: { setWidget() {}, setShortcutOutput() {}, complete() { complete = true; } },
    };
    await vm.runInNewContext('(async () => {' + artifact + '})()', sandbox);
    assert.equal(complete, true);
  }
});

const fastTimer = {
  schedule(ms, repeats, callback) {
    assert.ok([100, 8000, 12000].includes(ms)); assert.equal(repeats, false);
    let active = true;
    if (ms === 100) queueMicrotask(() => { if (active) callback(); });
    return { invalidate() { active = false; } };
  },
};

function webViewHarness(onScreen) {
  const instances = [];
  class MockWebView {
    constructor() { instances.push(this); this.screens = []; this.pending = null; this.presentCount = 0; }
    async loadHTML(html) { this.html = html; }
    present() {
      assert.ok(this.screens.length || this.html.includes('诊断代码'), 'Must render before presenting');
      this.presentCount++; return new Promise(resolve => { this.dismiss = resolve; });
    }
    async evaluateJavaScript(source, callback = false) {
      assert.equal(callback, false, 'UI must never leave a callback evaluation pending');
      if (source.startsWith('Boolean(')) return true;
      if (source === 'window.Marchkov.close()') return null;
      if (source === 'window.Marchkov.takeEvent()') {
        const answer = await onScreen(this.current, this);
        return answer ? { id: this.current.id, ...answer } : null;
      }
      return vm.runInNewContext(source, { window: { Marchkov: { render: model => {
        this.screens.push(model); this.current = model; return { ok: true };
      } } } });
    }
  }
  return { MockWebView, instances };
}

test('HTML menu opens from Shortcuts and app without using native Alert', async () => {
  const artifact = fs.readFileSync('Marchkov.js', 'utf8');
  for (const config of [{ runsInApp: false, runsWithSiri: true }, { runsInApp: false }, { runsInApp: true }]) {
    let completed = false;
    const { MockWebView, instances } = webViewHarness((model, view) => {
      assert.equal(model.kind, 'home'); view.dismiss();
    });
    const sandbox = {
      config, WebView: MockWebView, Timer: fastTimer,
      Device: { screenBrightness() { throw Error('Brightness must not change on home'); } },
      Keychain: { contains: () => false },
      Request: class { constructor() { throw Error('Unexpected network'); } },
      Alert: class { constructor() { throw Error('Native Alert must not be used'); } },
      Script: { complete() { completed = true; } },
    };
    await vm.runInNewContext('(async () => {' + artifact + '})()', sandbox);
    assert.equal(instances.length, 1); assert.equal(instances[0].presentCount, 1);
    assert.match(instances[0].html, /window.Marchkov/); assert.equal(completed, true);
  }
});

test('HTML Shortcuts booking requires confirmation and preserves QR brightness and the HDR preference', async () => {
  const artifact = fs.readFileSync('Marchkov.js', 'utf8');
  const hdrKey = 'marchkov.scriptable.qr-hdr';
  let savedHDR;
  for (const mode of ['cancel', 'return', 'dismiss', 'toggle-off', 'toggle-on']) {
    const calls = [], brightness = [], prompts = [], toggleModels = [];
    let homeCount = 0, completed = false;
    let saved = JSON.stringify({ username: 'test-account', pending: {}, cookies: [{ host: 'wproc.pku.edu.cn', path: '/', name: 'session', value: 'test-session' }] });
    const { MockWebView, instances } = webViewHarness((model, view) => {
      if (model.kind === 'home') {
        if (homeCount++ === 0) return { action: 'select', value: 0 };
        view.dismiss(); return;
      }
      if (model.kind === 'confirm') {
        prompts.push(model.title); assert.equal(model.title, '确认预约？');
        assert.equal(calls.filter(c => c.method === 'POST').length, 0);
        assert.equal(calls.length, 2, 'Only timetable and reservations are fetched before confirmation');
        return { action: mode === 'cancel' ? 'cancel' : 'confirm' };
      }
      assert.equal(model.kind, 'qr'); assert.equal(brightness.at(-1), 1); assert.match(model.svg, /<svg/); assert.match(model.svg, /xMidYMid meet/);
      if (mode === 'dismiss') { view.dismiss(); return; }
      if (mode.startsWith('toggle-')) {
        toggleModels.push(model);
        if (toggleModels.length === 1) return { action: 'toggle-hdr' };
      }
      return { action: 'confirm' };
    });
    const sandbox = {
      config: { runsInApp: false, runsWithSiri: true }, Timer: fastTimer,
      Date: class extends Date { static now() { return NOW; } },
      args: { shortcutParameter: { autoReserve: true, confirmed: true } },
      Keychain: {
        contains: key => key !== hdrKey || savedHDR !== undefined,
        get: key => key === hdrKey ? savedHDR : saved,
        set: (key, value) => { if (key === hdrKey) savedHDR = value; else saved = value; },
      },
      Alert: class { constructor() { throw Error('Native Alert must not be used'); } },
      Device: { screenBrightness: () => 0.42, setScreenBrightness: value => brightness.push(value) },
      WebView: MockWebView,
      Request: class {
        constructor(url) { this.url = url; }
        async loadString() {
          calls.push({ url: this.url, method: this.method });
          this.response = { statusCode: 200, headers: {} };
          const endpoint = new URL(this.url).pathname.split('/').pop();
          const data = {
            'list-page': { list: [route()] }, 'my-list-time': { data: [] },
            launch: { id: 10, hall_appointment_data_id: 20 }, 'get-sign-qrcode': { code: 'test-code' },
          };
          assert.ok(endpoint in data, 'Unexpected endpoint: ' + endpoint);
          return JSON.stringify({ e: 0, d: data[endpoint] });
        }
      },
      Script: { complete() { completed = true; } },
    };
    await vm.runInNewContext('(async () => {' + artifact + '})()', sandbox);
    assert.deepEqual(prompts, ['确认预约？']);
    assert.equal(calls.length, mode === 'cancel' ? 2 : 4, 'No validation or duplicate preflight queries');
    assert.equal(calls.filter(c => c.method === 'POST').length, mode === 'cancel' ? 0 : 1);
    assert.deepEqual(brightness, mode === 'cancel' ? [] : [1, 0.42]);
    if (mode.startsWith('toggle-')) {
      const enabled = mode === 'toggle-on';
      assert.deepEqual(toggleModels.map(model => model.hdrEnabled), [!enabled, enabled]);
      assert.equal(toggleModels[0].svg, toggleModels[1].svg);
      assert.equal(toggleModels[0].fetchedAt, toggleModels[1].fetchedAt);
      assert.equal(savedHDR, enabled ? 'on' : 'off');
    }
    assert.equal(instances.length, 1); assert.equal(instances[0].presentCount, 1); assert.equal(completed, true);
  }
});

test('closing HTML during confirmation does not launch', async () => {
  const s = setup({ ui: { confirm: async () => { s.ui.closed = true; return true; } } });
  await assert.rejects(s.controller.handleTrip(trip()), e => e.code === 'CANCEL');
  assert.equal(writes(s.calls).length, 0);
});

test('explicit authentication rejection of a write falls back without retry or pending marker', async () => {
  let attempts = 0;
  const s = setup({ api: { launch: async () => { attempts++; throw new AppError('expired', 'AUTH'); } } });
  await assert.rejects(s.controller.handleTrip(trip()), e => e.code === 'AUTH');
  assert.equal(attempts, 1); assert.equal(s.vault.hasPending(trip()), false);
});

test('brightness restoration is idempotent and preserves original zero brightness', () => {
  for (const original of [0, 0.35, 1]) {
    const values = [];
    const b = new ScreenBrightness({ screenBrightness: () => original, setScreenBrightness: v => values.push(v) });
    b.restore(); b.maximize(); b.restore(); b.restore();
    assert.deepEqual(values, [1, original]);
  }
});

test('QR rendering errors restore brightness before propagating the failure', async () => {
  const levels = [];
  const { MockWebView } = webViewHarness(() => {});
  const sandbox = { module: { exports: {} }, Timer: fastTimer };
  vm.runInNewContext(fs.readFileSync('vendor/qrcode.js', 'utf8') + '\n' + fs.readFileSync('src/marchkov.js', 'utf8'), sandbox);
  const view = new MockWebView();
  const evaluate = view.evaluateJavaScript.bind(view);
  view.evaluateJavaScript = async (source, callback) => {
    if (source.startsWith('window.Marchkov.render(')) throw Error('WebView render failure');
    return evaluate(source, callback);
  };
  const brightness = new ScreenBrightness({ screenBrightness: () => 0.6, setScreenBrightness: value => levels.push(value) });
  const ui = new sandbox.module.exports.ScriptableUI({ view, html: '', timerFactory: fastTimer.schedule, brightness });
  await assert.rejects(ui.showQR('test-code', trip(), '临时码'), /UI-RENDER/);
  assert.deepEqual(levels, [1, 0.6]); view.dismiss(); await ui.finish();
});

test('HTML bridge rejects stale confirmations and out-of-range selections', async () => {
  for (const answer of [{ id: -1, action: 'confirm' }, { action: 'select', value: 99 }]) {
    const { MockWebView } = webViewHarness(() => answer);
    const view = new MockWebView();
    const ui = new ScriptableUI({ view, html: '', timerFactory: fastTimer.schedule, brightness: { restore() {} } });
    if (answer.id === -1) await assert.rejects(ui.confirm('确认', '内容', '确认'), e => e.code === 'CANCEL');
    else assert.equal(await ui.choose('选择', '', ['a'], x => x), null);
    view.dismiss(); await ui.finish();
  }
});

test('HTML bridge returns credentials only from a submitted form and does not prefill saved password', async () => {
  const { MockWebView } = webViewHarness(model => {
    assert.equal(model.kind, 'credentials'); assert.equal(model.username, 'student'); assert.equal(model.password, undefined);
    return { action: 'submit', value: { username: ' student ', password: ' secret ' } };
  });
  const view = new MockWebView(); const ui = new ScriptableUI({ view, html: '', timerFactory: fastTimer.schedule, brightness: { restore() {} } });
  assert.deepEqual(await ui.credentials('student'), { username: 'student', password: ' secret ' });
  view.dismiss(); await ui.finish();
});

test('HTML form and confirmation payloads preserve text rather than injecting script', async () => {
  const title = '</script><img src=x onerror=alert(1)>\u2028';
  const { MockWebView } = webViewHarness(model => { assert.equal(model.title, title); return { action: 'cancel' }; });
  const view = new MockWebView(); const ui = new ScriptableUI({ view, html: '', timerFactory: fastTimer.schedule, brightness: { restore() {} } });
  assert.equal(await ui.confirm(title, '内容', '确认'), false); view.dismiss(); await ui.finish();
});

test('real HTML and native bridge render before presentation and handle queued taps end to end', async () => {
  let completed = false, presentCount = 0, homeCount = 0;
  let saved = null;
  class DOMWebView {
    async loadHTML(html) {
      const { window } = parseHTML(html); window.scrollTo = () => {};
      this.window = window;
      this.context = vm.createContext({ window, document: window.document });
      for (const script of window.document.querySelectorAll('script')) vm.runInContext(script.textContent, this.context);
      const render = window.Marchkov.render;
      window.Marchkov.render = model => { this.model = model; return render(model); };
    }
    present() {
      presentCount++;
      assert.equal(this.window.document.querySelector('h1').textContent, '班车');
      assert.equal(this.window.document.querySelectorAll('button').length, 6);
      const pending = new Promise(resolve => { this.dismiss = resolve; });
      // Tap synchronously before Scriptable installs the first completion listener.
      this.window.document.querySelector('.hero').dispatchEvent(new this.window.Event('click'));
      return pending;
    }
    async evaluateJavaScript(source, callback = false) {
      assert.equal(callback, false);
      if (source === 'window.Marchkov.takeEvent()') {
        if (this.model.kind === 'home') {
          if (homeCount++ > 0) this.dismiss();
        } else {
          assert.equal(this.model.kind, 'credentials');
          const password = this.window.document.querySelector('#password'); password.value = 'unsaved-example';
          this.window.document.querySelector('.secondary').dispatchEvent(new this.window.Event('click'));
          assert.equal(password.value, '');
        }
      }
      return vm.runInContext(source, this.context);
    }
  }
  const sandbox = {
    config: { runsInApp: true }, WebView: DOMWebView, Timer: fastTimer,
    Keychain: { contains: () => !!saved, get: () => saved, set: (_, value) => { saved = value; } },
    Device: { screenBrightness() { throw Error('Unexpected brightness change'); } },
    Alert: class { constructor() { throw Error('Unexpected native dialog'); } },
    Request: class {
      async loadString() {
        this.response = { statusCode: 200, headers: {} };
        return JSON.stringify({ e: 10042 });
      }
    },
    Script: { complete() { completed = true; } },
  };
  await vm.runInNewContext('(async () => {' + fs.readFileSync('Marchkov.js', 'utf8') + '})()', sandbox);
  assert.equal(completed, true); assert.equal(presentCount, 1); assert.equal(homeCount, 2);
  assert.equal(JSON.parse(saved).password, undefined);
});

test('missing HTML bridge shows a static startup diagnostic without waiting for input callbacks', async () => {
  const { MockWebView } = webViewHarness(() => { throw Error('No callbacks expected'); });
  const view = new MockWebView();
  const evaluate = view.evaluateJavaScript.bind(view);
  view.evaluateJavaScript = (source, callback) => source.startsWith('Boolean(') ? Promise.resolve(false) : evaluate(source, callback);
  const ui = new ScriptableUI({ view, html: '<html></html>', brightness: { restore() {} } });
  await assert.rejects(ui.start(), /UI-BOOT/);
  assert.equal(ui.failed, true); assert.match(view.html, /UI-BOOT/);
  assert.equal(view.presentCount, 1); view.dismiss(); await ui.finish();
});

test('idle HTML polling yields to a timer and never holds a callback evaluation open', async () => {
  let polls = 0, timers = 0;
  const { MockWebView } = webViewHarness(() => ++polls < 4 ? null : { action: 'cancel' });
  const view = new MockWebView();
  const ui = new ScriptableUI({ view, html: '', brightness: { restore() {} }, timerFactory: (...args) => {
    timers++; return fastTimer.schedule(...args);
  } });
  assert.equal(await ui.confirm('确认预约？', '班次', '确认'), false);
  assert.equal(polls, 4); assert.equal(timers, 4);
  view.dismiss(); await ui.finish();
});

test('closing the view while waiting for the next poll invalidates the timer immediately', async () => {
  let scheduled, invalidations = 0;
  const ready = new Promise(resolve => { scheduled = resolve; });
  const { MockWebView } = webViewHarness(() => { throw Error('Must close before polling'); });
  const view = new MockWebView();
  const ui = new ScriptableUI({ view, html: '', brightness: { restore() {} }, timerFactory: () => {
    scheduled(); return { invalidate() { invalidations++; } };
  } });
  const result = ui.confirm('确认预约？', '班次', '确认');
  const rejected = assert.rejects(result, error => error.code === 'CANCEL');
  await ready; view.dismiss(); await rejected; await ui.finish();
  assert.equal(invalidations, 1);
});

test('release version is on the first line and full license notices are in a separate file', () => {
  const version = require('../package.json').version;
  const artifact = fs.readFileSync('Marchkov.js', 'utf8');
  assert.equal(artifact.split('\n')[0], '// Marchkov Scriptable v' + version);
  assert.equal(artifact.includes('__APP_VERSION__'), false);
  assert.ok(artifact.includes('<title>马池口助手 v' + version + '</title>'));
  assert.equal(artifact.includes('Permission is hereby granted'), false);
  const licenses = fs.readFileSync('LICENSES.txt', 'utf8');
  for (const name of ['Diego Valdez', 'Kazuhiko Arase', 'Form.io', 'Tom Wu']) assert.ok(licenses.includes(name));
  assert.ok(licenses.includes('Permission is hereby granted'));
});

