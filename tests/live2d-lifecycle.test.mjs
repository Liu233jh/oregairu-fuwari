import test from "node:test";
import assert from "node:assert/strict";
import { LatestIntent } from "../src/scripts/live2d-lifecycle.ts";

test("rapid role or outfit changes retain only the latest pending intent", () => {
 const q = new LatestIntent();
 const first = q.request({ key: "yukino", outfit: "seihuku" });
 assert.deepEqual(q.take(), { id:first, value:{key:"yukino",outfit:"seihuku"} });
 q.request({ key: "yui", outfit: "seihuku" });
 const last = q.request({ key: "iroha", outfit: "shihuku" });
 assert.equal(q.isCurrent(first), false);
 assert.deepEqual(q.take(), { id:last, value:{key:"iroha",outfit:"shihuku"} });
 assert.equal(q.isCurrent(last), true);
 assert.equal(q.take(),null);
 assert.equal(q.hasPending,false);
});

test("navigation or context loss invalidates inflight and pending work", () => {
 const q = new LatestIntent();
 const first = q.request("yukino");
 q.take();
 const pending = q.request("yui");
 q.invalidate();
 assert.equal(q.isCurrent(first),false);
 assert.equal(q.isCurrent(pending),false);
 assert.equal(q.take(),null);
 const retry = q.request("iroha");
 assert.ok(q.isCurrent(retry));
 assert.deepEqual(q.take(),{id:retry,value:"iroha"});
});

test("duplicate UI schedules do not revive a retired sequence", async () => {
 const q = new LatestIntent();
 const old = q.request("yukino");
 q.take();
 q.invalidate();
 const current = q.request("iroha");
 const result = await Promise.resolve("late yukino");
 assert.equal(result,"late yukino");
 assert.equal(q.isCurrent(old), false);
 assert.equal(q.isCurrent(current),true);
});
