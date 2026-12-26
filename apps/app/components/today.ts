'use client';

import { useEffect, useState } from 'react';
import { today } from '@isostride/core/settings';

/** How often the day is looked at, ms. */
const LOOK_EVERY = 30_000;

/** Today, told again when the day changes while the screen stands open, and when the runner comes back to it. */
export function useToday(): string {
  const [day, setDay] = useState(today);
  useEffect(() => {
    const look = () => setDay(today());
    const timer = setInterval(look, LOOK_EVERY);
    window.addEventListener('focus', look);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(timer); window.removeEventListener('focus', look); document.removeEventListener('visibilitychange', look); };
  }, []);
  return day;
}
