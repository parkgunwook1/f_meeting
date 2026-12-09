import test from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  diffDays,
  eachDate,
  canConfirmDate,
  heatLevel,
  isNickname,
  isRealDate,
  isRoomName,
  monthMatrix,
  parseRoomId,
  rankDates,
  recommendationMessage,
  todayKST,
  validateRange,
} from "../js/utils.js";

test("한국 시간 자정을 넘기면 날짜가 하루 이동한다", () => {
  assert.equal(todayKST(new Date("2026-12-08T14:30:00Z")), "2026-12-08");
  assert.equal(todayKST(new Date("2026-12-08T15:30:00Z")), "2026-12-09");
});

test("윤년과 없는 날짜를 구분한다", () => {
  assert.equal(isRealDate("2028-02-29"), true);
  assert.equal(isRealDate("2026-02-29"), false);
  assert.equal(isRealDate("2026-04-31"), false);
  assert.equal(monthMatrix(2026, 2).filter(Boolean).length, 28);
  assert.equal(monthMatrix(2028, 2).filter(Boolean).length, 29);
  assert.equal(monthMatrix(2026, 4).filter(Boolean).length, 30);
});

test("2026년 12월 1일은 화요일이라 앞에 빈칸이 둘이다", () => {
  const cells = monthMatrix(2026, 12);
  assert.equal(cells[0], null);
  assert.equal(cells[1], null);
  assert.equal(cells[2], "2026-12-01");
});

test("조율 기간은 1일에서 360일까지다", () => {
  assert.equal(validateRange("2026-12-09", "2026-12-09", { today: "2026-12-09" }), "");
  const maxEnd = addDays("2026-12-09", 359);
  assert.equal(diffDays("2026-12-09", maxEnd) + 1, 360);
  assert.equal(validateRange("2026-12-09", maxEnd, { today: "2026-12-09" }), "");
  assert.equal(eachDate("2026-12-09", maxEnd).length, 360);
  assert.match(validateRange("2026-12-09", addDays("2026-12-09", 360), { today: "2026-12-09" }), /360일/);
  assert.equal(eachDate("2026-12-01", "2026-12-03").join(","), "2026-12-01,2026-12-02,2026-12-03");
});

test("닉네임과 모임 이름의 문자 규칙을 검사한다", () => {
  assert.equal(isNickname("민수"), true);
  assert.equal(isNickname("a b"), true);
  assert.equal(isNickname(" a"), false);
  assert.equal(isNickname("abcdefghijklm"), false);
  assert.equal(isRoomName("주말 점심"), true);
  assert.equal(isRoomName("이름<script>"), false);
});

test("추천은 가능 인원 내림차순이고 동점이면 더 이른 날짜가 앞선다", () => {
  const members = [
    { nickname: "가", submittedAt: 1, availableDates: ["2026-12-10", "2026-12-12"] },
    { nickname: "나", submittedAt: 1, availableDates: ["2026-12-11", "2026-12-12"] },
    { nickname: "다", submittedAt: null, availableDates: [] },
  ];
  const ranked = rankDates(members, "2026-12-09", "2026-12-20", "2026-12-09");
  assert.deepEqual(ranked.map((row) => row.date), ["2026-12-12", "2026-12-10", "2026-12-11"]);
  assert.equal(ranked[0].count === ranked[0].total, false);
  assert.equal(recommendationMessage([{ submittedAt: null }], []), "아직 일정을 제출한 사람이 없습니다.");
  assert.equal(recommendationMessage(members, []), "겹치는 날짜가 없습니다.");
});

test("확정 후보는 전원이거나 과반보다 많은 날짜만 가능하다", () => {
  assert.equal(canConfirmDate(2, 2), true);
  assert.equal(canConfirmDate(3, 4), true);
  assert.equal(canConfirmDate(2, 4), false);
  assert.equal(canConfirmDate(1, 2), false);
  assert.equal(canConfirmDate(2, 3), true);
  assert.equal(canConfirmDate(0, 3), false);
});

test("미제출자가 없으면 전원 가능을 구분하고 0명은 회색이다", () => {
  assert.equal(heatLevel({ count: 2, total: 2, confirmed: false }), "all");
  assert.equal(heatLevel({ count: 2, total: 3, confirmed: false }), "most");
  assert.equal(heatLevel({ count: 1, total: 3, confirmed: false }), "some");
  assert.equal(heatLevel({ count: 0, total: 3, confirmed: false }), "none");
  assert.equal(heatLevel({ count: 0, total: 3, confirmed: true }), "confirmed");
});

test("초대 링크에서 모임 ID만 꺼낸다", () => {
  const id = "550e8400-e29b-41d4-a716-446655440000";
  assert.equal(parseRoomId(`https://parkgunwook1.github.io/f_meeting/room.html?id=${id}`), id);
  assert.equal(parseRoomId("없는링크"), "");
});
