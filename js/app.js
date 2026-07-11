// ===== 状態管理 =====
const STORAGE_KEY = "spanishAppState";
const BOX_INTERVALS_DAYS = [0, 1, 3, 7, 14, 30]; // box index -> 次回までの日数 (box0=即日)

let state = loadState();
let currentDeckId = null;
let currentEditCardId = null;
let studyQueue = [];
let studyIndex = 0;
let isFlipped = false;

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      return JSON.parse(raw);
    } catch (e) {
      console.error("state parse error", e);
    }
  }
  // 初回起動: DEFAULT_DECKS からシード
  const decks = DEFAULT_DECKS.map((d) => ({
    id: d.id,
    name: d.name,
    icon: d.icon,
    cards: d.cards.map((c, i) => makeCard(`${d.id}-${i}`, c.es, c.ja)),
  }));
  return {
    decks,
    streak: 0,
    lastStudyDate: null,
  };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function makeCard(id, es, ja) {
  return {
    id,
    es,
    ja,
    box: 0,
    due: todayStr(),
  };
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// ===== 画面切り替え =====
const screens = {
  home: document.getElementById("screen-home"),
  study: document.getElementById("screen-study"),
  manage: document.getElementById("screen-manage"),
  settings: document.getElementById("screen-settings"),
};

function showScreen(name) {
  Object.values(screens).forEach((s) => s.classList.add("hidden"));
  screens[name].classList.remove("hidden");
  document.querySelectorAll(".nav-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.nav === name || (name !== "settings" && b.dataset.nav === "home"));
  });
}

document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (btn.dataset.nav === "home") renderHome();
    if (btn.dataset.nav === "settings") showScreen("settings");
  });
});

// ===== ホーム画面 =====
function dueCards(deck) {
  const t = todayStr();
  return deck.cards.filter((c) => c.due <= t);
}

function renderHome() {
  showScreen("home");
  document.getElementById("streak-badge").textContent = `🔥 ${state.streak}日`;

  const totalDue = state.decks.reduce((sum, d) => sum + dueCards(d).length, 0);
  document.getElementById("due-count").textContent = totalDue;

  const list = document.getElementById("deck-list");
  list.innerHTML = "";
  state.decks.forEach((deck) => {
    const due = dueCards(deck).length;
    const el = document.createElement("div");
    el.className = "deck-card";
    el.innerHTML = `
      <div class="deck-icon">${deck.icon || "📘"}</div>
      <div class="deck-info">
        <div class="deck-name">${escapeHtml(deck.name)}</div>
        <div class="deck-meta">${deck.cards.length}枚</div>
      </div>
      <div class="deck-due ${due === 0 ? "zero" : ""}">${due === 0 ? "完了" : due + "枚"}</div>
      <div class="deck-actions">
        <button class="deck-manage-btn" data-id="${deck.id}">✎</button>
      </div>
    `;
    el.querySelector(".deck-info").addEventListener("click", () => startStudy(deck.id));
    el.querySelector(".deck-icon").addEventListener("click", () => startStudy(deck.id));
    el.querySelector(".deck-due").addEventListener("click", () => startStudy(deck.id));
    el.querySelector(".deck-manage-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      openManage(deck.id);
    });
    list.appendChild(el);
  });
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// ===== 学習画面 =====
function startStudy(deckId) {
  currentDeckId = deckId;
  const deck = state.decks.find((d) => d.id === deckId);
  studyQueue = dueCards(deck).sort(() => Math.random() - 0.5);
  studyIndex = 0;
  document.getElementById("study-deck-name").textContent = deck.name;
  showScreen("study");
  renderStudyCard();
}

function renderStudyCard() {
  const progressEl = document.getElementById("study-progress");
  const empty = document.getElementById("study-empty");
  const wrap = document.getElementById("flashcard-wrap");
  const micRow = document.getElementById("mic-row");
  const tapHint = document.getElementById("tap-hint");
  const gradeRow = document.getElementById("grade-row");

  if (studyIndex >= studyQueue.length) {
    empty.hidden = false;
    wrap.style.display = "none";
    micRow.style.display = "none";
    tapHint.style.display = "none";
    gradeRow.classList.add("hidden");
    progressEl.textContent = `${studyQueue.length}/${studyQueue.length}`;
    return;
  }

  empty.hidden = true;
  wrap.style.display = "";
  micRow.style.display = "";
  tapHint.style.display = "";
  progressEl.textContent = `${studyIndex + 1}/${studyQueue.length}`;

  const card = studyQueue[studyIndex];
  document.getElementById("card-front-text").textContent = card.es;
  document.getElementById("card-back-text").textContent = card.ja;
  document.getElementById("mic-result").textContent = "";
  document.getElementById("mic-result").className = "mic-result";

  isFlipped = false;
  const flashcard = document.getElementById("flashcard");
  flashcard.classList.remove("flipped");
  gradeRow.classList.add("hidden");
  tapHint.style.display = "";
}

