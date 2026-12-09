import { memberColors, renderCalendar } from "./calendar.js?v=fix";
import { ensureUser } from "./auth.js";
import {
  confirmDate,
  fetchMyMembership,
  fetchRoom,
  isDemo,
  joinRoom,
  kickMember,
  removeMyRoom,
  saveAvailability,
  setRoomStatus,
  subscribeMembers,
  subscribeRoom,
  syncIndex,
  updateRoom,
} from "./store.js";
import {
  canConfirmDate,
  cleanDates,
  datesKey,
  eachDate,
  errorMessage,
  formatKoreanDate,
  formatMonth,
  rankDates,
  recommendationMessage,
  parseRoomId,
  summarizeDate,
  todayKST,
} from "./utils.js";

let roomId = parseRoomId(new URLSearchParams(window.location.search).get("id") || "");
if (!roomId) roomId = parseRoomId(sessionStorage.getItem("meetday-open") || "");
if (roomId && !new URLSearchParams(window.location.search).get("id")) {
  const next = new URL(window.location.href);
  next.searchParams.set("id", roomId);
  history.replaceState(null, "", next);
}
const statusNode = document.querySelector("#status");
const gate = document.querySelector("#join-gate");
const roomView = document.querySelector("#room");
const banner = document.querySelector("#mode-banner");

let uid = "";
let room = null;
let members = [];
let selected = new Set();
let savedKey = "";
let selectionReady = false;
let detailDate = "";
let view = null;
let syncedKey = "";
let stopRoom = () => {};
let stopMembers = () => {};

if (isDemo()) {
  banner.hidden = false;
  banner.textContent = "데모 모드입니다. 이 브라우저에만 저장됩니다.";
}

document.querySelector("#join-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const errorNode = document.querySelector("#join-error");
  errorNode.textContent = "";
  const button = event.currentTarget.querySelector("button");
  button.disabled = true;
  try {
    await joinRoom(roomId, document.querySelector("#join-nickname").value);
    await openMemberView();
  } catch (error) {
    errorNode.textContent = errorMessage(error);
    button.disabled = false;
  }
});

document.querySelector("#copy").addEventListener("click", copyInvite);
document.querySelector("#save").addEventListener("click", saveMine);
document.querySelector("#owner-save").addEventListener("click", saveOwnerSettings);
document.querySelector("#confirm-save").addEventListener("click", saveConfirm);
document.querySelector("#close-room").addEventListener("click", () => changeStatus("closed"));
document.querySelector("#open-room").addEventListener("click", () => changeStatus("open"));
window.addEventListener("pagehide", stopAll);

boot();

async function boot() {
  if (!roomId) {
    showStatus("올바른 모임 링크가 아닙니다.");
    return;
  }
  showStatus("모임을 불러오는 중입니다.");
  try {
    uid = (await ensureUser()).uid;
    room = await fetchRoom(roomId);
    const membership = await fetchMyMembership(roomId);
    if (!membership) {
      showGate();
      return;
    }
    await openMemberView();
  } catch (error) {
    if (error?.code === "permission-denied" || error?.code === "firestore/permission-denied") {
      await removeMyRoom(roomId).catch(() => {});
    }
    showStatus(errorMessage(error));
  }
}

async function openMemberView() {
  gate.hidden = true;
  roomView.hidden = false;
  showStatus("");
  const anchor = todayKST();
  const focus = anchor >= room.startDate && anchor <= room.endDate ? anchor : room.startDate;
  view = { year: Number(focus.slice(0, 4)), month: Number(focus.slice(5, 7)) };
  stopAll();
  stopRoom = subscribeRoom(roomId, (next) => {
    room = next;
    const key = `${next.name}|${next.status}|${next.confirmedDate || ""}|${next.startDate}|${next.endDate}`;
    if (key !== syncedKey) {
      syncedKey = key;
      syncIndex(next).catch(() => {});
    }
    render();
  }, (error) => showStatus(errorMessage(error)));
  stopMembers = subscribeMembers(roomId, (list) => {
    members = list;
    const mine = list.find((member) => member.uid === uid);
    if (selectionReady && !mine) {
      stopAll();
      showGate();
      return;
    }
    const cleaned = cleanDates(mine?.availableDates || [], room.startDate, room.endDate, todayKST());
    const remoteKey = datesKey(cleaned);
    if (!selectionReady || datesKey(selected) === savedKey) {
      selected = new Set(cleaned);
      savedKey = remoteKey;
      selectionReady = true;
    }
    render();
  }, (error) => {
    if (error?.code === "permission-denied" || error?.code === "firestore/permission-denied") {
      stopAll();
      showGate();
      return;
    }
    showStatus(errorMessage(error));
  });
}

function showGate() {
  showStatus("");
  gate.hidden = false;
  roomView.hidden = true;
  document.querySelector("#gate-title").textContent = room.name;
  document.querySelector("#gate-meta").textContent = `${room.startDate} ~ ${room.endDate} · ${room.memberCount}/30명`;
}

