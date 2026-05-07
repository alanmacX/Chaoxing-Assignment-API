import { CookieJar } from './cookie-jar.js';
import { parseAssignmentsFromTaskListHTML, parseCoursesFromBackclazzdata } from './parser.js';
import { toVisibleAssignmentItems } from './assignment-filter.js';

const BASE_URL = 'https://passport2.chaoxing.com';
const COURSE_URL = 'https://mooc1-api.chaoxing.com/mycourse/backclazzdata?view=json&mcode=&rss=1';
const SSO_VERIFY_URL = 'https://sso.chaoxing.com/apis/login/userLogin4Uname.do';

export class ChaoxingClient {
  constructor({
    cookieJar = new CookieJar(),
    mobileUserAgent,
    desktopUserAgent,
    requestConcurrency = 6,
    fetchImpl = fetch,
  } = {}) {
    this.cookieJar = cookieJar;
    this.mobileUserAgent =
      mobileUserAgent ||
      'Mozilla/5.0 (Linux; Android 12; MI10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0.0.0 Mobile Safari/537.36 com.chaoxing.mobile/ChaoXingStudy_3_6.7.2_android_phone_10831_263';
    this.desktopUserAgent =
      desktopUserAgent ||
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
    this.requestConcurrency = requestConcurrency;
    this.fetchImpl = fetchImpl;
    this.isLoggedIn = false;
    this.userName = '';
  }

  async createQRSession() {
    await this.request(`${BASE_URL}/login`);

    const refresh = await this.request(`${BASE_URL}/refreshQRCode`, {
      method: 'POST',
      referer: `${BASE_URL}/login`,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    });
    const json = parseJSON(refresh.text);
    const uuid = json?.uuid;
    const enc = json?.enc;
    if (!uuid || !enc) throw badResponse('学习通二维码接口响应缺少 uuid 或 enc。');

    const qr = await this.request(`${BASE_URL}/createqr?uuid=${encodeURIComponent(uuid)}&fid=-1`);
    if (!qr.body.length) throw badResponse('学习通二维码图片为空。');

    return { uuid, enc, qrPNGData: qr.body };
  }

  async pollQR({ uuid, enc }) {
    const body = new URLSearchParams({
      uuid,
      enc,
      doubleFactorLogin: '0',
      forbidotherlogin: '0',
    });

    const response = await this.request(`${BASE_URL}/getauthstatus/v2`, {
      method: 'POST',
      referer: `${BASE_URL}/login`,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });
    const json = parseJSON(response.text);
    if (!json) return { status: 'error', message: '解析扫码状态失败。' };

    if (json.status === true) {
      const auth = await this.finalizeLogin();
      return { status: 'confirmed', ...auth };
    }

    switch (Number(json.type)) {
      case 4:
        return { status: 'scanned' };
      case 6:
      case 7:
        return { status: 'expired' };
      default:
        return { status: 'waiting' };
    }
  }

  async finalizeLogin() {
    await this.request('http://i.mooc.chaoxing.com/space/index');

    const response = await this.request(SSO_VERIFY_URL);
    const json = parseJSON(response.text);
    if (json?.result === true) {
      this.isLoggedIn = true;
      this.userName = json?.msg?.name || '';
      return { isLoggedIn: true, userName: this.userName };
    }

    return this.verifySession();
  }

  async verifySession() {
    const response = await this.request(SSO_VERIFY_URL);
    const json = parseJSON(response.text);
    const ok = json?.result === true;
    this.isLoggedIn = ok;
    this.userName = ok ? json?.msg?.name || '' : '';
    return { isLoggedIn: this.isLoggedIn, userName: this.userName };
  }

  async fetchCourses({ includeArchived = true } = {}) {
    await this.requireLoggedIn();
    const response = await this.request(COURSE_URL, {
      mobile: true,
      referer: 'https://i.chaoxing.com',
    });
    const json = parseJSON(response.text);
    const courses = parseCoursesFromBackclazzdata(json);
    return includeArchived ? courses : courses.filter((course) => !course.isArchived);
  }

