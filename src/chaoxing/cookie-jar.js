const SAME_SITE_ATTRS = new Set(['lax', 'strict', 'none']);

export class CookieJar {
  constructor(cookies = []) {
    this.cookies = cookies.map(normalizeCookie).filter(Boolean);
  }

  static fromJSON(value) {
    if (!Array.isArray(value)) return new CookieJar();
    return new CookieJar(value);
  }

  toJSON() {
    this.removeExpired();
    return this.cookies.map((cookie) => ({ ...cookie }));
  }

  clear(predicate = () => true) {
    this.cookies = this.cookies.filter((cookie) => !predicate(cookie));
  }

  setFromHeaders(headers, responseURL) {
    for (const value of getSetCookieHeaders(headers)) {
      this.setCookie(value, responseURL);
    }
  }

  setCookie(setCookie, responseURL) {
    const url = new URL(responseURL);
    const parts = splitCookieParts(setCookie);
    const [nameValue, ...attrs] = parts;
    const eq = nameValue.indexOf('=');
    if (eq <= 0) return;

    const name = nameValue.slice(0, eq).trim();
    const value = nameValue.slice(eq + 1).trim();
    if (!name) return;

    const cookie = {
      name,
      value,
      domain: url.hostname.toLowerCase(),
      hostOnly: true,
      path: defaultPath(url.pathname),
      expires: null,
      secure: false,
      httpOnly: false,
      sameSite: '',
    };

    for (const attr of attrs) {
      const attrEq = attr.indexOf('=');
      const key = (attrEq >= 0 ? attr.slice(0, attrEq) : attr).trim().toLowerCase();
      const attrValue = attrEq >= 0 ? attr.slice(attrEq + 1).trim() : '';

      if (key === 'domain' && attrValue) {
        cookie.domain = attrValue.replace(/^\./, '').toLowerCase();
        cookie.hostOnly = false;
      } else if (key === 'path' && attrValue) {
        cookie.path = attrValue.startsWith('/') ? attrValue : `/${attrValue}`;
      } else if (key === 'expires' && attrValue) {
        const ts = Date.parse(attrValue);
        cookie.expires = Number.isNaN(ts) ? null : new Date(ts).toISOString();
      } else if (key === 'max-age' && attrValue) {
        const seconds = Number.parseInt(attrValue, 10);
        cookie.expires = Number.isFinite(seconds)
          ? new Date(Date.now() + seconds * 1000).toISOString()
          : cookie.expires;
      } else if (key === 'secure') {
        cookie.secure = true;
      } else if (key === 'httponly') {
        cookie.httpOnly = true;
      } else if (key === 'samesite' && SAME_SITE_ATTRS.has(attrValue.toLowerCase())) {
        cookie.sameSite = attrValue;
      }
    }

    const isExpired = cookie.expires && Date.parse(cookie.expires) <= Date.now();
    this.cookies = this.cookies.filter((current) => !sameCookie(current, cookie));
    if (!isExpired) this.cookies.push(cookie);
  }

  headerFor(requestURL) {
    const url = new URL(requestURL);
    this.removeExpired();

    return this.cookies
      .filter((cookie) => cookieMatchesURL(cookie, url))
      .sort((a, b) => b.path.length - a.path.length)
      .map((cookie) => `${cookie.name}=${cookie.value}`)
      .join('; ');
  }

  removeExpired(now = Date.now()) {
    this.cookies = this.cookies.filter((cookie) => {
      if (!cookie.expires) return true;
      return Date.parse(cookie.expires) > now;
    });
  }
}

export function getSetCookieHeaders(headers) {
  if (!headers) return [];
  if (typeof headers.getSetCookie === 'function') {
    return headers.getSetCookie();
  }
  const value = typeof headers.get === 'function' ? headers.get('set-cookie') : '';
  return value ? splitSetCookieHeader(value) : [];
}

function normalizeCookie(cookie) {
  if (!cookie || typeof cookie.name !== 'string' || !cookie.name) return null;
  return {
    name: cookie.name,
    value: String(cookie.value ?? ''),
    domain: String(cookie.domain ?? '').replace(/^\./, '').toLowerCase(),
    hostOnly: Boolean(cookie.hostOnly),
    path: String(cookie.path || '/'),
    expires: cookie.expires || null,
    secure: Boolean(cookie.secure),
    httpOnly: Boolean(cookie.httpOnly),
    sameSite: String(cookie.sameSite || ''),
  };
}

function sameCookie(a, b) {
  return a.name === b.name && a.domain === b.domain && a.path === b.path;
}

function cookieMatchesURL(cookie, url) {
  if (cookie.secure && url.protocol !== 'https:') return false;
  if (!domainMatches(cookie, url.hostname.toLowerCase())) return false;
  return pathMatches(cookie.path, url.pathname || '/');
}

function domainMatches(cookie, hostname) {
  if (cookie.hostOnly) return hostname === cookie.domain;
  return hostname === cookie.domain || hostname.endsWith(`.${cookie.domain}`);
}

function pathMatches(cookiePath, requestPath) {
  if (requestPath === cookiePath) return true;
  if (requestPath.startsWith(cookiePath)) {
    return cookiePath.endsWith('/') || requestPath[cookiePath.length] === '/';
  }
  return false;
}

function defaultPath(pathname) {
  if (!pathname || pathname[0] !== '/') return '/';
  const lastSlash = pathname.lastIndexOf('/');
  return lastSlash <= 0 ? '/' : pathname.slice(0, lastSlash);
}

function splitCookieParts(setCookie) {
  const parts = [];
  let current = '';
  let inExpires = false;

  for (let index = 0; index < setCookie.length; index += 1) {
    const char = setCookie[index];
    current += char;

    const lower = current.toLowerCase();
    if (lower.endsWith('expires=')) inExpires = true;
    if (inExpires && char === ';') inExpires = false;

    if (!inExpires && char === ';') {
      parts.push(current.slice(0, -1).trim());
      current = '';
    }
  }

  if (current.trim()) parts.push(current.trim());
  return parts;
}

function splitSetCookieHeader(header) {
  const cookies = [];
  let current = '';
  let inExpires = false;

  for (let index = 0; index < header.length; index += 1) {
    const char = header[index];
    current += char;

    const lower = current.toLowerCase();
    if (lower.endsWith('expires=')) inExpires = true;
    if (inExpires && char === ';') inExpires = false;

    if (!inExpires && char === ',') {
      const rest = header.slice(index + 1);
      if (/^\s*[^=;,]+=[^;,]*/.test(rest)) {
        cookies.push(current.slice(0, -1).trim());
        current = '';
      }
    }
  }

  if (current.trim()) cookies.push(current.trim());
  return cookies;
}
