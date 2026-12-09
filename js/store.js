import { ensureUser, firebaseServices, isDemo } from "./auth.js";
import {
  cleanDates,
  isNickname,
  isRoomName,
  todayKST,
  validateRange,
} from "./utils.js";

const DEMO_KEY = "meetday-demo";
const demoListeners = { room: new Map(), members: new Map(), mine: new Set() };

export { isDemo };

export async function createRoom({ name, nickname, startDate, endDate }) {
  const roomName = name.trim();
  const nick = nickname.trim();
  assertRoomName(roomName);
  assertNickname(nick);
  const rangeError = validateRange(startDate, endDate);
  if (rangeError) throw new Error(rangeError);
  const user = await ensureUser();
  const roomId = crypto.randomUUID();
  if (isDemo()) {
    const db = loadDemo();
    db.rooms[roomId] = {
      name: roomName,
      ownerUid: user.uid,
      startDate,
      endDate,
      memberCount: 1,
      createdAt: Date.now(),
      confirmedDate: null,
      status: "open",
      members: {
        [user.uid]: blankMember(nick),
      },
      locks: { [nick]: user.uid },
      banned: {},
    };
    putIndex(db, user.uid, roomId, db.rooms[roomId], true);
    saveDemo(db);
    return roomId;
  }
  const fx = await firebaseServices();
  const roomRef = fx.doc(fx.db, "rooms", roomId);
  const memberRef = fx.doc(fx.db, "rooms", roomId, "members", user.uid);
  const lockRef = fx.doc(fx.db, "rooms", roomId, "nicknameLocks", nick);
  const indexRef = fx.doc(fx.db, "users", user.uid, "rooms", roomId);
  await fx.runTransaction(fx.db, async (tx) => {
    tx.set(roomRef, {
      name: roomName,
      ownerUid: user.uid,
      startDate,
      endDate,
      memberCount: 1,
      createdAt: fx.serverTimestamp(),
      confirmedDate: null,
      status: "open",
    });
    tx.set(memberRef, blankMemberWrite(fx, nick));
    tx.set(lockRef, { uid: user.uid });
    tx.set(indexRef, indexPayload(fx, dbRoom(roomName, user.uid, startDate, endDate), true));
  });
  return roomId;
}

export async function fetchRoom(roomId) {
  const user = await ensureUser();
  if (isDemo()) {
    const room = loadDemo().rooms[roomId];
    if (!room) throw new Error("모임을 찾을 수 없습니다.");
    if (room.status !== "open" && !room.members[user.uid]) {
      throw new Error("종료된 모임입니다.");
    }
    return publicRoom(roomId, room);
  }
  const fx = await firebaseServices();
  const snap = await fx.getDoc(fx.doc(fx.db, "rooms", roomId));
  if (!snap.exists()) throw new Error("모임을 찾을 수 없습니다.");
  return { id: snap.id, ...snap.data() };
}

export async function fetchMyMembership(roomId) {
  const user = await ensureUser();
  if (isDemo()) {
    const member = loadDemo().rooms[roomId]?.members[user.uid];
    return member ? { uid: user.uid, ...member } : null;
  }
  const fx = await firebaseServices();
  const snap = await fx.getDoc(fx.doc(fx.db, "rooms", roomId, "members", user.uid));
  return snap.exists() ? { uid: user.uid, ...snap.data() } : null;
}