  async fetchAssignmentsForCourse(course) {
    await this.requireLoggedIn();
    const url = new URL('https://mooc1-api.chaoxing.com/work/task-list');
    url.searchParams.set('courseId', course.id);
    url.searchParams.set('classId', course.classId);
    url.searchParams.set('cpi', course.cpi || '');

    const response = await this.request(url, {
      mobile: true,
      referer: 'https://mooc1.chaoxing.com',
    });
    return parseAssignmentsFromTaskListHTML(response.text, {
      courseId: course.id,
      courseName: course.name,
    });
  }

  async fetchAllAssignments({ includeArchived = true } = {}) {
    const courses = await this.fetchCourses({ includeArchived });
    const batches = await mapLimit(courses, this.requestConcurrency, (course) =>
      this.fetchAssignmentsForCourse(course).catch(() => [])
    );
    return batches
      .flat()
      .sort((a, b) => dateOrInfinity(a.dueDate) - dateOrInfinity(b.dueDate));
  }

  async fetchAssignmentItems({
    includeArchived = true,
    includeSubmitted = false,
    now = new Date(),
  } = {}) {
    const assignments = await this.fetchAllAssignments({ includeArchived });
    return toVisibleAssignmentItems(assignments, { includeSubmitted, now });
  }

  logout() {
    this.cookieJar.clear((cookie) => cookie.domain.includes('chaoxing') || cookie.domain.includes('mooc'));
    this.isLoggedIn = false;
    this.userName = '';
  }

  async requireLoggedIn() {
    const auth = await this.verifySession();
    if (!auth.isLoggedIn) {
      const error = new Error('未登录学习通，请先扫码登录。');
      error.code = 'NOT_LOGGED_IN';
      error.status = 401;
      throw error;
    }
  }

  async request(input, options = {}) {
    let url = new URL(input);
    let method = options.method || 'GET';
    let body = options.body;
    const headers = new Headers(options.headers || {});
    const maxRedirects = options.maxRedirects ?? 8;

    for (let redirectCount = 0; redirectCount <= maxRedirects; redirectCount += 1) {
      const requestHeaders = new Headers(headers);
      requestHeaders.set('User-Agent', options.mobile ? this.mobileUserAgent : this.desktopUserAgent);
      if (options.mobile) {
        requestHeaders.set('X-Requested-With', 'com.chaoxing.mobile');
        requestHeaders.set('Accept-Language', 'zh_CN');
      }
      if (options.referer) requestHeaders.set('Referer', options.referer);

      const cookieHeader = this.cookieJar.headerFor(url);
      if (cookieHeader) requestHeaders.set('Cookie', cookieHeader);

      const response = await this.fetchImpl(url, {
        method,
        headers: requestHeaders,
        body,
        redirect: 'manual',
      });
      this.cookieJar.setFromHeaders(response.headers, response.url || url.href);

      if (isRedirect(response.status)) {
        const location = response.headers.get('location');
        if (!location) break;
        url = new URL(location, url);
        if (response.status === 303 || ((response.status === 301 || response.status === 302) && method !== 'GET')) {
          method = 'GET';
          body = undefined;
        }
        continue;
      }

      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const text = buffer.toString('utf8');
      if (response.status >= 400) {
        const error = new Error(`学习通接口返回 HTTP ${response.status}`);
        error.code = 'UPSTREAM_HTTP_ERROR';
        error.status = 502;
        error.upstreamStatus = response.status;
        throw error;
      }
      return { response, body: buffer, text };
    }

    const error = new Error('学习通接口重定向次数过多。');
    error.code = 'TOO_MANY_REDIRECTS';
    error.status = 502;
    throw error;
  }
}

function parseJSON(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function isRedirect(status) {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

function badResponse(message) {
  const error = new Error(message);
  error.code = 'BAD_UPSTREAM_RESPONSE';
  error.status = 502;
  return error;
}

function dateOrInfinity(value) {
  const time = value ? new Date(value).getTime() : Number.POSITIVE_INFINITY;
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;

  async function run() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index], index);
    }
  }

  const workers = Array.from({ length: Math.min(Math.max(limit, 1), items.length) }, run);
  await Promise.all(workers);
  return results;
}
