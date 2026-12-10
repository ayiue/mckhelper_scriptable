/* Marchkov for Scriptable. API protocol references and licenses: README.md. */
const WPROC = 'https://wproc.pku.edu.cn';
const IAAA = 'https://iaaa.pku.edu.cn';
const REDIRECT = WPROC + '/site/login/cas-login?redirect_url=https%3A%2F%2Fwproc.pku.edu.cn%2Fv2%2Fsite%2Findex';
const VAULT_KEY = 'marchkov.scriptable.v1';
const QR_HDR_KEY = 'marchkov.scriptable.qr-hdr';
const DEFAULTS = { previousMinutes: 10, nextMinutes: 60 };
const form = values => Object.keys(values).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(String(values[k]))).join('&');
const bool = v => v === true || v === 1 || v === '1' || v === 'true';
const beijingDate = (ms = Date.now()) => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
const beijingClock = (ms = Date.now()) => new Date(ms + 8 * 3600000).toISOString().slice(11, 16);
const escapeHTML = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const integer = v => /^(0|[1-9]\d*)$/.test(String(v)) && Number.isSafeInteger(Number(v));

class AppError extends Error {
  constructor(message, code = 'LOCAL') { super(message); this.code = String(code); }
}
class Cancelled extends AppError { constructor() { super('已取消', 'CANCEL'); } }
class BusinessError extends AppError {}

function scheduleTimer(ms, repeats, callback) {
  if (typeof Timer !== 'undefined') return Timer.schedule(ms, repeats, callback);
  // Node-only fallback for offline tests; Scriptable always uses its native Timer.
  const id = setTimeout(callback, ms);
  return { invalidate: () => clearTimeout(id) };
}

async function withTimeout(operation, ms, timerFactory = scheduleTimer) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = timerFactory(ms, false, () => reject(new AppError('等待超时，请返回后重试。', 'TIMEOUT')));
  });
  try { return await Promise.race([Promise.resolve().then(operation), deadline]); }
  finally { if (timer) timer.invalidate(); }
}

function retryableRead(url, method) {
  if (method !== 'GET') return false;
  const { host, path } = parseURL(url);
  if (host === 'iaaa.pku.edu.cn') return /^\/iaaa\/(isShowCode|getPublicKey|isMobileAuthen)\.do$/.test(path);
  return /^\/site\/reservation\/(list-page|my-list-time)$/.test(path) ||
    (path === '/site/reservation/get-sign-qrcode' && /[?&]type=0(?:&|$)/.test(url));
}

function safeMessage(value, fallback) {
  // Only a short business message, never a complete server response / URL / token.
  if (typeof value !== 'string' || /https?:|token|cookie|password|<|\{|\}/i.test(value)) return fallback;
  return value.trim().slice(0, 180) || fallback;
}