document.getElementById("flashcard").addEventListener("click", (e) => {
  if (e.target.closest("#speak-btn")) return;
  isFlipped = !isFlipped;
  document.getElementById("flashcard").classList.toggle("flipped", isFlipped);
  document.getElementById("grade-row").classList.toggle("hidden", !isFlipped);
  document.getElementById("tap-hint").style.display = isFlipped ? "none" : "";
});

document.getElementById("speak-btn").addEventListener("click", (e) => {
  e.stopPropagation();
  const card = studyQueue[studyIndex];
  if (card) speak(card.es);
});

document.querySelectorAll(".grade-btn").forEach((btn) => {
  btn.addEventListener("click", () => gradeCard(btn.dataset.grade));
});

function gradeCard(grade) {
  const card = studyQueue[studyIndex];
  if (!card) return;
  if (grade === "again") {
    card.box = 0;
  } else if (grade === "good") {
    card.box = Math.min(card.box + 1, BOX_INTERVALS_DAYS.length - 1);
  } else if (grade === "easy") {
    card.box = Math.min(card.box + 2, BOX_INTERVALS_DAYS.length - 1);
  }
  const days = BOX_INTERVALS_DAYS[card.box];
  const nextDate = new Date();
  nextDate.setDate(nextDate.getDate() + days);
  card.due = nextDate.toISOString().slice(0, 10);

  updateStreak();
  saveState();

  studyIndex++;
  renderStudyCard();
}

function updateStreak() {
  const t = todayStr();
  if (state.lastStudyDate === t) return;
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const y = yesterday.toISOString().slice(0, 10);
  if (state.lastStudyDate === y) {
    state.streak += 1;
  } else {
    state.streak = 1;
  }
  state.lastStudyDate = t;
}

document.getElementById("study-back").addEventListener("click", renderHome);

// ===== TTS (発音を聞く) =====
let spanishVoice = null;
function pickVoice() {
  const voices = speechSynthesis.getVoices();
  spanishVoice =
    voices.find((v) => v.lang === "es-ES") ||
    voices.find((v) => v.lang && v.lang.startsWith("es")) ||
    null;
}
if ("speechSynthesis" in window) {
  pickVoice();
  speechSynthesis.onvoiceschanged = pickVoice;
}

function speak(text) {
  if (!("speechSynthesis" in window)) {
    showToast("この端末は音声読み上げに対応していません");
    return;
  }
  speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = "es-ES";
  if (spanishVoice) utter.voice = spanishVoice;
  utter.rate = 0.9;
  speechSynthesis.speak(utter);
}

// ===== 発音チェック (Speech Recognition) =====
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognizer = null;
if (SpeechRecognition) {
  recognizer = new SpeechRecognition();
  recognizer.lang = "es-ES";
  recognizer.interimResults = false;
  recognizer.maxAlternatives = 3;
}

function normalize(str) {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // アクセント除去
    .replace(/[¿?¡!.,]/g, "")
    .trim();
}

document.getElementById("mic-btn").addEventListener("click", () => {
  const card = studyQueue[studyIndex];
  if (!card) return;
  if (!recognizer) {
    showToast("このブラウザは発音チェックに対応していません(Chromeを推奨)");
    return;
  }
  const btn = document.getElementById("mic-btn");
  const resultEl = document.getElementById("mic-result");
  btn.classList.add("listening");
  btn.textContent = "🎙️ 聞き取り中...";
  resultEl.textContent = "";
  resultEl.className = "mic-result";

  recognizer.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    const target = normalize(card.es);
    const heard = normalize(transcript);
    const match = heard === target || heard.includes(target) || target.includes(heard);
    resultEl.textContent = match ? `✓ 聞き取れました: "${transcript}"` : `✗ 認識結果: "${transcript}"`;
    resultEl.className = "mic-result " + (match ? "ok" : "no");
  };
  recognizer.onerror = (event) => {
    resultEl.textContent = "エラー: マイクを確認してください";
    resultEl.className = "mic-result no";
  };
  recognizer.onend = () => {
    btn.classList.remove("listening");
    btn.textContent = "🎤 発音チェック";
  };
  try {
    recognizer.start();
  } catch (e) {
    // 既に開始中の場合など
  }
});

// ===== カード管理画面 =====
function openManage(deckId) {
  currentDeckId = deckId;
  const deck = state.decks.find((d) => d.id === deckId);
  document.getElementById("manage-deck-name").textContent = deck.name;
  renderManageList();
  showScreen("manage");
}