function render() {
  if (!room) return;
  document.title = `${room.name} · 건욱이의 스케줄 관리표`;
  document.querySelector("#room-name").textContent = room.name;
  const stateLabel = room.status === "closed" ? "종료" : "조율 중";
  document.querySelector("#room-meta").textContent = `${stateLabel} · ${room.startDate} ~ ${room.endDate} · ${room.memberCount}/30명`;
  const confirmed = document.querySelector("#confirmed");
  confirmed.textContent = room.confirmedDate ? `확정 날짜 ${formatKoreanDate(room.confirmedDate)}` : "아직 확정된 날짜가 없습니다.";
  renderPeople();
  renderCalendarView();
  renderRecommendations();
  renderDetail();
  renderOwner();
  const dirty = document.querySelector("#dirty");
  const changed = datesKey(selected) !== savedKey;
  dirty.hidden = !changed;
  const saveButton = document.querySelector("#save");
  saveButton.disabled = room.status !== "open";
  saveButton.textContent = room.status === "open" ? "내 일정 저장" : "종료된 모임은 저장할 수 없습니다";
}

function renderPeople() {
  const list = document.querySelector("#members");
  const colors = memberColors(members);
  list.replaceChildren();
  const sorted = [...members].sort((a, b) => a.nickname.localeCompare(b.nickname, "ko"));
  sorted.forEach((member) => {
    const item = document.createElement("li");
    const name = document.createElement("span");
    name.className = "who";
    const swatch = document.createElement("i");
    swatch.className = "swatch";
    swatch.style.background = colors.get(member.uid);
    const label = document.createElement("span");
    const role = member.uid === room.ownerUid ? "방장" : "참여자";
    const state = member.submittedAt ? "제출" : "미제출";
    label.textContent = `${member.nickname} · ${role} · ${state}`;
    name.append(swatch, label);
    item.append(name);
    if (room.ownerUid === uid && member.uid !== uid) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ghost";
      button.textContent = "내보내기";
      button.addEventListener("click", () => removeMember(member));
      item.append(button);
    }
    list.append(item);
  });
}

function renderCalendarView() {
  const today = todayKST();
  const visible = eachDate(room.startDate, room.endDate);
  const summaries = new Map(visible.map((date) => [date, summarizeDate(date, members, room.startDate, room.endDate)]));
  renderCalendar(document.querySelector("#calendar"), {
    year: view.year,
    month: view.month,
    label: formatMonth(view.year, view.month),
    summaries,
    colors: memberColors(members),
    total: members.length,
    confirmedDate: room.confirmedDate,
    selected,
    detailDate,
    today,
    selectable: (date) => room.status === "open" && date >= room.startDate && date <= room.endDate && date >= today,
    inRange: (date) => date >= room.startDate && date <= room.endDate,
  }, {
    canPrev: monthId(view.year, view.month) > room.startDate.slice(0, 7),
    canNext: monthId(view.year, view.month) < room.endDate.slice(0, 7),
    onPrev: () => shift(-1),
    onNext: () => shift(1),
    onDay: (date, selectable) => {
      if (selectable) {
        if (selected.has(date)) selected.delete(date);
        else selected.add(date);
      }
      if (date >= room.startDate && date <= room.endDate) detailDate = date;
      render();
    },
  });
}

function renderRecommendations() {
  const today = todayKST();
  const ranked = rankDates(members, room.startDate, room.endDate, today);
  const list = document.querySelector("#top");
  const empty = document.querySelector("#top-empty");
  list.replaceChildren();
  const message = recommendationMessage(members, ranked);
  empty.hidden = !message;
  empty.textContent = message;
  ranked.forEach((row) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    const ratio = row.total ? Math.round((row.count / row.total) * 100) : 0;
    const badge = row.count === row.total ? " · 전원 가능" : "";
    button.textContent = `${formatKoreanDate(row.date)} · ${row.count}/${row.total}명 · ${ratio}%${badge}`;
    button.addEventListener("click", () => {
      detailDate = row.date;
      view = { year: Number(row.date.slice(0, 4)), month: Number(row.date.slice(5, 7)) };
      render();
    });
    item.append(button);
    list.append(item);
  });
}

function renderDetail() {
  const empty = document.querySelector("#detail-empty");
  const detail = document.querySelector("#detail");
  if (!detailDate) {
    empty.hidden = false;
    detail.hidden = true;
    return;
  }
  const summary = summarizeDate(detailDate, members, room.startDate, room.endDate);
  empty.hidden = true;
  detail.hidden = false;
  detail.replaceChildren();
  const title = document.createElement("h3");
  title.textContent = formatKoreanDate(detailDate);
  const colors = memberColors(members);
  detail.append(
    title,
    nameBlock("가능", summary.available, colors),
    nameBlock("불가능", summary.unavailable, colors),
    nameBlock("미제출", summary.pending, colors),
  );
}

