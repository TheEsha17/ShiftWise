const {
  addDateKeyDays,
  dateKeyInApplicationTimeZone,
} = require("./applicationTime");

const dateKey = (value) => (
  typeof value === "string" ? value.slice(0, 10) : new Date(value).toISOString().slice(0, 10)
);

const daysInclusive = (startDate, endDate) => {
  const first = Date.parse(`${dateKey(startDate)}T00:00:00.000Z`);
  const last = Date.parse(`${dateKey(endDate)}T00:00:00.000Z`);
  return Math.max(0, Math.floor((last - first) / 86400000) + 1);
};

const rangesOverlap = (firstStart, firstEnd, secondStart, secondEnd) => (
  firstStart <= secondEnd && secondStart <= firstEnd
);

function suggestLeaveWindows({
  employee,
  assignments,
  leaves,
  daysRequested,
  leaveType,
  todayKey = dateKeyInApplicationTimeZone(),
  horizonDays = 90,
  limit = 3,
}) {
  const duration = Number(daysRequested);
  const approvedAnnualLeaveDays = leaves
    .filter((leave) => leave.status === "Approved" && leave.leaveType === "Annual leave")
    .reduce((total, leave) => total + daysInclusive(leave.startDate, leave.endDate), 0);
  const annualLeaveBalance = Math.max(0, (Number(employee.leaveBalance) || 0) - approvedAnnualLeaveDays);
  const result = { todayKey, annualLeaveBalance, suggestions: [] };

  if (!Number.isInteger(duration) || duration < 1 || duration > 14) return result;
  if (leaveType === "Annual leave" && duration > annualLeaveBalance) return result;

  const busyLeaveRanges = leaves
    .filter((leave) => leave.status === "Approved" || leave.status === "Pending")
    .map((leave) => ({ start: dateKey(leave.startDate), end: dateKey(leave.endDate) }));
  const scheduledShifts = assignments
    .filter((assignment) =>
      ["Confirmed", "Pending"].includes(assignment.status) &&
      assignment.shift?.status === "Active"
    )
    .map((assignment) => ({
      id: String(assignment._id),
      date: dateKey(assignment.assignedDate),
      type: assignment.shift.type,
      startTime: assignment.shift.startTime,
      endTime: assignment.shift.endTime,
      department: assignment.shift.department,
    }));

  for (let offset = 1; offset + duration - 1 <= horizonDays; offset += 1) {
    const startDate = addDateKeyDays(todayKey, offset);
    const endDate = addDateKeyDays(startDate, duration - 1);
    if (busyLeaveRanges.some((leave) =>
      rangesOverlap(startDate, endDate, leave.start, leave.end)
    )) continue;

    const affectedShifts = scheduledShifts
      .filter((shift) => shift.date >= startDate && shift.date <= endDate)
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
    result.suggestions.push({
      startDate,
      endDate,
      affectedShifts: affectedShifts.length,
      shifts: affectedShifts,
    });
  }

  result.suggestions.sort((a, b) =>
    a.affectedShifts - b.affectedShifts ||
    a.startDate.localeCompare(b.startDate)
  );
  result.suggestions = result.suggestions.slice(0, limit);
  return result;
}

module.exports = { suggestLeaveWindows };
