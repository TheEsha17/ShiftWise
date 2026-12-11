const dateKey = (value) => {
  if (!value) return "";
  return typeof value === "string"
    ? value.slice(0, 10)
    : new Date(value).toISOString().slice(0, 10);
};

const intervalFor = (date, startTime, endTime) => {
  const start = Date.parse(`${date}T${startTime}:00.000Z`);
  let end = Date.parse(`${date}T${endTime}:00.000Z`);
  if (end <= start) end += 86400000;
  return { start, end };
};

const overlaps = (a, b) => a.start < b.end && b.start < a.end;
const employeeIdOf = (value) => String(value?._id || value || "");
const shiftIdOf = (value) => String(value?._id || value || "");

function generateSchedule({ startDate, endDate, employees, shifts, assignments, leaves }) {
  const start = Date.parse(`${startDate}T00:00:00.000Z`);
  const end = Date.parse(`${endDate}T23:59:59.999Z`);
  const employeeState = new Map(employees
    .filter((employee) => employee.role === "Employee" && employee.employmentStatus === "Active")
    .map((employee) => [employeeIdOf(employee), {
      employee,
      intervals: [],
      scheduledHours: 0,
      scheduledShifts: 0,
    }]));
  const shiftAssignments = new Map();
  const approvedLeave = new Map();

  for (const leave of leaves) {
    if (leave.status !== "Approved") continue;
    const id = employeeIdOf(leave.employee);
    const entries = approvedLeave.get(id) || [];
    entries.push({ start: dateKey(leave.startDate), end: dateKey(leave.endDate) });
    approvedLeave.set(id, entries);
  }

  for (const assignment of assignments) {
    if (assignment.status === "Cancelled" || !assignment.shift) continue;
    const employeeId = employeeIdOf(assignment.employee);
    const assignmentDate = dateKey(assignment.assignedDate);
    const shiftId = shiftIdOf(assignment.shift);
    const countKey = `${shiftId}:${assignmentDate}`;
    shiftAssignments.set(countKey, (shiftAssignments.get(countKey) || 0) + 1);
    const state = employeeState.get(employeeId);
    if (!state || !assignment.shift.startTime || !assignment.shift.endTime) continue;

    const interval = intervalFor(assignmentDate, assignment.shift.startTime, assignment.shift.endTime);
    state.intervals.push(interval);
    if (interval.start <= end && interval.end > start) {
      const durationHours = (interval.end - interval.start) / 3600000;
      state.scheduledHours += Math.max(0, durationHours - (assignment.shift.breakDuration || 0) / 60);
      state.scheduledShifts += 1;
    }
  }

  const orderedShifts = shifts
    .filter((shift) => shift.status === "Active")
    .map((shift) => ({ ...shift, shiftDate: dateKey(shift.shiftDate) }))
    .filter((shift) => shift.shiftDate >= startDate && shift.shiftDate <= endDate)
    .sort((a, b) => {
      const intervalA = intervalFor(a.shiftDate, a.startTime, a.endTime);
      const intervalB = intervalFor(b.shiftDate, b.startTime, b.endTime);
      return intervalA.start - intervalB.start || shiftIdOf(a).localeCompare(shiftIdOf(b));
    });

  const suggestions = [];
  const unfilled = [];
  let totalOpenSlots = 0;
  for (const shift of orderedShifts) {
    const shiftId = shiftIdOf(shift);
    const assignedCount = shiftAssignments.get(`${shiftId}:${shift.shiftDate}`) || 0;
    const openSlots = Math.max(0, Math.floor(shift.staffRequired) - assignedCount);
    totalOpenSlots += openSlots;
    const shiftInterval = intervalFor(shift.shiftDate, shift.startTime, shift.endTime);
    let remaining = openSlots;

    while (remaining > 0) {
      const eligible = [...employeeState.values()]
        .filter((state) => {
          const leaveEntries = approvedLeave.get(employeeIdOf(state.employee)) || [];
          const onApprovedLeave = leaveEntries.some((leave) => leave.start <= shift.shiftDate && shift.shiftDate <= leave.end);
          return !onApprovedLeave && !state.intervals.some((interval) => overlaps(interval, shiftInterval));
        })
        .sort((a, b) =>
          a.scheduledHours - b.scheduledHours ||
          a.scheduledShifts - b.scheduledShifts ||
          a.employee.fullName.localeCompare(b.employee.fullName)
        );
      const selected = eligible[0];
      if (!selected) break;

      selected.intervals.push(shiftInterval);
      selected.scheduledHours += Math.max(
        0,
        (shiftInterval.end - shiftInterval.start) / 3600000 - (shift.breakDuration || 0) / 60
      );
      selected.scheduledShifts += 1;
      shiftAssignments.set(`${shiftId}:${shift.shiftDate}`, (shiftAssignments.get(`${shiftId}:${shift.shiftDate}`) || 0) + 1);
      suggestions.push({
        employeeId: employeeIdOf(selected.employee),
        employeeName: selected.employee.fullName,
        shiftId,
        shiftDate: shift.shiftDate,
        shiftType: shift.type,
        workType: shift.department,
        location: shift.location,
        startTime: shift.startTime,
        endTime: shift.endTime,
      });
      remaining -= 1;
    }

    if (remaining > 0) {
      unfilled.push({
        shiftId,
        shiftDate: shift.shiftDate,
        shiftType: shift.type,
        workType: shift.department,
        location: shift.location,
        startTime: shift.startTime,
        endTime: shift.endTime,
        unfilledSlots: remaining,
        reason: "No active employee is available without an approved-leave or shift-overlap conflict.",
      });
    }
  }

  return { suggestions, unfilled, totalOpenSlots, filledSlots: suggestions.length };
}

module.exports = generateSchedule;
