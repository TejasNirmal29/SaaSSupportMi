import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";

// Consume a one-time navigation action without reopening it on refresh.
export function useSearchAction(action, allowed, open) {
  const [params, setParams] = useSearchParams();
  const openRef = useRef(open);
  useEffect(() => { openRef.current = open; }, [open]);
  useEffect(() => {
    if (params.get("action") !== action) return;
    if (allowed) openRef.current();
    const next = new URLSearchParams(params);
    next.delete("action");
    setParams(next, { replace: true });
  }, [action, allowed, params, setParams]);
}
