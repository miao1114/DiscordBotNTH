import assert from "node:assert/strict";
import { SectCode } from "../shared/constants";
import {
  createLayoutByTowerCount,
  getDivisionMode,
  rebalanceRemainingDivisions,
} from "../shared/divisionConfig";
import { computeScrimShortage } from "../shared/scrimRecruitment";
import { SolverRosterPlayer, solveFormation } from "../shared/teamSolver";
import { validateFormation } from "../shared/validation";

function buildRoster(dist: Partial<Record<SectCode, number>>): SolverRosterPlayer[] {
  const list: SolverRosterPlayer[] = [];
  let idx = 1;
  for (const [sect, count] of Object.entries(dist) as Array<[SectCode, number]>) {
    for (let i = 0; i < count; i += 1) {
      list.push({
        discordId: `u-${sect}-${i + 1}`,
        ingameName: `${sect}_${idx}`,
        sectCode: sect,
        isGuest: false,
        hasMic: idx % 3 === 0,
        preferredToVanSkill:
          sect === "TO_VAN" ? (i % 2 === 0 ? "LUU_PHONG" : "TRUONG_CA_DIEP_VU") : null,
      });
      idx += 1;
    }
  }
  return list;
}

// ============================================================================
// TEST 1: Bộ demo 60 người cho 2, 3, và 4 team Trụ
// ============================================================================
const demo60 = buildRoster({
  TO_VAN: 20,
  THIET_Y: 4,
  HUYET_HA: 8,
  CUU_LINH: 7,
  THAN_TUONG: 8,
  HUYEN_CO: 5,
  TOAI_MONG: 4,
  LONG_NGAM: 4,
});
assert.equal(demo60.length, 60, "Demo roster must be 60 players");

for (const towerCount of [2, 3, 4] as const) {
  const layout = createLayoutByTowerCount(towerCount, 10);
  const res = solveFormation({ layout, roster: demo60 });

  assert.equal(res.slots.length, 60, `Tower ${towerCount}: must place all 60/60 players`);
  assert.ok(
    res.diagnostics.elapsedMs < 300,
    `Tower ${towerCount}: solver took ${res.diagnostics.elapsedMs}ms (>= 300ms)`
  );

  const issues = validateFormation(layout, res.slots);
  const errors = issues.filter((i) => i.level === "error");
  const activeDivisionsCount = layout.filter((d) => d.teams.length > 0).length;
  const expectedMinTyShortage = Math.max(0, activeDivisionsCount - 4);
  const nonTyErrors = errors.filter((e) => e.code !== "DIVISION_MIN_THIET_Y");
  const tyErrors = errors.filter((e) => e.code === "DIVISION_MIN_THIET_Y");

  assert.equal(
    nonTyErrors.length,
    0,
    `Tower ${towerCount}: expected 0 non-TY errors, got: ${JSON.stringify(nonTyErrors)}`
  );
  assert.equal(
    tyErrors.length,
    expectedMinTyShortage,
    `Tower ${towerCount}: expected ${expectedMinTyShortage} TY shortage errors, got ${tyErrors.length}`
  );

  if (towerCount === 2) {
    const towerDivs = new Set(
      layout.filter((d) => getDivisionMode(d) === "TOWER").map((d) => d.divisionIndex)
    );
    const towerSlots = res.slots.filter((s) => towerDivs.has(s.divisionIndex));
    const towerHc = towerSlots.filter((s) => s.sectCode === "HUYEN_CO").length;
    const towerLn = towerSlots.filter((s) => s.sectCode === "LONG_NGAM").length;
    assert.equal(towerHc, 5, "2 Trụ phải nhận đủ 5/5 Huyền Cơ");
    assert.equal(towerLn, 2, "2 Trụ phải nhận đủ 2 Long Ngâm");

    const combatDivs = layout.filter(
      (d) => getDivisionMode(d) === "COMBAT" && d.teams.length > 0
    );
    assert.equal(combatDivs.length, 4, "2 Trụ phải có 4 đoàn COMBAT");
    for (const div of combatDivs) {
      const divSlots = res.slots.filter((s) => s.divisionIndex === div.divisionIndex);
      const clCount = divSlots.filter((s) => s.sectCode === "CUU_LINH").length;
      const tmCount = divSlots.filter((s) => s.sectCode === "TOAI_MONG").length;
      assert.ok(clCount >= 1 && clCount <= 2, `${div.name}: expected 1-2 CL, got ${clCount}`);
      assert.ok(tmCount >= 1, `${div.name}: expected >= 1 TM, got ${tmCount}`);

      for (const tm of div.teams) {
        const teamDps = divSlots.filter(
          (s) => s.teamIndex === tm.teamIndex && s.sectCode !== "TO_VAN" && s.sectCode !== "THIET_Y"
        );
        const uniqueDps = new Set(teamDps.map((s) => s.sectCode));
        assert.equal(
          uniqueDps.size,
          teamDps.length,
          `${tm.name}: phải có 0 trùng DPS ở COMBAT`
        );
      }
    }
  }

  if (towerCount === 4) {
    const flexDiv = layout.find((d) => d.divisionKey === "FLEX");
    assert.equal(flexDiv?.teams.length, 0, "4 Trụ: Flex phải có 0 team");
  }

  console.log(
    `[PASS] Test 1 (${towerCount} Trụ): 60/60 xếp hợp lệ trong ${res.diagnostics.elapsedMs}ms`
  );
}

