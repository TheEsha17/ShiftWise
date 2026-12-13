import { useState } from "react";
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { useAdmin, D, T, dd, Modal } from "./AdminStore";
import api from "../../api/axios";
import { addDateKeyDays, displayedWeekdayDateKey, fullDateLabel, localDateKey, mondayDateKey, weekdayIndexForDateKey, weekOffsetForDateKey } from "../../utils/calendarDate";

const SF = [["shiftDate", "Day and date", 0, []], ["type", "Shift type", 0, Object.keys(T)], ["s", "Start time", "time"], ["e", "End time", "time"], ["dept", "Work type", 0, []], ["loc", "Location", 0, []], ["need", "Staff required", "number"]];

export default function ShiftPlanner() {
  const { S, workTypes, locations, reload, log, toast } = useAdmin();
  const [wo, setWo] = useState(0), [m, setM] = useState(null), [generation, setGeneration] = useState(null), [generating, setGenerating] = useState(false), [applying, setApplying] = useState(false), [cancellingShift, setCancellingShift] = useState(false); // m = {sh} (sh undefined = new shift)
  const ws = S.filter((s) => s.wk === wo);
  const todayKey = localDateKey();
  const weekStart = addDateKeyDays(mondayDateKey(todayKey), wo * 7);
  const weekEnd = addDateKeyDays(weekStart, 6);
  const scheduleStart = weekStart < todayKey ? todayKey : weekStart;
  const hasShiftsToSuggest = S.some((shift) =>
    shift.dateKey >= scheduleStart && shift.dateKey <= weekEnd && shift.status === "Active"
  );
  const dateOptions = D.map((_, dayIndex) => {
    const value = displayedWeekdayDateKey(wo, dayIndex);
    return { value, label: fullDateLabel(value) };
  });
  if (m?.sh?.dateKey && !dateOptions.some((option) => option.value === m.sh.dateKey)) {
    dateOptions.push({ value: m.sh.dateKey, label: fullDateLabel(m.sh.dateKey) });
  }
  const defaultDate = dateOptions.find((option) => option.value === todayKey)?.value || dateOptions[0]?.value;
  const locationOptions = m?.sh?.loc && !locations.includes(m.sh.loc) ? [...locations, m.sh.loc] : locations;

  const generate = async () => {
    setGenerating(true);
    setGeneration(null);
    try {
      const { data } = await api.post("/schedules/generate", { startDate: scheduleStart, endDate: weekEnd });
      setGeneration(data);
    } catch (error) {
      toast(error.response?.data?.message || "Could not generate schedule suggestions.");
    } finally {
      setGenerating(false);
    }
  };
  const applySuggestions = async () => {
    if (!generation?.suggestions.length) return;
    setApplying(true);
    let applied = 0;
    try {
      for (const suggestion of generation.suggestions) {
        await api.post("/assignments", {
          employee: suggestion.employeeId,
          shift: suggestion.shiftId,
          assignedDate: suggestion.shiftDate,
        });
        applied += 1;
      }
      await reload();
      setGeneration(null);
      toast(`${applied} schedule suggestion${applied === 1 ? "" : "s"} applied.`);
    } catch (error) {
      await reload();
      setGeneration((current) => {
        if (!current) return current;
        const remainingSuggestions = current.suggestions.slice(applied);
        return {
          ...current,
          suggestions: remainingSuggestions,
          filledSlots: remainingSuggestions.length,
          totalOpenSlots: Math.max(0, current.totalOpenSlots - applied),
        };
      });
      const message = error.response?.data?.message || "Could not apply a schedule suggestion.";
      toast(applied ? `${applied} applied. Remaining suggestions were kept: ${message}` : message);
    } finally {
      setApplying(false);
    }
  };

  const cancelShift = async () => {
    if (!m?.sh) return;
    setCancellingShift(true);
    try {
      const { data } = await api.patch(`/shifts/${m.sh.id}/cancel`);
      await reload();
      log(`Cancelled ${fullDateLabel(m.sh.dateKey)} ${m.sh.type} shift`);
      toast(data.message || "Shift cancelled.");
      setM(null);
    } catch (error) {
      toast(error.response?.data?.message || "Could not cancel shift.");
    } finally {
      setCancellingShift(false);
    }
  };

  const save = async (o) => {
    if (o.e <= o.s) return toast("End time must be after start time");
    const sh = m.sh, need = Math.max(1, +o.need || 1);
    if (sh && need < sh.as.length) return toast(`${sh.as.length} already assigned. Unassign someone first`);
    if (!o.shiftDate) return toast("Choose a valid shift date");
    const weekOffset = weekOffsetForDateKey(o.shiftDate);
    const payload = {
      name: `${o.type} shift`,
      type: o.type,
      startTime: o.s,
      endTime: o.e,
      department: o.dept,
      location: o.loc,
      staffRequired: need,
      shiftDate: o.shiftDate,
      weekOffset,
      dayIndex: weekdayIndexForDateKey(o.shiftDate),
    };
    try {
      if (sh) await api.patch(`/shifts/${sh.id}`, payload);
      else await api.post("/shifts", payload);
      await reload();
      setWo(weekOffset);
      log(`Schedule updated: ${fullDateLabel(o.shiftDate)} ${o.type} shift ${sh ? "edited" : "created"}`);
      toast(sh ? "Shift updated" : "Shift created");
      setM(null);
    } catch (error) {
      const response = error.response?.data;
      const details = Array.isArray(response?.errors)
        ? response.errors.map(({ field, message }) => `${field}: ${message}`).join("; ")
        : "";
      toast(details
        ? `${response.message || "Could not save shift."}: ${details}`
        : response?.message || "Could not save shift.");
    }
  };

  return (
    <>
      <h1>Shift Planner</h1>
      <p className="sub">Plan the week and see where cover is still needed.</p>
      <div className="cd">
        <div className="hd">
          <h2>Weekly schedule</h2>
          <div className="ac">
            <button className="ib" aria-label="Previous week" onClick={() => setWo(wo - 1)}><ChevronLeft /></button>
            <span>{dd(0, wo)} – {dd(6, wo)}</span>
            <button className="ib" aria-label="Next week" onClick={() => setWo(wo + 1)}><ChevronRight /></button>
            <button className="bt l schedule-generate" disabled={generating || weekEnd < todayKey} title={weekEnd < todayKey ? "Past shifts cannot be scheduled" : undefined} onClick={generate}><Sparkles size={16} /> {generating ? "Generating..." : "Suggest schedule"}</button>
            <button className="bt" onClick={() => setM({})}>+ New shift</button>
          </div>
        </div>
        <div className="wk">
          {D.map((n, d) => {
            const sh = ws.filter((s) => s.day === d).sort((a, b) => (a.s < b.s ? -1 : 1));
            const activeCount = sh.filter((shift) => shift.status !== "Inactive" && shift.dateKey >= todayKey).length;
            const open = sh.reduce((a, s) => a + (s.status === "Inactive" || s.dateKey < todayKey ? 0 : Math.max(0, s.need - s.as.length)), 0);
            const calendarDate = addDateKeyDays(mondayDateKey(todayKey), wo * 7 + d);
            return (
              <div key={n} className={"dc" + (calendarDate === todayKey ? " td" : "")}>
                <small>{fullDateLabel(calendarDate)}</small>
                {sh.map((s) => {
                  const past = s.dateKey < todayKey;
                  const cancelled = s.status === "Inactive";
                  return (
                  <button key={s.id} type="button" className={`ch${cancelled ? " cancelled" : past ? " past" : ""}`} disabled={cancelled || past} style={{ "--c": T[s.type][2], "--t": T[s.type][3] }} onClick={() => setM({ sh: s })}>
                    {s.s}–{s.e}<br /><small>{cancelled ? "Cancelled" : past ? `${s.dept} · Past` : `${s.dept} · ${s.as.length}/${s.need}`}</small>
                  </button>
                  );
                })}
                {!sh.length && <small>No shifts</small>}
                <small style={{ marginTop: "auto" }}>{activeCount ? open + " open" : sh.length ? "No upcoming shifts" : ""}</small>
              </div>
            );
          })}
        </div>
        <div className="lgd" style={{ marginTop: 12 }}>
          {Object.keys(T).map((k) => <small key={k}><s style={{ background: T[k][2] }} />{k} {T[k][0]}–{T[k][1]}</small>)}
          <small>Tap a shift to edit. “2/3” means 2 of 3 staff assigned.</small>
        </div>
      </div>
      {m && (
        <Modal key={m.sh?.id ?? "new"} title={m.sh ? "Edit shift" : "Create shift"} onSave={save} onClose={() => { if (!cancellingShift) setM(null); }}
          onCancelShift={m.sh && m.sh.status !== "Inactive" ? cancelShift : undefined}
          cancelConfirmation={m.sh?.as?.length ? `Cancel this shift and notify ${m.sh.as.length} assigned employee${m.sh.as.length === 1 ? "" : "s"}?` : "Cancel this shift? It will no longer be available for assignment."}
          cancelling={cancellingShift}
          init={m.sh ? { ...m.sh, shiftDate: m.sh.dateKey } : { shiftDate: defaultDate, type: "Early", s: "07:00", e: "15:00", dept: workTypes[0] || "", loc: locations[0] || "", need: 2 }}
          fields={SF.map(([key, label, inputType, options]) => [
            key,
            label,
            inputType,
            key === "shiftDate" ? dateOptions : key === "dept" && m.sh?.dept && !workTypes.includes(m.sh.dept) ? [...workTypes, m.sh.dept] : key === "dept" ? workTypes : key === "loc" ? locationOptions : options,
          ])} />
      )}
      {generation && (
        <div className="md" onClick={(event) => event.target === event.currentTarget && !applying && setGeneration(null)}>
          <div className="schedule-preview">
            <h2>Schedule suggestions</h2>
            <p className="mut">{generation.filledSlots} of {generation.totalOpenSlots} open staff slots can be filled for {fullDateLabel(generation.startDate)} – {fullDateLabel(generation.endDate)}.</p>
            <p className="schedule-note">{generation.availabilityNote}</p>
            <h3>Suggested assignments</h3>
            {generation.suggestions.map((suggestion) => (
              <div className="rw" key={`${suggestion.shiftId}-${suggestion.employeeId}`}>
                <span className="f1">{fullDateLabel(suggestion.shiftDate)} · {suggestion.startTime}–{suggestion.endTime}<br /><small>{suggestion.shiftType} · {suggestion.workType} · {suggestion.location}</small></span>
                <b>{suggestion.employeeName}</b>
              </div>
            ))}
            {!generation.suggestions.length && !generation.unfilled.length && (
              hasShiftsToSuggest
                ? <p className="mut">No unassigned staff slots were found for this week.</p>
                : <div>
                  <p className="mut">No shifts are scheduled for this week yet. Add a shift first, then schedule suggestions can assign your employees to its open slots.</p>
                  <button className="bt" onClick={() => { setGeneration(null); setM({}); }}>Create a shift</button>
                </div>
            )}
            {!!generation.unfilled.length && <>
              <h3>Still needs coverage</h3>
              {generation.unfilled.map((shift) => (
                <div className="rw" key={shift.shiftId}>
                  <span className="f1">{fullDateLabel(shift.shiftDate)} · {shift.startTime}–{shift.endTime}<br /><small>{shift.workType} · {shift.location} — {shift.reason}</small></span>
                  <b>{shift.unfilledSlots} open</b>
                </div>
              ))}
            </>}
            <div className="fa">
              <button className="bt o" disabled={applying} onClick={() => setGeneration(null)}>Close</button>
              <button className="bt" disabled={applying || !generation.suggestions.length} onClick={applySuggestions}>
                {applying ? "Applying..." : `Apply ${generation.suggestions.length} suggestions`}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
