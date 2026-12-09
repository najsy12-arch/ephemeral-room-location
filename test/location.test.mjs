import test from "node:test";
import assert from "node:assert/strict";
import { createRoomLocationPolicy } from "../index.mjs";

const sample = (sampledAt = 10_001) => ({ lat: 0.123456, lng: 1.654321, sampledAt, extra: "not retained" });
function room() {
  let now = 10_000;
  const policy = createRoomLocationPolicy({ ttlMs: 5_000, clock: () => now });
  return { policy, setTime(value) { now = value; } };
}

test("sharing and viewing require separate explicit opt-ins", () => {
  const { policy, setTime } = room();
  policy.join("member-a");
  policy.join("member-b");
  assert.equal(policy.publish("member-a", sample()), false);
  policy.setConsent("member-a", { share: true });
  setTime(10_001);
  assert.equal(policy.publish("member-a", sample()), true);
  assert.equal(policy.view("member-a"), null);
  assert.equal(policy.view("member-b"), null);
  policy.setConsent("member-b", { view: true });
  assert.deepEqual(policy.view("member-b"), [{ memberId: "member-a", lat: .123, lng: 1.654, expiresAt: 15_001 }]);
});
test("only the authorized room sees its markers even with overlapping IDs", () => {
  const { policy: first, setTime } = room(), { policy: second } = room();
  first.join("member-a");
  first.setConsent("member-a", { share: true });
  setTime(10_001);
  first.publish("member-a", sample());
  second.join("member-a");
  second.setConsent("member-a", { view: true });
  assert.equal(first.view("outsider"), null);
  assert.equal(first.setConsent("outsider", { view: true, share: true }), false);
  assert.equal(first.publish("outsider", sample()), false);
  assert.deepEqual(second.view("member-a"), []);
});
test("one latest marker per sharer, with holdbacks on stale, future or invalid samples", () => {
  const { policy, setTime } = room();
  policy.join("member-a");
  policy.setConsent("member-a", { share: true, view: true });
  assert.equal(policy.publish("member-a", sample(9000)), false);
  assert.equal(policy.publish("member-a", sample(11000)), false);
  assert.equal(policy.publish("member-a", { ...sample(), lat: 91 }), false);
  setTime(10_001);
  assert.equal(policy.publish("member-a", sample()), true);
  setTime(11000);
  assert.equal(policy.publish("member-a", { ...sample(11000), lat: .95 }), true);
  assert.equal(policy.publish("member-a", sample(10500)), false);
  assert.deepEqual(policy.view("member-a"), [{ memberId: "member-a", lat: .95, lng: 1.654, expiresAt: 16000 }]);
});
test("a marker disappears at TTL, cannot be replayed, and stays expired across clock regression", () => {
  const { policy, setTime } = room();
  policy.join("member-a");
  policy.setConsent("member-a", { share: true, view: true });
  setTime(10_001);
  policy.publish("member-a", sample());
  setTime(15000);
  assert.equal(policy.view("member-a").length, 1);
  setTime(15001);
  policy.sweep();
  assert.deepEqual(policy.view("member-a"), []);
  assert.equal(policy.publish("member-a", sample()), false);
  setTime(15000);
  assert.equal(policy.publish("member-a", sample()), false);
});
test("withdrawal takes effect immediately; rejoining or reconsenting cannot restore old markers", () => {
  const { policy, setTime } = room();
  policy.join("member-a");
  policy.join("member-b");
  policy.setConsent("member-a", { share: true });
  policy.setConsent("member-b", { view: true });
  setTime(10_001);
  policy.publish("member-a", sample());
  policy.setConsent("member-b", { view: false });
  assert.equal(policy.view("member-b"), null);
  policy.setConsent("member-b", { view: true });
  policy.setConsent("member-a", { share: false });
  assert.deepEqual(policy.view("member-b"), []);
  setTime(11_000);
  policy.setConsent("member-a", { share: true });
  assert.equal(policy.publish("member-a", sample()), false);
  assert.equal(policy.publish("member-a", sample(11_000)), false);
  setTime(11_001);
  assert.equal(policy.publish("member-a", sample(11_001)), true);
  assert.equal(policy.leave("member-a"), true);
  assert.deepEqual(policy.view("member-b"), []);
  policy.join("member-a");
  assert.equal(policy.publish("member-a", sample(11_000)), false);
  policy.leave("member-b");
  assert.equal(policy.view("member-b"), null);
});
test("closing a room invalidates all access permanently", () => {
  const { policy, setTime } = room();
  policy.join("member-a");
  policy.setConsent("member-a", { share: true, view: true });
  setTime(10_001);
  policy.publish("member-a", sample());
  policy.close();
  assert.equal(policy.join("member-b"), false);
  assert.equal(policy.setConsent("member-a", { view: true }), false);
  assert.equal(policy.publish("member-a", sample()), false);
  assert.equal(policy.view("member-a"), null);
});
