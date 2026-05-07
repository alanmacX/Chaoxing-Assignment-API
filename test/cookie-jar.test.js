import test from 'node:test';
import assert from 'node:assert/strict';

import { CookieJar } from '../src/chaoxing/cookie-jar.js';

test('CookieJar stores and returns matching cookies', () => {
  const jar = new CookieJar();
  jar.setCookie('uid=123; Domain=.chaoxing.com; Path=/; HttpOnly', 'https://passport2.chaoxing.com/login');
  jar.setCookie('route=abc; Path=/login', 'https://passport2.chaoxing.com/login');

  assert.equal(
    jar.headerFor('https://sso.chaoxing.com/apis/login/userLogin4Uname.do'),
    'uid=123'
  );
  assert.equal(
    jar.headerFor('https://passport2.chaoxing.com/login/index'),
    'route=abc; uid=123'
  );
});

test('CookieJar removes expired cookies', () => {
  const jar = new CookieJar();
  jar.setCookie('uid=123; Max-Age=3600; Path=/', 'https://passport2.chaoxing.com/login');
  jar.setCookie('uid=gone; Max-Age=0; Path=/', 'https://passport2.chaoxing.com/login');

  assert.equal(jar.headerFor('https://passport2.chaoxing.com/login'), '');
});
