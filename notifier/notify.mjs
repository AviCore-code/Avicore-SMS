// AviCore SMS email notifier. Runs on the server every few minutes (cron):
//  1. sends queued immediate emails (assignments) from notification_outbox
//  2. on working days from DIGEST_HOUR (Bangkok time), sends each person their
//     My work summary once a day, read with that person's own access rights.
// While MAIL_ENABLED is not "true", nothing is sent: emails are written to the log
// file and marked LOGGED, so the whole flow can be checked before mail is set up.
//
// Settings: NOTIFIER_ENV (default notifier.env next to this file) and the auth
// stack's .env (AUTH_ENV) for JWT_SECRET and SERVICE_ROLE_KEY.
import { appendFileSync, existsSync, readFileSync, renameSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PostgrestClient } from "@supabase/postgrest-js";
import nodemailer from "nodemailer";
import { collectMyWork } from "../src/domain/myWork.js";
import { loadMyWorkWith } from "../src/services/myWorkQueries.js";
import { digestEmail, immediateEmail, isDigestDue, localClock, parseEnv, signUserToken } from "./lib.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const readEnv = (path) => (existsSync(path) ? parseEnv(readFileSync(path, "utf8")) : {});
const settings = readEnv(process.env.NOTIFIER_ENV || join(here, "notifier.env"));
const auth = readEnv(settings.AUTH_ENV || "/docker/avicore-sms-auth/.env");

const REST_URL = settings.REST_URL || "http://127.0.0.1:3050";
const APP_URL = settings.APP_URL || "https://avicore.pro/sms";
const ENABLED = String(settings.MAIL_ENABLED || "").toLowerCase() === "true";
const DIGEST_HOUR = Number(settings.DIGEST_HOUR || 7);
const TIME_ZONE = settings.TIME_ZONE || "Asia/Bangkok";
const MAIL_LOG = settings.MAIL_LOG || join(here, "mail.log");
const MAX_ATTEMPTS = 5;

function log(message) {
  console.log(`${new Date().toISOString()} ${message}`);
}

function writeMailLog(to, mail) {
  try { if (existsSync(MAIL_LOG) && statSync(MAIL_LOG).size > 5 * 1024 * 1024) renameSync(MAIL_LOG, `${MAIL_LOG}.1`); } catch { /* keep going */ }
  appendFileSync(MAIL_LOG, `==== ${new Date().toISOString()} to ${to}\nSubject: ${mail.subject}\n\n${mail.text}\n\n`);
}

const service = (key) => new PostgrestClient(REST_URL, { headers: { apikey: key, Authorization: `Bearer ${key}` } });

function transport() {
  if (!ENABLED) return null;
  for (const k of ["SMTP_HOST", "MAIL_FROM"]) if (!settings[k]) throw new Error(`${k} is not set in notifier.env`);
  return nodemailer.createTransport({
    host: settings.SMTP_HOST,
    port: Number(settings.SMTP_PORT || 587),
    secure: Number(settings.SMTP_PORT || 587) === 465,
    requireTLS: Number(settings.SMTP_PORT || 587) !== 465,
    auth: settings.SMTP_USER ? { user: settings.SMTP_USER, pass: settings.SMTP_PASS || "" } : undefined
  });
}

async function deliver(mailer, to, mail) {
  if (!mailer) { writeMailLog(to, mail); return "LOGGED"; }
  await mailer.sendMail({ from: settings.MAIL_FROM, to, subject: mail.subject, text: mail.text });
  return "SENT";
}

async function markResult(db, row, outcome) {
  const patch = outcome.error
    ? { attempts: row.attempts + 1, error: String(outcome.error).slice(0, 500), status: row.attempts + 1 >= MAX_ATTEMPTS ? "FAILED" : "PENDING" }
    : { status: outcome.status, sent_at: new Date().toISOString(), attempts: row.attempts + 1, error: null };
  const { error } = await db.from("notification_outbox").update(patch).eq("id", row.id);
  if (error) log(`could not update outbox ${row.id}: ${error.message}`);
}

