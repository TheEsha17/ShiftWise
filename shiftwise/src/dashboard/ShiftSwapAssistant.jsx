import { useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import api from '../api/axios';
import { dateFromKey, dateKeyFromValue } from '../utils/calendarDate';
import { recommendSwapAssignments } from './assistantRecommendations';

const dateLabel = (value) => {
  const dateKey = dateKeyFromValue(value);
  return dateKey
    ? dateFromKey(dateKey).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    : 'Date unavailable';
};

const shiftLabel = (assignment) => {
  const shift = assignment?.shift;
  if (!shift) return 'Shift details unavailable';
  return `${dateLabel(assignment.assignedDate)} · ${shift.startTime}–${shift.endTime} · ${shift.type} · ${shift.department}`;
};

export default function ShiftSwapAssistant({ s }) {
  const [open, setOpen] = useState(false);
  const [requesterAssignment, setRequesterAssignment] = useState('');
  const [options, setOptions] = useState([]);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [submitting, setSubmitting] = useState('');
  const [error, setError] = useState('');
  const ownAssignment = s.swapData.myAssignments.find((assignment) => assignment._id === requesterAssignment);
  const recommendations = recommendSwapAssignments(ownAssignment, options);

  const loadOptions = async (assignmentId) => {
    setRequesterAssignment(assignmentId);
    setOptions([]);
    setError('');
    if (!assignmentId) return;

    setLoadingOptions(true);
    try {
      const { data } = await api.get(`/swaps/options?requesterAssignment=${encodeURIComponent(assignmentId)}`);
      setOptions(data.assignments);
    } catch (requestError) {
      const responseMessage = requestError.response?.data?.message;
      const status = requestError.response?.status;
      setError(responseMessage || (status
        ? `Could not load eligible swap options (HTTP ${status}).`
        : `Could not reach the ShiftWise API (${requestError.message || 'network error'}). Check that the backend is running, then retry.`));
    } finally {
      setLoadingOptions(false);
    }
  };

  const requestSwap = async (targetAssignment) => {
    const ownAssignment = s.swapData.myAssignments.find((assignment) => assignment._id === requesterAssignment);
    if (!ownAssignment || !targetAssignment) return;
    const description = `Request to swap:\n\nYour shift: ${shiftLabel(ownAssignment)}\n\nColleague’s shift: ${targetAssignment.employee?.fullName || 'Colleague'} · ${shiftLabel(targetAssignment)}\n\nSend this request?`;
    if (!window.confirm(description)) return;

    setSubmitting(targetAssignment._id);
    setError('');
    try {
      await api.post('/swaps', {
        requesterAssignment: ownAssignment._id,
        targetAssignment: targetAssignment._id,
      });
      await s.reload();
      s.toast('Swap request sent.');
      setRequesterAssignment('');
      setOptions([]);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not send this swap request.');
    } finally {
      setSubmitting('');
    }
  };

  return (
    <section className="card ai-card">
      <div className="ch">
        <h2><ArrowLeftRight size={20} /> AI Shift Swap Assistant</h2>
        <button className="btn p" type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? 'Hide suggestions' : 'Find Best Swap Partner'}
        </button>
      </div>
      {open && <>
        <p className="ai-intro">Select your shift to find eligible partners. Recommendations are ordered by department, shift type and start-time similarity; all options pass ShiftWise’s current eligibility checks.</p>
        <label className="ai-field">Your shift
          <select value={requesterAssignment} disabled={loadingOptions || Boolean(submitting)} onChange={(event) => loadOptions(event.target.value)}>
            <option value="">Select a confirmed shift</option>
            {s.swapData.myAssignments.map((assignment) => (
              <option key={assignment._id} value={assignment._id} disabled={assignment.swapPending}>
                {shiftLabel(assignment)}{assignment.swapPending ? ' · Swap pending' : ''}
              </option>
            ))}
          </select>
        </label>
        {error && <div>
          <p className="err" role="alert">{error}</p>
          {requesterAssignment && <button className="lnk" type="button" disabled={loadingOptions} onClick={() => loadOptions(requesterAssignment)}>
            {loadingOptions ? 'Retrying…' : 'Retry loading swap options'}
          </button>}
        </div>}
        {loadingOptions && <p className="ai-loading" role="status">Finding eligible assignments…</p>}
        {!loadingOptions && requesterAssignment && !options.length && !error && (
          <p className="ai-empty">No eligible colleague shifts are available for this assignment.</p>
        )}
        {!!recommendations.length && (
          <div className="ai-options">
            <h3>Recommended eligible partners ({recommendations.length})</h3>
            {recommendations.map(({ assignment, matches }, index) => (
              <article className="ai-option" key={assignment._id}>
                <div>
                  <b>{assignment.employee?.fullName || 'Colleague'}</b>
                  <p>{shiftLabel(assignment)}</p>
                  <small>{index === 0 ? 'Best match' : 'Eligible partner'}{matches.length ? ` · ${matches.join(' · ')}` : ' · Eligible under current swap checks'}</small>
                </div>
                <button
                  className="btn p"
                  type="button"
                  disabled={Boolean(submitting)}
                  onClick={() => requestSwap(assignment)}
                >
                  {submitting === assignment._id ? 'Sending…' : 'Request swap'}
                </button>
              </article>
            ))}
          </div>
        )}
        {!s.swapData.myAssignments.length && <p className="ai-empty">You have no upcoming confirmed shifts available to swap.</p>}
        <small className="ai-disclaimer">No request is sent until you select “Request swap” and confirm. ShiftWise rechecks eligibility when you do.</small>
      </>}
    </section>
  );
}
