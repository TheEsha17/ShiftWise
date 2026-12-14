// Manages admin preferences and dynamically adds, renames, removes, and saves work types and locations through the API.
import { useEffect, useState } from "react";
import { Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { useAdmin } from "./AdminStore";
import api from "../../api/axios";

const DEFAULT_PREFERENCES = [
  ["Pending request alerts", true],
  ["Daily attendance summary", true],
  ["Weekly schedule email", false],
  ["Flag duplicate assignments", true],
];

function ConfigurableList({ title, description, settingKey, itemLabel, items, onItemsChange, loading }) {
  const { toast } = useAdmin();
  const [newItem, setNewItem] = useState("");
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const save = async (next) => {
    setSaving(true);
    try {
      await api.put(`/settings/${settingKey}`, { scope: "Admin", value: next });
      onItemsChange(next);
      toast(`${title} saved.`);
      return true;
    } catch (error) {
      toast(error.response?.data?.message || `Could not save ${title.toLowerCase()}.`);
      return false;
    } finally {
      setSaving(false);
    }
  };
  const add = async () => {
    const value = newItem.trim();
    if (!value) return toast(`Enter a ${itemLabel}.`);
    if (items.some((item) => item.toLowerCase() === value.toLowerCase())) {
      return toast(`That ${itemLabel} already exists.`);
    }
    if (await save([...items, value])) setNewItem("");
  };
  const rename = async () => {
    const value = editing?.value.trim();
    if (!value) return toast(`Enter a ${itemLabel}.`);
    if (items.some((item, index) => index !== editing.index && item.toLowerCase() === value.toLowerCase())) {
      return toast(`That ${itemLabel} already exists.`);
    }
    const next = items.map((item, index) => index === editing.index ? value : item);
    if (await save(next)) setEditing(null);
  };
  const remove = async (index) => {
    if (items.length === 1) return toast(`Keep at least one ${itemLabel}.`);
    if (await save(items.filter((_, i) => i !== index))) setEditing(null);
  };
  const disabled = loading || saving;

  return (
    <div className="cd">
      <div className="hd"><h2>{title}</h2></div>
      <p className="mut">{description}</p>
      <div className="work-type-add">
        <input
          className="in"
          aria-label={`New ${itemLabel}`}
          placeholder={`Add a ${itemLabel}`}
          value={newItem}
          maxLength={60}
          disabled={disabled}
          onChange={(event) => setNewItem(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") add(); }}
        />
        <button type="button" className="bt" disabled={disabled} onClick={add}><Plus size={16} /> Add {itemLabel}</button>
      </div>
      {loading && <p className="mut">Loading options...</p>}
      {items.map((item, index) => (
        <div className="rw work-type-row" key={`${item}-${index}`}>
          {editing?.index === index ? (
            <input
              className="in f1"
              aria-label={`Rename ${item}`}
              value={editing.value}
              maxLength={60}
              disabled={disabled}
              onChange={(event) => setEditing({ ...editing, value: event.target.value })}
              onKeyDown={(event) => { if (event.key === "Enter") rename(); }}
            />
          ) : <span className="f1">{item}</span>}
          <div className="ac">
            {editing?.index === index ? <>
              <button type="button" className="bt s" disabled={disabled} onClick={rename}><Save size={14} /> Save</button>
              <button type="button" className="bt o s" disabled={disabled} onClick={() => setEditing(null)}><X size={14} /> Cancel</button>
            </> : <>
              <button type="button" className="bt o s" aria-label={`Rename ${item}`} disabled={disabled} onClick={() => setEditing({ index, value: item })}><Pencil size={14} /> Rename</button>
              <button type="button" className="bt o s" aria-label={`Remove ${item}`} disabled={disabled} onClick={() => remove(index)}><Trash2 size={14} /> Remove</button>
            </>}
          </div>
        </div>
      ))}
      {!loading && !items.length && <p className="mut">No options yet. Add one before using it.</p>}
    </div>
  );
}

export default function Settings() {
  const { toast, workTypes, locations, configListsLoading, setWorkTypes, setLocations } = useAdmin();
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES);
  useEffect(() => {
    api.get("/settings")
      .then(({ data }) => {
        const saved = data.settings.find((setting) => setting.key === "adminPreferences")?.value;
        if (saved && typeof saved === "object") {
          setPreferences(DEFAULT_PREFERENCES.map(([label, fallback]) => [label, typeof saved[label] === "boolean" ? saved[label] : fallback]));
        }
      })
      .catch((error) => toast(error.response?.data?.message || "Could not load preferences."));
  }, []);
  const flip = async (i) => {
    const next = preferences.map(([label, enabled], j) => [label, j === i ? !enabled : enabled]);
    try {
      await api.put("/settings/adminPreferences", {
        scope: "Admin",
        value: Object.fromEntries(next),
      });
      setPreferences(next);
      toast(`${next[i][0]} ${next[i][1] ? "on" : "off"}`);
    } catch (error) {
      toast(error.response?.data?.message || "Could not save preference.");
    }
  };
  return (
    <>
      <h1>Settings</h1><p className="sub">Manage admin preferences and the options used for shifts and employees.</p>
      <div className="cd">
        <h2 style={{ marginBottom: 8 }}>Preferences</h2>
        {preferences.map(([label, enabled], i) => <div className="rw" key={label}><span className="f1">{label}</span><button type="button" role="switch" aria-label={label} aria-checked={enabled} className={`tg${enabled ? " on" : ""}`} onClick={() => flip(i)} /></div>)}
      </div>
      <ConfigurableList
        title="Work types"
        description="Manage work labels available when creating shifts. Existing shifts keep their saved work label."
        settingKey="workTypes"
        itemLabel="work type"
        items={workTypes}
        onItemsChange={setWorkTypes}
        loading={configListsLoading}
      />
      <ConfigurableList
        title="Locations"
        description="Manage locations available for shifts and employee records. Existing records keep their saved location."
        settingKey="locations"
        itemLabel="location"
        items={locations}
        onItemsChange={setLocations}
        loading={configListsLoading}
      />
    </>
  );
}
