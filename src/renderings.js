const base = import.meta.env.BASE_URL;
import { goToSignIn, showSignOut } from "./admin-session.js";
const $ = (id) => document.getElementById(id);
const state = { status: "ready" };
let firstLoad = true;
showSignOut();

const WORDS = {
  requested: "Waiting for pictures",
  ready: "Ready to review",
  accepted: "Accepted",
  rejected: "Rejected",
  cancelled: "Cancelled",
};
const KINDS = {
  requested: "Requested",
  posted: "Pictures posted",
  accept: "Accepted",
  reject: "Rejected",
  improve: "Asked for improvement",
  cancelled: "Cancelled",
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
const when = (iso) => (iso ? new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "");
const url = (path) => `${base}${path.replace(/^\//, "")}`;

function showMessage(message, good) {
  $("error").textContent = message;
  $("error").hidden = !message;
  $("error").classList.toggle("good", Boolean(good));
  if (message) window.scrollTo({ top: 0, behavior: "smooth" });
}

async function getJson(path, options) {
  const response = await fetch(url(path), { cache: "no-store", ...options });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) goToSignIn();
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

function slot(title, src, emptyText) {
  const figure = el("figure");
  figure.append(el("figcaption", "", title));
  const box = el("div", "slot");
  if (src) {
    const link = el("a");
    link.href = url(src);
    link.target = "_blank";
    link.rel = "noopener";
    const img = el("img");
    img.loading = "lazy";
    img.alt = title;
    img.src = url(src);
    link.append(img);
    box.append(link);
  } else {
    box.textContent = emptyText;
  }
  figure.append(box);
  return figure;
}

async function review(item, action, note, row) {
  const buttons = row.querySelectorAll("button");
  for (const b of buttons) b.disabled = true;
  try {
    const result = await getJson(`admin/api/rendering/${item.id}/review`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, note }),
    });
    showMessage(
      action === "improve"
        ? `Sent back for improvement. The request is open again (round ${result.round}).`
        : action === "accept"
          ? "Accepted. Nothing was put live."
          : "Rejected.",
      true,
    );
    await load();
  } catch (error) {
    showMessage(error.message, false);
    for (const b of buttons) b.disabled = false;
  }
}

function itemRow(item) {
  const row = el("li", "render-item");
  row.append(el("h3", "", item.building));
  const line = el("p", "meta");
  line.append(
    el("span", `pill r-${item.status}`, WORDS[item.status]),
    ` Round ${item.round} · ${item.address ? `${item.address} · ` : ""}${item.year ? `year ${item.year} · ` : ""}${item.credit} · opened ${when(item.createdAt)}`,
  );
  row.append(line);
  if (item.address) row.append(el("p", "", `Street address: ${item.address}`));
  if (item.photoNote) row.append(el("p", "", `Contributor's note: ${item.photoNote}`));
  if (item.approvalNote) row.append(el("p", "", `Approval note: ${item.approvalNote}`));

  const trio = el("div", "trio");
  const waiting = item.status === "requested";
  trio.append(
    slot("Source photo", item.sourceUrl, "No photo"),
    slot(waiting && item.beforeUrl ? "Before (previous round)" : "Before", item.beforeUrl, "Waiting for the before picture"),
    slot(waiting && item.afterUrl ? "After (previous round)" : "After", item.afterUrl, "Waiting for the after picture"),
  );
  row.append(trio);

  if (item.summary) row.append(el("p", "", `Summary: ${item.summary}`));
  if (item.branch) {
    const code = el("p", "meta");
    code.append("Branch ");
    code.append(el("code", "", item.branch));
    code.append(" · commit ");
    code.append(el("code", "", item.commit));
    code.append(` · posted by ${item.postedBy}, ${when(item.postedAt)}`);
    row.append(code);
  }
  if (item.status === "requested") {
    const link = el("a", "button-link", "Generate 3D draft from approved photo");
    link.href = `reconstruction.html?request=${encodeURIComponent(item.id)}`;
    row.append(link);
    row.append(el("p", "wait", item.round > 1 ? "Reopened. Waiting for new before and after pictures." : "Waiting for before and after pictures."));
  }
  if (item.decidedBy && (item.status === "accepted" || item.status === "rejected")) {
    row.append(el("p", "meta", `${WORDS[item.status]} by ${item.decidedBy}, ${when(item.decidedAt)}. Nothing was deployed.`));
  }

  if (item.status === "ready") {
    const note = el("textarea");
    note.rows = 2;
    note.maxLength = 1000;
    note.placeholder = "Note. Required to ask for improvement; optional for Accept or Reject.";
    note.setAttribute("aria-label", "Note");
    const error = el("p", "error");
    error.hidden = true;
    const actions = el("div", "actions");
    const accept = el("button", "ok", "Accept");
    const reject = el("button", "", "Reject");
    const improve = el("button", "ghost", "Ask for improvement");
    for (const b of [accept, reject, improve]) b.type = "button";
    accept.addEventListener("click", () => review(item, "accept", note.value.trim(), row));
    reject.addEventListener("click", () => review(item, "reject", note.value.trim(), row));
    improve.addEventListener("click", () => {
      if (!note.value.trim()) {
        error.textContent = "Type what should be improved first, then press Ask for improvement.";
        error.hidden = false;
        note.focus();
        return;
      }
      review(item, "improve", note.value.trim(), row);
    });
    actions.append(accept, reject, improve);
    row.append(note, error, actions);
    row.append(el("p", "hint", "Accepting records your decision only. It does not deploy."));
  }

  if (item.notes.length) {
    const history = el("ul", "history");
    for (const n of item.notes) {
      history.append(el("li", "", `Round ${n.round} · ${KINDS[n.kind] || n.kind} · ${n.by} · ${when(n.at)}${n.note ? `: ${n.note}` : ""}`));
    }
    row.append(el("p", "meta", "History"), history);
  }
  return row;
}

async function load() {
  try {
    const data = await getJson(`admin/api/renderings?status=${encodeURIComponent(state.status)}`);
    if (firstLoad) {
      firstLoad = false;
      $("who").textContent = "Signed in as an administrator.";
      if (state.status === "ready" && data.tally.ready === 0) {
        state.status = data.tally.requested ? "requested" : "all";
        return load();
      }
    }
    for (const key of ["ready", "requested", "accepted", "rejected"]) $(`n-${key}`).textContent = data.tally[key];
    for (const chip of document.querySelectorAll(".chip[data-status]")) chip.setAttribute("aria-pressed", String(chip.dataset.status === state.status));
    $("items").replaceChildren(...data.items.map(itemRow));
    $("empty").hidden = data.items.length > 0;
  } catch (error) {
    $("who").textContent = error.message;
    showMessage(error.message, false);
  }
}

for (const chip of document.querySelectorAll(".chip[data-status]")) {
  chip.addEventListener("click", () => {
    state.status = chip.dataset.status;
    showMessage("");
    load();
  });
}
$("refresh").addEventListener("click", () => {
  showMessage("");
  load();
});
load();
