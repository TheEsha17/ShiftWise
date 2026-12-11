const Shift = require("../models/Shift");
const ShiftAssignment = require("../models/ShiftAssignment");
const User = require("../models/User");
const LeaveRequest = require("../models/LeaveRequest");
const asyncHandler = require("../utils/asyncHandler");
const { calendarDate, dateKey, legacyShiftDate } = require("../utils/shiftDate");
const generateSchedule = require("../utils/scheduleGenerator");

const addDays = (date, amount) => {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + amount);
  return result;
};

exports.generate = asyncHandler(async (req, res) => {
  const start = calendarDate(req.body.startDate);
  const end = calendarDate(req.body.endDate);
  const startDate = dateKey(start);
  const endDate = dateKey(end);
  const durationDays = (end - start) / 86400000 + 1;
  if (durationDays < 1 || durationDays > 31) {
    return res.status(422).json({ message: "Choose a schedule range of 1 to 31 days." });
  }
  if (startDate < dateKey(new Date())) {
    return res.status(422).json({ message: "Past shifts cannot be scheduled." });
  }

  const dayAfterEnd = addDays(end, 1);
  const [employees, shifts, assignments, leaves] = await Promise.all([
    User.find({ role: "Employee", employmentStatus: "Active" }).select("_id fullName role employmentStatus").lean(),
    Shift.find({
      status: "Active",
      $or: [
        { shiftDate: { $gte: start, $lt: dayAfterEnd } },
        { shiftDate: null },
      ],
    }).lean(),
    ShiftAssignment.find({
      assignedDate: { $gte: addDays(start, -1), $lt: addDays(end, 2) },
      status: { $ne: "Cancelled" },
    }).populate("shift").lean(),
    LeaveRequest.find({
      status: "Approved",
      startDate: { $lt: dayAfterEnd },
      endDate: { $gte: start },
    }).select("employee startDate endDate status").lean(),
  ]);
  const normalizedShifts = shifts.map((shift) => ({
    ...shift,
    shiftDate: dateKey(shift.shiftDate || legacyShiftDate(shift.weekOffset, shift.dayIndex)),
  }));
  const result = generateSchedule({
    startDate,
    endDate,
    employees,
    shifts: normalizedShifts,
    assignments,
    leaves,
  });

  res.json({
    ...result,
    startDate,
    endDate,
    availabilityNote: "Employee availability is not recorded yet. Active employees are treated as available unless they have approved leave or an overlapping shift.",
  });
});
