// Manages employee records with search, work type filtering, add, view, edit, and API-based data updates.
import { useState, useEffect } from "react";
import { Search } from "lucide-react";
import { useAdmin, Pill, Modal, av } from "./AdminStore";
import api from "../../api/axios";

const EF = [["name", "Full name"], ["dept", "Work type", 0, []], ["loc", "Location", 0, []], ["type", "Contract", 0, ["Full-time", "Part-time", "Casual"]], ["email", "Email", "email"], ["password", "Initial password", "password"], ["status", "Status", 0, ["Active", "On leave", "Inactive"]]];

export default function EmployeeManagement({ query = "" }) {
  const { E, S, workTypes, locations, configListsLoading, reload, log, toast } = useAdmin();
  const [q, setQ] = useState(query), [workTypeFilter, setWorkTypeFilter] = useState("All"), [m, setM] = useState(null); // m = {mode:"add"|"edit"|"view", e}
  useEffect(() => setQ(query), [query]);
  const l = E.filter((e) => (workTypeFilter === "All" || e.dept === workTypeFilter) && (e.name + e.code + e.loc + e.email).toLowerCase().includes(q.toLowerCase()));
  const workTypeFilterOptions = [...new Set([...workTypes, ...E.map((employee) => employee.dept).filter(Boolean)])];
  const employeeWorkTypeOptions = m?.e?.dept && !workTypes.includes(m.e.dept) ? [...workTypes, m.e.dept] : workTypes;
  const employeeLocationOptions = m?.e?.loc && !locations.includes(m.e.loc) ? [...locations, m.e.loc] : locations;

  const save = async (o) => {
    if (!o.name.trim()) return toast("Enter a name first");
    try {
      const payload = {
        fullName: o.name.trim(),
        contract: o.type,
        email: o.email.trim(),
        employmentStatus: o.status,
      };
      if (o.password) payload.password = o.password;
      if (m.e) {
        payload.department = o.dept;
        payload.location = o.loc;
        await api.patch(`/employees/${m.e.id}`, payload);
        log(`Updated details for ${o.name}`);
        toast("Employee updated");
      } else {
        if (!o.password || o.password.length < 6) return toast("Set an initial password of at least 6 characters.");
        await api.post("/employees", payload);
        log(`${o.name} added as an employee`);
        toast("Employee added");
      }
      await reload();
      setM(null);
    } catch (error) {
      toast(error.response?.data?.message || "Could not save employee.");
    }
  };

  return (
    <>
      <h1>Employee Management</h1>
      <p className="sub">{E.length} people across {new Set(E.map((employee) => employee.loc).filter(Boolean)).size} locations.</p>
      <div className="cd">
        <div className="bar">
          <div className="sb2" style={{ minWidth: 200 }}><Search /><input className="in" placeholder="Search by name, ID or location" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select className="in" aria-label="Filter by work type" value={workTypeFilter} onChange={(e) => setWorkTypeFilter(e.target.value)}>{["All", ...workTypeFilterOptions].map((x) => <option key={x}>{x}</option>)}</select>
          <button className="bt" disabled={configListsLoading} onClick={() => setM({ mode: "add" })}>+ Add employee</button>
        </div>
        <div className="tw employee-table-wrap">
          <table className="employee-table">
            <thead><tr><th>Employee</th><th>Work type</th><th>Location</th><th>Contract</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {l.map((e) => (
                <tr key={e.id}>
                  <td><div className="who"><span className="av">{av(e.name)}</span><div><div className="ser">{e.name}</div><small className="mut">{e.code}</small></div></div></td>
                  <td>{e.dept}</td><td>{e.loc}</td><td>{e.type}</td><td><Pill s={e.status} /></td>
                  <td><div className="ac"><button className="bt o s" onClick={() => setM({ mode: "view", e })}>View</button><button className="bt o s" onClick={() => setM({ mode: "edit", e })}>Edit</button></div></td>
                </tr>
              ))}
              {!l.length && <tr><td colSpan={6} className="mut">No employees match. Try a different search or department.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {m && m.mode !== "view" && (
        <Modal key={m.e?.id ?? "new"} title={m.e ? "Edit employee" : "Add employee"} onSave={save} onClose={() => setM(null)}
          init={m.e || { name: "", type: "Full-time", email: "", password: "", status: "Active" }}
          fields={(m.e ? EF.filter(([key]) => key !== "password") : EF.filter(([key]) => key !== "dept" && key !== "loc")).map(([key, label, inputType, options]) => [
            key,
            label,
            inputType,
            key === "dept" ? employeeWorkTypeOptions : key === "loc" ? employeeLocationOptions : options,
          ])} />
      )}
      {m && m.mode === "view" && (
        <div className="md" onClick={(ev) => ev.target === ev.currentTarget && setM(null)}>
          <div>
            <div className="who" style={{ marginBottom: 12 }}>
              <span className="av" style={{ width: 56, height: 56, fontSize: 18 }}>{av(m.e.name)}</span>
              <div><h2>{m.e.name}</h2><span className="mut">{m.e.dept} · {m.e.loc}</span></div>
            </div>
            {[["Email", m.e.email], ["Employee ID", m.e.code], ["Contract", m.e.type], ["Status", m.e.status], ["Shifts this week", S.filter((s) => s.wk === 0 && s.as.includes(m.e.id)).length]].map(([k, v]) => (
              <div className="kv" key={k}><span className="mut">{k}</span><span>{v}</span></div>
            ))}
            <div className="fa"><button className="bt o" onClick={() => setM(null)}>Close</button><button className="bt" onClick={() => setM({ mode: "edit", e: m.e })}>Edit</button></div>
          </div>
        </div>
      )}
    </>
  );
}