export async function joinRoom(roomId, nickname) {
  const nick = nickname.trim();
  assertNickname(nick);
  const user = await ensureUser();
  if (isDemo()) {
    const db = loadDemo();
    const room = db.rooms[roomId];
    if (!room) throw new Error("모임을 찾을 수 없습니다.");
    if (room.status !== "open") throw new Error("종료된 모임입니다.");
    if (room.members[user.uid]) return;
    if (room.memberCount >= 30) throw new Error("모임 인원이 가득 찼습니다.");
    if (room.locks[nick]) throw new Error("이미 사용 중인 닉네임입니다.");
    if (room.banned) delete room.banned[user.uid];
    room.memberCount += 1;
    room.members[user.uid] = blankMember(nick);
    room.locks[nick] = user.uid;
    putIndex(db, user.uid, roomId, room, false);
    saveDemo(db);
    return;
  }
  const fx = await firebaseServices();
  const roomRef = fx.doc(fx.db, "rooms", roomId);
  const memberRef = fx.doc(fx.db, "rooms", roomId, "members", user.uid);
  const indexRef = fx.doc(fx.db, "users", user.uid, "rooms", roomId);
  await fx.runTransaction(fx.db, async (tx) => {
    const roomSnap = await tx.get(roomRef);
    if (!roomSnap.exists()) throw new Error("모임을 찾을 수 없습니다.");
    const room = roomSnap.data();
    if (room.status !== "open") throw new Error("종료된 모임입니다.");
    if (room.memberCount >= 30) throw new Error("모임 인원이 가득 찼습니다.");
    const memberSnap = await tx.get(memberRef);
    if (memberSnap.exists()) return;
    const lockRef = fx.doc(fx.db, "rooms", roomId, "nicknameLocks", nick);
    const lockSnap = await tx.get(lockRef);
    if (lockSnap.exists()) throw new Error("이미 사용 중인 닉네임입니다.");
    const banRef = fx.doc(fx.db, "rooms", roomId, "banned", user.uid);
    const banSnap = await tx.get(banRef);
    if (banSnap.exists()) tx.delete(banRef);
    tx.update(roomRef, { memberCount: room.memberCount + 1 });
    tx.set(memberRef, blankMemberWrite(fx, nick));
    tx.set(lockRef, { uid: user.uid });
    tx.set(indexRef, indexPayload(fx, { ...room, name: room.name }, false));
  });
}

export function subscribeRoom(roomId, onData, onError) {
  if (isDemo()) return listenDemo("room", roomId, () => publicRoom(roomId, loadDemo().rooms[roomId]), onData, onError);
  return listenFirebase(async (fx) => fx.onSnapshot(fx.doc(fx.db, "rooms", roomId), (snap) => {
    if (!snap.exists()) onError(new Error("모임을 찾을 수 없습니다."));
    else onData({ id: snap.id, ...snap.data() });
  }, onError), onError);
}

export function subscribeMembers(roomId, onData, onError) {
  if (isDemo()) {
    return listenDemo("members", roomId, () => memberList(loadDemo().rooms[roomId]), onData, onError);
  }
  return listenFirebase(async (fx) => fx.onSnapshot(fx.collection(fx.db, "rooms", roomId, "members"), (snap) => {
    onData(snap.docs.map((item) => ({ uid: item.id, ...item.data() })));
  }, onError), onError);
}

export function subscribeMyRooms(onData, onError) {
  if (isDemo()) {
    let stop = () => {};
    let stopped = false;
    ensureUser().then((user) => {
      if (stopped) return;
      stop = listenDemo("mine", user.uid, () => myRoomList(loadDemo(), user.uid), onData, onError);
    }).catch(onError);
    return () => {
      stopped = true;
      stop();
    };
  }
  return listenFirebase(async (fx) => {
    const user = await ensureUser();
    return fx.onSnapshot(fx.collection(fx.db, "users", user.uid, "rooms"), (snap) => {
      const rooms = snap.docs.map((item) => ({ id: item.id, ...item.data() }));
      rooms.sort((a, b) => (b.joinedAt?.toMillis?.() || 0) - (a.joinedAt?.toMillis?.() || 0));
      onData(rooms);
    }, onError);
  }, onError);
}

export async function saveAvailability(roomId, dates) {
  const user = await ensureUser();
  if (isDemo()) {
    const db = loadDemo();
    const room = db.rooms[roomId];
    const member = room?.members[user.uid];
    if (!room || !member) throw new Error("참여한 모임이 아닙니다.");
    if (room.status !== "open") throw new Error("종료된 모임은 일정을 수정할 수 없습니다.");
    const cleaned = cleanDates(dates, room.startDate, room.endDate, todayKST());
    member.availableDates = cleaned;
    member.updatedAt = Date.now();
    if (!member.submittedAt) member.submittedAt = Date.now();
    saveDemo(db);
    return cleaned;
  }
  const fx = await firebaseServices();
  const roomSnap = await fx.getDoc(fx.doc(fx.db, "rooms", roomId));
  if (!roomSnap.exists()) throw new Error("모임을 찾을 수 없습니다.");
  const room = roomSnap.data();
  if (room.status !== "open") throw new Error("종료된 모임은 일정을 수정할 수 없습니다.");
  const memberRef = fx.doc(fx.db, "rooms", roomId, "members", user.uid);
  const memberSnap = await fx.getDoc(memberRef);
  if (!memberSnap.exists()) throw new Error("참여한 모임이 아닙니다.");
  const cleaned = cleanDates(dates, room.startDate, room.endDate, todayKST());
  const payload = { availableDates: cleaned, updatedAt: fx.serverTimestamp() };
  if (!memberSnap.data().submittedAt) payload.submittedAt = fx.serverTimestamp();
  await fx.updateDoc(memberRef, payload);
  return cleaned;
}

