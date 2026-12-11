const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

let shiftRecord;
let assignmentRecords;
let swapLocked;
let createdNotifications;
let sessionEnded;

const futureDate = () => {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + 3);
  return date.toISOString().slice(0, 10);
};

const query = (value) => ({
  populate() { return this; },
  session() { return this; },
  then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
});
const fakeMongoose = {
  async startSession() {
    return {
      async withTransaction(callback) { await callback(); },
      async endSession() { sessionEnded = true; },
    };
  },
};
const fakeShift = {
  findById() { return query(shiftRecord); },
};
const fakeAssignment = {
  exists() { return query(swapLocked ? { _id: "locked-assignment" } : null); },
  find() { return query(assignmentRecords); },
  findById() { return query({ shift: shiftRecord }); },
  async updateMany() {
    assignmentRecords.forEach((assignment) => { assignment.status = "Cancelled"; });
  },
};
const fakeUser = {
  async findOne() { return { _id: "employee-1" }; },
};
const fakeNotification = {
  async create(notifications) { createdNotifications.push(...notifications); },
};

for (const [relativePath, exports] of [
  ["mongoose", fakeMongoose],
  ["../models/Shift", fakeShift],
  ["../models/ShiftAssignment", fakeAssignment],
  ["../models/User", fakeUser],
  ["../models/Notification", fakeNotification],
]) {
  const id = require.resolve(relativePath);
  require.cache[id] = { id, filename: id, loaded: true, exports, children: [], paths: [] };
}
const controller = require("../controllers/shiftController");
const assignmentController = require("../controllers/assignmentController");

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(payload) { this.payload = payload; return this; },
});
const invoke = async (handler, req, res = response()) => {
  await handler(req, res, (error) => { throw error; });
  return res;
};

beforeEach(() => {
  shiftRecord = {
    _id: "shift-1",
    status: "Active",
    type: "Early",
    shiftDate: new Date(`${futureDate()}T00:00:00.000Z`),
    startTime: "07:00",
    endTime: "15:00",
    async save() { this.status = "Inactive"; },
  };
  assignmentRecords = [
    { employee: { _id: "employee-1" }, status: "Confirmed" },
    { employee: { _id: "employee-2" }, status: "Pending" },
  ];
  swapLocked = false;
  createdNotifications = [];
  sessionEnded = false;
});

test("cancelling a shift deactivates it, cancels assignments, and notifies assigned employees", async () => {
  const result = await invoke(controller.cancel, { params: { id: "shift-1" } });

  assert.equal(shiftRecord.status, "Inactive");
  assert.ok(assignmentRecords.every((assignment) => assignment.status === "Cancelled"));
  assert.deepEqual(createdNotifications.map((notification) => notification.recipient), ["employee-1", "employee-2"]);
  assert.equal(result.payload.cancelledAssignments, 2);
  assert.equal(result.payload.notifiedEmployees, 2);
  assert.match(result.payload.message, /2 assigned employees were notified/);
  assert.equal(sessionEnded, true);
});

test("cancelling a shift is blocked while one of its assignments has a pending swap", async () => {
  swapLocked = true;

  await assert.rejects(
    () => invoke(controller.cancel, { params: { id: "shift-1" } }),
    { status: 409, message: "This shift has a pending swap request and cannot be cancelled yet." }
  );

  assert.equal(shiftRecord.status, "Active");
  assert.ok(assignmentRecords.some((assignment) => assignment.status !== "Cancelled"));
  assert.deepEqual(createdNotifications, []);
  assert.equal(sessionEnded, true);
});

test("past shifts cannot be cancelled", async () => {
  shiftRecord.shiftDate = new Date("2020-12-14T00:00:00.000Z");

  await assert.rejects(
    () => invoke(controller.cancel, { params: { id: "shift-1" } }),
    { status: 409, message: "Past shifts cannot be cancelled." }
  );

  assert.equal(shiftRecord.status, "Active");
  assert.equal(sessionEnded, true);
});

test("past shifts cannot be edited", async () => {
  shiftRecord.shiftDate = new Date("2020-12-14T00:00:00.000Z");
  const result = await invoke(controller.update, {
    params: { id: "shift-1" },
    body: { name: "Changed shift" },
  });

  assert.equal(result.statusCode, 409);
  assert.equal(result.payload.message, "Past shifts cannot be changed.");
});

test("cancelled shifts cannot receive new assignments", async () => {
  shiftRecord.status = "Inactive";
  const result = await invoke(assignmentController.create, {
    user: { _id: "admin-1", role: "Admin" },
    body: { employee: "employee-1", shift: "shift-1", assignedDate: futureDate() },
  });

  assert.equal(result.statusCode, 409);
  assert.equal(result.payload.message, "This shift is cancelled and cannot be assigned.");
});

test("cancelled assignments cannot be reactivated", async () => {
  shiftRecord.status = "Inactive";
  const result = await invoke(assignmentController.update, {
    params: { id: "assignment-1" },
    body: { status: "Confirmed" },
  });

  assert.equal(result.statusCode, 409);
  assert.equal(result.payload.message, "This shift is cancelled and cannot be reassigned.");
});

test("assignments for past shifts cannot be edited", async () => {
  shiftRecord.shiftDate = new Date("2020-12-14T00:00:00.000Z");
  const result = await invoke(assignmentController.update, {
    params: { id: "assignment-1" },
    body: { status: "Confirmed" },
  });

  assert.equal(result.statusCode, 409);
  assert.equal(result.payload.message, "Assignments for past shifts cannot be changed.");
});
