import { isDemo, createRoom, subscribeMyRooms } from "./store.js";
import { addDays, errorMessage, parseRoomId, todayKST, validateRange } from "./utils.js";

const today = todayKST();
const createForm = document.querySelector("#create-form");
const createError = document.querySelector("#create-error");
const joinForm = document.querySelector("#join-link-form");
const joinError = document.querySelector("#join-link-error");
const roomList = document.querySelector("#my-rooms");
const roomEmpty = document.querySelector("#my-rooms-empty");
const banner = document.querySelector("#mode-banner");
const startInput = document.querySelector("#start-date");
const endInput = document.querySelector("#end-date");

startInput.min = today;
endInput.min = today;
startInput.value = today;
endInput.value = addDays(today, 13);

if (isDemo()) banner.hidden = false;

createForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  createError.textContent = "";
  const payload = {
    name: createForm.elements.name.value,
    nickname: createForm.elements.nickname.value,
    startDate: createForm.elements.startDate.value,
    endDate: createForm.elements.endDate.value,
  };
  const rangeError = validateRange(payload.startDate, payload.endDate, { today });
  if (rangeError) {
    createError.textContent = rangeError;
    return;
  }
  const button = createForm.querySelector("button");
  button.disabled = true;
  try {
    const roomId = await createRoom(payload);
    window.location.href = `./room.html?id=${roomId}`;
  } catch (error) {
    createError.textContent = errorMessage(error);
    button.disabled = false;
  }
});

joinForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const roomId = parseRoomId(joinForm.link.value);
  if (!roomId) {
    joinError.textContent = "초대 링크 또는 모임 ID를 확인해 주세요.";
    return;
  }
  window.location.href = `./room.html?id=${roomId}`;
});

const stop = subscribeMyRooms((rooms) => {
  roomList.replaceChildren();
  roomEmpty.hidden = rooms.length > 0;
  rooms.forEach((room) => {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = `./room.html?id=${encodeURIComponent(room.id)}`;
    const title = document.createElement("strong");
    title.textContent = room.name || "이름 없는 모임";
    const meta = document.createElement("span");
    const bits = [];
    if (room.startDate && room.endDate) bits.push(`${room.startDate} ~ ${room.endDate}`);
    bits.push(room.confirmedDate ? `확정 ${room.confirmedDate}` : "조율 중");
    if (room.status === "closed") bits.push("종료");
    meta.textContent = bits.join(" · ");
    link.append(title, meta);
    item.append(link);
    roomList.append(item);
  });
}, (error) => {
  roomEmpty.hidden = false;
  roomEmpty.textContent = errorMessage(error);
});

window.addEventListener("pagehide", () => stop());
