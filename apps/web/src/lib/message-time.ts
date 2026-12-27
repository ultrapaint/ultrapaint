/**
 * When a message was sent or received, as a chat says it (ADR 0019): the hour today, with the day
 * before that; and in full, for its tooltip. Pure, `now` given, so it is tested without a clock.
 */
const hour: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };
const timeFormat = new Intl.DateTimeFormat(undefined, hour);
const dayFormat = new Intl.DateTimeFormat(undefined, {
  ...hour,
  day: "numeric",
  month: "short",
});
const yearFormat = new Intl.DateTimeFormat(undefined, {
  ...hour,
  day: "numeric",
  month: "short",
  year: "numeric",
});
const fullFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "full",
  timeStyle: "short",
});

export const messageTime = (at: number, now = Date.now()): string => {
  const then = new Date(at);
  const today = new Date(now);
  if (then.toDateString() === today.toDateString()) {
    return timeFormat.format(then);
  }
  return (
    then.getFullYear() === today.getFullYear() ? dayFormat : yearFormat
  ).format(then);
};

export const fullMessageTime = (at: number): string => fullFormat.format(at);
