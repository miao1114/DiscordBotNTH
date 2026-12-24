import assert from "node:assert/strict";
import { isCommonPhrase, normalizeTrigger } from "../bot/src/utils/memeText";

assert.equal(normalizeTrigger("  Gà   QUÁ \n"), "gà quá");
assert.equal(normalizeTrigger("gà quá".normalize("NFD")), "gà quá");
assert.notEqual(normalizeTrigger("ga qua"), normalizeTrigger("gà quá"));
assert.ok(isCommonPhrase(normalizeTrigger("  Đúng   RỒI ")));
assert.ok(isCommonPhrase(normalizeTrigger("cảm ơn".normalize("NFD"))));
assert.ok(!isCommonPhrase(normalizeTrigger("gà quá")));
console.log("✅ verify-meme OK");
