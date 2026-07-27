// src/hooks/useUnreadCount.js
import { useState, useEffect } from "react";
import { useGetUnreadCountQuery } from "@redux/api/notificationApi";

const DELAY_MS = 3000;   // wait 3s after mount before first fetch
const POLL_MS  = 60_000; // then poll every 60s

export function useUnreadCount() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setReady(true), DELAY_MS);
    return () => clearTimeout(t);
  }, []);

  return useGetUnreadCountQuery(undefined, {
    skip: !ready,
    pollingInterval: POLL_MS,
  });
}