function renderManageList() {
  const deck = state.decks.find((d) => d.id === currentDeckId);
  const list = document.getElementById("manage-list");
  list.innerHTML = "";
  deck.cards.forEach((card) => {
    const el = document.createElement("div");
    el.className = "manage-item";
    el.innerHTML = `
      <div>
        <div class="manage-item-es">${escapeHtml(card.es)}</div>
        <div class="manage-item-ja">${escapeHtml(card.ja)}</div>
      </div>
      <button class="manage-item-edit" data-id="${card.id}">✎</button>
    `;
    el.querySelector(".manage-item-edit").addEventListener("click", () => openCardModal(card.id));
    list.appendChild(el);
  });
}

document.getElementById("manage-back").addEventListener("click", renderHome);
document.getElementById("manage-add").addEventListener("click", () => openCardModal(null));

// ===== カード追加/編集モーダル =====
const modalOverlay = document.getElementById("modal-overlay");
function openCardModal(cardId) {
  currentEditCardId = cardId;
  const deck = state.decks.find((d) => d.id === currentDeckId);
  const deleteBtn = document.getElementById("modal-delete");
  if (cardId) {
    const card = deck.cards.find((c) => c.id === cardId);
    document.getElementById("modal-title").textContent = "カードを編集";
    document.getElementById("modal-es").value = card.es;
    document.getElementById("modal-ja").value = card.ja;
    deleteBtn.classList.remove("hidden");
  } else {
    document.getElementById("modal-title").textContent = "カードを追加";
    document.getElementById("modal-es").value = "";
    document.getElementById("modal-ja").value = "";
    deleteBtn.classList.add("hidden");
  }
  modalOverlay.classList.remove("hidden");
}

document.getElementById("modal-cancel").addEventListener("click", () => modalOverlay.classList.add("hidden"));

document.getElementById("modal-save").addEventListener("click", () => {
  const es = document.getElementById("modal-es").value.trim();
  const ja = document.getElementById("modal-ja").value.trim();
  if (!es || !ja) {
    showToast("両方の欄を入力してください");
    return;
  }
  const deck = state.decks.find((d) => d.id === currentDeckId);
  if (currentEditCardId) {
    const card = deck.cards.find((c) => c.id === currentEditCardId);
    card.es = es;
    card.ja = ja;
  } else {
    deck.cards.push(makeCard(uid(), es, ja));
  }
  saveState();
  renderManageList();
  modalOverlay.classList.add("hidden");
});

document.getElementById("modal-delete").addEventListener("click", () => {
  const deck = state.decks.find((d) => d.id === currentDeckId);
  deck.cards = deck.cards.filter((c) => c.id !== currentEditCardId);
  saveState();
  renderManageList();
  modalOverlay.classList.add("hidden");
});

// ===== 新規デッキ =====
const deckModalOverlay = document.getElementById("deck-modal-overlay");
document.getElementById("new-deck-btn").addEventListener("click", () => {
  document.getElementById("deck-modal-name").value = "";
  deckModalOverlay.classList.remove("hidden");
});
document.getElementById("deck-modal-cancel").addEventListener("click", () => deckModalOverlay.classList.add("hidden"));
document.getElementById("deck-modal-save").addEventListener("click", () => {
  const name = document.getElementById("deck-modal-name").value.trim();
  if (!name) return;
  state.decks.push({ id: uid(), name, icon: "📗", cards: [] });
  saveState();
  deckModalOverlay.classList.add("hidden");
  renderHome();
});

// ===== 設定画面 =====
document.getElementById("settings-back").addEventListener("click", renderHome);

document.getElementById("export-btn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `mi-espanol-backup-${todayStr()}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

document.getElementById("import-file").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const imported = JSON.parse(reader.result);
      if (!imported.decks) throw new Error("invalid format");
      state = imported;
      saveState();
      showToast("インポートしました");
      renderHome();
    } catch (err) {
      showToast("読み込みに失敗しました");
    }
  };
  reader.readAsText(file);
  e.target.value = "";
});

document.getElementById("reset-btn").addEventListener("click", () => {
  if (!confirm("すべてのカードの学習進捗(復習日・熟練度)をリセットします。よろしいですか?")) return;
  state.decks.forEach((deck) => {
    deck.cards.forEach((card) => {
      card.box = 0;
      card.due = todayStr();
    });
  });
  state.streak = 0;
  state.lastStudyDate = null;
  saveState();
  showToast("リセットしました");
  renderHome();
});

// ===== トースト =====
let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 2200);
}

// ===== Service Worker =====
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}

// ===== 初期化 =====
renderHome();