export async function updateRoom(roomId, { name, startDate, endDate }) {
  const roomName = name.trim();
  assertRoomName(roomName);
  const user = await ensureUser();
  const current = await fetchRoom(roomId);
  assertOwner(current, user.uid);
  const keepPastStart = startDate === current.startDate && startDate < todayKST();
  const rangeError = validateRange(startDate, endDate, { allowPastStart: keepPastStart });
  if (rangeError) throw new Error(rangeError);
  await patchRoom(roomId, { name: roomName, startDate, endDate });
}

export async function confirmDate(roomId, date) {
  const user = await ensureUser();
  const room = await fetchRoom(roomId);
  assertOwner(room, user.uid);
  if (date) {
    const today = todayKST();
    if (date < room.startDate || date > room.endDate || date < today) {
      throw new Error("확정할 수 있는 날짜가 아닙니다.");
    }
  }
  await patchRoom(roomId, { confirmedDate: date || null });
}

export async function setRoomStatus(roomId, status) {
  const user = await ensureUser();
  const room = await fetchRoom(roomId);
  assertOwner(room, user.uid);
  if (status !== "open" && status !== "closed") throw new Error("모임 상태가 올바르지 않습니다.");
  await patchRoom(roomId, { status });
}

export async function kickMember(roomId, targetUid) {
  const user = await ensureUser();
  if (targetUid === user.uid) throw new Error("방장 본인은 내보낼 수 없습니다.");
  if (isDemo()) {
    const db = loadDemo();
    const room = db.rooms[roomId];
    if (!room || room.ownerUid !== user.uid) throw new Error("방장만 참여자를 내보낼 수 있습니다.");
    const member = room.members[targetUid];
    if (!member) throw new Error("내보낼 참여자가 없습니다.");
    delete room.members[targetUid];
    delete room.locks[member.nickname];
    if (room.banned) delete room.banned[targetUid];
    room.memberCount = Math.max(1, room.memberCount - 1);
    saveDemo(db);
    return;
  }
  const fx = await firebaseServices();
  const roomRef = fx.doc(fx.db, "rooms", roomId);
  const memberRef = fx.doc(fx.db, "rooms", roomId, "members", targetUid);
  await fx.runTransaction(fx.db, async (tx) => {
    const roomSnap = await tx.get(roomRef);
    const memberSnap = await tx.get(memberRef);
    if (!roomSnap.exists() || roomSnap.data().ownerUid !== user.uid) {
      throw new Error("방장만 참여자를 내보낼 수 있습니다.");
    }
    if (!memberSnap.exists()) throw new Error("내보낼 참여자가 없습니다.");
    const nickname = memberSnap.data().nickname;
    const lockRef = fx.doc(fx.db, "rooms", roomId, "nicknameLocks", nickname);
    tx.delete(memberRef);
    tx.delete(lockRef);
    tx.update(roomRef, { memberCount: roomSnap.data().memberCount - 1 });
  });
}

export async function leaveRoom(roomId) {
  const user = await ensureUser();
  if (isDemo()) {
    const db = loadDemo();
    const room = db.rooms[roomId];
    const member = room?.members[user.uid];
    if (room?.ownerUid === user.uid) throw new Error("내가 만든 모임은 삭제만 할 수 있습니다.");
    if (room && member) {
      delete room.members[user.uid];
      delete room.locks[member.nickname];
      room.memberCount = Math.max(1, room.memberCount - 1);
    }
    if (db.indexes[user.uid]) delete db.indexes[user.uid][roomId];
    saveDemo(db);
    return;
  }
  const fx = await firebaseServices();
  const roomRef = fx.doc(fx.db, "rooms", roomId);
  const memberRef = fx.doc(fx.db, "rooms", roomId, "members", user.uid);
  const indexRef = fx.doc(fx.db, "users", user.uid, "rooms", roomId);
  await fx.runTransaction(fx.db, async (tx) => {
    const roomSnap = await tx.get(roomRef);
    const memberSnap = await tx.get(memberRef);
    const indexSnap = await tx.get(indexRef);
    if (!roomSnap.exists() || !memberSnap.exists()) {
      if (indexSnap.exists()) tx.delete(indexRef);
      return;
    }
    if (roomSnap.data().ownerUid === user.uid) throw new Error("내가 만든 모임은 삭제만 할 수 있습니다.");
    const lockRef = fx.doc(fx.db, "rooms", roomId, "nicknameLocks", memberSnap.data().nickname);
    const lockSnap = await tx.get(lockRef);
    tx.delete(memberRef);
    if (lockSnap.exists()) tx.delete(lockRef);
    tx.update(roomRef, { memberCount: roomSnap.data().memberCount - 1 });
    if (indexSnap.exists()) tx.delete(indexRef);
  });
}

