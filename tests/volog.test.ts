import assert from "node:assert/strict";
import { test } from "node:test";
import { bucketOfStatus } from "../src/lib/volog-status.ts";

test("the EI list's words land in the right group", () => {
  assert.equal(bucketOfStatus("Submitted, with ECJV"), "closed");
  assert.equal(bucketOfStatus("Submitted, with T&T"), "closed");
  assert.equal(bucketOfStatus("Sent for cost impact"), "closed");
  assert.equal(bucketOfStatus("Ready for Submission, TIA with Planner"), "completed");
  assert.equal(bucketOfStatus("Completed, waiting for quotation"), "completed");
  assert.equal(bucketOfStatus("Under Preparation with NC Team"), "in_progress");
});

test("the tracker's words still mean what they did", () => {
  assert.equal(bucketOfStatus("Open – Letter to be submitted after discussion"), "open");
  assert.equal(bucketOfStatus("Required to send a letter"), "open");
  assert.equal(bucketOfStatus("Rejected & Closed"), "rejected");
  assert.equal(bucketOfStatus("Superseded by EI-264"), "duplicated");
  assert.equal(bucketOfStatus("Closed"), "closed");
  assert.equal(bucketOfStatus("In Progress"), "in_progress");
  assert.equal(bucketOfStatus("  "), null);
});
