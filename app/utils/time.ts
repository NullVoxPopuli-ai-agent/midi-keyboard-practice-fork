/** 75 becomes "1:15" */
export function formatTime(seconds: number) {
  const whole = Math.floor(seconds);

  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** In the time zone of the user: "2027-01-31" */
export const dateOf = (time: Date) => time.toLocaleDateString("en-CA");

/** "2027-01-31" becomes "Jan 31" */
export const shortDate = (date: string) =>
  // without a time, the date is in UTC, and that can be another day
  new Date(`${date}T00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
