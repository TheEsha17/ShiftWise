const TIME_ZONE = process.env.APP_TIME_ZONE || process.env.TZ || "UTC";

const formatterFor = (timeZone) => new Intl.DateTimeFormat("en-CA", {
  timeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const dateKeyInTimeZone = (value, timeZone) => {
  const parts = Object.fromEntries(formatterFor(timeZone)
    .formatToParts(value)
    .filter((part) => part.type !== "literal")
    .map(({ type, value: partValue }) => [type, partValue]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};

const dateKeyInApplicationTimeZone = (value = new Date()) => dateKeyInTimeZone(value, TIME_ZONE);

const addDateKeyDays = (dateKey, amount) => {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + amount)).toISOString().slice(0, 10);
};

const mondayDateKey = (dateKey) => {
  const [year, month, day] = dateKey.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return addDateKeyDays(dateKey, -((weekday + 6) % 7));
};

const dateFromKey = (dateKey) => new Date(`${dateKey}T00:00:00.000Z`);

module.exports = {
  TIME_ZONE,
  addDateKeyDays,
  dateFromKey,
  dateKeyInApplicationTimeZone,
  dateKeyInTimeZone,
  mondayDateKey,
};
