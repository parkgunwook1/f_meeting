import { isDemo, createRoom, deleteOwnedRoom, leaveRoom, subscribeMyRooms } from "./store.js";
import { addDays, errorMessage, todayKST, validateRange } from "./utils.js";

const today = todayKST();
const createForm = document.querySelector("#create-form");
const createError = document.querySelector("#create-error");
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
    sessionStorage.setItem("meetday-open", roomId);
    window.location.assign(new URL(`./room.html?id=${roomId}`, window.location.href).href);
  } catch (error) {
    createError.textContent = errorMessage(error);
    button.disabled = false;
  }
});

const stop = subscribeMyRooms((rooms) => {
  roomList.replaceChildren();
  roomEmpty.hidden = rooms.length > 0;
  rooms.forEach((room) => {
    const item = document.createElement("li");
    item.className = "room-row";
    const link = document.createElement("a");
    link.href = `./room.html?id=${encodeURIComponent(room.id)}`;
    const title = document.createElement("strong");
    title.textContent = room.name || "이름 없는 모임";
    const meta = document.createElement("span");
    const bits = [];
    if (room.startDate && room.endDate) bits.push(`${room.startDate} ~ ${room.endDate}`);
    bits.push(room.owner ? "내가 만든 모임" : "참여한 모임");
    bits.push(room.confirmedDate ? `확정 ${room.confirmedDate}` : "조율 중");
    if (room.status === "closed") bits.push("종료");
    meta.textContent = bits.join(" · ");
    link.append(title, meta);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "ghost";
    remove.textContent = "지우기";
    remove.addEventListener("click", () => removeListedRoom(room, remove));
    item.append(link, remove);
    roomList.append(item);
  });
}, (error) => {
  roomEmpty.hidden = false;
  roomEmpty.textContent = errorMessage(error);
});

async function removeListedRoom(room, button) {
  const owned = Boolean(room.owner);
  const question = owned
    ? "내가 만든 모임을 삭제할까요? 초대 링크도 더 이상 열리지 않습니다."
    : "이 모임을 목록에서 지우고 나갈까요?";
  if (!window.confirm(question)) return;
  button.disabled = true;
  try {
    if (owned) await deleteOwnedRoom(room.id);
    else await leaveRoom(room.id);
  } catch (error) {
    button.disabled = false;
    roomEmpty.hidden = false;
    roomEmpty.textContent = errorMessage(error);
  }
}

window.addEventListener("pagehide", () => stop());
