import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { absoluteLink, digestEmail, immediateEmail, isDigestDue, localClock, parseEnv, signUserToken } from "../notifier/lib.mjs";

test("env files are read without values leaking between keys", () => {
  assert.deepEqual(parseEnv("# c\nA=1\n B = 'two words' \nC=\"x=y\"\nbad\n\n"), { A: "1", B: "two words", C: "x=y" });
});

test("user tokens are HS256 with the person's id and a short life", () => {
  const token = signUserToken("u1", "secret", 1000, 300);
  const [h, p, sig] = token.split(".");
  const payload = JSON.parse(Buffer.from(p, "base64url").toString());
  assert.deepEqual(payload, { sub: "u1", role: "authenticated", aud: "authenticated", iat: 1000, exp: 1300 });
  assert.equal(sig, createHmac("sha256", "secret").update(`${h}.${p}`).digest("base64url"));
});

test("the morning summary is due on working days from the set hour, Bangkok time", () => {
  // 2026-12-14 is a Monday. 23:30 UTC on Sunday 13th is 06:30 Monday in Bangkok.
  assert.deepEqual(localClock(new Date("2026-12-13T23:30:00Z")), { date: "2026-12-14", hour: 6, weekday: "Mon" });
  assert.equal(isDigestDue(localClock(new Date("2026-12-13T23:30:00Z")), 7), false);
  assert.equal(isDigestDue(localClock(new Date("2026-12-14T00:10:00Z")), 7), true);
  assert.equal(isDigestDue(localClock(new Date("2026-12-12T03:00:00Z")), 7), false); // Saturday
});

test("emails carry full links and put overdue items first", () => {
  assert.equal(absoluteLink("https://avicore.pro/sms/", "/moc?open=1"), "https://avicore.pro/sms/moc?open=1");
  const now = immediateEmail({ subject: "Task on change MOC-0001 assigned to you", body: "You have a task.", link: "/moc?open=1" }, "https://avicore.pro/sms");
  assert.equal(now.subject, "[AviCore SMS] Task on change MOC-0001 assigned to you");
  assert.match(now.text, /Open it: https:\/\/avicore\.pro\/sms\/moc\?open=1/);
  const d = digestEmail({ full_name: "Pilot A" }, [
    { module: "moc", action: "Complete task", title: "MOC-0001", link: "/moc", due: "2026-12-20", overdue: false },
    { module: "quality", action: "Submit corrective action plan", title: "F-0002", link: "/quality", due: "2026-12-01", overdue: true }
  ], "https://avicore.pro/sms", "2026-12-14");
  assert.equal(d.subject, "[AviCore SMS] 2 items waiting for you, 1 overdue");
  assert.ok(d.text.indexOf("F-0002") < d.text.indexOf("MOC-0001"));
  assert.match(d.text, /OVERDUE/);
  assert.match(d.text, /Good morning Pilot A/);
});
