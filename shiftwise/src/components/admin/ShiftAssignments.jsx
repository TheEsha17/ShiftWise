// Manages employee shift assignments with availability checks, approval and removal actions, attendance tracking, and upcoming or past shift filters.
import { useState } from "react";
import { useAdmin, Pill, Tabs, st, busy, D, T } from "./AdminStore";
import api from "../../api/axios";
import { fullDateLabel, localDateKey } from "../../utils/calendarDate";

export default function ShiftAssignments() {
  const { E, S, A, assignments, reload, log, toast } = useAdmin(), [f, setF] = useState("Upcoming");
  const todayKey = localDateKey();
  const l = S.filter((s) => {
    if (s.status === "Inactive") return false;
    const past = s.dateKey < todayKey;
    if (f === "Past") return past;
    if (past) return false;
    if (f === "Filled") return s.as.length >= s.need;
    if (f === "Open") return s.as.length < s.need;
    return true;
  });
  const pastShift = (shift) => shift.dateKey < todayKey;
  const nm = (i) => E.find((e) => e.id === i)?.name || "Employee";
  const attendanceFor = (employeeId, dateKey) => A.find((record) =>
    String(record.employee?._id || record.employee) === String(employeeId) &&
    record.date &&
    new Date(record.date).toISOString().slice(0, 10) === dateKey
  );
  const assign = async (s, id) => {
    const e = E.find((x) => x.id === id);
    if (!e) return;
    if (busy(e, s, S)) return toast(`${e.name} can’t take overlapping shifts`);
    try {
      await api.post("/assignments", { employee: e.id, shift: s.id, assignedDate: s.dateKey });
      await reload();
      log(`${e.name} assigned to ${fullDateLabel(s.dateKey)} ${s.type} shift, ${s.loc}`);
      toast("Assigned " + e.name);
    } catch (error) {
      toast(error.response?.data?.message || "Could not assign employee.");
    }
  };
  const remove = async (s, id) => {
    const assignment = assignments.find((row) =>
      row.shift?._id === s.id && row.employee?._id === id && row.status !== "Cancelled"
    );
    if (!assignment) return toast("Assignment record not found. Reload and try again.");
    try {
      await api.delete(`/assignments/${assignment._id}`);
      await reload();
      log(`${nm(id)} removed from ${D[s.day]} ${s.type} shift`);
      toast("Removed " + nm(id));
    } catch (error) {
      toast(error.response?.data?.message || "Could not remove assignment.");
    }
  };
  const confirm = async (assignment) => {
    try {
      await api.patch(`/assignments/${assignment._id}`, { status: "Confirmed" });
      await reload();
      toast("Shift request approved.");
    } catch (error) {
      toast(error.response?.data?.message || "Could not confirm assignment.");
    }
  };
  return (
    <>
      <h1>Shift Assignments</h1><p className="sub">Upcoming shifts can be assigned; past shifts are read-only and show recorded attendance.</p>
      <div className="cd">
        <div className="hd"><h2>{f === "Past" ? "Past shift history" : "Upcoming shifts"} · {l.length}</h2><Tabs opts={["Upcoming", "Filled", "Open", "Past"]} cur={f} on={setF} /></div>
        {l.map((s) => (
          <div className="rw" key={s.id} style={{ "--c": T[s.type][2] }}>
            <div className="dt"><small>{D[s.day].toUpperCase()}</small><div className="ser">{Number(s.dateKey.slice(8, 10))}</div></div>
            <div className="f1">
              <div className="ser">{s.s} – {s.e}</div><small>{fullDateLabel(s.dateKey)} · {s.type} · {s.dept} · {s.loc} · {s.as.length}/{s.need} assigned</small>
              <div className="chips">{s.as.map((i) => {
                const assignment = assignments.find((row) => row.shift?._id === s.id && row.employee?._id === i && row.status !== "Cancelled");
                const attendanceRecord = attendanceFor(i, s.dateKey);
                const attendanceStatus = attendanceRecord?.status || (pastShift(s) ? "No record" : "Not marked yet");
                return <span className="cp" key={i}>
                  <span>{nm(i)}</span>
                  <span className={`attendance-label${attendanceRecord ? ` attendance-${attendanceStatus.toLowerCase().replace(/\s+/g, "-")}` : ""}`}>{attendanceStatus}</span>
                  {!pastShift(s) && assignment?.status === "Pending" && <button aria-label="Approve shift request" onClick={() => confirm(assignment)}>Approve</button>}
                  {!pastShift(s) && <button aria-label={`Remove ${nm(i)} from shift`} onClick={() => remove(s, i)}>×</button>}
                </span>;
              })}{!s.as.length && <small className="mut">No employees assigned.</small>}</div>
            </div>
            <div className="ac">
              <Pill s={st(s)} />
              {!pastShift(s) && s.as.length < s.need && (
                <select className="in" value="" onChange={(e) => assign(s, e.target.value)}>
                  <option value="">Assign…</option>
                  {E.filter((e) => !s.as.includes(e.id)).map((e) => <option key={e.id} value={e.id} disabled={busy(e, s, S)}>{e.name}{busy(e, s, S) ? " (busy)" : ""}</option>)}
                </select>
              )}
            </div>
          </div>
        ))}
        {!l.length && <p className="mut">{f === "Past" ? "No past shifts to show." : "No upcoming shifts. Create shifts in the planner."}</p>}
      </div>
    </>
  );
}
