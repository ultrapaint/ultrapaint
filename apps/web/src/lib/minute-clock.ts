import { useEffect, useState } from "react";

const MINUTE = 60_000;

/** The time now, read again each minute: what a chat's age and how long it worked count from. */
export const useMinuteClock = () => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE);
    return () => clearInterval(timer);
  }, []);
  return now;
};
