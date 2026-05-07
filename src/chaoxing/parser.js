const EMPTY_ASSIGNMENT_MARKERS = ['暂无作业', 'class="empty"', "class='empty'"];

export function parseCoursesFromBackclazzdata(input) {
  const json = typeof input === 'string' ? JSON.parse(input) : input;
  const channelList = Array.isArray(json?.channelList) ? json.channelList : [];

  return channelList.flatMap((channel) => {
    if (channel?.cataid !== '100000002') return [];

    const content = channel.content || {};
    const courseData = Array.isArray(content.course?.data) ? content.course.data : [];
    const course = courseData[0] || {};
    const courseId = str(course.id);
    const classId = str(channel.key);
    const cpi = str(channel.cpi);

    if (!courseId || !classId) return [];

    return [
      {
        id: courseId,
        name: str(content.name) || '(未知课程)',
        teacherName: str(course.teacherfactor),
        classId,
        cpi,
        isArchived: Number(content.isFiled || 0) === 1,
      },
    ];
  });
}

export function parseAssignmentsFromTaskListHTML(html, { courseId, courseName, now = new Date() }) {
  if (!html || EMPTY_ASSIGNMENT_MARKERS.some((marker) => html.includes(marker))) return [];

  const assignments = [];
  const liRegex = /<li\b([^>]*)>([\s\S]*?)<\/li>/gi;
  let match;

  while ((match = liRegex.exec(html))) {
    const attrs = match[1] || '';
    const block = match[2] || '';
    if (!/onclick\s*=\s*["']goTask\(this\);?["']/i.test(attrs)) continue;

    const id = attrValue(attrs, 'data1') || attrValue(attrs, 'data') || '';
    if (!id) continue;

    const title = firstTagText(block, 'p') || '(作业)';
    const statusRaw = firstPlainSpanText(block);
    const remainingTime = firstSpanTextByClass(block, 'fr');

    assignments.push({
      id,
      courseId,
      courseName,
      title,
      dueDate: parseRelativeTimeString(remainingTime, now),
      status: statusLabel(statusRaw),
      type: '作业',
      remainingTime,
    });
  }

  return assignments;
}

export function parseRelativeTimeString(value, now = new Date()) {
  const text = stripTags(value || '').trim();
  if (!text) return null;
  if (text.includes('已过期') || text.includes('已截止') || text.includes('已超时')) {
    return new Date(now.getTime() - 60_000);
  }

  let seconds = 0;
  seconds += numberBefore(text, '周') * 7 * 86_400;
  seconds += numberBefore(text, '天') * 86_400;
  seconds += numberBefore(text, '小时') * 3_600;
  seconds += numberBefore(text, '分钟') * 60;
  seconds += numberBefore(text, '秒');

  return seconds > 0 ? new Date(now.getTime() + seconds * 1000) : null;
}

export function statusLabel(raw) {
  const text = decodeEntities(stripTags(raw || '')).trim();
  if (text === '0' || text === '未做') return '未提交';
  if (text === '1' || text === '已做') return '已提交';
  if (text === '2' || text === '已截止') return '已截止';
  return text || '未提交';
}

function attrValue(attrs, name) {
  const regex = new RegExp(`\\b${escapeRegExp(name)}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = regex.exec(attrs);
  return match ? decodeEntities(match[2] ?? match[3] ?? match[4] ?? '').trim() : '';
}

function firstTagText(html, tag) {
  const regex = new RegExp(`<${escapeRegExp(tag)}\\b[^>]*>([\\s\\S]*?)<\\/${escapeRegExp(tag)}>`, 'i');
  const match = regex.exec(html);
  return match ? decodeEntities(stripTags(match[1])).trim() : '';
}

function firstPlainSpanText(html) {
  const spanRegex = /<span\b([^>]*)>([\s\S]*?)<\/span>/gi;
  let match;
  while ((match = spanRegex.exec(html))) {
    const attrs = match[1] || '';
    if (!/\bclass\s*=/i.test(attrs)) {
      return decodeEntities(stripTags(match[2])).trim();
    }
  }
  return '';
}

function firstSpanTextByClass(html, className) {
  const spanRegex = /<span\b([^>]*)>([\s\S]*?)<\/span>/gi;
  let match;
  while ((match = spanRegex.exec(html))) {
    const classes = attrValue(match[1] || '', 'class').split(/\s+/);
    if (classes.includes(className)) {
      return decodeEntities(stripTags(match[2])).trim();
    }
  }
  return '';
}

function stripTags(value) {
  return String(value).replace(/<[^>]*>/g, '');
}

function decodeEntities(value) {
  return String(value)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)));
}

function numberBefore(text, unit) {
  const match = new RegExp(`(\\d+)\\s*${escapeRegExp(unit)}`).exec(text);
  return match ? Number.parseInt(match[1], 10) : 0;
}

function str(value) {
  if (value == null) return '';
  return String(value);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
