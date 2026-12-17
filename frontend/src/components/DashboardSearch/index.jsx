import { isValidElement, useEffect, useId, useMemo, useRef, useState } from "react";
import { Input } from "antd";
import { ArrowRightOutlined, EnterOutlined, SearchOutlined, ThunderboltOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { getNavigationSearchIndex, searchNavigationItems } from "@helpers/navigationSearch";
import "./styles.css";

export default function DashboardSearch({ user, capabilities }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(0);
  const container = useRef(null);
  const id = useId();
  const index = useMemo(() => getNavigationSearchIndex(user, capabilities), [user, capabilities]);
  const results = useMemo(() => searchNavigationItems(index, query), [index, query]);
  const expanded = open && Boolean(query.trim());

  useEffect(() => {
    const outside = event => {
      if (!container.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);
  useEffect(() => {
    if (expanded) document.getElementById(`${id}-option-${selected}`)?.scrollIntoView?.({ block: "nearest" });
  }, [expanded, selected, id]);

  const choose = item => {
    if (!item) return;
    setOpen(false);
    setQuery("");
    setSelected(0);
    navigate(item.path);
  };
  const onKeyDown = event => {
    if (event.key === "Escape") { setOpen(false); return; }
    if (!expanded || !results.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setSelected(current => (current + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(results[selected] || results[0]);
    }
  };

  return (
    <div className="dashboard-search" ref={container}>
      <Input className="home-search-input" allowClear size="large" prefix={<SearchOutlined />}
        placeholder="Search screens, modules or actions (e.g. import customers)..."
        role="combobox" aria-label="Search dashboard and actions" aria-autocomplete="list"
        aria-expanded={expanded} aria-controls={`${id}-results`}
        aria-activedescendant={expanded && results[selected] ? `${id}-option-${selected}` : undefined}
        value={query} onFocus={() => setOpen(true)} onKeyDown={onKeyDown}
        onChange={event => { setQuery(event.target.value); setSelected(0); setOpen(true); }} />
      {expanded && <div className="dashboard-search__panel">
        <div className="dashboard-search__heading">
          <span><ThunderboltOutlined /> Quick navigation matches</span>
          <span>{results.length} {results.length === 1 ? "screen" : "screens"}</span>
        </div>
        {results.length ? <ul id={`${id}-results`} role="listbox" aria-label="Quick navigation suggestions" className="dashboard-search__results">
          {results.map((item, index) => {
            const Icon = item.icon;
            return <li key={item.id} id={`${id}-option-${index}`} role="option" aria-selected={selected === index}
              className={`dashboard-search__option${selected === index ? " is-selected" : ""}`}
              onMouseEnter={() => setSelected(index)} onMouseDown={event => event.preventDefault()} onClick={() => choose(item)}>
              <span className="dashboard-search__icon">{isValidElement(Icon) ? Icon : <Icon />}</span>
              <span className="dashboard-search__copy"><span><small>{item.category}</small> <strong>{item.title}</strong></span>
                <span className="dashboard-search__description">{item.description}</span></span>
              {selected === index ? <span className="dashboard-search__open"><EnterOutlined /> Open</span> : <ArrowRightOutlined />}
            </li>;
          })}
        </ul> : <div className="dashboard-search__empty" role="status">No matching screens or actions. Try another search.</div>}
        <div className="dashboard-search__footer">↑ ↓ to navigate <span>Enter to open · Esc to close</span></div>
      </div>}
    </div>
  );
}
