const test = require("node:test");
const assert = require("node:assert/strict");
const { buildWorkContext } = require("../utils/employeeAssistantContext");
const { answerWorkQuestion, detectWorkIntent } = require("../services/workAssistantService");
const {
  addDateKeyDays,
  dateFromKey,
  dateKeyInApplicationTimeZone,
  dateKeyInTimeZone,
  mondayDateKey,
} = require("../utils/applicationTime");

let assignmentFilter;
let leaveFilter;
let attendanceFilter;
let records = { assignments: [], leaves: [], attendance: [] };

const query = (collection) => ({
  populate() { return this; },
  sort() { return this; },
  limit() { return this; },
  select() { return this; },
  lean() { return Promise.resolve(records[collection]); },
});
const assignmentModel = {
  find(filter) {
    assignmentFilter = filter;
    return query("assignments");
  },
};
const leaveModel = {
  find(filter) {
    leaveFilter = filter;
    return query("leaves");
  },
};
const attendanceModel = {
  find(filter) {
    attendanceFilter = filter;
    return query("attendance");
  },
};

for (const [relativePath, exports] of [
  ["../models/ShiftAssignment", assignmentModel],
  ["../models/LeaveRequest", leaveModel],
  ["../models/Attendance", attendanceModel],
]) {
  const id = require.resolve(relativePath);
  require.cache[id] = { id, filename: id, loaded: true, exports, children: [], paths: [] };
}
const controller = require("../controllers/employeeAssistantController");

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(payload) { this.payload = payload; return this; },
});

const employee = {
  _id: "employee-1",
  fullName: "Avery Example",
  email: "private@example.com",
  department: "Kitchen",
  designation: "Cook",
  contract: "Full-time",
  leaveBalance: 21,
};

const assignment = (date, startTime, endTime, options = {}) => ({
  assignedDate: dateFromKey(date),
  status: options.status || "Confirmed",
  shift: {
    status: options.shiftStatus || "Active",
    type: "Early",
    startTime,
    endTime,
    breakDuration: options.breakDuration || 0,
    department: "Kitchen",
    location: "Downtown",
  },
});

test("work context totals confirmed shifts and attendance for the entire Monday-Sunday week", () => {
  const context = buildWorkContext({
    employee,
    assignments: [
      assignment("2026-12-07", "07:00", "15:30", { breakDuration: 30 }),
      assignment("2026-12-09", "22:00", "06:30", { breakDuration: 30 }),
      assignment("2026-12-13", "09:00", "13:00"),
      assignment("2026-12-13", "14:00", "18:00", { status: "Pending" }),
      assignment("2026-12-11", "07:00", "15:00", { shiftStatus: "Inactive" }),
      assignment("2026-12-14", "08:00", "16:30", { breakDuration: 30 }),
      assignment("2026-12-20", "22:00", "06:00"),
    ],
    leaves: [{
      leaveType: "Annual leave",
      startDate: dateFromKey("2026-12-24"),
      endDate: dateFromKey("2026-12-25"),
      status: "Approved",
      reason: "Private medical details",
    }],
    attendance: [
      { date: dateFromKey("2026-12-08"), workingHours: 7.5, status: "Present" },
      { date: dateFromKey("2026-12-13"), workingHours: 4, status: "Late" },
      { date: dateFromKey("2026-12-14"), workingHours: 8, status: "Present" },
    ],
    now: new Date("2026-12-13T12:00:00.000Z"),
  });

  assert.equal(context.leave.annualLeaveBalance, 19);
  assert.deepEqual([context.currentWeek.startDate, context.currentWeek.endDate], ["2026-12-07", "2026-12-13"]);
  assert.equal(context.currentWeek.confirmedShiftCount, 3);
  assert.equal(context.currentWeek.scheduledHours, 20);
  assert.equal(context.currentWeek.recordedWorkingHours, 11.5);
  assert.equal(context.currentWeek.attendance.length, 2);
  assert.deepEqual([context.nextWeek.startDate, context.nextWeek.endDate], ["2026-12-14", "2026-12-20"]);
  assert.equal(context.nextWeek.confirmedShiftCount, 2);
  assert.equal(context.nextWeek.scheduledHours, 16);
  assert.equal(JSON.stringify(context).includes("private@example.com"), false);
  assert.equal(JSON.stringify(context).includes("Private medical details"), false);
});

