import assert from "node:assert/strict";
import { createDefaultBangChienLayout } from "../shared/divisionConfig";
import { sniffImage, winStats } from "../web/src/lib/matchResult";
import { buildUnits, parseMapEvent, pingFromDrag } from "../web/src/lib/tacticalMap";

assert.equal(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0]))?.ext, "jpg");
assert.equal(sniffImage(new TextEncoder().encode("RIFF0000WEBP"))?.ext, "webp");
assert.equal(sniffImage(new TextEncoder().encode("<svg onload=x>")), null);

const stats = winStats([{ matchResult: { result: "WIN" } }, { matchResult: { result: "LOSS" } }, { matchResult: null }, {}]);
assert.deepEqual(stats, { total: 2, wins: 1, losses: 1, rate: 50 });
assert.equal(winStats([]).rate, null);

assert.equal(pingFromDrag(0, -80), "ATTACK");
assert.equal(pingFromDrag(0, 80), "RETREAT");
assert.equal(pingFromDrag(-80, 10), "DEFEND");
assert.equal(pingFromDrag(80, -10), "MOVE");
assert.equal(pingFromDrag(5, 5), null);

assert.ok(parseMapEvent({ type: "ping", ping: "ATTACK", x: 0.5, y: 0.5 }));
assert.equal(parseMapEvent({ type: "ping", ping: "toString", x: 0.5, y: 0.5 }), null);
assert.equal(parseMapEvent({ type: "token_move", id: "T1", x: 2, y: 0 }), null);
assert.equal(parseMapEvent({ type: "tokens", viewMode: "X", tokens: [] }), null);
assert.equal(parseMapEvent(null), null);

const units = buildUnits(createDefaultBangChienLayout(), [{ team_index: 1, ingame_name: "A", is_team_lead: true }]);
assert.equal(units.DIVISION.length, 5);
assert.equal(units.TEAM.length, 10);
assert.deepEqual(units.TEAM[0].members, [{ name: "A", lead: true }]);
console.log("✅ verify-v11 OK");
