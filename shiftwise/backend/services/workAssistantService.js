const detectWorkIntent = (question) => {
  const normalized = String(question || "").trim().toLowerCase();
  if (/\b(attendance|late|present|absent|clock(?:ed)?\s*(?:in|out))\b/.test(normalized)) return "attendance";
  if (/\b(hours?|working time|work time)\b/.test(normalized)) {
    return /\bnext week\b/.test(normalized) ? "next-week-hours" : "weekly-hours";
  }
  if (/\b(leave balance|annual leave|vacation balance)\b/.test(normalized)) return "leave-balance";
  if (/\b(shift|schedule|roster)\b/.test(normalized)) return "upcoming-shifts";
  return "unsupported";
};

const formatDate = (dateKey) => {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
};

const answerScheduledHours = (week, period) => {
  const range = `${formatDate(week.startDate)} to ${formatDate(week.endDate)}`;
  const shiftLabel = `${week.confirmedShiftCount} confirmed shift${week.confirmedShiftCount === 1 ? "" : "s"}`;
  const hoursLabel = week.scheduledHours === 1 ? "hour" : "hours";
  return `For ${period} (${range}), you are scheduled for ${week.scheduledHours} ${hoursLabel} across ${shiftLabel}.`;
};

const answerCurrentWeekHours = (context) => (
  `${answerScheduledHours(context.currentWeek, "this week")} Your attendance records show ${context.currentWeek.recordedWorkingHours} worked hours so far.`
);

const answerAttendance = (context) => {
  const week = context.currentWeek;
  if (!week.attendance.length) {
    return `There are no attendance records for this week (${formatDate(week.startDate)} to ${formatDate(week.endDate)}).`;
  }
  const counts = week.attendance.reduce((total, record) => {
    const key = String(record.status || "Unknown").toLowerCase();
    total[key] = (total[key] || 0) + 1;
    return total;
  }, {});
  const summary = Object.entries(counts).map(([status, count]) => `${count} ${status}`).join(", ");
  return `For this week (${formatDate(week.startDate)} to ${formatDate(week.endDate)}), you have ${week.attendance.length} attendance record${week.attendance.length === 1 ? "" : "s"}: ${summary}. Recorded working time is ${week.recordedWorkingHours} hours.`;
};

const answerUpcomingShifts = (context) => {
  if (!context.upcomingShifts.length) return "You have no upcoming active shifts in your current schedule.";
  const next = context.upcomingShifts[0];
  return `Your next listed shift is ${formatDate(next.date)}: ${next.type} from ${next.startTime} to ${next.endTime} in ${next.department}. Its current status is ${next.status}.`;
};

function answerWorkQuestion({ question, context }) {
  switch (detectWorkIntent(question)) {
    case "weekly-hours":
      return answerCurrentWeekHours(context);
    case "next-week-hours":
      return answerScheduledHours(context.nextWeek, "next week");
    case "attendance":
      return answerAttendance(context);
    case "leave-balance":
      return `Your remaining annual leave balance is ${context.leave.annualLeaveBalance} days.`;
    case "upcoming-shifts":
      return answerUpcomingShifts(context);
    default:
      return "I can help with your current-week hours, attendance, upcoming shifts, or annual leave balance. Try asking about one of those.";
  }
}

module.exports = { answerWorkQuestion, detectWorkIntent };
