const NICKNAME_RE = /^[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ]([0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ -]{0,10}[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ])?$/;
const ROOM_NAME_RE = /^[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ]([0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ -]{0,28}[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ])?$/;
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

export function todayKST(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

export function isRealDate(value) {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function addDays(value, days) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function diffDays(start, end) {
  const [sy, sm, sd] = start.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  const from = Date.UTC(sy, sm - 1, sd);
  const to = Date.UTC(ey, em - 1, ed);
  return Math.round((to - from) / 86400000);
}

export function eachDate(start, end) {
  const dates = [];
  if (!isRealDate(start) || !isRealDate(end) || start > end) return dates;
  let cursor = start;
  while (cursor <= end && dates.length < 360) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return dates;
}

export function isNickname(value) {
  return typeof value === "string" && NICKNAME_RE.test(value);
}

export function isRoomName(value) {
  return typeof value === "string" && ROOM_NAME_RE.test(value);
}

export function validateRange(start, end, { today = todayKST(), allowPastStart = false } = {}) {
  if (!isRealDate(start) || !isRealDate(end)) return "날짜 형식이 올바르지 않습니다.";
  if (start > end) return "종료일은 시작일보다 빠를 수 없습니다.";
  const span = diffDays(start, end) + 1;
  if (span < 1 || span > 360) return "조율 기간은 1일에서 360일까지입니다.";
  if (!allowPastStart && start < today) return "시작일은 오늘 이후만 선택할 수 있습니다.";
  if (end < today) return "종료일은 오늘 이후여야 합니다.";
  return "";
}

export function cleanDates(dates, start, end, today) {
  return [...new Set(dates)]
    .filter((date) => isRealDate(date) && date >= start && date <= end && date >= today)
    .sort();
}

export function monthMatrix(year, month) {
  const leading = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells = Array(leading).fill(null);
  for (let day = 1; day <= count; day += 1) {
    cells.push(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function formatKoreanDate(value) {
  const [year, month, day] = value.split("-").map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${year}년 ${month}월 ${day}일 (${weekday})`;
}

export function formatMonth(year, month) {
  return `${year}년 ${month}월`;
}

export function summarizeDate(date, members, startDate, endDate) {
  const available = [];
  const unavailable = [];
  const pending = [];
  members.forEach((member) => {
    if (!member.submittedAt) {
      pending.push(member);
      return;
    }
    const picked = (member.availableDates || []).filter(
      (item) => isRealDate(item) && item >= startDate && item <= endDate,
    );
    if (picked.includes(date)) available.push(member);
    else unavailable.push(member);
  });
  return { date, available, unavailable, pending, count: available.length, total: members.length };
}

export function rankDates(members, startDate, endDate, today) {
  const from = startDate > today ? startDate : today;
  if (!isRealDate(from) || !isRealDate(endDate) || from > endDate) return [];
  return eachDate(from, endDate)
    .map((date) => summarizeDate(date, members, startDate, endDate))
    .filter((row) => row.count >= 1)
    .sort((a, b) => b.count - a.count || a.date.localeCompare(b.date))
    .slice(0, 3);
}

export function recommendationMessage(members, ranked) {
  if (ranked.length > 0) return "";
  if (members.length === 0 || members.every((member) => !member.submittedAt)) {
    return "아직 일정을 제출한 사람이 없습니다.";
  }
  return "겹치는 날짜가 없습니다.";
}

export function canConfirmDate(count, total) {
  if (!total || count <= 0) return false;
  return count === total || count * 2 > total;
}

export function heatLevel({ count, total, confirmed }) {
  if (confirmed) return "confirmed";
  if (!total || count <= 0) return "none";
  if (count === total) return "all";
  if (count / total >= 0.5) return "most";
  return "some";
}

export function parseRoomId(input) {
  if (typeof input !== "string") return "";
  const match = input.trim().match(UUID_RE);
  return match ? match[0].toLowerCase() : "";
}

export function roomUrl(roomId) {
  const url = new URL("./room.html", window.location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set("id", roomId);
  return url.toString();
}

export async function copyText(text) {
  try {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function errorMessage(error) {
  const code = error?.code || "";
  if (code === "permission-denied" || code === "firestore/permission-denied") {
    return "모임을 열 수 없습니다. 링크가 잘못되었거나 참여가 제한되어 있습니다.";
  }
  if (code === "unavailable" || code === "deadline-exceeded" || code === "auth/network-request-failed") {
    return "네트워크 연결을 확인해 주세요.";
  }
  if (code === "auth/unauthorized-domain" || code === "auth/operation-not-allowed" || code === "auth/admin-restricted-operation") {
    return "익명 로그인이 꺼져 있습니다. Firebase Authentication의 익명 제공업체에서 사용 설정을 켜고 저장해 주세요.";
  }
  if (typeof error?.message === "string" && /[ㄱ-ㅎ가-힣]/.test(error.message)) return error.message;
  return "요청을 처리하지 못했습니다.";
}

export function timeValue(value) {
  if (!value) return 0;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value === "number") return value;
  if (typeof value.seconds === "number") return value.seconds * 1000;
  return 0;
}

export function datesKey(dates) {
  return [...dates].sort().join("|");
}
