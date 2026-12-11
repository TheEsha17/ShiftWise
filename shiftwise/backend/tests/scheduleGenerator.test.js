const test = require("node:test");
const assert = require("node:assert/strict");
const generateSchedule = require("../utils/scheduleGenerator");

const employee = (id, fullName) => ({
  _id: id,
  fullName,
  role: "Employee",
  employmentStatus: "Active",
});
const shift = (id, shiftDate, startTime, endTime, staffRequired = 1) => ({
  _id: id,
  shiftDate,
  startTime,
  endTime,
  staffRequired,
  status: "Active",
  type: "Early",
  department: "Kitchen",
  location: "Downtown",
});

test("suggestions skip approved leave and overlapping assignments and report unfilled slots", () => {
  const result = generateSchedule({
    startDate: "2026-12-14",
    endDate: "2026-12-14",
    employees: [employee("one", "One"), employee("two", "Two"), employee("three", "Three")],
    shifts: [shift("target", "2026-12-14", "09:00", "13:00", 2)],
    assignments: [{
      employee: "one",
      shift: { _id: "existing", startTime: "08:00", endTime: "10:00" },
      assignedDate: "2026-12-14",
      status: "Confirmed",
    }],
    leaves: [{
      employee: "two",
      startDate: "2026-12-14",
      endDate: "2026-12-14",
      status: "Approved",
    }],
  });

  assert.deepEqual(result.suggestions.map((suggestion) => suggestion.employeeId), ["three"]);
  assert.equal(result.filledSlots, 1);
  assert.equal(result.unfilled[0].unfilledSlots, 1);
});

test("suggestions balance assignments and prevent overnight shift overlaps", () => {
  const result = generateSchedule({
    startDate: "2026-12-14",
    endDate: "2026-12-15",
    employees: [employee("one", "Avery"), employee("two", "Blake")],
    shifts: [
      shift("overnight", "2026-12-14", "22:00", "06:00"),
      shift("morning", "2026-12-15", "05:00", "13:00"),
      shift("afternoon", "2026-12-15", "12:00", "16:00"),
    ],
    assignments: [],
    leaves: [],
  });

  assert.deepEqual(
    result.suggestions.map(({ shiftId, employeeId }) => [shiftId, employeeId]),
    [["overnight", "one"], ["morning", "two"], ["afternoon", "one"]]
  );
  assert.equal(result.filledSlots, 3);
});
