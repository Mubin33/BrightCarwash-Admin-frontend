// Synthetic mock of the Bright Side NestJS backend for the admin E2E journeys. No real data and
// no network egress: it listens on 127.0.0.1 only.
//
// Two callers reach it:
//  - the dashboard's own BFF route handlers (src/app/api/auth/*), server to server, because the
//    E2E web server runs with API_BASE_URL / NEXT_PUBLIC_API_BASE_URL pointing here;
//  - the browser, for every other API call (axios / fetch to NEXT_PUBLIC_API_BASE_URL), with CORS.
//
// Control plane:  POST /__test/reset | POST /__test/expire-challenges | POST /__test/seed-campaigns | POST /__test/seed-payments | GET /__test/log | GET /__test/state
import http from 'node:http';

const PORT = Number(process.env.MOCK_API_PORT || 4010);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (payload) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}.c3ludGhldGljLXNpZw`;
const rid = () => Math.random().toString(36).slice(2, 10);

export const PASSWORD = 'Passw0rd!Ok1';
const TOTP = '123456';
const RESET_OTP = '246810';
const RECOVERY_CODES = Array.from({ length: 10 }, (_, i) => `3f9a${i}-0c2b7-9d4e5-a1b2c`);
// A second enrolled account with its own recovery codes: a code is only good for the account it was issued to.
const OTHER_RECOVERY_CODES = Array.from({ length: 10 }, (_, i) => `7c1d${i}-5e8a2-4b6f9-c3d0e`);
// 1x1 PNG: stands in for the backend-built QR code.
const QR = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

// mfa: 'none' signs straight in, 'enroll' must set up an authenticator, 'totp' is enrolled.
// reset: 'code' needs an authenticator code to reset by email, 'blocked' must enroll first.
const BASE_USERS = {
  'super@example.com': { id: 'u-super', first: 'Sam', last: 'Super', role: 'Super Admin', roleId: 'r-super', perms: [], mfa: 'none' },
  'enroll@example.com': { id: 'u-enr', first: 'Ena', last: 'Enroll', role: 'Super Admin', roleId: 'r-super', perms: [], mfa: 'enroll' },
  'mfa@example.com': { id: 'u-mfa', first: 'Mia', last: 'Mfa', role: 'Super Admin', roleId: 'r-super', perms: [], mfa: 'totp', reset: 'code' },
  'mfa2@example.com': { id: 'u-mfa2', first: 'Max', last: 'Other', role: 'Super Admin', roleId: 'r-super', perms: [], mfa: 'totp', reset: 'code', codes: OTHER_RECOVERY_CODES },
  'blocked@example.com': { id: 'u-blk', first: 'Bo', last: 'Blocked', role: 'Staff', roleId: 'r-staff', perms: ['lead:read'], mfa: 'enroll', reset: 'blocked' },
  // Same role, two permission sets: only the second may open the AI chat pages (chatbot service permissions, A-31).
  'nochat@example.com': { id: 'u-nochat', first: 'Nia', last: 'NoChat', role: 'Staff', roleId: 'r-staff', perms: ['dashboard:view', 'lead:read'], mfa: 'none' },
  'chat@example.com': { id: 'u-chat', first: 'Cy', last: 'Chat', role: 'Staff', roleId: 'r-staff', perms: ['dashboard:view', 'lead:read', 'chatbot-session:read', 'knowledge-base:read', 'chatbot_campaign:read'], mfa: 'none' },
};

let S;
let USERS;
const byId = (id) => Object.values(USERS).find((u) => u.id === id);
const recoveryCodesOf = (u) => u.codes || RECOVERY_CODES;
const emailOf = (u) => Object.keys(USERS).find((e) => USERS[e] === u);

function fresh() {
  const now = Date.now();
  USERS = Object.fromEntries(Object.entries(BASE_USERS).map(([e, u]) => [e, { ...u }]));
  S = {
    log: [],
    sessions: {}, // refresh token -> user id
    revokedSessions: new Set(), // session ids revoked by logout
    usedRecoveryCodes: new Set(), // `${userId}:${code}`: each recovery code works once
    challenges: {}, // MFA challenge -> { userId, attempts }
    enrollments: {}, // enrollment token -> { userId, started }
    pwd: Object.fromEntries(Object.keys(USERS).map((e) => [e, PASSWORD])),
    payments: Array.from({ length: 12 }, (_, i) => ({
      id: `pay-${i + 1}`,
      transaction_id: `TXN-${1000 + i}`,
      customer_name: ['Alex Rivera', 'Jamie Chen', 'Taylor Brooks', 'Morgan Diaz'][i % 4],
      service: ['Full Detail', 'Express Wash', 'Ceramic Coat'][i % 3],
      // Dollars, as the backend stores them (Decimal(10,2) sent as a string).
      amount: i === 0 ? '1234.50' : (25 + i * 5).toFixed(2),
      currency: 'USD',
      status: ['PAID', 'PENDING', 'FAILED', 'REFUNDED'][i % 4],
      created_at: new Date(now - i * 86400000).toISOString(),
      updated_at: new Date(now - i * 86400000).toISOString(),
      lead_id: `lead-${(i % 6) + 1}`,
    })),
    stages: [
      { id: 'st-new', name: 'New Lead', color: '#0098E8', sort_order: 1, icon: null, lead_count: 3 },
      { id: 'st-con', name: 'Contracted', color: '#F5A623', sort_order: 2, icon: null, lead_count: 2 },
      { id: 'st-won', name: 'Converted', color: '#006F1F', sort_order: 3, icon: null, lead_count: 1 },
    ],
    leads: Array.from({ length: 6 }, (_, i) => ({
      id: `lead-${i + 1}`,
      name: ['Casey Morgan', 'Drew Patel', 'Riley Stone', 'Jordan Lee', 'Avery Kim', 'Quinn Ross'][i],
      email: `customer${i + 1}@example.com`,
      phone: `+1555010${i}00`,
      service: ['Full Detail', 'Express Wash', 'Ceramic Coat'][i % 3],
      vehicle: ['Sedan', 'SUV', 'Truck'][i % 3],
      source: ['Website', 'Referral'][i % 2],
      priority: ['HIGH', 'MEDIUM', 'LOW'][i % 3],
      deposit_status: ['PAID', 'NONE'][i % 2],
      stage_id: ['st-new', 'st-new', 'st-new', 'st-con', 'st-con', 'st-won'][i],
      created_at: new Date(now - i * 3600000 * 30).toISOString(),
      assigned_to_id: null,
      notes: [],
      noteEntries: [],
    })),
    roles: [
      { id: 'r-super', name: 'Super Admin', description: 'Everything' },
      { id: 'r-staff', name: 'Staff', description: 'Limited' },
    ],
    members: [
      { id: 'u-super', first_name: 'Sam', last_name: 'Super', email: 'super@example.com', roleId: 'r-super', is_active: true },
      { id: 'm-2', first_name: 'Pat', last_name: 'Worker', email: 'pat.worker@example.com', roleId: 'r-staff', is_active: true },
    ],
    mfaResets: [],
    campaigns: [],
    templates: [
      { id: 'tpl-1', name: 'Spring Template', description: 'Seasonal offer', type: 'EMAIL', editorType: 'RAW_HTML', userId: null, isArchived: false,
        createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', emailBody: { subject: 'Spring', htmlContent: '<p>Hello</p>' }, html: '<p>Hello</p>' },
    ],
  };
}
fresh();

function send(res, status, body, headers = {}) {
  const isText = typeof body === 'string';
  res.writeHead(status, { 'content-type': isText ? 'text/plain' : 'application/json', ...headers });
  res.end(isText ? body : JSON.stringify(body));
}
const meta = (total, page = 1, limit = 10) => ({
  totalItems: total, itemCount: Math.min(limit, Math.max(0, total - (page - 1) * limit)), itemsPerPage: limit,
  totalPages: Math.max(1, Math.ceil(total / limit)), currentPage: page, hasNextPage: page * limit < total, hasPreviousPage: page > 1,
});
const decode = (t) => { try { return JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()); } catch { return null; } };
function issue(userId) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const sessionId = `sess-${rid()}`;
  const access = jwt({ sub: userId, sessionId, exp, jti: rid() });
  const refresh = jwt({ sub: userId, sessionId, exp: exp + 86400, typ: 'refresh', jti: rid() });
  S.sessions[refresh] = userId;
  return { type: 'Bearer', access_token: access, refresh_token: refresh };
}
function authedUser(req) {
  const tok = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const p = tok && decode(tok);
  if (!p || p.exp * 1000 < Date.now()) return null;
  return byId(p.sub) || null;
}
const cookie = (req, name) => (req.headers.cookie || '').split(/;\s*/).map((c) => c.split('=')).find(([k]) => k === name)?.[1];
const signedIn = (u) => ({ success: true, message: 'ok', authorization: issue(u.id), roles: [u.role] });

function leadDto(l, detail = false) {
  const st = S.stages.find((s) => s.id === l.stage_id);
  const o = { ...l, stage: st && { id: st.id, name: st.name, color: st.color, icon: '' } };
  if (detail) Object.assign(o, { activity_timelines: [{ id: 'a1', description: 'Lead created', created_at: l.created_at, user: null }], assignment_history: [], attachments: [] });
  return o;
}

async function route(req, res, url, body) {
  const p = url.pathname.replace(/\/+$/, '') || '/';
  const m = req.method;
  const q = url.searchParams;
  let mm;
  // ---- control plane
  if (p === '/__test/reset') { fresh(); return send(res, 200, { ok: true }); }
  if (p === '/__test/log') return send(res, 200, S.log);
  // Test hook: the MFA challenges and enrollments time out (as they do after expires_in seconds).
  if (p === '/__test/expire-challenges' && m === 'POST') { S.challenges = {}; S.enrollments = {}; return send(res, 200, { success: true }); }
  // Test hook: `count` scheduled campaigns named "Campaign 01".., created one minute apart, so the highest number is the newest.
  if (p === '/__test/seed-campaigns' && m === 'POST') {
    const count = Number(body?.count || 11);
    const now = Date.now();
    S.campaigns = Array.from({ length: count }, (_, i) => {
      const n = String(i + 1).padStart(2, '0');
      const created = new Date(now - (count - i) * 60000).toISOString();
      return { id: `cmp-${i + 1}`, name: `Campaign ${n}`, tags: [], status: 'SCHEDULED', channelType: 'EMAIL', scheduledAt: new Date(now + 86400000 * (i + 1)).toISOString(),
        emailConfig: { subject: `Subject ${n}`, senderName: '', senderEmail: '', leadGroup: { name: 'All Customers' }, leadGroupId: 'g-1', templateId: null, htmlContent: '' },
        analytics: {}, createdAt: created, updatedAt: created };
    });
    return send(res, 200, { success: true, count });
  }
  // Test hook: replaces the payments with the given `{ transaction_id, amount }` rows (amount in dollars, as a string).
  if (p === '/__test/seed-payments' && m === 'POST') {
    const now = Date.now();
    S.payments = (body?.payments || []).map((r, i) => ({
      id: `pay-${i + 1}`, transaction_id: r.transaction_id, customer_name: r.customer_name || 'Seed Customer', service: 'Full Detail', amount: r.amount, currency: 'USD',
      status: r.status || 'PAID', created_at: new Date(now - i * 86400000).toISOString(), updated_at: new Date(now - i * 86400000).toISOString(), lead_id: 'lead-1',
    }));
    return send(res, 200, { success: true, count: S.payments.length });
  }
  if (p === '/__test/state') return send(res, 200, { campaigns: S.campaigns, mfaResets: S.mfaResets, pwd: S.pwd });
  if (p.startsWith('/socket.io')) return send(res, 404, 'no sockets in mock');

  // ---- sign-in (reached through the BFF)
  if (p === '/auth/login' && m === 'POST') {
    const email = String(body?.email || '').toLowerCase();
    const u = USERS[email];
    if (!u || body.password !== S.pwd[email]) return send(res, 401, { success: false, statusCode: 401, message: 'Invalid email or password' });
    if (u.mfa === 'enroll') {
      const t = `enr-${rid()}`;
      S.enrollments[t] = { userId: u.id };
      return send(res, 200, { success: true, message: 'Set up an authenticator app', mfa_enrollment_required: true, method: 'totp', enrollment_token: t, expires_in: 600 });
    }
    if (u.mfa === 'totp') {
      const t = `chal-${rid()}`;
      S.challenges[t] = { userId: u.id, attempts: 5 };
      return send(res, 200, { success: true, message: 'Enter your authenticator code', mfa_required: true, method: 'totp', challenge_token: t, expires_in: 300 });
    }
    return send(res, 200, signedIn(u));
  }
  if (p === '/auth/login/2fa/enroll/start' && m === 'POST') { // browser, direct
    const e = S.enrollments[body?.enrollment_token];
    if (!e) return send(res, 401, { success: false, code: 'MFA_CHALLENGE_INVALID', message: 'Enrollment expired' });
    e.started = true;
    return send(res, 200, { success: true, method: 'totp', secret: 'JBSWY3DPEHPK3PXPJBSWY3DP', otpauth_uri: 'otpauth://totp/BrightSide:e2e?secret=JBSWY3DPEHPK3PXP', qr_code_data_url: QR });
  }
  if (p === '/auth/login/2fa/enroll/confirm' && m === 'POST') {
    const e = S.enrollments[body?.enrollment_token];
    if (!e || !e.started) return send(res, 401, { success: false, code: 'MFA_CHALLENGE_INVALID', message: 'Enrollment expired' });
    if (body.code !== TOTP) return send(res, 400, { success: false, message: 'Invalid code', attempts_remaining: 4 });
    delete S.enrollments[body.enrollment_token];
    const u = byId(e.userId);
    u.mfa = 'totp';
    return send(res, 200, { ...signedIn(u), recovery_codes: recoveryCodesOf(u) });
  }
  if (p === '/auth/login/2fa/verify' && m === 'POST') {
    const c = S.challenges[body?.challenge_token];
    if (!c) return send(res, 401, { success: false, code: 'MFA_CHALLENGE_INVALID', message: 'Sign-in session expired' });
    const user = byId(c.userId);
    const recoveryKey = `${user.id}:${body.code}`;
    const isRecovery = body.code !== TOTP && recoveryCodesOf(user).includes(body.code) && !S.usedRecoveryCodes.has(recoveryKey);
    if (body.code !== TOTP && !isRecovery) {
      c.attempts -= 1;
      return send(res, 400, { success: false, message: 'Invalid code', attempts_remaining: c.attempts });
    }
    if (isRecovery) S.usedRecoveryCodes.add(recoveryKey);
    delete S.challenges[body.challenge_token];
    return send(res, 200, signedIn(byId(c.userId)));
  }
  if (p === '/auth/refresh-tokens' && m === 'POST') { // BFF sends the HttpOnly cookie as Cookie: refresh_token=
    const tok = decodeURIComponent(cookie(req, 'refresh_token') || '');
    const uid = S.sessions[tok];
    if (!uid || S.revokedSessions.has(decode(tok)?.sessionId)) return send(res, 401, { success: false, message: 'Invalid refresh token' });
    delete S.sessions[tok];
    return send(res, 200, { success: true, authorization: issue(uid) });
  }
  if (p === '/auth/logout' && m === 'POST') { // revokes the session of the access token
    const sid = decode((req.headers.authorization || '').replace(/^Bearer\s+/i, ''))?.sessionId;
    if (sid) S.revokedSessions.add(sid);
    return send(res, 200, { success: true });
  }

  // ---- password reset (browser, direct)
  if (p === '/auth/forgot-password/send-otp') return send(res, 200, { success: true, message: 'If the account exists, a code was sent' });
  if (p === '/auth/forgot-password/verify-otp') {
    if (body?.otp !== RESET_OTP) return send(res, 400, { success: false, message: 'Invalid or expired OTP' });
    return send(res, 200, { success: true, message: 'OTP verified' });
  }
  if (p === '/auth/forgot-password/reset-password') {
    const email = String(body?.email || '').toLowerCase();
    const u = USERS[email];
    if (body?.otp !== RESET_OTP || !u) return send(res, 400, { success: false, message: 'Invalid or expired OTP' });
    if (u.reset === 'blocked') return send(res, 403, { success: false, code: 'MFA_ENROLLMENT_REQUIRED_CONTACT_ADMIN', message: 'Authenticator enrollment required' });
    if (u.reset === 'code' && !body.mfa_code) return send(res, 400, { success: false, code: 'MFA_CODE_REQUIRED', message: 'Authenticator code required' });
    if (u.reset === 'code' && body.mfa_code !== TOTP) return send(res, 401, { success: false, code: 'MFA_CODE_INVALID', message: 'Invalid authenticator code' });
    S.pwd[email] = body.new_password;
    return send(res, 200, { success: true, message: 'Password reset' });
  }

  // ---- everything below needs a valid access token
  const u = authedUser(req);
  if (!u) return send(res, 401, { success: false, statusCode: 401, message: 'Unauthorized' });

  if (p === '/auth/me') {
    return send(res, 200, { success: true, data: { id: u.id, first_name: u.first, last_name: u.last, email: emailOf(u), avatar: null,
      roleUsers: [{ role: { id: u.roleId, name: u.role } }], permissions: u.perms } });
  }

  // payments
  if (p === '/payment-transaction/stats') return send(res, 200, { success: true, message: 'ok', data: {
    totalRevenue: { value: 12345.5, percentage: '12', status: 'up' }, paidDeposits: { value: 8000, percentage: '5', status: 'up' },
    pending: { value: 3000, percentage: '2', status: 'down' }, failed: { value: 345, percentage: '1', status: 'down' } } });
  if (p === '/payment-transaction/export/csv') { // the backend builds the file; the dashboard only saves what it sends
    let rows = S.payments;
    if (q.get('status')) rows = rows.filter((r) => r.status === q.get('status'));
    const csv = ['Transaction ID,Customer,Amount,Currency,Status', ...rows.map((r) => `${r.transaction_id},${r.customer_name},${r.amount},${r.currency},${r.status}`)].join('\n') + '\n';
    return send(res, 200, csv, { 'content-type': 'text/csv', 'content-disposition': 'attachment; filename="payments-export.csv"' });
  }
  if (p === '/payment-transaction') {
    const page = Number(q.get('page') || 1), limit = Number(q.get('limit') || 10);
    let rows = S.payments;
    if (q.get('status')) rows = rows.filter((r) => r.status === q.get('status'));
    return send(res, 200, { success: true, message: 'ok', data: { transactions: rows.slice((page - 1) * limit, page * limit), meta: meta(rows.length, page, limit) } });
  }

  // leads (bookings)
  if (p === '/admin/lead/stages') return send(res, 200, { success: true, data: S.stages });
  if (p === '/admin/lead/metrics') return send(res, 200, { success: true, message: 'ok', data: {
    keyMetrics: { totalLeads: { current: 6, percentageChange: 10 }, newThisWeek: { current: 3, percentageChange: 5 }, conversionSuccessRate: { current: 20, percentageChange: 1 }, depositRevenueCollected: { current: 900, percentageChange: 2 } },
    performanceTrend: [{ month: 'Jan', total: 3, converted: 1 }, { month: 'Feb', total: 5, converted: 2 }],
    statusDistribution: S.stages.map((s) => ({ stageName: s.name, count: s.lead_count, color: s.color })) } });
  if ((mm = p.match(/^\/admin\/lead\/(lead-[\w-]+)$/)) && m === 'GET') {
    const l = S.leads.find((x) => x.id === mm[1]);
    return l ? send(res, 200, { success: true, data: leadDto(l, true) }) : send(res, 404, { success: false, message: 'Lead not found' });
  }
  if (p === '/admin/lead' || p === '/admin/lead/assigned-to-me') {
    let rows = S.leads;
    const s = (q.get('search') || '').toLowerCase();
    if (s) rows = rows.filter((l) => (l.name + l.email).toLowerCase().includes(s));
    if (q.get('stage_id')) rows = rows.filter((l) => l.stage_id === q.get('stage_id'));
    const page = Number(q.get('page') || 1), limit = Number(q.get('limit') || 10);
    return send(res, 200, { success: true, message: 'ok', data: rows.slice((page - 1) * limit, page * limit).map((l) => leadDto(l)),
      meta: { page, limit, total_count: rows.length, total_pages: Math.max(1, Math.ceil(rows.length / limit)), has_next: false, has_previous: false } });
  }

  // team
  if (p === '/admin/members' && m === 'GET') {
    return send(res, 200, { success: true, message: 'ok', data: S.members.map((x) => ({ id: x.id, first_name: x.first_name, last_name: x.last_name, name: `${x.first_name} ${x.last_name}`,
      email: x.email, avatar: null, username: null, is_active: x.is_active, status: x.is_active ? 1 : 0, created_at: '2026-01-02T00:00:00Z',
      roleUsers: [{ user_id: x.id, role_id: x.roleId, role: S.roles.find((r) => r.id === x.roleId) }] })), meta: meta(S.members.length) });
  }
  if ((mm = p.match(/^\/admin\/members\/([\w-]+)\/2fa\/reset$/)) && m === 'POST') {
    // Step-up: the acting admin proves presence with their own authenticator code.
    if (!body?.mfa_code) return send(res, 400, { success: false, code: 'MFA_CODE_REQUIRED', message: 'Authenticator code required' });
    if (body.mfa_code !== TOTP) return send(res, 401, { success: false, code: 'MFA_CODE_INVALID', message: 'Invalid authenticator code' });
    S.mfaResets.push(mm[1]);
    return send(res, 200, { success: true, message: 'Two-factor state has been reset for Pat Worker.' });
  }
  if (p === '/admin/role' && m === 'GET') return send(res, 200, { success: true, data: S.roles });

  // campaigns
  if (p === '/admin/campaigns/campaigns' && m === 'GET') {
    // Same contract as the backend: newest first, then search by name, status filter and page/limit.
    const page = Number(q.get('page') || 1), limit = Number(q.get('limit') || 10);
    const term = (q.get('search') || '').toLowerCase();
    let rows = [...S.campaigns].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    if (term) rows = rows.filter((c) => c.name.toLowerCase().includes(term));
    if (q.get('status')) rows = rows.filter((c) => c.status === q.get('status'));
    return send(res, 200, { success: true, message: 'ok', data: { campaigns: rows.slice((page - 1) * limit, page * limit), meta: meta(rows.length, page, limit) } });
  }
  if (p === '/admin/campaigns/campaigns' && m === 'POST') {
    const c = { id: `cmp-${S.campaigns.length + 1}`, name: body.name, tags: body.tags || [], status: 'DRAFT', channelType: 'EMAIL', scheduledAt: body.scheduledAt || null,
      emailConfig: { subject: body.subject, senderName: '', senderEmail: '', leadGroup: { name: 'All Customers' }, leadGroupId: body.leadGroupId, templateId: body.templateId || null, htmlContent: '' },
      analytics: {}, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    S.campaigns.push(c);
    return send(res, 201, { success: true, message: 'created', data: c });
  }
  if ((mm = p.match(/^\/admin\/campaigns\/campaigns\/([\w-]+)\/launch$/)) && m === 'POST') {
    const c = S.campaigns.find((x) => x.id === mm[1]);
    if (!c) return send(res, 404, { message: 'Campaign not found' });
    c.status = c.scheduledAt ? 'SCHEDULED' : 'RUNNING';
    return send(res, 200, { success: true, message: 'launched' });
  }
  if ((mm = p.match(/^\/admin\/campaigns\/campaigns\/([\w-]+)\/status-action$/)) && m === 'POST') {
    const c = S.campaigns.find((x) => x.id === mm[1]);
    if (!c) return send(res, 404, { message: 'Campaign not found' });
    if (body?.action === 'SUSPEND' && c.status === 'SCHEDULED') c.status = 'SUSPENDED';
    else if (body?.action === 'RESTART' && c.status === 'SUSPENDED' && Date.parse(body.newScheduledAt) > Date.now()) { c.status = 'SCHEDULED'; c.scheduledAt = body.newScheduledAt; }
    else return send(res, 400, { message: `Cannot ${body?.action} a ${c.status} campaign` });
    return send(res, 200, { success: true, data: c });
  }
  if ((mm = p.match(/^\/admin\/campaigns\/campaigns\/([\w-]+)$/))) {
    const c = S.campaigns.find((x) => x.id === mm[1]);
    if (!c) return send(res, 404, { message: 'Campaign not found' });
    if (m === 'PATCH' || m === 'PUT') Object.assign(c, body || {});
    return send(res, 200, { success: true, data: c });
  }
  if (p === '/admin/lead-groups') return send(res, 200, { success: true, data: { groups: [{ id: 'g-1', name: 'All Customers', description: 'Everyone', _count: { leads: 5 } }], meta: meta(1) } });
  if (p === '/admin/templates' && m === 'GET') return send(res, 200, { success: true, data: S.templates, meta: { total: S.templates.length, totalPages: 1 } });
  if ((mm = p.match(/^\/admin\/templates\/([\w-]+)$/)) && m === 'GET') {
    const t = S.templates.find((x) => x.id === mm[1]);
    return t ? send(res, 200, { success: true, data: t }) : send(res, 404, { message: 'Template not found' });
  }

  if (p === '/admin/notifications/offset-feed') return send(res, 200, { success: true, data: [], meta: meta(0) });
  if (p === '/admin/notifications/metrics') return send(res, 200, { success: true, data: { unread: 0, total: 0 } });

  S.log.push({ unhandled: true, method: m, path: p + url.search });
  return send(res, 200, { success: true, message: 'mock default', data: [], meta: meta(0) });
}

const server = http.createServer((req, res) => {
  res.setHeader('access-control-allow-origin', req.headers.origin || '*');
  res.setHeader('access-control-allow-credentials', 'true');
  res.setHeader('access-control-allow-headers', req.headers['access-control-request-headers'] || 'authorization,content-type');
  res.setHeader('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('access-control-expose-headers', 'content-disposition');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', async () => {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    let body = null;
    const raw = Buffer.concat(chunks).toString();
    if (raw) { try { body = JSON.parse(raw); } catch { body = raw; } }
    if (!url.pathname.startsWith('/__test')) {
      S.log.push({ method: req.method, path: url.pathname + url.search, auth: !!req.headers.authorization, bff: !!req.headers['x-bff-signature'],
        body: url.pathname.includes('/auth/') ? undefined : body });
    }
    try { await route(req, res, url, body); } catch (e) { console.error(e); send(res, 500, { message: String(e) }); }
  });
});
server.listen(PORT, '127.0.0.1', () => console.log(`mock api on ${PORT}`));
