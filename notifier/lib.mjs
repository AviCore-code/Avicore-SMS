// Pure helpers for the AviCore SMS email notifier (no network, no files), so they
// can be tested on their own.
import { createHmac } from "node:crypto";
import { MODULE_LABELS } from "../src/domain/myWork.js";

/** Reads KEY=value lines (ignores blanks and # comments, strips matching quotes). */
export function parseEnv(text) {
  const out = {};
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    out[line.slice(0, eq).trim()] = value;
  }
  return out;
}

const b64url = (input) => Buffer.from(input).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

/**
 * A short-lived token that lets the notifier read the database as one person, so
 * their summary contains only what that person is allowed to see.
 */
export function signUserToken(userId, secret, now = Math.floor(Date.now() / 1000), ttlSeconds = 300) {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(JSON.stringify({ sub: userId, role: "authenticated", aud: "authenticated", iat: now, exp: now + ttlSeconds }));
  const signature = createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  return `${header}.${payload}.${signature}`;
}

/** Date, hour and weekday in the operator's time zone. */
export function localClock(date = new Date(), timeZone = "Asia/Bangkok") {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short"
  }).formatToParts(date).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), weekday: parts.weekday };
}

/** The morning summary goes out once on each working day, from the set hour. */
export function isDigestDue(clock, digestHour = 7) {
  return !["Sat", "Sun"].includes(clock.weekday) && clock.hour >= digestHour;
}

export function absoluteLink(appUrl, link) {
  const base = String(appUrl || "").replace(/\/+$/, "");
  if (!link) return base;
  return `${base}${link.startsWith("/") ? "" : "/"}${link}`;
}

const FOOTER = "\n\n--\nAviCore SMS. You get this email because of work assigned to you.\nChange your email settings on the My work page.";

export function immediateEmail(row, appUrl) {
  return {
    subject: `[AviCore SMS] ${row.subject}`,
    text: `${row.body}\n\nOpen it: ${absoluteLink(appUrl, row.link)}${FOOTER}`
  };
}

/** The weekday summary of one person's My work list; overdue items first. */
export function digestEmail(person, items, appUrl, date) {
  const sorted = [...items].sort((a, b) => Number(b.overdue) - Number(a.overdue) || String(a.due || "9999").localeCompare(String(b.due || "9999")));
  const overdue = sorted.filter((i) => i.overdue).length;
  const lines = sorted.map((i) => {
    const due = i.due ? ` (due ${String(i.due).slice(0, 10)}${i.overdue ? ", OVERDUE" : ""})` : (i.overdue ? " (OVERDUE)" : "");
    return `- ${MODULE_LABELS[i.module] || i.module}: ${i.action}: ${i.title}${due}\n  ${absoluteLink(appUrl, i.link)}`;
  });
  const name = String(person.full_name || "").trim();
  return {
    subject: `[AviCore SMS] ${items.length} item${items.length === 1 ? "" : "s"} waiting for you${overdue ? `, ${overdue} overdue` : ""}`,
    text: `${name ? `Good morning ${name},` : "Good morning,"}\n\nThese items are waiting for you in AviCore SMS on ${date}:\n\n${lines.join("\n")}\n\nSee them all: ${absoluteLink(appUrl, "/notifications")}${FOOTER}`
  };
}
