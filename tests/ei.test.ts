import assert from "node:assert/strict";
import { test } from "node:test";
import { foldersOf, historyOf, newest, sentGroups } from "../src/next/ei.ts";
import type { Activity, Attachment, VoSubmission } from "../src/lib/types.ts";

let n = 0;
const f = (o: Partial<Attachment>): Attachment => ({ id: `f${++n}`, name: `file ${n}.pdf`, variation_id: "v", version: 1, version_of: null, vo_round: null, vo_side: null, ei_folder: "work", uploaded_by: "rimash", created_at: "2026-12-24T08:00:00Z", ...o }) as Attachment;
const a = (o: Partial<Activity>): Activity => ({ id: ++n, entity: "task", entity_id: "t", actor_id: "rimash", action: "progress", details: {}, created_at: "2026-12-24T08:00:00Z", ...o }) as Activity;
const r = (o: Partial<VoSubmission>): VoSubmission => ({ key: "k", rev: null, sent: null, sent_note: null, response: null, response_on: null, ...o }) as VoSubmission;

test("only the newest version of a file shows", () => {
  const one = f({ id: "one" });
  const two = f({ id: "two", version_of: "one", version: 2, created_at: "2026-12-24T09:00:00Z" });
  const other = f({ id: "other", created_at: "2026-12-24T08:30:00Z" });
  assert.deepEqual(newest([one, other, two]).map((x) => x.id), ["two", "other"]);
});

test("each file in its folder, and its task's apart", () => {
  const g = foldersOf("v", [f({ id: "w" }), f({ id: "d", ei_folder: "docs" }), f({ id: "old", ei_folder: null }), f({ id: "s", vo_round: "k", vo_side: "sent", ei_folder: null }), f({ id: "t", variation_id: null, task_id: "x" })]);
  assert.deepEqual([g.docs.map((x) => x.id), g.work.map((x) => x.id), g.sent.map((x) => x.id), g.other.map((x) => x.id)], [["d", "old"], ["w"], ["s"], ["t"]]);
});

test("submissions: latest first, shown even without files; earlier ones only with files", () => {
  const rounds = [r({ key: "a", sent: "2026-11-01" }), r({ key: "b", sent: "2026-12-01" }), r({ key: "c", sent: "2026-12-24" })];
  assert.deepEqual(sentGroups(rounds, []).map((g) => g.key), ["c"]);
  const g = sentGroups(rounds, [f({ vo_round: "a", vo_side: "sent" }), f({ vo_round: "a", vo_side: "assessment" }), f({ vo_round: "gone", vo_side: "sent" })]);
  assert.deepEqual(g.map((x) => [x.key, x.files.length, x.replies.length]), [["c", 0, 0], ["a", 1, 1], ["lost", 1, 0]]);
  assert.deepEqual(sentGroups([], []), []);
  assert.deepEqual(sentGroups([r({ key: "x", sent: null, sent_note: "Submitted under EI-210" })], []), []);
});

test("history: one line for a day's moving, one for a day's files, newest first", () => {
  const h = historyOf({
    variation: "v",
    rounds: [r({ key: "k", sent: "2026-12-20", rev: "Rev 0" })],
    files: [f({ created_at: "2026-12-24T07:00:00Z" }), f({ created_at: "2026-12-24T07:05:00Z" }), f({ ei_folder: "docs", name: "EI.pdf", uploaded_by: "imthath", created_at: "2026-12-22T07:00:00Z" }), f({ variation_id: null })],
    activity: [a({ details: { to: 20 }, created_at: "2026-12-24T10:00:00Z" }), a({ action: "status", details: { from: "todo", to: "in_progress" }, created_at: "2026-12-24T10:00:01Z" }), a({ details: { to: 40 }, created_at: "2026-12-24T11:00:00Z" }), a({ details: { to: 10 }, created_at: "2026-12-23T11:00:00Z" })],
    words: (x) => `moved it to ${x.details.to}%`,
  });
  assert.deepEqual(h.map((x) => [x.who, x.text]), [
    ["rimash", "moved it to 40%"],
    ["rimash", "added 2 files to Working"],
    ["rimash", "moved it to 10%"],
    ["imthath", "added EI.pdf to EI documents"],
    [null, "Submitted, Rev 0"],
  ]);
});

test("history: a submission marked in the app isn't told twice", () => {
  const h = historyOf({ variation: "v", files: [], rounds: [r({ sent: "2026-12-24" })], activity: [a({ entity: "variation", action: "status", details: { from: "recommended", to: "evaluation" } })], words: () => "?" });
  assert.deepEqual(h.map((x) => x.text), ["marked it as submitted"]);
});
