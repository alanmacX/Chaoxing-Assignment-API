import { createServer } from 'node:http';
import { ChaoxingClient } from '../chaoxing/client.js';
import { CookieJar } from '../chaoxing/cookie-jar.js';
import { toVisibleAssignmentItems } from '../chaoxing/assignment-filter.js';

export function createApp({ config, store }) {
  return createServer(async (req, res) => {
    try {
      applyCORS(req, res, config);
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      if (!authorize(req, config)) {
        sendJSON(res, 401, {
          ok: false,
          error: { code: 'UNAUTHORIZED', message: '缺少或错误的 Authorization Bearer token。' },
        });
        return;
      }

      await route(req, res, { config, store });
    } catch (error) {
      sendError(res, error);
    }
  });
}

async function route(req, res, { config, store }) {
  const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
  const segments = url.pathname.split('/').filter(Boolean);

  if (req.method === 'GET' && url.pathname === '/health') {
    sendJSON(res, 200, { ok: true, data: { status: 'ok' } });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/v1/sessions/qr') {
    const session = await store.createSession();
    const client = clientForSession(session, config);
    const qr = await client.createQRSession();

    session.cookies = client.cookieJar.toJSON();
    session.qr = {
      uuid: qr.uuid,
      enc: qr.enc,
      createdAt: new Date().toISOString(),
    };
    const saved = await store.saveSession(session);
    const qrPngBase64 = qr.qrPNGData.toString('base64');

    sendJSON(res, 201, {
      ok: true,
      data: {
        sessionId: saved.id,
        uuid: qr.uuid,
        qrPngBase64,
        qrImageDataUrl: `data:image/png;base64,${qrPngBase64}`,
      },
    });
    return;
  }

  if (segments[0] !== 'v1' || segments[1] !== 'sessions' || !segments[2]) {
    throw httpError(404, 'NOT_FOUND', '接口不存在。');
  }

  const sessionId = segments[2];

  if (req.method === 'DELETE' && segments.length === 3) {
    await store.deleteSession(sessionId);
    sendJSON(res, 200, { ok: true, data: { deleted: true } });
    return;
  }

  const session = await store.getSession(sessionId);
  const client = clientForSession(session, config);

  if (req.method === 'GET' && segments.length === 3) {
    const auth = await client.verifySession();
    await persistSession(store, session, client, { auth });
    sendJSON(res, 200, { ok: true, data: { sessionId, ...auth } });
    return;
  }

  if (req.method === 'POST' && segments[3] === 'qr' && segments[4] === 'poll') {
    if (!session.qr?.uuid || !session.qr?.enc) {
      throw httpError(409, 'QR_SESSION_MISSING', '这个 session 没有可轮询的二维码。');
    }

    const result = await client.pollQR({ uuid: session.qr.uuid, enc: session.qr.enc });
    const auth =
      result.status === 'confirmed'
        ? { isLoggedIn: Boolean(result.isLoggedIn), userName: result.userName || '' }
        : session.auth;
    await persistSession(store, session, client, { auth });

    sendJSON(res, 200, {
      ok: true,
      data: {
        sessionId,
        ...result,
        isLoggedIn: auth.isLoggedIn,
        userName: auth.userName,
      },
    });
    return;
  }

  if (req.method === 'POST' && segments[3] === 'logout') {
    client.logout();
    await persistSession(store, session, client, { auth: { isLoggedIn: false, userName: '' }, qr: null });
    sendJSON(res, 200, { ok: true, data: { sessionId, isLoggedIn: false } });
    return;
  }

  if (req.method === 'GET' && segments[3] === 'courses') {
    const includeArchived = boolQuery(url, 'includeArchived', true);
    const courses = await client.fetchCourses({ includeArchived });
    await persistSession(store, session, client);
    sendJSON(res, 200, {
      ok: true,
      data: {
        sessionId,
        count: courses.length,
        courses,
      },
    });
    return;
  }

  if (req.method === 'GET' && segments[3] === 'assignments') {
    const includeArchived = boolQuery(url, 'includeArchived', true);
    const includeSubmitted = boolQuery(url, 'includeSubmitted', false);
    const raw = boolQuery(url, 'raw', false);
    const assignments = await client.fetchAllAssignments({ includeArchived });
    await persistSession(store, session, client);

    const result = raw
      ? assignments
      : toVisibleAssignmentItems(assignments, { includeSubmitted, now: new Date() });

    sendJSON(res, 200, {
      ok: true,
      data: {
        sessionId,
        count: result.length,
        raw,
        includeSubmitted,
        includeArchived,
        assignments: result,
      },
    });
    return;
  }

  throw httpError(404, 'NOT_FOUND', '接口不存在。');
}

function clientForSession(session, config) {
  const client = new ChaoxingClient({
    cookieJar: CookieJar.fromJSON(session.cookies),
    mobileUserAgent: config.userAgent.mobile,
    desktopUserAgent: config.userAgent.desktop,
    requestConcurrency: config.requestConcurrency,
  });
  client.isLoggedIn = Boolean(session.auth?.isLoggedIn);
  client.userName = session.auth?.userName || '';
  return client;
}

async function persistSession(store, session, client, patch = {}) {
  const next = {
    ...session,
    ...patch,
    auth: patch.auth || {
      isLoggedIn: Boolean(client.isLoggedIn),
      userName: client.userName || '',
    },
    cookies: client.cookieJar.toJSON(),
  };
  return store.saveSession(next);
}

function authorize(req, config) {
  if (req.url === '/health' || !config.apiToken) return true;
  const expected = `Bearer ${config.apiToken}`;
  return req.headers.authorization === expected;
}

function applyCORS(req, res, config) {
  if (!config.corsOrigin) return;
  res.setHeader('Access-Control-Allow-Origin', config.corsOrigin);
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
}

function boolQuery(url, key, fallback) {
  if (!url.searchParams.has(key)) return fallback;
  const value = String(url.searchParams.get(key)).toLowerCase();
  return value === '1' || value === 'true' || value === 'yes';
}

function sendJSON(res, status, value) {
  const body = JSON.stringify(value, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendError(res, error) {
  const status = error.status || 500;
  sendJSON(res, status, {
    ok: false,
    error: {
      code: error.code || 'INTERNAL_ERROR',
      message: error.message || '服务内部错误。',
    },
  });
}

function httpError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}
