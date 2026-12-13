const { addDateKeyDays, dateKeyInApplicationTimeZone, mondayDateKey } = require("./applicationTime");

const dateKey = (value) => new Date(value).toISOString().slice(0, 10);

const daysInclusive = (start, end) => {
  const first = Date.parse(`${dateKey(start)}T00:00:00.000Z`);
  const last = Date.parse(`${dateKey(end)}T00:00:00.000Z`);
  return Math.max(0, Math.floor((last - first) / 86400000) + 1);
};

const shiftHours = (shift) => {
  if (!shift?.startTime || !shift?.endTime) return 0;
  const toMinutes = (time) => {
    const [hours, minutes] = time.split(":").map(Number);
    return hours * 60 + minutes;
  };
  const start = toMinutes(shift.startTime);
  let end = toMinutes(shift.endTime);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
  if (end <= start) end += 24 * 60;
  return Math.max(0, end - start - (Number(shift.breakDuration) || 0)) / 60;
};

function buildWorkContext({ employee, assignments, leaves, attendance = [], now = new Date() }) {
  const today = dateKeyInApplicationTimeZone(now);
  const weekStart = mondayDateKey(today);
  const weekEnd = addDateKeyDays(weekStart, 6);
  const nextWeekStart = addDateKeyDays(weekStart, 7);
  const nextWeekEnd = addDateKeyDays(nextWeekStart, 6);
  const approvedAnnualLeaveDays = leaves
    .filter((leave) => leave.status === "Approved" && leave.leaveType === "Annual leave")
    .reduce((total, leave) => total + daysInclusive(leave.startDate, leave.endDate), 0);

  const upcomingLeaves = leaves
    .filter((leave) => leave.status === "Approved" || leave.status === "Pending")
    .map((leave) => ({
      type: leave.leaveType,
      startDate: dateKey(leave.startDate),
      endDate: dateKey(leave.endDate),
      status: leave.status,
    }))
    .filter((leave) => leave.endDate >= today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .slice(0, 10);

  const upcomingShifts = assignments
    .filter((assignment) => assignment.shift?.status === "Active")
    .map((assignment) => ({
      date: dateKey(assignment.assignedDate),
      type: assignment.shift.type,
      startTime: assignment.shift.startTime,
      endTime: assignment.shift.endTime,
      department: assignment.shift.department,
      location: assignment.shift.location,
      status: assignment.status,
    }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 20);
  const assignmentsForWeek = (startDate, endDate) => assignments.filter((assignment) => {
    const assignmentDate = dateKey(assignment.assignedDate);
    return assignment.status === "Confirmed" &&
      assignment.shift?.status === "Active" &&
      assignmentDate >= startDate &&
      assignmentDate <= endDate;
  });
  const currentWeekAssignments = assignmentsForWeek(weekStart, weekEnd);
  const nextWeekAssignments = assignmentsForWeek(nextWeekStart, nextWeekEnd);
  const summarizeShifts = (weekAssignments) => ({
    confirmedShiftCount: weekAssignments.length,
    scheduledHours: Number(weekAssignments
      .reduce((total, assignment) => total + shiftHours(assignment.shift), 0)
      .toFixed(2)),
    shifts: weekAssignments.map((assignment) => ({
      date: dateKey(assignment.assignedDate),
      type: assignment.shift.type,
      startTime: assignment.shift.startTime,
      endTime: assignment.shift.endTime,
      department: assignment.shift.department,
      status: assignment.status,
      hours: Number(shiftHours(assignment.shift).toFixed(2)),
    })).sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)),
  });
  const weeklyAttendance = attendance
    .map((record) => ({
      date: dateKey(record.date),
      status: record.status,
      workingHours: Number(record.workingHours) || 0,
      checkInTime: record.checkInTime ? new Date(record.checkInTime).toISOString() : null,
      checkOutTime: record.checkOutTime ? new Date(record.checkOutTime).toISOString() : null,
    }))
    .filter((record) => record.date >= weekStart && record.date <= weekEnd)
    .sort((a, b) => a.date.localeCompare(b.date));
  const recentAttendance = attendance
    .map((record) => ({
      date: dateKey(record.date),
      status: record.status,
      workingHours: record.workingHours,
      checkInTime: record.checkInTime ? new Date(record.checkInTime).toISOString() : null,
      checkOutTime: record.checkOutTime ? new Date(record.checkOutTime).toISOString() : null,
    }))
    .slice(0, 20);

  return {
    today,
    employee: {
      name: employee.fullName,
      department: employee.department,
      designation: employee.designation,
      contract: employee.contract,
    },
    currentWeek: {
      startDate: weekStart,
      endDate: weekEnd,
      ...summarizeShifts(currentWeekAssignments),
      recordedWorkingHours: Number(weeklyAttendance
        .reduce((total, record) => total + record.workingHours, 0)
        .toFixed(2)),
      attendance: weeklyAttendance,
    },
    nextWeek: {
      startDate: nextWeekStart,
      endDate: nextWeekEnd,
      ...summarizeShifts(nextWeekAssignments),
    },
    upcomingShifts,
    recentAttendance,
    leave: {
      annualLeaveBalance: Math.max(0, (employee.leaveBalance || 0) - approvedAnnualLeaveDays),
      annualLeaveDaysUsed: approvedAnnualLeaveDays,
      upcomingRequests: upcomingLeaves,
    },
  };
}

module.exports = { buildWorkContext };
