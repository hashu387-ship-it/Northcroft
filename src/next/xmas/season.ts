// Christmas shows from 23 to 26 December, Riyadh time, and goes by itself. It comes back each year.
export const isChristmas = (today: string) => today.slice(5) >= "12-23" && today.slice(5) <= "12-26";
const KEY = "nx-xmas-closed";
/** Closed on this device for this year. */
export const closedHere = (today: string) => {
  try {
    return localStorage.getItem(KEY) === today.slice(0, 4);
  } catch {
    return false;
  }
};
export const closeHere = (today: string) => {
  try {
    localStorage.setItem(KEY, today.slice(0, 4));
  } catch {
    /* private mode: it shows again next time */
  }
};
