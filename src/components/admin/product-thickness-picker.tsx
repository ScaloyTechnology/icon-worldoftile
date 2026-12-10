"use client";

import { useRef, useState } from "react";

import styles from "./product-thickness-picker.module.css";

export function ProductThicknessPicker({ label, options, selected, onChange }: Readonly<{
  label: string;
  options: readonly string[];
  selected: readonly string[];
  onChange: (values: string[]) => void;
}>) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [added, setAdded] = useState<string[]>([]);
  const choices = [...new Set([...options, ...selected, ...added])].sort((a, b) => Number(a) - Number(b));
  const add = () => {
    if (!value.trim() || !inputRef.current?.reportValidity()) return;
    const thickness = String(Number(value));
    if (!Number.isFinite(Number(thickness)) || Number(thickness) <= 0) return;
    setAdded(current => [...new Set([...current, thickness])]);
    onChange([...new Set([...selected, thickness])]);
    setValue("");
  };
  return <fieldset className={styles.picker}>
    <legend>{label} — Thickness (mm)</legend>
    <div className={styles.choices}>
      {choices.map(thickness => <label key={thickness}>
        <input type="checkbox" checked={selected.includes(thickness)} onChange={event => onChange(event.target.checked ? [...selected, thickness] : selected.filter(item => item !== thickness))} />
        <span>{thickness} mm</span>
      </label>)}
    </div>
    <div className={styles.add}>
      <input aria-label={`New thickness in mm for ${label}`} ref={inputRef} type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="e.g. 9 or 12" value={value}
        onChange={event => setValue(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); add(); } }} />
      <button type="button" disabled={!value.trim()} onClick={add}>Add thickness</button>
    </div>
    <small>Select all available thicknesses. Added values are selected automatically and saved with this product.</small>
  </fieldset>;
}
