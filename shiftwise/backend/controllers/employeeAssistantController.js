const ShiftAssignment = require("../models/ShiftAssignment");
const LeaveRequest = require("../models/LeaveRequest");
const Attendance = require("../models/Attendance");
const asyncHandler = require("../utils/asyncHandler");
const { buildWorkContext } = require("../utils/employeeAssistantContext");
const { answerWorkQuestion } = require("../services/workAssistantService");
const { addDateKeyDays, dateFromKey, dateKeyInApplicationTimeZone, mondayDateKey } = require("../utils/applicationTime");
const { suggestLeaveWindows } = require("../utils/employeeLeavePlanner");

exports.work = asyncHandler(async (req, res) => {
  const weekStart = mondayDateKey(dateKeyInApplicationTimeZone());
  const queryStart = dateFromKey(weekStart);
  const queryEnd = dateFromKey(addDateKeyDays(weekStart, 90));
  const [assignments, leaves, attendance] = await Promise.all([
    ShiftAssignment.find({
      employee: req.user._id,
      status: { $in: ["Confirmed", "Pending"] },
      assignedDate: { $gte: queryStart, $lt: queryEnd },
    })
      .populate("shift", "type startTime endTime breakDuration department location status")
      .sort({ assignedDate: 1 })
      .lean(),
    LeaveRequest.find({ employee: req.user._id })
      .select("leaveType startDate endDate status")
      .sort({ startDate: 1 })
      .lean(),
    Attendance.find({
      employee: req.user._id,
      date: { $gte: queryStart, $lt: dateFromKey(addDateKeyDays(weekStart, 7)) },
    })
      .select("date checkInTime checkOutTime workingHours status")
      .sort({ date: -1 })
      .lean(),
  ]);
  const context = buildWorkContext({ employee: req.user, assignments, leaves, attendance });
  const answer = await answerWorkQuestion({ question: req.body.question, context });
  res.json({ answer });
});

exports.leaveSuggestions = asyncHandler(async (req, res) => {
  const todayKey = dateKeyInApplicationTimeZone();
  const firstDate = dateFromKey(addDateKeyDays(todayKey, 1));
  const lastDateExclusive = dateFromKey(addDateKeyDays(todayKey, 91));
  const [assignments, leaves] = await Promise.all([
    ShiftAssignment.find({
      employee: req.user._id,
      status: { $in: ["Confirmed", "Pending"] },
      assignedDate: { $gte: firstDate, $lt: lastDateExclusive },
    })
      .populate("shift", "status type startTime endTime department")
      .sort({ assignedDate: 1 })
      .lean(),
    LeaveRequest.find({ employee: req.user._id })
      .select("leaveType startDate endDate status")
      .sort({ startDate: 1 })
      .lean(),
  ]);
  const result = suggestLeaveWindows({
    employee: req.user,
    assignments,
    leaves,
    daysRequested: req.body.daysRequested,
    leaveType: req.body.leaveType,
    todayKey,
  });
  res.json(result);
});