test("application date calculations use the configured IANA timezone and Monday week boundaries", () => {
  const instant = new Date("2026-12-13T23:30:00.000Z");
  const localDate = dateKeyInTimeZone(instant, "Asia/Kolkata");
  const weekStart = mondayDateKey(localDate);

  assert.equal(localDate, "2026-12-14");
  assert.equal(weekStart, "2026-12-14");
  assert.equal(addDateKeyDays(weekStart, 6), "2026-12-20");
  assert.equal(dateKeyInTimeZone(instant, "America/Los_Angeles"), "2026-12-13");
});

test("work intent detection supports hours, attendance, shifts, and safe fallback", () => {
  assert.equal(detectWorkIntent("How many hours am I scheduled this week?"), "weekly-hours");
  assert.equal(detectWorkIntent("How many hours am I scheduled next week?"), "next-week-hours");
  assert.equal(detectWorkIntent("Was I late this week?"), "attendance");
  assert.equal(detectWorkIntent("When is my next shift?"), "upcoming-shifts");
  assert.equal(detectWorkIntent("Can you change my schedule?"), "upcoming-shifts");
  assert.equal(detectWorkIntent("What is my password?"), "unsupported");
});

test("rule-based answers use employee context and clearly report current-week calculations", () => {
  const context = {
    currentWeek: {
      startDate: "2026-12-07",
      endDate: "2026-12-13",
      confirmedShiftCount: 2,
      scheduledHours: 15.5,
      recordedWorkingHours: 7.5,
      attendance: [{ status: "Late" }],
    },
    nextWeek: {
      startDate: "2026-12-14",
      endDate: "2026-12-20",
      confirmedShiftCount: 2,
      scheduledHours: 15.5,
    },
    upcomingShifts: [{
      date: "2026-12-20",
      type: "Early",
      startTime: "07:00",
      endTime: "15:00",
      department: "Kitchen",
      status: "Confirmed",
    }],
    leave: { annualLeaveBalance: 12 },
  };

  assert.match(answerWorkQuestion({ question: "hours this week", context }), /15\.5 hours across 2 confirmed shifts/);
  assert.match(answerWorkQuestion({ question: "hours next week", context }), /For next week \(14 Dec to 20 Dec\), you are scheduled for 15\.5 hours across 2 confirmed shifts/);
  assert.match(answerWorkQuestion({ question: "attendance this week", context }), /1 late/);
  assert.match(answerWorkQuestion({ question: "my shift", context }), /20 Dec: Early from 07:00 to 15:00/);
  assert.match(answerWorkQuestion({ question: "leave balance", context }), /12 days/);
  assert.match(answerWorkQuestion({ question: "hello", context }), /current-week hours/);
});

test("work endpoint queries only the authenticated employee and covers Monday through the next Monday", async () => {
  const weekStart = mondayDateKey(dateKeyInApplicationTimeZone());
  const weekEnd = addDateKeyDays(weekStart, 7);
  records = { assignments: [], leaves: [], attendance: [] };
  const req = {
    user: employee,
    body: { question: "When is my next shift?" },
  };
  const res = response();

  await controller.work(req, res, (error) => { throw error; });

  assert.equal(assignmentFilter.employee, "employee-1");
  assert.equal(assignmentFilter.assignedDate.$gte.toISOString(), `${weekStart}T00:00:00.000Z`);
  assert.equal(assignmentFilter.assignedDate.$lt.toISOString(), `${addDateKeyDays(weekStart, 90)}T00:00:00.000Z`);
  assert.equal(leaveFilter.employee, "employee-1");
  assert.equal(attendanceFilter.employee, "employee-1");
  assert.equal(attendanceFilter.date.$gte.toISOString(), `${weekStart}T00:00:00.000Z`);
  assert.equal(attendanceFilter.date.$lt.toISOString(), `${weekEnd}T00:00:00.000Z`);
  assert.match(res.payload.answer, /no upcoming active shifts/);
});

