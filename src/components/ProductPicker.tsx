"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Search, X } from "lucide-react";

export interface PickerOption { id: number; label: string; hint?: string; search?: string }

const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е");

/** Выбор товара с поиском: ищет по всем словам запроса в названии и артикуле, управляется стрелками и Enter. */
export function ProductPicker({ options, value, onChange, id, ariaLabel, placeholder = "Найти товар…" }: {
  options: PickerOption[]; value: string; onChange: (id: string) => void; id?: string; ariaLabel?: string; placeholder?: string;
}) {
  const uid = useId();
  const box = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null);
  const selected = options.find((o) => String(o.id) === value);

  const found = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    if (!words.length) return options;
    return options.filter((o) => { const t = norm(`${o.label} ${o.search ?? ""}`); return words.every((w) => t.includes(w)); });
  }, [options, q]);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const r = box.current?.getBoundingClientRect();
      if (!r) return;
      const up = window.innerHeight - r.bottom < 300 && r.top > window.innerHeight - r.bottom;
      setPos({ left: r.left, top: up ? r.top - 6 : r.bottom + 6, width: Math.max(r.width, 360), up });
    };
    const close = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!box.current?.contains(t) && !pop.current?.contains(t)) setOpen(false);
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    document.addEventListener("mousedown", close);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); document.removeEventListener("mousedown", close); };
  }, [open]);
  useEffect(() => { setActive(0); }, [q, open]);
  useEffect(() => { list.current?.children[active]?.scrollIntoView({ block: "nearest" }); }, [active]);

  const pick = (o: PickerOption) => { onChange(String(o.id)); setOpen(false); setQ(""); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, found.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter" && open && found[active]) { e.preventDefault(); pick(found[active]); }
    else if (e.key === "Escape" || e.key === "Tab") setOpen(false);
  };

  return (
    <div className="picker" ref={box}>
      <Search size={16} className="picker__icon" aria-hidden />
      <input
        id={id} className="input picker__input" role="combobox" aria-expanded={open} aria-controls={`${uid}-l`} aria-autocomplete="list" aria-label={ariaLabel}
        autoComplete="off" placeholder={selected ? selected.label : placeholder}
        value={open ? q : selected?.label ?? ""} title={selected?.label}
        onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onKeyDown={onKey}
      />
      {value && !open
        ? <button type="button" className="picker__btn" aria-label="Очистить выбор" onClick={() => onChange("")}><X size={16} /></button>
        : <ChevronDown size={16} className="picker__btn picker__btn--static" aria-hidden />}
      {open && pos && createPortal(
        <div ref={pop} className="picker__pop" style={{ left: pos.left, width: pos.width, ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }) }}>
          <ul id={`${uid}-l`} role="listbox" ref={list} className="picker__list">
            {found.length === 0 && <li className="picker__empty">Ничего не найдено</li>}
            {found.map((o, i) => (
              <li key={o.id} role="option" aria-selected={String(o.id) === value} className={`picker__opt ${i === active ? "is-active" : ""} ${String(o.id) === value ? "is-selected" : ""}`}
                onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); pick(o); }}>
                <span className="picker__label">{o.label}</span>
                {o.hint && <span className="picker__hint">{o.hint}</span>}
              </li>
            ))}
          </ul>
          <div className="picker__foot">{found.length} из {options.length}</div>
        </div>, document.body)}
    </div>
  );
}