function parseURL(url) {
  const m = /^https:\/\/(iaaa\.pku\.edu\.cn|wproc\.pku\.edu\.cn)(\/[^#]*)?$/.exec(url);
  if (!m) throw new AppError('已阻止非北大 HTTPS 地址。');
  return { host: m[1], path: (m[2] || '/').split('?')[0] };
}

function resolveRedirect(current, location) {
  if (typeof location !== 'string') throw new AppError('登录跳转地址缺失。');
  let target = location;
  if (location.startsWith('/') && !location.startsWith('//')) target = 'https://' + parseURL(current).host + location;
  else if (!/^https:\/\//.test(location)) throw new AppError('登录服务器返回了不支持的跳转地址。');
  parseURL(target);
  return target;
}

class CookieJar {
  constructor(items = []) { this.items = Array.isArray(items) ? items : []; }
  clear(host) { this.items = this.items.filter(c => c.host !== host); }
  put(cookie) {
    this.items = this.items.filter(c => !(c.host === cookie.host && c.name === cookie.name && c.path === cookie.path));
    if (cookie.expires == null || cookie.expires > Date.now()) this.items.push(cookie);
  }
  absorb(url, response) {
    const { host, path } = parseURL(url);
    const defaultPath = path.slice(0, path.lastIndexOf('/') + 1) || '/';
    // Request.response.cookies includes HttpOnly cookies, unlike document.cookie.
    for (const c of response.cookies || []) {
      const domain = String(c.domain || host).replace(/^\./, '');
      if (domain !== host && !host.endsWith('.' + domain)) continue;
      if (!/^[^=;\s]+$/.test(c.name) || /[;\r\n]/.test(String(c.value))) continue;
      this.put({ host, name: c.name, value: String(c.value), path: c.path || defaultPath });
    }
    // Preserve expiry / Max-Age where exposed through Set-Cookie headers.
    const headers = response.headers || {};
    const key = Object.keys(headers).find(k => k.toLowerCase() === 'set-cookie');
    const raw = key ? headers[key] : [];
    const lines = (Array.isArray(raw) ? raw : [String(raw)]).flatMap(s => s.split(/,(?=\s*[^\s;,=]+=)/));
    for (const line of lines) {
      const pieces = line.split(';').map(x => x.trim());
      const split = pieces[0].indexOf('=');
      if (split < 1) continue;
      const cookie = { host, name: pieces[0].slice(0, split), value: pieces[0].slice(split + 1), path: defaultPath };
      const attrs = {};
      for (const attr of pieces.slice(1)) {
        const n = attr.indexOf('=');
        attrs[(n < 0 ? attr : attr.slice(0, n)).toLowerCase()] = n < 0 ? '' : attr.slice(n + 1);
      }
      const domain = (attrs.domain || host).replace(/^\./, '');
      if (domain !== host && !host.endsWith('.' + domain)) continue;
      if (attrs.path && attrs.path.startsWith('/')) cookie.path = attrs.path;
      if (attrs.expires) {
        const ts = Date.parse(attrs.expires);
        if (Number.isFinite(ts)) cookie.expires = ts;
      }
      if (/^-?\d+$/.test(attrs['max-age'] || '')) cookie.expires = Date.now() + Number(attrs['max-age']) * 1000;
      if (!/^[^=;\s]+$/.test(cookie.name) || /[;\r\n]/.test(cookie.value)) continue;
      this.put(cookie);
    }
  }
  header(url) {
    const { host, path } = parseURL(url);
    return this.items.filter(c => c.host === host && (c.expires == null || c.expires > Date.now()) &&
      (path === c.path || (path.startsWith(c.path) && (c.path.endsWith('/') || path[c.path.length] === '/'))))
      .sort((a, b) => b.path.length - a.path.length).map(c => c.name + '=' + c.value).join('; ');
  }
}

class Vault {
  constructor(store) {
    this.store = store;
    this.data = { cookies: [], pending: {} };
    const value = store.read();
    this.lastSaved = value || null;
    if (value) {
      try {
        const parsed = JSON.parse(value);
        if (!parsed || !Array.isArray(parsed.cookies) || !parsed.pending || typeof parsed.pending !== 'object') throw Error();
        this.data = parsed;
      } catch (_) { throw new AppError('Keychain 中的记录无法读取。请在 Scriptable 中移除 marchkov.scriptable.v1 后重新配置。'); }
    }
  }
  save() {
    const value = JSON.stringify(this.data);
    if (value === this.lastSaved) return;
    this.store.write(value);
    this.lastSaved = value;
  }
  pendingKey(trip) { return String(this.data.username || '') + ':' + trip.key; }
  hasPending(trip) { return !!this.data.pending[this.pendingKey(trip)]; }
  markPending(trip) { this.data.pending[this.pendingKey(trip)] = { ...trip, savedAt: Date.now() }; this.save(); }
  clearPending(trip) { delete this.data.pending[this.pendingKey(trip)]; this.save(); }
  forget() { this.data = { cookies: [], pending: this.data.pending }; this.save(); }
}

class Transport {
  constructor(vault, requestFactory, options = {}) {
    this.vault = vault;
    this.jar = new CookieJar(vault.data.cookies);
    this.requestFactory = requestFactory;
    this.timerFactory = options.timerFactory || scheduleTimer;
    this.onRetry = options.onRetry || (async () => {});
    this.isClosed = options.isClosed || (() => false);
  }
  persist() {
    this.vault.data.cookies = this.jar.items.filter(c => c.host === 'wproc.pku.edu.cn')
      .sort((a, b) => a.path.localeCompare(b.path) || a.name.localeCompare(b.name));
    this.vault.save();
  }
  async send(url, method = 'GET', values = null, follow = false) {
    const retryable = retryableRead(url, method);
    for (let attempt = 0; ; attempt++) {
      if (this.isClosed()) throw new Cancelled();
      try { return await this.sendOnce(url, method, values, follow); }
      catch (error) {
        if (!retryable || attempt >= 1 || !['TIMEOUT', 'NETWORK', 'RETRY_HTTP'].includes(error.code)) throw error;
        if (this.isClosed()) throw new Cancelled();
        await this.onRetry();
        await new Promise(resolve => this.timerFactory(500, false, resolve));
      }
    }
  }
  async sendOnce(url, method, values, follow) {
    for (let count = 0; count < 6; count++) {
      if (this.isClosed()) throw new Cancelled();
      parseURL(url);
      const request = this.requestFactory(url);
      request.method = method;
      request.timeoutInterval = 12;
      request.allowInsecureRequest = false;
      request.headers = {
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
        'Accept': 'application/json, text/javascript, */*; q=0.01',
        'Cookie': this.jar.header(url),
      };
      if (values !== null) {
        request.headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
        request.body = form(values);
      }
      request.onRedirect = () => null;
      let body;
      // A separate timer also bounds Request implementations that never settle.
      // A late response cannot reach the cookie persistence or redirect code below.
      try { body = await withTimeout(() => request.loadString(), 12000, this.timerFactory); }
      catch (error) {
        if (error.code === 'TIMEOUT') throw error;
        throw new AppError('网络请求未完成，请返回后重试。', 'NETWORK');
      }
      const response = request.response || {};
      this.jar.absorb(url, response);
      if (parseURL(url).host === 'wproc.pku.edu.cn' && !this.suspendPersistence) this.persist();
      const status = response.statusCode;
      if ([301, 302, 303, 307, 308].includes(status)) {
        if (!follow) throw new AppError('登录会话失效，请重新登录后再操作。', 'AUTH');
        const key = Object.keys(response.headers || {}).find(k => k.toLowerCase() === 'location');
        url = resolveRedirect(url, key && response.headers[key]);
        if (status === 303 || ((status === 301 || status === 302) && method === 'POST')) { method = 'GET'; values = null; }
        continue;
      }
      if (status === 401 || status === 403) throw new AppError('登录会话失效或访问被拒绝。', 'AUTH');
      if ([502, 503, 504].includes(status)) throw new AppError('服务器暂时不可用，请返回后重试（HTTP ' + status + '）。', 'RETRY_HTTP');
      if (status < 200 || status >= 300 || !status) throw new AppError('服务器请求失败（HTTP ' + (status || '未知') + '）。', 'HTTP');
      return body;
    }
    throw new AppError('登录跳转次数过多。');
  }
  async json(url, method = 'GET', values = null) {
    const body = await this.send(url, method, values);
    let data;
    try { data = JSON.parse(body); }
    catch (_) {
      if (/iaaa|oauthlogin|cas-login/i.test(body)) throw new AppError('登录会话已失效。', 'AUTH');
      throw new AppError('服务器返回的不是 JSON，请稍后重试。', 'FORMAT');
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new AppError('服务器响应格式已变化。', 'FORMAT');
    return data;
  }
}

function iaaaFailure(data) {
  const code = String(data.errors && data.errors.code || 'IAAA');
  const known = { E01: '账号或密码错误，请重新输入。', E03: 'IAAA 要求图形验证码。请先在官方 IAAA 网页完成验证后重试；本脚本不会绕过图形验证。', E04: '短信或邮件验证码错误或过期。', E05: 'OTP 手机令牌错误或过期。', E07: '账号校验失败。' };
  return new AppError(known[code] || safeMessage(data.errors && data.errors.msg || data.message, 'IAAA 登录失败。'), code);
}

class Auth {
  constructor(transport, vault, ui, encrypt) { Object.assign(this, { transport, vault, ui, encrypt }); }
  // Only wrap read operations: mutations must never be replayed after authentication.
  async read(operation) {
    if (this.ui.closed) throw new Cancelled();
    try { return await operation(); }
    catch (error) {
      if (error.code !== 'AUTH') throw error;
      if (this.ui.closed) throw new Cancelled();
      this.transport.jar.clear('wproc.pku.edu.cn'); this.transport.persist();
      await this.login();
      if (this.ui.closed) throw new Cancelled();
      return operation();
    }
  }
  async login(forcePrompt = false) {
    let username = this.vault.data.username;
    let password = this.vault.data.password;
    if (forcePrompt || !username || !password) {
      const input = await this.ui.credentials(username || '');
      if (!input) throw new Cancelled();
      username = input.username.trim(); password = input.password;
    }
    if (!username || !password) throw new AppError('请输入账号和密码。');
    const t = this.transport;
    t.jar.clear('iaaa.pku.edu.cn');
    await t.send(IAAA + '/iaaa/oauth.jsp?' + form({ appID: 'wproc', appName: '办事大厅预约版', redirectUrl: REDIRECT }), 'GET', null, true);
    const captcha = await t.json(IAAA + '/iaaa/isShowCode.do');
    if (bool(captcha.success)) throw iaaaFailure({ errors: { code: 'E03' } });
    const key = await t.json(IAAA + '/iaaa/getPublicKey.do');
    if (key.success !== true || typeof key.key !== 'string' || !key.key) throw new AppError('无法获取 IAAA 加密公钥。');
    const query = { userName: username, appId: 'wproc', _rand: Date.now() };
    const challenge = await t.json(IAAA + '/iaaa/isMobileAuthen.do?' + form(query));
    let smsCode = '', otpCode = '';
    if (!bool(challenge.success)) throw iaaaFailure(challenge);
    if (bool(challenge.isMobileAuthen)) {
      const mode = String(challenge.authenMode).toUpperCase();
      if (mode === 'SMS') {
        const label = bool(challenge.emailSuitable) ? '邮件或短信验证码' : '短信验证码';
        if (!await this.ui.confirm('登录验证', 'IAAA 要求' + label + '，是否发送？', '发送验证码')) throw new Cancelled();
        const sent = await t.json(IAAA + '/iaaa/sendSMSCode.do?' + form({ ...query, _rand: Date.now() }));
        if (!bool(sent.success)) throw iaaaFailure(sent);
        smsCode = await this.ui.input(label, '请输入本次收到的验证码。');
        if (smsCode === null) throw new Cancelled();
        if (!smsCode.trim()) throw new AppError('验证码不能为空。');
      } else if (mode === 'OTP') {
        otpCode = await this.ui.input('OTP 手机令牌', '请输入当前动态验证码。');
        if (otpCode === null) throw new Cancelled();
        if (!otpCode.trim()) throw new AppError('验证码不能为空。');
      } else { throw new AppError('IAAA 要求未支持的验证方式，请使用官方入口。'); }
    }
    const encrypted = await this.encrypt(password, key.key);
    const result = await t.json(IAAA + '/iaaa/oauthlogin.do', 'POST', {
      appid: 'wproc', userName: username, password: encrypted,
      ...(key.version == null ? {} : { keyVersion: key.version }),
      randCode: '',
      smsCode: smsCode.trim(), otpCode: otpCode.trim(), remTrustChk: 'false', redirUrl: REDIRECT,
    });
    if (result.success !== true || typeof result.token !== 'string' || !result.token) {
      const error = iaaaFailure(result);
      if (error.code === 'E01' && (!this.vault.data.username || username === this.vault.data.username)) { delete this.vault.data.password; this.vault.save(); }
      throw error;
    }
    t.jar.clear('wproc.pku.edu.cn');
    this.vault.data.cookies = []; this.vault.save();
    t.suspendPersistence = true;
    try {
      // Never persist a new account's cookies alongside the old account's credentials.
      // The IAAA token is a one-time exchange credential; retain WProc cookies instead.
      const exchanged = await t.send(WPROC + '/site/login/cas-login?' + form({ redirect_url: WPROC + '/v2/site/index', _rand: Date.now(), token: result.token }), 'GET', null, true);
      if (!t.jar.header(WPROC + '/site/reservation/list-page') || (typeof exchanged === 'string' && /oauthlogin|iaaa\.pku\.edu\.cn\/iaaa\/oauth/i.test(exchanged))) {
        throw new AppError('预约系统会话建立失败，请重试。', 'AUTH');
      }
      this.vault.data.username = username;
      this.vault.data.password = password;
      t.persist();
    } catch (error) {
      t.jar.clear('wproc.pku.edu.cn'); t.persist(); throw error;
    } finally {
      t.suspendPersistence = false;
      t.jar.clear('iaaa.pku.edu.cn');
    }
  }
}

function normalizeTime(value) {
  const m = /^(\d{1,2}):(\d{2})(?::00)?$/.exec(String(value || '').trim());
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? m[1].padStart(2, '0') + ':' + m[2] : null;
}
function normalizeDate(value) {
  const s = String(value || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const ms = Date.parse(s + 'T00:00:00+08:00');
  return Number.isFinite(ms) && beijingDate(ms) === s ? s : null;
}
function normalizeSchedules(list) {
  if (!Array.isArray(list)) throw new AppError('班次列表格式已变化。', 'FORMAT');
  const result = new Map();
  for (const bus of list) {
    if (!bus || !integer(bus.id) || !bus.table || typeof bus.name !== 'string') continue;
    const slots = [];
    const visit = node => {
      if (!node || typeof node !== 'object') return;
      if ('time_id' in node) slots.push(node);
      else Object.values(node).forEach(visit);
    };
    visit(bus.table);
    for (const slot of slots) {
      const date = normalizeDate(slot.date || slot.abscissa);
      const time = normalizeTime(slot.yaxis);
      // API examples use sub_resource_id=0. Do not guess special sub-resource semantics.
      if (!date || !time || !integer(slot.time_id) || (slot.sub_id != null && Number(slot.sub_id) !== 0)) continue;
      const rawMargin = slot.row && slot.row.margin;
      const margin = rawMargin !== null && rawMargin !== undefined && String(rawMargin).trim() !== '' ? Number(rawMargin) : NaN;
      const trip = { resourceId: String(bus.id), name: bus.name, date, time, period: Number(slot.time_id), margin,
        departure: Date.parse(date + 'T' + time + ':00+08:00') };
      trip.key = [trip.resourceId, date, trip.period, time].join('|');
      result.set(trip.key, trip);
    }
  }
  return [...result.values()].sort((a, b) => a.departure - b.departure || a.name.localeCompare(b.name) || a.period - b.period);
}
function normalizeReservations(list, now = Date.now()) {
  if (!Array.isArray(list)) throw new AppError('预约列表格式已变化。', 'FORMAT');
  const items = [];
  for (const r of list) {
    // my-list-time returns reservations across all WProc halls; skip non-shuttle halls (hall_id !== 1).
    if (r && r.hall_id != null && Number(r.hall_id) !== 1) continue;
    if (!r || !integer(r.status)) throw new AppError('预约记录缺少状态，已停止操作。', 'FORMAT');
    // Match Marchkov-Helper's reservation page: only status 7 and future departures.
    // The query's status=0 is a list filter, not the status on each returned record.
    if (Number(r.status) !== 7) continue;
    const rawTime = String(r.appointment_tim || '').trim();
    const m = /^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2}(?::00)?)$/.exec(rawTime);
    if (!m) {
      // Other WProc halls (e.g. rooms/venues) use time ranges such as "YYYY-MM-DD 14:00-16:00".
      const range = /^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2}(?::00)?)\s*[-~～]\s*(\d{1,2}:\d{2}(?::00)?)$/.exec(rawTime);
      if (range && normalizeDate(range[1]) && normalizeTime(range[2]) && normalizeTime(range[3])) continue;
      throw new AppError('预约时间格式已变化，已停止操作。', 'FORMAT');
    }
    if (!normalizeDate(m[1]) || !normalizeTime(m[2])) throw new AppError('预约时间格式已变化，已停止操作。', 'FORMAT');
    if (Date.parse(m[1] + 'T' + normalizeTime(m[2]) + ':00+08:00') <= now) continue;
    // status=0 records use periodList[0].id; retain compatibility with flat IDs.
    const period = Array.isArray(r.periodList) && r.periodList[0];
    const dataId = period && period.id != null ? period.id : r.hall_appointment_data_id;
    if (!integer(r.id) || !integer(dataId)) throw new AppError('预约记录缺少标识，已停止操作。', 'FORMAT');
    items.push({ id: String(r.id), dataId: String(dataId), resourceId: r.resource_id == null ? null : String(r.resource_id),
      name: String(r.resource_name || '班车'), date: m[1], time: normalizeTime(m[2]) });
  }
  return items;
}
function matchingReservations(trip, reservations) {
  return reservations.filter(r => (r.resourceId !== null ? r.resourceId === trip.resourceId : r.name === trip.name) && r.date === trip.date && r.time === trip.time);
}
function nearby(trips, now, settings = DEFAULTS) {
  return trips.filter(t => t.departure >= now - settings.previousMinutes * 60000 && t.departure <= now + settings.nextMinutes * 60000);
}

class API {
  constructor(transport, now = () => Date.now()) { this.transport = transport; this.now = now; }
  async call(endpoint, values = {}, method = 'GET') {
    const url = WPROC + '/site/reservation/' + endpoint + (method === 'GET' ? '?' + form(values) : '');
    const data = await this.transport.json(url, method, method === 'POST' ? values : null);
    if (String(data.e) === '10042') throw new BusinessError('登录会话已失效，请重新登录。', 'AUTH');
    if (String(data.e) !== '0') {
      if (data.e === undefined || data.e === null) throw new AppError('预约接口缺少业务状态，请先核实结果。', 'FORMAT');
      throw new BusinessError(safeMessage(data.m, '服务器拒绝本次操作。'), data.e);
    }
    return data.d;
  }
  async schedules(date) {
    const d = await this.call('list-page', { hall_id: 1, time: date, p: 1, page_size: 0 });
    return normalizeSchedules(d && d.list);
  }
  async reservations() {
    const now = this.now();
    const d = await this.call('my-list-time', { p: 1, page_size: 0, status: 0, sort_time: true, sort: 'desc',
      date_sta: beijingDate(now), date_end: beijingDate(now + 6 * 86400000) });
    return normalizeReservations(d && d.data, this.now());
  }
  launch(trip) {
    return this.call('launch', { resource_id: trip.resourceId, data: JSON.stringify([{ date: trip.date, period: trip.period, sub_resource_id: 0 }]) }, 'POST');
  }
  cancel(reservation) { return this.call('single-time-cancel', { appointment_id: reservation.id, 'data_id[0]': reservation.dataId }, 'POST'); }
  async qr(reservation) {
    const d = await this.call('get-sign-qrcode', { type: 0, id: reservation.id, hall_appointment_data_id: reservation.dataId });
    return this.requireCode(d);
  }
  async temporary(trip) {
    const d = await this.call('get-sign-qrcode', { type: 1, resource_id: trip.resourceId, text: trip.time });
    return this.requireCode(d);
  }
  requireCode(d) {
    if (!d || typeof d.code !== 'string' || !d.code.trim()) throw new AppError('服务器没有返回有效的乘车码。');
    return d.code;
  }
}

const tripDetails = t => t.name + '\n' + t.date + ' ' + t.time;

async function settledReads(requests) {
  // Drain the entire batch before a possible re-login changes the session cookies.
  const results = await Promise.allSettled(requests);
  const failure = results.find(result => result.status === 'rejected');
  if (failure) throw failure.reason;
  return results.map(result => result.value);
}

async function readTimetable(api, dates) {
  const uniqueDates = [...new Set(dates)];
  const results = await settledReads([...uniqueDates.map(date => api.schedules(date)), api.reservations()]);
  const reservations = results.pop();
  const trips = [...new Map(results.flat().map(trip => [trip.key, trip])).values()]
    .sort((a, b) => a.departure - b.departure);
  return { trips, reservations };
}

class Controller {
  constructor(api, ui, vault, now = () => Date.now()) { Object.assign(this, { api, ui, vault, now }); this.busy = false; }
  async selectTrip(trips, reservations) {
    if (!trips.length) { await this.ui.message('没有匹配班次', '可以改用“按日期查询”查看其他班次。'); return; }
    // Multiple candidates are always explicitly chosen. One candidate still needs confirmation below.
    const trip = trips.length === 1 ? trips[0] : await this.ui.choose('选择班次', '请核对完整路线、日期和发车时间。', trips,
      t => t.date + ' ' + t.time + ' · ' + t.name + (matchingReservations(t, reservations).length ? ' · 已预约' : ' · 余票 ' + (Number.isFinite(t.margin) ? t.margin : '未知')));
    if (trip) await this.handleTrip(trip, reservations);
  }
  async handleTrip(trip, reservations = []) {
    if (this.busy) return;
    this.busy = true;
    try {
      const existing = matchingReservations(trip, reservations);
      if (existing.length) {
        this.vault.clearPending(trip);
        const reservation = existing.length === 1 ? existing[0] : await this.ui.choose('选择已有预约', tripDetails(trip), existing, r => '预约 ' + r.id + ' / ' + r.dataId);
        if (reservation) await this.showReservation(reservation);
        return;
      }
      if (this.vault.hasPending(trip)) throw new AppError('这个班次有一笔待核实提交。请先查看“我的预约”，或在“待核实提交”中核实后解锁。');
      if (trip.departure <= this.now()) {
        if (trip.date !== beijingDate(this.now()) || trip.departure < this.now() - DEFAULTS.previousMinutes * 60000) throw new AppError('已超出临时码查询范围。');
        if (!await this.ui.confirm('获取临时码？', tripDetails(trip) + '\n临时码不代表已预约，能否乘车以校方规则为准。', '获取临时码')) return;
        if (trip.date !== beijingDate(this.now()) || trip.departure < this.now() - DEFAULTS.previousMinutes * 60000) throw new AppError('班次已超出临时码查询范围，请重新查询。');
        await this.ui.showQR(await this.api.temporary(trip), trip, '临时码');
        return;
      }
      // Use the displayed data; the submit response is authoritative for availability.
      if (!await this.ui.confirm('确认预约？', tripDetails(trip) + '\n查询时余票：' + trip.margin, '确认预约')) return;
      if (this.ui.closed) throw new Cancelled();
      if (trip.departure <= this.now()) throw new AppError('确认期间班次已发车，请重新查询。');
      this.vault.markPending(trip); // Durable before POST; survives interruption / app termination.
      let result;
      try { result = await this.api.launch(trip); }
      catch (e) {
        if (e instanceof BusinessError || e.code === 'AUTH') { this.vault.clearPending(trip); throw e; }
        throw new AppError('预约提交结果未能确认。请先查看“我的预约”或官方页面，本次不会自动重试。', 'UNCERTAIN');
      }
      this.vault.clearPending(trip);
      // Booking success and QR retrieval are separate. A QR error must never re-submit.
      try {
        let reservation;
        if (result && integer(result.id) && integer(result.hall_appointment_data_id)) {
          reservation = { ...trip, id: String(result.id), dataId: String(result.hall_appointment_data_id) };
        } else {
          const matches = matchingReservations(trip, await this.api.reservations());
          if (matches.length !== 1) throw new AppError('暂时无法唯一匹配预约记录。');
          reservation = matches[0];
        }
        await this.showReservation(reservation);
      } catch (error) {
        if (this.ui.closed || error instanceof Cancelled) throw error;
        await this.ui.message('预约已成功', '乘车码暂时未能显示。请从“我的预约”重新获取，无需再次预约。');
      }
    } finally { this.busy = false; }
  }
  async showReservation(reservation) { await this.ui.showQR(await this.api.qr(reservation), reservation, '乘车码'); }
  async myReservations(initialItems) {
    const items = initialItems || await this.api.reservations();
    if (!items.length) { await this.ui.message('暂无当前预约', '如果刚刚提交，请稍后刷新核实。'); return; }
    const r = await this.ui.choose('我的预约', '选择要查看的班次。', items, tripDetails);
    if (!r) return;
    const action = await this.ui.choose('预约详情', tripDetails(r), ['乘车码', '取消预约'], x => x);
    if (action === '乘车码') await this.showReservation(r);
    if (action === '取消预约') {
      if (!await this.ui.confirm('确认取消预约？', tripDetails(r), '取消这笔预约', true)) return;
      try { await this.api.cancel(r); }
      catch (e) {
        if (e instanceof BusinessError || e.code === 'AUTH') throw e;
        throw new AppError('取消结果未能确认，请刷新“我的预约”核实。本次不会自动重试。');
      }
      await this.ui.message('已取消预约', tripDetails(r));
    }
  }
  async resolvePending(fetchReservations = () => this.api.reservations()) {
    const prefix = String(this.vault.data.username || '') + ':';
    const entries = Object.entries(this.vault.data.pending).filter(([key]) => key.startsWith(prefix));
    if (!entries.length) { await this.ui.message('没有待核实提交', '目前没有结果不明的预约请求。'); return; }
    const entry = await this.ui.choose('待核实提交', '先检查服务器记录，再决定是否解除重复提交保护。', entries, ([, t]) => tripDetails(t));
    if (!entry) return;
    const [key, trip] = entry;
    const matches = matchingReservations(trip, await fetchReservations());
    if (matches.length) {
      delete this.vault.data.pending[key]; this.vault.save();
      await this.showReservation(matches[0]); return;
    }
    if (await this.ui.confirm('已核实没有预约？', tripDetails(trip) + '\n当前列表尚无记录。请确认已在官方页面核实没有这笔预约，再解除保护；这一步不会提交预约。', '已核实，解除保护', true)) {
      delete this.vault.data.pending[key]; this.vault.save();
    }
  }
}

class ScreenBrightness {
  constructor(device) { this.device = device; this.original = null; }
  maximize() {
    if (this.original === null) this.original = this.device.screenBrightness();
    this.device.setScreenBrightness(1);
  }
  restore() {
    if (this.original === null) return;
    this.device.setScreenBrightness(this.original);
    this.original = null;
  }
}

class ScriptableUI {
  constructor(options = {}) {
    this.view = options.view || new WebView();
    this.brightness = options.brightness || new ScreenBrightness(Device);
    this.qrHDRStore = options.qrHDRStore;
    this.html = options.html === undefined ? HTML_DOCUMENT : options.html;
    this.closed = false;
    this.started = false;
    this.sequence = 0;
    this.timerFactory = options.timerFactory || ((ms, repeats, callback) => Timer.schedule(ms, repeats, callback));
    this.deadlineTimerFactory = options.deadlineTimerFactory || scheduleTimer;
    this.closeListeners = new Set();
    this.closedPromise = new Promise(resolve => { this.resolveClosed = resolve; });
  }
  async bounded(operation) {
    if (this.closed) throw new Cancelled();
    let onClose;
    const closed = new Promise((_, reject) => {
      onClose = () => reject(new Cancelled()); this.closeListeners.add(onClose);
    });
    try {
      return await withTimeout(() => Promise.race([Promise.resolve().then(operation), closed]), 8000, this.deadlineTimerFactory);
    } finally { this.closeListeners.delete(onClose); }
  }
  async setStatus(message) {
    if (this.closed || !this.started || this.failed) return;
    try { await this.bounded(() => this.view.evaluateJavaScript('window.Marchkov.setStatus(' + JSON.stringify(message) + ')')); }
    catch (_) { /* A status update must not prevent the actual request retry. */ }
  }
  async start() {
    if (this.started) return;
    try {
      await this.bounded(() => this.view.loadHTML(this.html));
      const ready = await this.bounded(() => this.view.evaluateJavaScript('Boolean(window.Marchkov && window.Marchkov.version === 3 && typeof window.Marchkov.render === "function" && typeof window.Marchkov.takeEvent === "function")'));
      if (ready !== true) throw new Error('UI-BOOT');
      this.started = true;
    } catch (_) {
      await this.fail('UI-BOOT');
      throw new AppError('HTML 初始化失败（UI-BOOT）。', 'UI');
    }
  }
  showWindow() {
    if (this.presentation || this.closed) return;
    // The first page has already been rendered by a completed, non-callback evaluation.
    this.presentation = this.view.present(false).then(() => this.didClose(), () => this.didClose());
  }
  async fail(code) {
    this.failed = true;
    this.brightness.restore();
    const version = typeof APP_VERSION === 'string' ? APP_VERSION : 'development';
    const html = '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:28px;background:white;color:#18372e;font:17px -apple-system;line-height:1.8"><h1>马池口助手</h1><h2>界面未能初始化</h2><p>诊断代码：' + code + '</p><p>请关闭此窗口，确认已替换最新 Marchkov.js 的完整内容后重试。如仍失败，请提供此诊断代码。</p><small>v' + version + '</small></body>';
    try { await this.bounded(() => this.view.loadHTML(html)); }
    catch (_) { this.didClose(); return; }
    this.started = true;
    this.showWindow();
  }
  didClose() {
    if (this.closed) return;
    this.closed = true;
    for (const listener of this.closeListeners) listener();
    this.closeListeners.clear();
    try { this.brightness.restore(); } catch (_) { /* finish() will retry restoration. */ }
    this.resolveClosed({ action: 'closed' });
    // Clear any entered credentials; there is no outstanding callback evaluation.
    this.view.evaluateJavaScript('window.Marchkov.close()').catch(() => {});
  }
  async waitForPoll() {
    let timer, onClose;
    const elapsed = new Promise(resolve => {
      onClose = resolve; this.closeListeners.add(onClose);
      timer = this.timerFactory(100, false, resolve);
    });
    try { if (!this.closed) await elapsed; }
    finally { if (timer) timer.invalidate(); this.closeListeners.delete(onClose); }
  }
  async finish() {
    try {
      if (this.started && !this.closed) await this.closedPromise;
    } finally { this.brightness.restore(); }
  }
  async recover(model) {
    // Reload only the waiting page, never replay its previously submitted action.
    this.started = false;
    return this.request(model, true);
  }
  async request(model, recovered = false) {
    if (this.closed) throw new Cancelled();
    await this.start();
    if (this.closed) throw new Cancelled();
    if (this.failed) throw new AppError('HTML 界面已停止，请关闭窗口后重试。', 'UI');
    const id = ++this.sequence;
    const payload = JSON.stringify({ ...model, id }).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    let rendered;
    try { rendered = await this.bounded(() => this.view.evaluateJavaScript('window.Marchkov.render(' + payload + ')')); }
    catch (error) {
      if (error.code === 'TIMEOUT' && !recovered && !this.closed) return this.recover(model);
      rendered = null;
    }
    if (!rendered || rendered.ok !== true) {
      if (this.closed) throw new Cancelled();
      await this.fail('UI-RENDER');
      throw new AppError('HTML 页面绘制失败（UI-RENDER）。', 'UI');
    }
    if (this.closed) throw new Cancelled();
    this.showWindow();
    let answer, stalledPolls = 0, polledOk = false;
    try {
      while (!answer && !this.closed) {
        // Yield before the first poll as well, so the native presentation can paint.
        await this.waitForPoll();
        if (this.closed) throw new Cancelled();
        try {
          const raw = await this.bounded(() => this.view.evaluateJavaScript('window.Marchkov.takeEvent()'));
          answer = typeof raw === 'string' ? (raw ? JSON.parse(raw) : null) : raw;
          if (answer && answer.action === 'stalled') {
            if (!recovered || polledOk) return this.recover(model);
            throw new AppError('HTML 交互连接失败（UI-BRIDGE）。', 'UI');
          }
          stalledPolls = 0;
          polledOk = true;
        } catch (error) {
          if (this.closed) throw new Cancelled();
          if (error.code === 'TIMEOUT' && stalledPolls === 0) {
            // Returning from iOS background can time out an in-flight poll while the page is still live.
            stalledPolls = 1;
            continue;
          }
          throw error;
        }
      }
    } catch (error) {
      if (this.closed) throw new Cancelled();
      if (error.code === 'TIMEOUT' && (!recovered || polledOk)) return this.recover(model);
      await this.fail('UI-BRIDGE');
      throw new AppError('HTML 交互连接失败（UI-BRIDGE）。', 'UI');
    }
    if (this.closed || !answer || answer.action === 'closed') throw new Cancelled();
    if (answer.id !== id) throw new Cancelled();
    return answer;
  }
  async message(title, message) { await this.request({ kind: 'message', title, message }); }
  async confirm(title, message, action, destructive = false) {
    const result = await this.request({ kind: 'confirm', title, message, action, destructive });
    return result.action === 'confirm';
  }
  async choose(title, message, items, label) {
    const rows = items.map(item => {
      const row = { label: label(item) };
      if (item && typeof item === 'object' && item.time && item.date && item.name) {
        Object.assign(row, { time: item.time, date: item.date, name: item.name });
        row.meta = row.label.includes(' · 已预约') ? '已预约 · 查看乘车码'
          : (Number.isFinite(item.margin) ? '余票 ' + item.margin
          : (row.label.startsWith('预约 ') ? row.label : '查看详情'));
      }
      return row;
    });
    const result = await this.request({ kind: title === '马池口助手' ? 'home' : 'list', title, message, items: rows });
    return result.action === 'select' && Number.isInteger(result.value) && result.value >= 0 && result.value < items.length ? items[result.value] : null;
  }
  async input(title, message, value = '') {
    const result = await this.request({ kind: 'input', title, message, value, inputType: title === '查询日期' ? 'date' : 'text' });
    return result.action === 'submit' && typeof result.value === 'string' ? result.value.trim() : null;
  }
  async credentials(username) {
    const result = await this.request({ kind: 'credentials', title: '登录北大 IAAA', message: '登录一次，之后优先复用已保存的会话。', username });
    const value = result.value;
    return result.action === 'submit' && value && typeof value.username === 'string' && typeof value.password === 'string'
      ? { username: value.username.trim(), password: value.password } : null;
  }
  async showQR(code, trip, type) {
    if (this.closed) throw new Cancelled();
    const qr = qrcode(0, 'M'); qr.addData(code, 'Byte'); qr.make();
    const svg = qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true })
      .replace('preserveAspectRatio="xMinYMin meet"', 'preserveAspectRatio="xMidYMid meet"');
    if (this.qrHDREnabled === undefined) {
      this.qrHDREnabled = true;
      try { this.qrHDREnabled = this.qrHDRStore?.read() !== 'off'; }
      catch (_) { /* An unavailable preference must not prevent showing the code. */ }
    }
    const model = { kind: 'qr', title: type, codeType: type, name: trip.name, date: trip.date, time: trip.time, svg, fetchedAt: beijingClock() };
    try {
      this.brightness.maximize();
      while (true) {
        const result = await this.request({ ...model, hdrEnabled: this.qrHDREnabled });
        if (result.action !== 'toggle-hdr') return;
        this.qrHDREnabled = !this.qrHDREnabled;
        try { this.qrHDRStore?.write(this.qrHDREnabled ? 'on' : 'off'); }
        catch (_) { /* Keep the user's choice for this run if saving fails. */ }
      }
    } finally { this.brightness.restore(); }
  }
}

