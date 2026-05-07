export function isUnfinishedAssignment(assignment) {
  const status = String(assignment?.status || '').trim();
  if (!status) return true;

  if (
    status === '0' ||
    status.includes('未') ||
    status.includes('待完成') ||
    status.includes('待提交')
  ) {
    return true;
  }

  if (status === '1') return false;

  const completedMarkers = ['已提交', '已完成', '已做', '待批阅', '已批阅', '批阅中', '提交成功', '已截止'];
  return !completedMarkers.some((marker) => status.includes(marker));
}

export function toVisibleAssignmentItems(assignments, { includeSubmitted = false, now = new Date() } = {}) {
  const source = includeSubmitted ? assignments : assignments.filter(isUnfinishedAssignment);

  return source
    .flatMap((assignment) => {
      const dueDate = assignment.dueDate ? new Date(assignment.dueDate) : null;
      if (!dueDate || Number.isNaN(dueDate.getTime()) || dueDate <= now) return [];

      return [
        {
          id: `${assignment.courseId}-${assignment.id}`,
          originalID: assignment.id,
          courseID: assignment.courseId,
          courseName: assignment.courseName,
          title: assignment.title,
          dueDate: dueDate.toISOString(),
          status: assignment.status,
          type: assignment.type,
          remainingTime: assignment.remainingTime,
        },
      ];
    })
    .sort((a, b) => Date.parse(a.dueDate) - Date.parse(b.dueDate));
}
