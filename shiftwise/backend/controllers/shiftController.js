const mongoose = require("mongoose");
const Shift = require("../models/Shift");
const ShiftAssignment = require("../models/ShiftAssignment");
const Notification = require("../models/Notification");
const asyncHandler = require("../utils/asyncHandler");
const { calendarDate, dateKey, isPastShift, legacyShiftDate, weekFieldsForDate } = require("../utils/shiftDate");

const shiftFields = [
  "name", "type", "startTime", "endTime", "breakDuration", "workingDays",
  "department", "location", "staffRequired", "status",
];

const duplicateShift = async (payload, exceptId) => {
  const filter = {
    shiftDate: payload.shiftDate,
    type: payload.type,
    startTime: payload.startTime,
    endTime: payload.endTime,
    department: payload.department,
    location: payload.location,
    ...(exceptId ? { _id: { $ne: exceptId } } : {}),
  };
  return Shift.findOne(filter);
};

exports.list = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.department) filter.department = req.query.department;
  if (req.query.status) filter.status = req.query.status;
  const shifts = await Shift.find(filter);
  const withAvailability = await Promise.all(shifts.map(async (shift) => {
    const assignedDate = shift.shiftDate || legacyShiftDate(shift.weekOffset, shift.dayIndex);
    const shiftDate = dateKey(assignedDate);
    const date = calendarDate(shiftDate);
    const assignedCount = await ShiftAssignment.countDocuments({
      shift: shift._id,
      assignedDate: date,
      status: { $ne: "Cancelled" },
    });
    const weekFields = weekFieldsForDate(date);
    return {
      ...shift.toObject(),
      shiftDate,
      ...weekFields,
      assignedCount,
      openSlots: Math.max(0, shift.staffRequired - assignedCount),
    };
  }));
  withAvailability.sort((a, b) => a.shiftDate.localeCompare(b.shiftDate) || a.startTime.localeCompare(b.startTime));
  res.json({ shifts: withAvailability });
});

exports.get = asyncHandler(async (req, res) => {
  const shift = await Shift.findById(req.params.id);
  if (!shift) return res.status(404).json({ message: "Shift not found" });
  res.json({ shift });
});

exports.create = asyncHandler(async (req, res) => {
  const shiftDate = calendarDate(req.body.shiftDate);
  if (dateKey(shiftDate) < dateKey(new Date())) {
    return res.status(422).json({ message: "Cannot create a shift in the past." });
  }
  const payload = Object.fromEntries(shiftFields
    .filter((field) => req.body[field] !== undefined)
    .map((field) => [field, req.body[field]]));
  Object.assign(payload, { shiftDate }, weekFieldsForDate(shiftDate));
  if (await duplicateShift(payload)) {
    return res.status(409).json({ message: "An identical shift already exists on this date." });
  }
  const shift = await Shift.create(payload);
  res.status(201).json({ shift });
});

exports.update = asyncHandler(async (req, res) => {
  const current = await Shift.findById(req.params.id);
  if (!current) return res.status(404).json({ message: "Shift not found" });
  if (isPastShift(current)) {
    return res.status(409).json({ message: "Past shifts cannot be changed." });
  }
  const lockedAssignment = await ShiftAssignment.exists({
    shift: req.params.id,
    swapRequest: { $ne: null },
  });
  if (lockedAssignment) {
    return res.status(409).json({ message: "This shift is part of a pending swap and cannot be changed yet." });
  }
  if (req.body.shiftDate !== undefined) {
    const requestedDate = calendarDate(req.body.shiftDate);
    if (dateKey(requestedDate) < dateKey(new Date())) {
      return res.status(422).json({ message: "Cannot move a shift into the past." });
    }
    const currentDate = current.shiftDate || legacyShiftDate(current.weekOffset, current.dayIndex);
    if (dateKey(requestedDate) !== dateKey(currentDate)) {
      const assigned = await ShiftAssignment.exists({ shift: req.params.id, status: { $ne: "Cancelled" } });
      if (assigned) {
        return res.status(409).json({ message: "Remove assigned employees before changing this shift date." });
      }
    }
  }
  const payload = Object.fromEntries(shiftFields
    .filter((field) => req.body[field] !== undefined)
    .map((field) => [field, req.body[field]]));
  if (req.body.shiftDate !== undefined) {
    payload.shiftDate = calendarDate(req.body.shiftDate);
    Object.assign(payload, weekFieldsForDate(payload.shiftDate));
  }
  const combined = { ...current.toObject(), ...payload };
  if (combined.shiftDate && await duplicateShift(combined, current._id)) {
    return res.status(409).json({ message: "An identical shift already exists on this date." });
  }
  const shift = await Shift.findByIdAndUpdate(req.params.id, payload, { new: true, runValidators: true });
  if (!shift) return res.status(404).json({ message: "Shift not found" });
  res.json({ shift });
});