async function sendQueued(db, mailer, people) {
  const { data, error } = await db.from("notification_outbox").select("id,user_id,kind,subject,body,link,attempts").eq("status", "PENDING").eq("kind", "IMMEDIATE").order("created_at").limit(200);
  if (error) throw new Error(`outbox: ${error.message}`);
  for (const row of data || []) {
    const person = people.get(row.user_id);
    if (!person?.email) { await markResult(db, row, { status: "SKIPPED" }); continue; }
    try { await markResult(db, row, { status: await deliver(mailer, person.email, immediateEmail(row, APP_URL)) }); }
    catch (e) { log(`immediate ${row.id} failed: ${e.message}`); await markResult(db, row, { error: e.message }); }
  }
  return (data || []).length;
}

async function sendDigests(db, mailer, people, prefs) {
  const clock = localClock(new Date(), TIME_ZONE);
  if (!isDigestDue(clock, DIGEST_HOUR)) return null;
  // Claim today's run first; a second run the same day finds the row and stops.
  const claim = await db.from("notification_digest_runs").insert({ run_date: clock.date }).select("run_date");
  if (claim.error) return claim.error.code === "23505" ? null : Promise.reject(new Error(`digest run: ${claim.error.message}`));

  let emails = 0;
  let checked = 0;
  for (const person of people.values()) {
    if (!person.email || prefs.get(person.id)?.daily_digest === false) continue;
    checked += 1;
    const token = signUserToken(person.id, auth.JWT_SECRET);
    const asPerson = new PostgrestClient(REST_URL, { headers: { apikey: auth.ANON_KEY || auth.SERVICE_ROLE_KEY, Authorization: `Bearer ${token}` } });
    const { data } = await loadMyWorkWith(asPerson);
    const items = collectMyWork(data, person, clock.date);
    if (!items.length) continue;
    const mail = digestEmail(person, items, APP_URL, clock.date);
    const queued = await db.from("notification_outbox").insert({ user_id: person.id, kind: "DIGEST", subject: mail.subject, body: mail.text, link: "/notifications", dedupe_key: `digest:${clock.date}:${person.id}` }).select("id,attempts").single();
    if (queued.error) { log(`digest for ${person.id} not queued: ${queued.error.message}`); continue; }
    try { await markResult(db, queued.data, { status: await deliver(mailer, person.email, mail) }); emails += 1; }
    catch (e) { log(`digest ${queued.data.id} failed: ${e.message}`); await markResult(db, queued.data, { error: e.message }); }
  }
  await db.from("notification_digest_runs").update({ people: checked, emails }).eq("run_date", clock.date);
  return { date: clock.date, people: checked, emails };
}

async function main() {
  if (!auth.JWT_SECRET || !auth.SERVICE_ROLE_KEY) throw new Error("JWT_SECRET or SERVICE_ROLE_KEY missing from the auth .env");
  const db = service(auth.SERVICE_ROLE_KEY);
  const mailer = transport();
  const [{ data: profiles, error: pErr }, { data: prefRows }] = await Promise.all([
    db.from("profiles").select("id,full_name,email,role,department,is_active"),
    db.from("notification_preferences").select("user_id,daily_digest,immediate")
  ]);
  if (pErr) throw new Error(`profiles: ${pErr.message}`);
  const people = new Map((profiles || []).filter((p) => p.is_active !== false).map((p) => [p.id, p]));
  const prefs = new Map((prefRows || []).map((p) => [p.user_id, p]));

  const queued = await sendQueued(db, mailer, people);
  const digest = await sendDigests(db, mailer, people, prefs);
  if (queued || digest) log(`${ENABLED ? "sent" : "logged (mail off)"}: ${queued} immediate${digest ? `, digest ${digest.date}: ${digest.emails} emails for ${digest.people} people` : ""}`);
}

main().catch((e) => { log(`notifier error: ${e.message}`); process.exitCode = 1; });
