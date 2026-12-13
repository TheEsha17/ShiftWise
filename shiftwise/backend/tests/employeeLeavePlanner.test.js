const test = require("node:test");
const assert = require("node:assert/strict");
const { suggestLeaveWindows } = require("../utils/employeeLeavePlanner");
const { dateFromKey } = require("../utils/applicationTime");

const assignment = (id, date, status = "Confirmed", shiftStatus = "Active") => ({
  _id: id,
  assignedDate: dateFromKey(date),
  status,
  shift: {
    status: shiftStatus,
    type: "Early",
    startTime: "07:00",
    endTime: "15:00",
    department: "Kitchen",
  },
});

test("leave suggestions skip pending and approved leave and rank dates by schedule conflicts", () => {
  const result = suggestLeaveWindows({
    employee: { leaveBalance: 21 },
    todayKey: "2026-12-13",
    daysRequested: 1,
    leaveType: "Personal",
    horizonDays: 7,
    assignments: [
      assignment("shift-14", "2026-12-14"),
      assignment("shift-16", "2026-12-16"),
      assignment("pending-shift-17", "2026-12-17", "Pending"),
      assignment("inactive-shift-18", "2026-12-18", "Confirmed", "Inactive"),
    ],
    leaves: [
      {
        leaveType: "Personal",
        startDate: dateFromKey("2026-12-15"),
        endDate: dateFromKey("2026-12-15"),
        status: "Pending",
      },
      {
        leaveType: "Annual leave",
        startDate: dateFromKey("2026-12-19"),
        endDate: dateFromKey("2026-12-19"),
        status: "Rejected",
      },
    ],
  });

  assert.deepEqual(result.suggestions.map(({ startDate, affectedShifts }) => [startDate, affectedShifts]), [
    ["2026-12-18", 0],
    ["2026-12-19", 0],
    ["2026-12-20", 0],
  ]);
  assert.equal(result.annualLeaveBalance, 21);
});

test("leave balance subtracts approved annual leave and blocks requests above the remaining balance", () => {
  const result = suggestLeaveWindows({
    employee: { leaveBalance: 7 },
    todayKey: "2026-12-13",
    daysRequested: 5,
    leaveType: "Annual leave",
    assignments: [],
    leaves: [
      {
        leaveType: "Annual leave",
        startDate: dateFromKey("2026-01-01"),
        endDate: dateFromKey("2026-01-03"),
        status: "Approved",
      },
      {
        leaveType: "Annual leave",
        startDate: dateFromKey("2026-12-15"),
        endDate: dateFromKey("2026-12-17"),
        status: "Pending",
      },
    ],
  });

  assert.equal(result.annualLeaveBalance, 4);
  assert.deepEqual(result.suggestions, []);
});

test("leave windows reject any overlap with existing requests and include returned shift conflicts", () => {
  const result = suggestLeaveWindows({
    employee: { leaveBalance: 14 },
    todayKey: "2026-12-13",
    daysRequested: 2,
    leaveType: "Sick leave",
    horizonDays: 6,
    assignments: [assignment("shift-18", "2026-12-18")],
    leaves: [{
      leaveType: "Personal",
      startDate: dateFromKey("2026-12-15"),
      endDate: dateFromKey("2026-12-16"),
      status: "Approved",
    }],
  });

  assert.equal(result.suggestions.some((suggestion) =>
    suggestion.startDate <= "2026-12-16" && suggestion.endDate >= "2026-12-15"
  ), false);
  assert.deepEqual(result.suggestions[0].shifts, [{
    id: "shift-18",
    date: "2026-12-18",
    type: "Early",
    startTime: "07:00",
    endTime: "15:00",
    department: "Kitchen",
  }]);
});

test("leave suggestions enforce their duration bounds", () => {
  const result = suggestLeaveWindows({
    employee: { leaveBalance: 14 },
    todayKey: "2026-12-13",
    daysRequested: 15,
    leaveType: "Personal",
    assignments: [],
    leaves: [],
  });

  assert.deepEqual(result.suggestions, []);
});
