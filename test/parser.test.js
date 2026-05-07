import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parseAssignmentsFromTaskListHTML,
  parseCoursesFromBackclazzdata,
  parseRelativeTimeString,
} from '../src/chaoxing/parser.js';
import { isUnfinishedAssignment, toVisibleAssignmentItems } from '../src/chaoxing/assignment-filter.js';

test('parseCoursesFromBackclazzdata extracts Chaoxing course entries only', () => {
  const courses = parseCoursesFromBackclazzdata({
    channelList: [
      {
        cataid: '100000017',
        content: { name: 'folder' },
      },
      {
        cataid: '100000002',
        key: 456,
        cpi: '789',
        content: {
          name: '软件工程',
          isFiled: 1,
          course: {
            data: [{ id: 123, teacherfactor: '王老师' }],
          },
        },
      },
    ],
  });

  assert.deepEqual(courses, [
    {
      id: '123',
      name: '软件工程',
      teacherName: '王老师',
      classId: '456',
      cpi: '789',
      isArchived: true,
    },
  ]);
});

test('parseAssignmentsFromTaskListHTML extracts id, title, status and relative due date', () => {
  const now = new Date('2026-05-08T00:00:00.000Z');
  const html = `
    <ul>
      <li onclick="goTask(this);" data="ignored" data1="998877">
        <p>实验报告 &amp; 课堂练习</p>
        <span>未做</span>
        <span class="fr">剩余2天3小时4分钟</span>
      </li>
      <li onclick="goTask(this);" data1="112233">
        <p>已交作业</p>
        <span>已做</span>
        <span class="fr">剩余1小时</span>
      </li>
    </ul>`;

  const assignments = parseAssignmentsFromTaskListHTML(html, {
    courseId: 'course-1',
    courseName: '软件工程',
    now,
  });

  assert.equal(assignments.length, 2);
  assert.equal(assignments[0].id, '998877');
  assert.equal(assignments[0].title, '实验报告 & 课堂练习');
  assert.equal(assignments[0].status, '未提交');
  assert.equal(assignments[0].remainingTime, '剩余2天3小时4分钟');
  assert.equal(assignments[0].dueDate.toISOString(), '2026-05-10T03:04:00.000Z');
  assert.equal(assignments[1].status, '已提交');
});

test('parseRelativeTimeString returns a past date for expired text', () => {
  const now = new Date('2026-05-08T00:00:00.000Z');
  const dueDate = parseRelativeTimeString('已截止', now);
  assert.equal(dueDate.toISOString(), '2026-05-07T23:59:00.000Z');
});

test('toVisibleAssignmentItems filters completed and expired assignments', () => {
  const now = new Date('2026-05-08T00:00:00.000Z');
  const assignments = [
    {
      id: 'a',
      courseId: 'c',
      courseName: '课程',
      title: '待做',
      dueDate: new Date('2026-05-09T00:00:00.000Z'),
      status: '未提交',
      type: '作业',
      remainingTime: '剩余1天',
    },
    {
      id: 'b',
      courseId: 'c',
      courseName: '课程',
      title: '已做',
      dueDate: new Date('2026-05-09T00:00:00.000Z'),
      status: '已提交',
      type: '作业',
      remainingTime: '剩余1天',
    },
    {
      id: 'c',
      courseId: 'c',
      courseName: '课程',
      title: '过期',
      dueDate: new Date('2026-05-07T00:00:00.000Z'),
      status: '未提交',
      type: '作业',
      remainingTime: '已截止',
    },
  ];

  assert.equal(isUnfinishedAssignment(assignments[0]), true);
  assert.equal(isUnfinishedAssignment(assignments[1]), false);
  assert.deepEqual(
    toVisibleAssignmentItems(assignments, { now }).map((item) => item.title),
    ['待做']
  );
  assert.deepEqual(
    toVisibleAssignmentItems(assignments, { now, includeSubmitted: true }).map((item) => item.title),
    ['待做', '已做']
  );
});