export async function deleteOwnedRoom(roomId) {
  const user = await ensureUser();
  if (isDemo()) {
    const db = loadDemo();
    const room = db.rooms[roomId];
    if (!room || room.ownerUid !== user.uid) throw new Error("내가 만든 모임만 삭제할 수 있습니다.");
    delete db.rooms[roomId];
    Object.values(db.indexes).forEach((list) => {
      if (list) delete list[roomId];
    });
    saveDemo(db);
    return;
  }
  const fx = await firebaseServices();
  const roomRef = fx.doc(fx.db, "rooms", roomId);
  const membersSnap = await fx.getDocs(fx.collection(fx.db, "rooms", roomId, "members"));
  const indexRef = fx.doc(fx.db, "users", user.uid, "rooms", roomId);
  await fx.runTransaction(fx.db, async (tx) => {
    const roomSnap = await tx.get(roomRef);
    const indexSnap = await tx.get(indexRef);
    if (!roomSnap.exists()) {
      if (indexSnap.exists()) tx.delete(indexRef);
      return;
    }
    if (roomSnap.data().ownerUid !== user.uid) throw new Error("내가 만든 모임만 삭제할 수 있습니다.");
    const removals = [];
    for (const item of membersSnap.docs) {
      const memberSnap = await tx.get(item.ref);
      if (!memberSnap.exists()) continue;
      const lockRef = fx.doc(fx.db, "rooms", roomId, "nicknameLocks", memberSnap.data().nickname);
      const lockSnap = await tx.get(lockRef);
      removals.push({ memberRef: item.ref, lockRef, lockExists: lockSnap.exists() });
    }
    removals.forEach((item) => {
      tx.delete(item.memberRef);
      if (item.lockExists) tx.delete(item.lockRef);
    });
    tx.delete(roomRef);
    if (indexSnap.exists()) tx.delete(indexRef);
  });
}

export async function syncIndex(room) {
  const user = await ensureUser();
  if (isDemo()) {
    const db = loadDemo();
    if (!db.indexes[user.uid]?.[room.id] && !db.rooms[room.id]?.members[user.uid]) return;
    putIndex(db, user.uid, room.id, room, room.ownerUid === user.uid);
    saveDemo(db);
    return;
  }
  const fx = await firebaseServices();
  const ref = fx.doc(fx.db, "users", user.uid, "rooms", room.id);
  const snap = await fx.getDoc(ref);
  const payload = indexPayload(fx, room, room.ownerUid === user.uid, snap.exists() ? snap.data().joinedAt : null);
  if (!snap.exists()) {
    await fx.setDoc(ref, payload);
    return;
  }
  const current = snap.data();
  const same = current.name === room.name
    && current.status === room.status
    && current.confirmedDate === (room.confirmedDate ?? null)
    && current.startDate === room.startDate
    && current.endDate === room.endDate
    && current.owner === (room.ownerUid === user.uid);
  if (!same) await fx.setDoc(ref, payload);
}

export async function removeMyRoom(roomId) {
  const user = await ensureUser();
  if (isDemo()) {
    const db = loadDemo();
    if (db.indexes[user.uid]) delete db.indexes[user.uid][roomId];
    saveDemo(db);
    return;
  }
  const fx = await firebaseServices();
  await fx.deleteDoc(fx.doc(fx.db, "users", user.uid, "rooms", roomId));
}

function assertNickname(nickname) {
  if (!isNickname(nickname)) {
    throw new Error("닉네임은 1~12자의 한글, 영문, 숫자, 공백, 하이픈만 사용할 수 있습니다.");
  }
}