// ============================================================================
// TEST 2: Scrim thiếu người 52/60 & 58/60 lệch phái
// ============================================================================
const scrim52 = buildRoster({
  TO_VAN: 18,
  THIET_Y: 3,
  HUYEN_CO: 3,
  LONG_NGAM: 2,
  TOAI_MONG: 3,
  CUU_LINH: 6,
  THAN_TUONG: 7,
  HUYET_HA: 10,
});
assert.equal(scrim52.length, 52);

const layout2Tower = createLayoutByTowerCount(2, 10);
const res52 = solveFormation({ layout: layout2Tower, roster: scrim52 });
assert.equal(res52.slots.length, 52, "Scrim 52/60 phải xếp đủ 52 người");
assert.equal(res52.diagnostics.emptySlotCount, 8, "Phải còn 8 ô trống trong khung 10 team");

for (let t = 1; t <= 10; t += 1) {
  const tvInTeam = res52.slots.filter((s) => s.teamIndex === t && s.sectCode === "TO_VAN").length;
  assert.ok(tvInTeam >= 1, `Team ${t} không được có 0 Tố Vấn khi tổng TV = 18`);
}

const shortage52 = computeScrimShortage(layout2Tower, scrim52);
assert.equal(shortage52.totalMissing, 8);
assert.equal(shortage52.missingBySect.TO_VAN, 2);
assert.equal(shortage52.missingBySect.THIET_Y, 2);
assert.equal(shortage52.missingBySect.HUYEN_CO, 1);
assert.equal(shortage52.missingBySect.TOAI_MONG, 1);
assert.equal(shortage52.missingBySect.CUU_LINH, 2);
console.log("[PASS] Test 2a (Scrim 52/60): giữ 10 khung team, thiếu 2 TV · 2 TY · 1 HC · 1 TM · 2 CL");

const scrim58 = buildRoster({
  TO_VAN: 16,
  THIET_Y: 3,
  HUYET_HA: 10,
  CUU_LINH: 8,
  THAN_TUONG: 10,
  HUYEN_CO: 5,
  TOAI_MONG: 4,
  LONG_NGAM: 2,
});
assert.equal(scrim58.length, 58);
const shortage58 = computeScrimShortage(layout2Tower, scrim58);
assert.equal(shortage58.totalMissing, 2);
assert.equal(shortage58.missingBySect.TO_VAN, 2);
assert.ok(
  shortage58.coreExcessWarnings.some((w) => w.includes("2 TV") && w.includes("2 TY") && w.includes("4 DPS")),
  `Expected coreExcessWarnings to report 2 TV & 2 TY & 4 DPS, got: ${JSON.stringify(shortage58.coreExcessWarnings)}`
);
console.log("[PASS] Test 2b (Scrim 58/60 lệch phái):", shortage58.coreExcessWarnings[0]);

// ============================================================================
// TEST 3: STATIC_GROUP chứa 2 Toái Mộng + rebalanceRemainingDivisions
// ============================================================================
const resStatic = solveFormation({
  layout: layout2Tower,
  roster: demo60,
  staticGroups: [
    {
      id: "sg-2tm",
      groupName: "Cặp Sát Thủ",
      memberDiscordIds: ["u-TOAI_MONG-1", "u-TOAI_MONG-2"],
    },
  ],
});
assert.equal(resStatic.diagnostics.splitStaticNotices.length, 1, "Phải tách cứng cặp 2 TM");
const tm1Slot = resStatic.slots.find((s) => s.discordId === "u-TOAI_MONG-1");
const tm2Slot = resStatic.slots.find((s) => s.discordId === "u-TOAI_MONG-2");
assert.ok(tm1Slot && tm2Slot && tm1Slot.teamIndex !== tm2Slot.teamIndex, "2 TM phải ở 2 team khác nhau");
console.log("[PASS] Test 3a (Static Group 2 TM): tách cứng thành công");

const customLayout = createLayoutByTowerCount(2, 10).map((d) =>
  d.divisionKey === "DEF_TOP" ? { ...d, name: "Đoàn Ép Cổng Riêng" } : d
);
const reb3 = rebalanceRemainingDivisions(customLayout, 3, 10);
const reb4 = rebalanceRemainingDivisions(reb3, 4, 10);
const reb2 = rebalanceRemainingDivisions(reb4, 2, 10);
for (const [label, lay] of [
  ["3 Trụ", reb3],
  ["4 Trụ", reb4],
  ["2 Trụ", reb2],
] as const) {
  const total = lay.reduce((s, d) => s + d.teams.length, 0);
  assert.equal(total, 10, `${label}: tổng team phải là 10`);
  assert.equal(lay[0].name, "Đoàn Ép Cổng Riêng", `${label}: phải giữ tên đoàn tùy chỉnh`);
}
console.log("[PASS] Test 3b (rebalanceRemainingDivisions 2 -> 3 -> 4 -> 2): tổng luôn 10 team & giữ tên tùy chỉnh");
