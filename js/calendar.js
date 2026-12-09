import { heatLevel, monthMatrix } from "./utils.js";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const PALETTE = ["#e11d48", "#2563eb", "#059669", "#d97706", "#7c3aed", "#0891b2", "#db2777", "#65a30d", "#ea580c", "#4f46e5", "#0f766e", "#b45309"];

export function memberColors(members) {
  const colors = new Map();
  [...members].sort((a, b) => a.uid.localeCompare(b.uid)).forEach((member, index) => {
    colors.set(member.uid, PALETTE[index % PALETTE.length]);
  });
  return colors;
}

export function renderCalendar(container, state, handlers) {
  container.replaceChildren();
  const header = document.createElement("div");
  header.className = "cal-nav";
  header.append(
    navButton("이전 달", handlers.onPrev, !handlers.canPrev),
    label(state.label),
    navButton("다음 달", handlers.onNext, !handlers.canNext),
  );
  const week = document.createElement("div");
  week.className = "cal-week";
  WEEKDAYS.forEach((day) => {
    const cell = document.createElement("span");
    cell.textContent = day;
    week.append(cell);
  });
  const grid = document.createElement("div");
  grid.className = "cal-grid";
  monthMatrix(state.year, state.month).forEach((date) => {
    grid.append(date ? dayButton(date, state, handlers) : blank());
  });
  container.append(header, week, grid);
}

function navButton(text, onClick, disabled) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = text;
  button.disabled = disabled;
  button.addEventListener("click", onClick);
  return button;
}

function label(text) {
  const node = document.createElement("strong");
  node.textContent = text;
  return node;
}

function blank() {
  const node = document.createElement("span");
  node.className = "day blank";
  return node;
}

function dayButton(date, state, handlers) {
  const summary = state.summaries.get(date);
  const confirmed = state.confirmedDate === date;
  const level = heatLevel({
    count: summary?.count || 0,
    total: state.total,
    confirmed,
  });
  const button = document.createElement("button");
  button.type = "button";
  button.className = `day heat-${level}`;
  if (state.selected.has(date)) button.classList.add("mine");
  if (date === state.detailDate) button.classList.add("detail");
  if (date === state.today) button.classList.add("today");
  const selectable = state.selectable(date);
  button.disabled = !selectable && !state.inRange(date);
  button.setAttribute("aria-pressed", state.selected.has(date) ? "true" : "false");

  const number = document.createElement("span");
  number.className = "day-num";
  number.textContent = String(Number(date.slice(8)));
  const count = document.createElement("span");
  count.className = "day-count";
  count.textContent = summary && state.inRange(date) && summary.count > 0 ? `${summary.count}명` : "";
  const dots = document.createElement("span");
  dots.className = "dots";
  const people = summary && state.inRange(date) ? summary.available : [];
  people.slice(0, 4).forEach((person) => {
    const tag = document.createElement("i");
    tag.className = "who-tag";
    tag.style.background = state.colors.get(person.uid) || "#8a5a32";
    tag.textContent = person.nickname.slice(0, 1);
    tag.title = person.nickname;
    dots.append(tag);
  });
  if (people.length > 4) {
    const more = document.createElement("span");
    more.className = "who-more";
    more.textContent = `+${people.length - 4}`;
    dots.append(more);
  }
  button.append(number, count, dots);
  if (state.selected.has(date)) {
    const mark = document.createElement("span");
    mark.className = "mark";
    mark.textContent = "✓";
    button.append(mark);
  }
  button.addEventListener("click", () => handlers.onDay(date, selectable));
  return button;
}