function assertRoomName(name) {
  if (!isRoomName(name)) {
    throw new Error("모임 이름은 1~30자의 한글, 영문, 숫자, 공백, 하이픈만 사용할 수 있습니다.");
  }
}

function assertOwner(room, uid) {
  if (room.ownerUid !== uid) throw new Error("방장만 할 수 있습니다.");
}

function blankMember(nickname) {
  return { nickname, joinedAt: Date.now(), submittedAt: null, updatedAt: null, availableDates: [] };
}

function blankMemberWrite(fx, nickname) {
  return {
    nickname,
    joinedAt: fx.serverTimestamp(),
    submittedAt: null,
    updatedAt: null,
    availableDates: [],
  };
}

function dbRoom(name, ownerUid, startDate, endDate) {
  return { name, ownerUid, startDate, endDate, status: "open", confirmedDate: null };
}

function indexPayload(fx, room, owner, joinedAt = null) {
  return {
    name: room.name,
    owner,
    joinedAt: joinedAt || fx.serverTimestamp(),
    status: room.status,
    confirmedDate: room.confirmedDate ?? null,
    startDate: room.startDate,
    endDate: room.endDate,
  };
}

async function patchRoom(roomId, patch) {
  if (isDemo()) {
    const db = loadDemo();
    Object.assign(db.rooms[roomId], patch);
    saveDemo(db);
    return;
  }
  const fx = await firebaseServices();
  await fx.updateDoc(fx.doc(fx.db, "rooms", roomId), patch);
}

function publicRoom(roomId, room) {
  if (!room) return null;
  return {
    id: roomId,
    name: room.name,
    ownerUid: room.ownerUid,
    startDate: room.startDate,
    endDate: room.endDate,
    memberCount: room.memberCount,
    createdAt: room.createdAt,
    confirmedDate: room.confirmedDate ?? null,
    status: room.status,
  };
}

function memberList(room) {
  if (!room) return [];
  return Object.entries(room.members).map(([uid, member]) => ({ uid, ...member }));
}

function putIndex(db, uid, roomId, room, owner) {
  if (!db.indexes[uid]) db.indexes[uid] = {};
  const previous = db.indexes[uid][roomId];
  db.indexes[uid][roomId] = {
    name: room.name,
    owner,
    joinedAt: previous?.joinedAt || Date.now(),
    status: room.status,
    confirmedDate: room.confirmedDate ?? null,
    startDate: room.startDate,
    endDate: room.endDate,
  };
}

function myRoomList(db, uid) {
  return Object.entries(db.indexes[uid] || {})
    .map(([id, room]) => ({ id, ...room }))
    .sort((a, b) => b.joinedAt - a.joinedAt);
}

function loadDemo() {
  try {
    const parsed = JSON.parse(localStorage.getItem(DEMO_KEY) || "");
    if (!parsed?.rooms || !parsed?.indexes) return { rooms: {}, indexes: {} };
    return parsed;
  } catch {
    return { rooms: {}, indexes: {} };
  }
}

function saveDemo(db) {
  localStorage.setItem(DEMO_KEY, JSON.stringify(db));
  emitDemo();
}

function emitDemo() {
  const db = loadDemo();
  demoListeners.room.forEach((set, roomId) => set.forEach((callback) => callback(publicRoom(roomId, db.rooms[roomId]))));
  demoListeners.members.forEach((set, roomId) => set.forEach((callback) => callback(memberList(db.rooms[roomId]))));
  demoListeners.mine.forEach((entry) => entry.callback(myRoomList(db, entry.uid)));
}

function listenDemo(kind, id, read, onData, onError) {
  try {
    if (kind === "mine") {
      const entry = { uid: id, callback: onData };
      demoListeners.mine.add(entry);
      onData(read());
      return () => demoListeners.mine.delete(entry);
    }
    if (!demoListeners[kind].has(id)) demoListeners[kind].set(id, new Set());
    demoListeners[kind].get(id).add(onData);
    onData(read());
    return () => demoListeners[kind].get(id)?.delete(onData);
  } catch (error) {
    onError(error);
    return () => {};
  }
}

function listenFirebase(start, onError) {
  let unsub = () => {};
  let stopped = false;
  firebaseServices()
    .then(async (fx) => {
      const next = await start(fx);
      if (stopped) next();
      else unsub = next;
    })
    .catch(onError);
  return () => {
    stopped = true;
    unsub();
  };
}
