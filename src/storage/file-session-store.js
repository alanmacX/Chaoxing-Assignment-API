import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export class FileSessionStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.sessionsDir = join(dataDir, 'sessions');
  }

  async createSession() {
    const now = new Date().toISOString();
    const session = {
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
      auth: {
        isLoggedIn: false,
        userName: '',
      },
      qr: null,
      cookies: [],
    };
    await this.saveSession(session);
    return session;
  }

  async getSession(id) {
    assertSessionId(id);
    try {
      const raw = await readFile(this.pathFor(id), 'utf8');
      return JSON.parse(raw);
    } catch (error) {
      if (error.code === 'ENOENT') throw sessionNotFound(id);
      throw error;
    }
  }

  async saveSession(session) {
    assertSessionId(session.id);
    await mkdir(this.sessionsDir, { recursive: true });
    const next = {
      ...session,
      updatedAt: new Date().toISOString(),
    };
    await writeFile(this.pathFor(session.id), `${JSON.stringify(next, null, 2)}\n`);
    return next;
  }

  async deleteSession(id) {
    assertSessionId(id);
    await rm(this.pathFor(id), { force: true });
  }

  pathFor(id) {
    return join(this.sessionsDir, `${id}.json`);
  }
}

function assertSessionId(id) {
  if (!/^[a-zA-Z0-9_-]+$/.test(String(id || ''))) {
    const error = new Error('sessionId 格式不正确。');
    error.code = 'INVALID_SESSION_ID';
    error.status = 400;
    throw error;
  }
}

function sessionNotFound(id) {
  const error = new Error(`会话不存在: ${id}`);
  error.code = 'SESSION_NOT_FOUND';
  error.status = 404;
  return error;
}