async function encryptPassword(password, publicKey) {
  const view = new WebView();
  await withTimeout(() => view.loadHTML('<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'"><script>' + RSA_LIBRARY.replace(/<\/script/gi, '<\\/script') + '</script>'), 8000);
  const value = await withTimeout(() => view.evaluateJavaScript(`(() => {
    if (!window.crypto || !window.crypto.getRandomValues) return "";
    const rsa = new JSEncrypt(); rsa.setPublicKey(${JSON.stringify(publicKey)});
    return rsa.encrypt(${JSON.stringify(password)}) || "";
  })()`), 8000);
  if (typeof value !== 'string' || !value) throw new AppError('密码加密失败，请确认 Scriptable 和 iOS 已更新。');
  return value;
}

async function runScriptable() {
  if (config.runsInWidget || config.runsInAccessoryWidget) {
    const widget = new ListWidget(); widget.addText('马池口助手'); widget.addSpacer(8); widget.addText('点击查询班次');
    widget.url = URLScheme.forRunningScript(); Script.setWidget(widget); Script.complete(); return;
  }
  // Shortcuts can present this HTML interface even when runsInApp is false.
  // Consent is enforced by awaited HTML confirmations, not by the launch context.
  const ui = new ScriptableUI({ qrHDRStore: {
    read: () => Keychain.contains(QR_HDR_KEY) ? Keychain.get(QR_HDR_KEY) : null,
    write: value => Keychain.set(QR_HDR_KEY, value),
  } });
  try {
    await ui.start();
    const vault = new Vault({ read: () => Keychain.contains(VAULT_KEY) ? Keychain.get(VAULT_KEY) : null, write: value => Keychain.set(VAULT_KEY, value) });
    const transport = new Transport(vault, url => new Request(url), {
      isClosed: () => ui.closed,
      onRetry: () => ui.setStatus('连接不稳定，正在重试（1/1）…'),
    });
    const api = new API(transport);
    const auth = new Auth(transport, vault, ui, encryptPassword);
    const controller = new Controller(api, ui, vault);
    while (true) {
      const action = await ui.choose('马池口助手', '',
        ['附近班次', '按日期查询', '我的预约', '待核实提交', '重新登录 / 更换账号', '清除登录信息'], x => x);
      if (!action) break;
      try {
        if (action === '清除登录信息') {
          if (await ui.confirm('清除保存的登录信息？', '移除本脚本保存的账号、密码和会话 Cookie。待核实提交记录会保留以防重复预约。', '清除', true)) {
            vault.forget(); transport.jar = new CookieJar();
            await ui.message('已清除', '下次查询将要求重新输入账号和密码。');
          }
          continue;
        }
        if (action === '重新登录 / 更换账号') {
          await auth.login(true); await ui.message('登录成功', '账号和会话已保存至 Keychain。'); continue;
        }
        if (action === '我的预约') { await controller.myReservations(await auth.read(() => api.reservations())); continue; }
        if (action === '待核实提交') { await controller.resolvePending(() => auth.read(() => api.reservations())); continue; }
        let trips, snapshot;
        if (action === '附近班次') {
          const now = Date.now();
          const dates = [...new Set([beijingDate(now - DEFAULTS.previousMinutes * 60000), beijingDate(now), beijingDate(now + DEFAULTS.nextMinutes * 60000)])];
          snapshot = await auth.read(() => readTimetable(api, dates));
          trips = nearby(snapshot.trips, Date.now());
        } else {
          const date = await ui.input('查询日期', '格式 YYYY-MM-DD，例如 ' + beijingDate(), beijingDate());
          if (date === null) continue;
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || normalizeDate(date) !== date) throw new AppError('请输入有效日期（YYYY-MM-DD）。');
          snapshot = await auth.read(() => readTimetable(api, [date]));
          trips = snapshot.trips.filter(t => t.date === date && t.departure > Date.now());
        }
        const reservations = snapshot.reservations;
        trips = trips.filter(t => matchingReservations(t, reservations).length || t.margin > 0 || (t.departure <= Date.now() && t.date === beijingDate()));
        await controller.selectTrip(trips, reservations);
      } catch (e) {
        if (ui.closed || ui.failed) break;
        if (e.code === 'CANCEL') continue;
        if (e.code === 'AUTH') {
          transport.jar.clear('wproc.pku.edu.cn'); transport.persist();
          await ui.message('需要重新认证', '再次选择查询时将重新登录。刚才的预约操作不会自动重放。');
        } else await ui.message('未完成', e instanceof AppError ? e.message : '运行出现异常，请重启脚本后重试；若刚才提交了预约，请先核实“我的预约”。');
      }
    }
  } catch (e) {
    if (!ui.closed && !ui.failed) {
      if (ui.started) await ui.message('无法启动', e instanceof AppError ? e.message : '请检查 Scriptable 的 Keychain 权限和网络。');
      else console.error('HTML 界面未能加载，请重新运行脚本。');
    }
  } finally {
    try { await ui.finish(); } finally { Script.complete(); }
  }
}

// CommonJS is only for local offline tests. Scriptable executes the generated footer.
if (typeof module !== 'undefined') module.exports = { AppError, BusinessError, Cancelled, CookieJar, Vault, Transport, Auth, API, Controller, ScriptableUI, ScreenBrightness,
  normalizeSchedules, normalizeReservations, matchingReservations, nearby, beijingDate, normalizeDate, form, parseURL, resolveRedirect, runScriptable, encryptPassword, settledReads, readTimetable, withTimeout, retryableRead };
