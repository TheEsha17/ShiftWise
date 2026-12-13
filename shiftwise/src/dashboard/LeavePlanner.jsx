import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import api from '../api/axios';
import { dateFromKey, dateKeyFromValue } from '../utils/calendarDate';

const daysInclusive = (start, end) => {
  const firstKey = start instanceof Date ? start.toISOString().slice(0, 10) : dateKeyFromValue(start);
  const lastKey = end instanceof Date ? end.toISOString().slice(0, 10) : dateKeyFromValue(end);
  const first = Date.parse(`${firstKey}T00:00:00.000Z`);
  const last = Date.parse(`${lastKey}T00:00:00.000Z`);
  return Math.max(0, Math.floor((last - first) / 86400000) + 1);
};

const dateLabel = (dateKey) => dateFromKey(dateKey).toLocaleDateString('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export default function LeavePlanner({ s, onChooseDates }) {
  const [leaveType, setLeaveType] = useState('Annual leave');
  const [daysRequested, setDaysRequested] = useState(1);
  const [suggestions, setSuggestions] = useState([]);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [serverAnnualBalance, setServerAnnualBalance] = useState(null);
  const [suggestionsTodayKey, setSuggestionsTodayKey] = useState('');
  const approvedAnnualDays = s.leaves
    .filter((leave) => leave.type === 'Annual leave' && leave.status === 'Approved')
    .reduce((total, leave) => total + daysInclusive(leave.from, leave.to), 0);
  const serverBalanceIsCurrent = serverAnnualBalance?.leaves === s.leaves &&
    serverAnnualBalance?.profileBalance === s.profile?.leaveBalance;
  const annualBalance = serverBalanceIsCurrent
    ? serverAnnualBalance.value
    : Math.max(0, (s.profile?.leaveBalance ?? 21) - approvedAnnualDays);

  const findDates = async () => {
    setError('');
    setSelected('');
    setSuggestions([]);
    if (!Number.isInteger(Number(daysRequested)) || Number(daysRequested) < 1 || Number(daysRequested) > 14) {
      setSuggestions([]);
      setError('Choose a whole number of days from 1 to 14.');
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post('/employee-assistant/leave-suggestions', {
        leaveType,
        daysRequested: Number(daysRequested),
      });
      setServerAnnualBalance({
        value: data.annualLeaveBalance,
        leaves: s.leaves,
        profileBalance: s.profile?.leaveBalance,
      });
      setSuggestionsTodayKey(data.todayKey);
      setSuggestions(data.suggestions);
      if (leaveType === 'Annual leave' && Number(daysRequested) > data.annualLeaveBalance) {
        setError(`You have ${data.annualLeaveBalance} annual leave day${data.annualLeaveBalance === 1 ? '' : 's'} remaining.`);
      } else if (!data.suggestions.length) {
        setError('No suitable dates were found in the next 90 days. Try a different duration or check existing leave requests.');
      }
    } catch (requestError) {
      setSuggestions([]);
      setError(requestError.response?.data?.message || 'Could not find suitable leave dates. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const useSelectedDates = () => {
    const suggestion = suggestions.find((item) => item.startDate === selected);
    if (!suggestion) {
      setError('Choose a suggested date range first.');
      return;
    }
    if (suggestion.startDate <= suggestionsTodayKey) {
      setError('These suggested dates have passed. Find dates again before submitting.');
      return;
    }
    onChooseDates({
      type: leaveType,
      startDate: suggestion.startDate,
      endDate: suggestion.endDate,
    });
    s.toast('Suggested dates added to the leave request form.');
    setSelected('');
  };

  return (
    <section className="card ai-card">
      <div className="ch">
        <h2><CalendarDays size={20} /> AI Leave Planner</h2>
        <span className="ai-readonly">Suggestions are not requests</span>
      </div>
      <p className="ai-intro">Find date ranges that avoid existing pending or approved leave and review any scheduled shifts that may conflict. Suggested dates will be added to the existing leave form.</p>
      <div className="ai-planner-fields">
        <label className="ai-field">Leave type
          <select value={leaveType} onChange={(event) => { setLeaveType(event.target.value); setSuggestions([]); setError(''); }}>
            {['Annual leave', 'Sick leave', 'Personal', 'Unpaid'].map((type) => <option key={type}>{type}</option>)}
          </select>
        </label>
        <label className="ai-field">Consecutive calendar days
          <input type="number" min="1" max="14" value={daysRequested} onChange={(event) => { setDaysRequested(event.target.value); setSuggestions([]); setError(''); }} />
        </label>
      </div>
      {leaveType === 'Annual leave' && <p className="ai-balance">Annual leave remaining: <b>{annualBalance} days</b></p>}
      <button className="btn p" type="button" onClick={findDates} disabled={loading}>{loading ? 'Finding dates…' : 'Suggest Best Leave Dates'}</button>
      {error && <p className="err" role="alert">{error}</p>}
      {!!suggestions.length && (
        <div className="ai-leave-form">
          <fieldset className="ai-suggestions">
            <legend>Suggested date ranges (fewest scheduled shifts first)</legend>
            {suggestions.map((suggestion) => {
              const conflicts = suggestion.shifts;
              return (
                <label className={`ai-suggestion${selected === suggestion.startDate ? ' selected' : ''}`} key={suggestion.startDate}>
                  <input
                    type="radio"
                    name="leave-window"
                    value={suggestion.startDate}
                    checked={selected === suggestion.startDate}
                    onChange={() => setSelected(suggestion.startDate)}
                  />
                  <span>
                    <b>{dateLabel(suggestion.startDate)} – {dateLabel(suggestion.endDate)}</b>
                    <small>{conflicts.length
                      ? `${conflicts.length} possible schedule conflict${conflicts.length === 1 ? '' : 's'}`
                      : 'No scheduled shifts in this range'}</small>
                    {conflicts.map((shift) => (
                      <small key={shift.id}>
                        {dateLabel(shift.date)} · {shift.startTime}–{shift.endTime} · {shift.department}
                      </small>
                    ))}
                  </span>
                </label>
              );
            })}
          </fieldset>
          <button className="btn p" type="button" disabled={!selected} onClick={useSelectedDates}>
            Use dates in leave request
          </button>
        </div>
      )}
      <small className="ai-disclaimer">Suggestions use your authenticated ShiftWise records and built-in rules. Selecting dates only opens the existing leave form; no request is submitted automatically.</small>
    </section>
  );
}