function renderOwner() {
  const panel = document.querySelector("#owner");
  const mine = room.ownerUid === uid;
  panel.hidden = !mine;
  if (!mine) return;
  setIfIdle(document.querySelector("#owner-name"), room.name);
  setIfIdle(document.querySelector("#owner-start"), room.startDate);
  setIfIdle(document.querySelector("#owner-end"), room.endDate);
  const select = document.querySelector("#confirm-date");
  if (document.activeElement !== select) {
    const today = todayKST();
    const from = room.startDate > today ? room.startDate : today;
    const dates = (from <= room.endDate ? eachDate(from, room.endDate) : []).filter((date) => {
      const summary = summarizeDate(date, members, room.startDate, room.endDate);
      return canConfirmDate(summary.count, summary.total);
    });
    select.replaceChildren();
    const clear = document.createElement("option");
    clear.value = "";
    clear.textContent = dates.length ? "확정 취소" : "아직 과반이 넘는 날짜가 없습니다";
    select.append(clear);
    dates.forEach((date) => {
      const summary = summarizeDate(date, members, room.startDate, room.endDate);
      const option = document.createElement("option");
      option.value = date;
      const ratio = summary.total ? Math.round((summary.count / summary.total) * 100) : 0;
      const mark = summary.count === summary.total ? "전원" : "과반";
      option.textContent = `${formatKoreanDate(date)} · ${summary.count}/${summary.total}명 · ${ratio}% · ${mark}`;
      select.append(option);
    });
    if (room.confirmedDate && !dates.includes(room.confirmedDate)) {
      const current = document.createElement("option");
      current.value = room.confirmedDate;
      current.textContent = `${formatKoreanDate(room.confirmedDate)} · 현재 확정`;
      select.append(current);
    }
    select.value = room.confirmedDate || "";
  }
  document.querySelector("#close-room").hidden = room.status === "closed";
  document.querySelector("#open-room").hidden = room.status !== "closed";
}

function nameBlock(title, people, colors) {
  const wrap = document.createElement("div");
  wrap.className = "detail-block";
  const heading = document.createElement("strong");
  heading.textContent = `${title} ${people.length}명`;
  wrap.append(heading);
  if (!people.length) {
    const empty = document.createElement("p");
    empty.textContent = "없음";
    wrap.append(empty);
    return wrap;
  }
  const row = document.createElement("div");
  row.className = "chips";
  people.forEach((person) => {
    const chip = document.createElement("span");
    chip.className = "chip";
    const swatch = document.createElement("i");
    swatch.style.background = colors.get(person.uid) || "#94a3b8";
    chip.append(swatch, document.createTextNode(person.nickname));
    row.append(chip);
  });
  wrap.append(row);
  return wrap;
}

async function copyInvite() {
  const { copyText, roomUrl } = await import("./utils.js");
  const url = roomUrl(roomId);
  const message = document.querySelector("#copy-msg");
  const box = document.querySelector("#link-box");
  const input = document.querySelector("#invite-link");
  if (await copyText(url)) {
    message.textContent = "초대 링크를 복사했습니다.";
    box.hidden = true;
    return;
  }
  message.textContent = "복사가 막혀 있습니다. 아래 링크를 선택해 공유하세요.";
  input.value = url;
  box.hidden = false;
  input.focus();
  input.select();
}

async function saveMine() {
  const message = document.querySelector("#save-msg");
  message.textContent = "저장하는 중입니다.";
  try {
    const cleaned = await saveAvailability(roomId, [...selected]);
    selected = new Set(cleaned);
    savedKey = datesKey(cleaned);
    message.textContent = "일정을 저장했습니다.";
    render();
  } catch (error) {
    message.textContent = errorMessage(error);
  }
}

async function saveOwnerSettings() {
  const message = document.querySelector("#owner-msg");
  message.textContent = "";
  try {
    await updateRoom(roomId, {
      name: document.querySelector("#owner-name").value,
      startDate: document.querySelector("#owner-start").value,
      endDate: document.querySelector("#owner-end").value,
    });
    message.textContent = "모임 설정을 저장했습니다.";
  } catch (error) {
    message.textContent = errorMessage(error);
  }
}

async function saveConfirm() {
  const message = document.querySelector("#owner-msg");
  try {
    await confirmDate(roomId, document.querySelector("#confirm-date").value);
    message.textContent = "확정 날짜를 저장했습니다.";
  } catch (error) {
    message.textContent = errorMessage(error);
  }
}

async function changeStatus(status) {
  const verb = status === "closed" ? "모임을 종료할까요?" : "모임을 다시 열까요?";
  if (!window.confirm(verb)) return;
  try {
    await setRoomStatus(roomId, status);
  } catch (error) {
    document.querySelector("#owner-msg").textContent = errorMessage(error);
  }
}

async function removeMember(member) {
  if (!window.confirm(`${member.nickname} 님을 내보낼까요?`)) return;
  try {
    await kickMember(roomId, member.uid);
  } catch (error) {
    showStatus(errorMessage(error));
  }
}

function shift(delta) {
  const date = new Date(Date.UTC(view.year, view.month - 1 + delta, 1));
  view = { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
  render();
}

function monthId(year, month) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function setIfIdle(input, value) {
  if (document.activeElement !== input) input.value = value ?? "";
}

function showStatus(text) {
  statusNode.textContent = text;
}

function stopAll() {
  stopRoom();
  stopMembers();
  stopRoom = () => {};
  stopMembers = () => {};
}