exports.cancel = asyncHandler(async (req, res) => {
  const session = await mongoose.startSession();
  let cancelledAssignments = 0;
  let notifiedEmployees = 0;
  try {
    await session.withTransaction(async () => {
      const shift = await Shift.findById(req.params.id).session(session);
      if (!shift) {
        const error = new Error("Shift not found");
        error.status = 404;
        throw error;
      }
      if (shift.status === "Inactive") {
        const error = new Error("This shift is already cancelled.");
        error.status = 409;
        throw error;
      }
      if (isPastShift(shift)) {
        const error = new Error("Past shifts cannot be cancelled.");
        error.status = 409;
        throw error;
      }
      const lockedAssignment = await ShiftAssignment.exists({
        shift: shift._id,
        status: { $ne: "Cancelled" },
        swapRequest: { $ne: null },
      }).session(session);
      if (lockedAssignment) {
        const error = new Error("This shift has a pending swap request and cannot be cancelled yet.");
        error.status = 409;
        throw error;
      }

      const assignments = await ShiftAssignment.find({
        shift: shift._id,
        status: { $ne: "Cancelled" },
      }).populate("employee", "_id").session(session);
      await ShiftAssignment.updateMany(
        { shift: shift._id, status: { $ne: "Cancelled" } },
        { $set: { status: "Cancelled" } },
        { session }
      );
      shift.status = "Inactive";
      await shift.save({ session });

      const shiftDate = dateKey(shift.shiftDate || legacyShiftDate(shift.weekOffset, shift.dayIndex));
      const notifications = assignments.filter((assignment) => assignment.employee?._id).map((assignment) => ({
        recipient: assignment.employee._id,
        title: "Shift cancelled",
        message: `The ${shift.type.toLowerCase()} shift on ${shiftDate} (${shift.startTime}–${shift.endTime}) has been cancelled.`,
        type: "Shift",
      }));
      if (notifications.length) {
        await Notification.create(notifications, { session, ordered: true });
      }
      cancelledAssignments = assignments.length;
      notifiedEmployees = notifications.length;
    });
  } finally {
    await session.endSession();
  }
  res.json({
    message: notifiedEmployees
      ? `Shift cancelled and ${notifiedEmployees} assigned employee${notifiedEmployees === 1 ? " was" : "s were"} notified.`
      : "Shift cancelled.",
    cancelledAssignments,
    notifiedEmployees,
  });
});

exports.remove = asyncHandler(async (req, res) => {
  const current = await Shift.findById(req.params.id);
  if (!current) return res.status(404).json({ message: "Shift not found" });
  if (isPastShift(current)) {
    return res.status(409).json({ message: "Past shifts cannot be deleted." });
  }
  const lockedAssignment = await ShiftAssignment.exists({
    shift: req.params.id,
    swapRequest: { $ne: null },
  });
  if (lockedAssignment) {
    return res.status(409).json({ message: "This shift is part of a pending swap and cannot be deleted yet." });
  }
  const shift = await Shift.findByIdAndDelete(req.params.id);
  if (!shift) return res.status(404).json({ message: "Shift not found" });
  res.json({ message: "Shift deleted" });
});