test("work context exposes only the authenticated employee's own records to the controller", async () => {
  const weekStart = mondayDateKey(dateKeyInApplicationTimeZone());
  const nextShiftDate = addDateKeyDays(weekStart, 7);
  records = {
    assignments: [assignment(nextShiftDate, "07:00", "15:00")],
    leaves: [{
      leaveType: "Annual leave",
      startDate: dateFromKey(addDateKeyDays(weekStart, 10)),
      endDate: dateFromKey(addDateKeyDays(weekStart, 11)),
      status: "Approved",
      reason: "Private medical details",
    }],
    attendance: [],
  };
  const req = {
    user: employee,
    body: { question: "When is my next shift?" },
  };
  const res = response();

  await controller.work(req, res, (error) => { throw error; });

  assert.equal(assignmentFilter.employee, "employee-1");
  assert.equal(leaveFilter.employee, "employee-1");
  assert.equal(attendanceFilter.employee, "employee-1");
  assert.match(res.payload.answer, /next listed shift/);
  assert.equal(JSON.stringify(res.payload).includes("Private medical details"), false);
});

test("leave suggestions query only the authenticated employee and use the application timezone horizon", async () => {
  const todayKey = dateKeyInApplicationTimeZone();
  records = { assignments: [], leaves: [], attendance: [] };
  const req = {
    user: employee,
    body: {
      leaveType: "Annual leave",
      daysRequested: 2,
      employee: "another-employee",
    },
  };
  const res = response();

  await controller.leaveSuggestions(req, res, (error) => { throw error; });

  assert.equal(assignmentFilter.employee, "employee-1");
  assert.equal(assignmentFilter.assignedDate.$gte.toISOString(), `${addDateKeyDays(todayKey, 1)}T00:00:00.000Z`);
  assert.equal(assignmentFilter.assignedDate.$lt.toISOString(), `${addDateKeyDays(todayKey, 91)}T00:00:00.000Z`);
  assert.equal(leaveFilter.employee, "employee-1");
  assert.equal(res.payload.todayKey, todayKey);
  assert.equal(res.payload.annualLeaveBalance, 21);
  assert.ok(Array.isArray(res.payload.suggestions));
});

test("weekly hours response uses the context's full-week total", () => {
  const answer = answerWorkQuestion({
    question: "How many working hours this week?",
    context: {
      currentWeek: {
        startDate: "2026-12-07",
        endDate: "2026-12-13",
        confirmedShiftCount: 1,
        scheduledHours: 8,
        recordedWorkingHours: 0,
        attendance: [],
      },
      upcomingShifts: [],
      leave: { annualLeaveBalance: 21 },
    },
  });
  assert.match(answer, /7 Dec to 13 Dec/);
  assert.match(answer, /8 hours across 1 confirmed shift/);
});

test("hour responses use singular grammar for one scheduled hour", () => {
  const answer = answerWorkQuestion({
    question: "How many hours am I scheduled next week?",
    context: {
      currentWeek: {
        startDate: "2026-12-07",
        endDate: "2026-12-13",
        confirmedShiftCount: 0,
        scheduledHours: 0,
        recordedWorkingHours: 0,
        attendance: [],
      },
      nextWeek: {
        startDate: "2026-12-14",
        endDate: "2026-12-20",
        confirmedShiftCount: 1,
        scheduledHours: 1,
      },
      upcomingShifts: [],
      leave: { annualLeaveBalance: 21 },
    },
  });

  assert.match(answer, /scheduled for 1 hour across 1 confirmed shift/);
  assert.doesNotMatch(answer, /1 hours/);
});
