import test from "node:test";
import assert from "node:assert/strict";
import { orderPhotos } from "../src/diary-order.ts";

test("family photos lead the carousel even when the original scan was uploaded first", () => {
  const scan = { id: "scan", is_scan: true, created_at: "2026-01-01" };
  const newer = { id: "newer", is_scan: false, created_at: "2026-03-01" };
  const older = { id: "older", is_scan: false, created_at: "2026-02-01" };
  assert.deepEqual(
    orderPhotos([scan, newer, older]).map((p) => p.id),
    ["older", "newer", "scan"],
  );
  assert.deepEqual(orderPhotos([scan]), [scan]);
  assert.deepEqual(orderPhotos([]), []);
});
