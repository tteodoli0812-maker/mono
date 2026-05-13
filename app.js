const STORAGE_KEY = "mono-budget-state-v3";
const BACKUP_STORAGE_KEY = "mono-budget-state-backup-v1";
const OLD_KEYS = ["mono-budget-state-v2", "ddungddang-budget-state-v1"];

function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function clone(value) {
  if (globalThis.structuredClone) return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

const defaultCategories = [
  { id: "cat-food", name: "식비", color: "#20211e" },
  { id: "cat-life", name: "생활", color: "#3f423d" },
  { id: "cat-move", name: "교통", color: "#686a64" },
  { id: "cat-income", name: "수입", color: "#9b9b9b" },
];

const fallbackState = {
  initialBalance: 0,
  categories: defaultCategories,
  transactions: [],
  fixedExpenses: [],
  plannedExpenses: [],
  settings: {
    characterEnabled: true,
    theme: "mono",
  },
};

const todayISO = () => {
  const date = new Date();
  const timezoneOffset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - timezoneOffset).toISOString().slice(0, 10);
};
const monthKey = () => todayISO().slice(0, 7);
const money = new Intl.NumberFormat("ko-KR", {
  maximumFractionDigits: 0,
});

let state = loadState();
let editingTransactionId = null;
let editingFixedId = null;
let editingCategoryId = null;
let editingPlanId = null;
let currentPlanView = "open";
let pendingFixedPostId = null;
let selectedRecordScope = "all";
let activeTab = "records";
let previousMainTab = "records";
let draggedTransactionId = null;
let pointerTransactionDrag = null;

const littlemanMotion = {
  x: -150,
  y: 0,
  vx: 0,
  vy: 0,
  targetX: -150,
  targetY: 0,
  lastTime: 0,
  waitUntil: 0,
  nextMoodAt: 0,
  mood: "idle",
  drag: null,
  wasDragged: false,
  entered: false,
};

const words = ["mono", "save", "spend", "check", "done", "wait", "low", "good", "plan", "soft"];
const chatLines = [
  "money check",
  "spend note",
  "save good",
  "list check",
  "fixed watch",
  "balance low",
  "plan done",
  "slow okay",
  "coin count",
  "budget soft",
  "today spend",
  "note now",
  "wallet calm",
  "small save",
  "big careful",
  "tiny step",
  "cash flow",
  "receipt time",
  "month watch",
  "pay day",
  "category sort",
  "file open",
  "record neat",
  "no rush",
  "good habit",
  "check soon",
  "fixed once",
  "balance safe",
  "spend slow",
  "save mode",
  "plan first",
  "done nice",
  "weather nice",
  "water sip",
  "stretch time",
  "walk slow",
  "coffee break",
  "tea warm",
  "snack maybe",
  "music on",
  "rest good",
  "deep breath",
  "window light",
  "desk clean",
  "sleep soon",
  "phone down",
  "tiny joy",
  "soft day",
  "hello friend",
  "mood check",
  "cloud watch",
  "sun warm",
  "night calm",
  "today okay",
  "little smile",
  "brain rest",
];

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const field = (form, name) => form.elements.namedItem(name);

const elements = {
  initialBalance: $("#initialBalance"),
  currentBalance: $("#currentBalance"),
  monthIncome: $("#monthIncome"),
  monthExpense: $("#monthExpense"),
  plannedTotal: $("#plannedTotal"),
  projectedBalance: $("#projectedBalance"),
  transactionForm: $("#transactionForm"),
  transactionFormTitle: $("#transactionFormTitle"),
  cancelTransactionEdit: $("#cancelTransactionEdit"),
  recordFolders: $("#recordFolders"),
  recordScopeTitle: $("#recordScopeTitle"),
  transactionList: $("#transactionList"),
  recordFilter: $("#recordFilter"),
  planForm: $("#planForm"),
  planFormTitle: $("#planFormTitle"),
  cancelPlanEdit: $("#cancelPlanEdit"),
  planList: $("#planList"),
  planTotalSummary: $("#planTotalSummary"),
  fixedForm: $("#fixedForm"),
  fixedFormTitle: $("#fixedFormTitle"),
  cancelFixedEdit: $("#cancelFixedEdit"),
  fixedList: $("#fixedList"),
  fixedCount: $("#fixedCount"),
  fixedTotalSummary: $("#fixedTotalSummary"),
  categoryForm: $("#categoryForm"),
  categoryFormTitle: $("#categoryFormTitle"),
  cancelCategoryEdit: $("#cancelCategoryEdit"),
  categoryList: $("#categoryList"),
  categoryCount: $("#categoryCount"),
  littleman: $("#littleman"),
  littlemanButton: $("#littlemanButton"),
  speechBubble: $("#speechBubble"),
  characterToggle: $("#characterToggle"),
  closeSettingsButton: $("#closeSettingsButton"),
  fixedConfirmModal: $("#fixedConfirmModal"),
  fixedConfirmText: $("#fixedConfirmText"),
  fixedConfirmCancel: $("#fixedConfirmCancel"),
  fixedConfirmOk: $("#fixedConfirmOk"),
};

function loadState() {
  const stored =
    localStorage.getItem(STORAGE_KEY) ??
    localStorage.getItem(BACKUP_STORAGE_KEY) ??
    OLD_KEYS.map((key) => localStorage.getItem(key)).find(Boolean);
  if (!stored) return clone(fallbackState);

  try {
    const parsed = JSON.parse(stored);
    return {
      ...clone(fallbackState),
      ...parsed,
      categories: parsed.categories?.length ? parsed.categories : clone(defaultCategories),
      transactions: parsed.transactions ?? [],
      fixedExpenses: parsed.fixedExpenses ?? [],
      plannedExpenses: parsed.plannedExpenses ?? [],
      settings: {
        ...clone(fallbackState.settings),
        ...(parsed.settings ?? {}),
      },
    };
  } catch {
    return clone(fallbackState);
  }
}

function saveState() {
  const serialized = JSON.stringify(state);
  localStorage.setItem(STORAGE_KEY, serialized);
  localStorage.setItem(BACKUP_STORAGE_KEY, serialized);
}

function isCharacterEnabled() {
  return state.settings?.characterEnabled !== false;
}

function currentTheme() {
  return state.settings?.theme || fallbackState.settings.theme;
}

function applyTheme() {
  document.documentElement.dataset.theme = currentTheme();
  $$("[data-theme-choice]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.themeChoice === currentTheme());
  });
}

function formatMoney(value) {
  return `${money.format(Number(value) || 0)}원`;
}

function transactionRank(item) {
  return Number.isFinite(Number(item.sortOrder)) ? Number(item.sortOrder) : Number.MAX_SAFE_INTEGER;
}

function nextTopSortOrder() {
  const ranks = state.transactions.map((item) => Number(item.sortOrder)).filter(Number.isFinite);
  return ranks.length ? Math.min(...ranks) - 1 : 1;
}

function sortTransactions(a, b) {
  const rankDiff = transactionRank(a) - transactionRank(b);
  if (rankDiff !== 0) return rankDiff;
  return `${b.date}${b.createdAt}`.localeCompare(`${a.date}${a.createdAt}`);
}

function ensureTransactionOrder() {
  const hasMissingOrder = state.transactions.some((item) => !Number.isFinite(Number(item.sortOrder)));
  if (!hasMissingOrder) return;

  state.transactions = [...state.transactions].sort(sortTransactions).map((item, index) => ({
    ...item,
    sortOrder: Number.isFinite(Number(item.sortOrder)) ? Number(item.sortOrder) : index + 1,
  }));
  saveState();
}

function getCategory(id) {
  return state.categories.find((category) => category.id === id);
}

function totals() {
  const currentMonth = monthKey();
  const monthTransactions = state.transactions.filter((item) => item.date?.startsWith(currentMonth));
  const monthIncome = monthTransactions
    .filter((item) => item.type === "income")
    .reduce((sum, item) => sum + Number(item.amount), 0);
  const monthExpense = monthTransactions
    .filter((item) => item.type === "expense")
    .reduce((sum, item) => sum + Number(item.amount), 0);
  const allIncome = state.transactions
    .filter((item) => item.type === "income")
    .reduce((sum, item) => sum + Number(item.amount), 0);
  const allExpense = state.transactions
    .filter((item) => item.type === "expense")
    .reduce((sum, item) => sum + Number(item.amount), 0);
  const fixedTotal = state.fixedExpenses
    .filter((item) => item.active)
    .reduce((sum, item) => sum + Number(item.amount), 0);
  const plannedTotal = state.plannedExpenses
    .filter((item) => !item.completed)
    .reduce((sum, item) => sum + Number(item.amount), 0);
  const balance = Number(state.initialBalance) + allIncome - allExpense;

  return {
    monthIncome,
    monthExpense,
    fixedTotal,
    plannedTotal,
    balance,
    projectedBalance: balance - fixedTotal - plannedTotal,
  };
}

function render() {
  applyTheme();
  const summary = totals();
  reconcileFixedPosts();
  elements.initialBalance.value = state.initialBalance || "";
  elements.currentBalance.textContent = formatMoney(summary.balance);
  elements.monthIncome.textContent = formatMoney(summary.monthIncome);
  elements.monthExpense.textContent = formatMoney(summary.monthExpense);
  elements.plannedTotal.textContent = formatMoney(summary.plannedTotal);
  elements.projectedBalance.textContent = formatMoney(summary.projectedBalance);
  elements.fixedCount.textContent = `${state.fixedExpenses.length}개`;
  elements.categoryCount.textContent = `${state.categories.length}개`;
  if (elements.characterToggle) elements.characterToggle.checked = isCharacterEnabled();
  elements.littleman.classList.toggle("is-disabled", !isCharacterEnabled());
  if (!isCharacterEnabled()) elements.speechBubble.classList.remove("is-visible");

  renderCategoryOptions();
  renderRecordFolders();
  renderTransactions();
  renderPlans();
  renderFixedExpenses();
  renderCategories();
}

function reconcileFixedPosts() {
  let changed = false;
  state.fixedExpenses = state.fixedExpenses.map((fixedExpense) => {
    if (!fixedExpense.lastPostedMonth) return fixedExpense;

    const linkedTransaction = state.transactions.find((transaction) => transaction.id === fixedExpense.lastPostedTransactionId);
    if (linkedTransaction) return fixedExpense;

    const inferredTransaction = state.transactions.find(
      (transaction) =>
        transaction.type === "expense" &&
        transaction.date?.startsWith(fixedExpense.lastPostedMonth) &&
        Number(transaction.amount) === Number(fixedExpense.amount) &&
        transaction.memo === fixedExpense.name,
    );

    if (inferredTransaction) {
      changed = true;
      state.transactions = state.transactions.map((transaction) =>
        transaction.id === inferredTransaction.id ? { ...transaction, sourceFixedId: fixedExpense.id } : transaction,
      );
      return { ...fixedExpense, lastPostedTransactionId: inferredTransaction.id };
    }

    changed = true;
    return { ...fixedExpense, lastPostedMonth: null, lastPostedTransactionId: null };
  });

  if (changed) saveState();
}

function renderCategoryOptions() {
  const options = state.categories
    .map((category) => `<option value="${category.id}">${escapeHtml(category.name)}</option>`)
    .join("");

  $$("select[name='categoryId']").forEach((select) => {
    const previousValue = select.value;
    select.innerHTML = options || `<option value="">카테고리를 먼저 추가하세요</option>`;
    if (state.categories.some((category) => category.id === previousValue)) select.value = previousValue;
    select.disabled = state.categories.length === 0;
  });
}

function getVisibleTransactions() {
  const filter = elements.recordFilter.value;
  return state.transactions
    .filter((item) => filter === "all" || item.type === filter)
    .filter((item) => {
      if (selectedRecordScope === "all") return true;
      if (selectedRecordScope === "uncategorized") return !item.categoryId;
      return item.categoryId === selectedRecordScope;
    })
    .sort(sortTransactions);
}

function renderTransactions() {
  ensureTransactionOrder();
  const transactions = getVisibleTransactions();

  if (!transactions.length) {
    elements.transactionList.innerHTML = emptyMarkup("기록이 비어 있어요", "수입이나 지출을 저장하면 여기에 쌓입니다.");
    return;
  }

  elements.transactionList.innerHTML = transactions
    .map((item) => {
      const category = getCategory(item.categoryId);
      const sign = item.type === "income" ? "+" : "-";
      const label = item.type === "income" ? "수입" : "지출";
      return `
        <article class="record-item" draggable="true" data-transaction-id="${item.id}">
          <button class="drag-handle" type="button" aria-label="기록 순서 이동" title="드래그해서 순서 변경">::</button>
          <span class="category-dot" style="background:${category?.color ?? "var(--indigo)"}"></span>
          <div class="item-main">
            <strong>${escapeHtml(item.memo || category?.name || "미분류")}</strong>
            <span>${item.date} · ${escapeHtml(category?.name ?? "미분류")} · ${label}</span>
            <div class="actions">
              <button class="action-button" type="button" data-edit-transaction="${item.id}">수정</button>
              <button class="action-button danger" type="button" data-delete-transaction="${item.id}">삭제</button>
            </div>
          </div>
          <span class="amount ${item.type}">${sign}${formatMoney(item.amount)}</span>
        </article>
      `;
    })
    .join("");
}

function renderRecordFolders() {
  const filter = elements.recordFilter.value;
  const filteredTransactions = state.transactions.filter((item) => filter === "all" || item.type === filter);
  const scopeExists =
    selectedRecordScope === "all" ||
    selectedRecordScope === "uncategorized" ||
    state.categories.some((category) => category.id === selectedRecordScope);
  if (!scopeExists) selectedRecordScope = "all";
  const countFor = (categoryId) =>
    filteredTransactions.filter((item) => (categoryId === "uncategorized" ? !item.categoryId : item.categoryId === categoryId))
      .length;
  const totalCount = filteredTransactions.length;
  const uncategorizedCount = countFor("uncategorized");
  const activeCategory = getCategory(selectedRecordScope);
  elements.recordScopeTitle.textContent =
    selectedRecordScope === "all" ? "전체 파일" : selectedRecordScope === "uncategorized" ? "미분류 파일" : `${activeCategory?.name ?? "파일"} 파일`;

  const folders = [
    { id: "all", name: "전체", count: totalCount, color: "var(--indigo)" },
    ...state.categories.map((category) => ({
      id: category.id,
      name: category.name,
      count: countFor(category.id),
      color: category.color,
    })),
  ];

  if (uncategorizedCount) {
    folders.push({ id: "uncategorized", name: "미분류", count: uncategorizedCount, color: "var(--grey)" });
  }

  elements.recordFolders.innerHTML = folders
    .map(
      (folder) => `
        <button class="record-folder ${selectedRecordScope === folder.id ? "is-active" : ""}" type="button" data-record-scope="${folder.id}">
          <span class="folder-tab" style="background:${folder.color}"></span>
          <strong>${escapeHtml(folder.name)}</strong>
          <small>${folder.count}개</small>
        </button>
      `,
    )
    .join("");
}

function renderPlans() {
  const openTotal = state.plannedExpenses
    .filter((item) => !item.completed)
    .reduce((sum, item) => sum + Number(item.amount), 0);
  const doneTotal = state.plannedExpenses
    .filter((item) => item.completed)
    .reduce((sum, item) => sum + Number(item.amount), 0);
  if (elements.planTotalSummary) {
    elements.planTotalSummary.innerHTML = `
      <span>남은 예정 <strong>${formatMoney(openTotal)}</strong></span>
      <span>완료 누적 <strong>${formatMoney(doneTotal)}</strong></span>
    `;
  }

  const plans = state.plannedExpenses
    .filter((item) => currentPlanView === "all" || (currentPlanView === "done" ? item.completed : !item.completed))
    .sort((a, b) => `${a.completed}${a.date}${a.createdAt}`.localeCompare(`${b.completed}${b.date}${b.createdAt}`));

  if (!plans.length) {
    const message =
      currentPlanView === "done"
        ? ["완료된 지출이 없어요", "체크한 예정 지출이 여기에 모입니다."]
        : ["예정 지출이 없어요", "살 것과 낼 돈을 미리 적고 완료하면 체크하세요."];
    elements.planList.innerHTML = emptyMarkup(message[0], message[1]);
    return;
  }

  elements.planList.innerHTML = plans
    .map((item) => {
      const category = getCategory(item.categoryId);
      return `
        <article class="plan-item ${item.completed ? "is-done" : ""}">
          <label class="plan-check">
            <input type="checkbox" ${item.completed ? "checked" : ""} data-toggle-plan="${item.id}" />
            <span></span>
          </label>
          <div class="item-main">
            <strong>${escapeHtml(item.name)}</strong>
            <span>${item.date} · ${escapeHtml(category?.name ?? "미분류")}</span>
            <div class="actions">
              <button class="action-button" type="button" data-edit-plan="${item.id}">수정</button>
              <button class="action-button danger" type="button" data-delete-plan="${item.id}">삭제</button>
            </div>
          </div>
          <span class="amount expense">${formatMoney(item.amount)}</span>
        </article>
      `;
    })
    .join("");
}

function renderFixedExpenses() {
  const items = [...state.fixedExpenses].sort((a, b) => Number(a.dueDay) - Number(b.dueDay));
  const currentMonth = monthKey();
  const activeTotal = state.fixedExpenses.filter((item) => item.active).reduce((sum, item) => sum + Number(item.amount), 0);
  const allTotal = state.fixedExpenses.reduce((sum, item) => sum + Number(item.amount), 0);
  if (elements.fixedTotalSummary) {
    elements.fixedTotalSummary.innerHTML = `
      <span>이번 달 예상 <strong>${formatMoney(activeTotal)}</strong></span>
      <span>전체 반복 <strong>${formatMoney(allTotal)}</strong></span>
    `;
  }

  if (!items.length) {
    elements.fixedList.innerHTML = emptyMarkup("고정지출이 없어요", "월세, 구독료처럼 반복되는 지출을 따로 관리하세요.");
    return;
  }

  elements.fixedList.innerHTML = items
    .map((item) => {
      const category = getCategory(item.categoryId);
      const linkedTransactionExists =
        item.lastPostedTransactionId &&
        state.transactions.some((transaction) => transaction.id === item.lastPostedTransactionId);
      const alreadyPosted = item.lastPostedMonth === currentMonth && (!item.lastPostedTransactionId || linkedTransactionExists);
      return `
        <article class="fixed-item">
          <div class="item-main">
            <strong>${escapeHtml(item.name)}</strong>
            <span>매월 ${item.dueDay}일 · ${escapeHtml(category?.name ?? "미분류")} · ${item.active ? "예상 포함" : "예상 제외"}</span>
            <div class="item-meta">${formatMoney(item.amount)}</div>
          </div>
          <div class="actions">
            <button class="action-button good" type="button" data-post-fixed="${item.id}" ${alreadyPosted ? "disabled" : ""}>
              ${alreadyPosted ? "이번달 완료" : "이번달 반영"}
            </button>
            <button class="action-button" type="button" data-edit-fixed="${item.id}">수정</button>
            <button class="action-button danger" type="button" data-delete-fixed="${item.id}">삭제</button>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderCategories() {
  if (!state.categories.length) {
    elements.categoryList.innerHTML = emptyMarkup("카테고리가 없어요", "새 카테고리를 추가하면 기록을 분류할 수 있습니다.");
    return;
  }

  elements.categoryList.innerHTML = state.categories
    .map((category) => {
      const usage =
        state.transactions.filter((item) => item.categoryId === category.id).length +
        state.plannedExpenses.filter((item) => item.categoryId === category.id).length;
      return `
        <article class="category-item">
          <div class="item-main">
            <strong><span class="inline-dot" style="background:${category.color}"></span>${escapeHtml(category.name)}</strong>
            <span>사용 ${usage}개</span>
          </div>
          <div class="actions">
            <button class="action-button" type="button" data-edit-category="${category.id}">수정</button>
            <button class="action-button danger" type="button" data-delete-category="${category.id}">삭제</button>
          </div>
        </article>
      `;
    })
    .join("");
}

function emptyMarkup(title, text) {
  return `
    <div class="empty-state">
      <strong>${title}</strong>
      <span>${text}</span>
    </div>
  `;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function getFormData(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function hasCategories() {
  if (state.categories.length) return true;
  speak("need");
  return false;
}

function resetTransactionForm() {
  editingTransactionId = null;
  elements.transactionForm.reset();
  field(elements.transactionForm, "date").value = todayISO();
  elements.transactionFormTitle.textContent = "새 기록";
  elements.cancelTransactionEdit.classList.add("hidden");
  elements.transactionForm.querySelector("button[type='submit']").textContent = "기록 저장";
  renderCategoryOptions();
}

function resetPlanForm() {
  editingPlanId = null;
  elements.planForm.reset();
  field(elements.planForm, "date").value = todayISO();
  elements.planFormTitle.textContent = "예정 지출";
  elements.cancelPlanEdit.classList.add("hidden");
  elements.planForm.querySelector("button[type='submit']").textContent = "체크리스트 저장";
  renderCategoryOptions();
}

function resetFixedForm() {
  editingFixedId = null;
  elements.fixedForm.reset();
  field(elements.fixedForm, "active").checked = true;
  elements.fixedFormTitle.textContent = "고정지출";
  elements.cancelFixedEdit.classList.add("hidden");
  elements.fixedForm.querySelector("button[type='submit']").textContent = "고정지출 저장";
  renderCategoryOptions();
}

function resetCategoryForm() {
  editingCategoryId = null;
  elements.categoryForm.reset();
  field(elements.categoryForm, "color").value = "#20211e";
  elements.categoryFormTitle.textContent = "카테고리";
  elements.cancelCategoryEdit.classList.add("hidden");
  elements.categoryForm.querySelector("button[type='submit']").textContent = "카테고리 저장";
}

function saveTransaction(event) {
  event.preventDefault();
  if (!hasCategories()) return;
  const data = getFormData(elements.transactionForm);
  const existingTransaction = editingTransactionId
    ? state.transactions.find((item) => item.id === editingTransactionId)
    : null;
  const transaction = {
    id: editingTransactionId ?? uid(),
    type: data.type,
    amount: Number(data.amount),
    categoryId: data.categoryId,
    date: data.date,
    memo: data.memo.trim(),
    createdAt: existingTransaction?.createdAt ?? Date.now(),
    sortOrder: existingTransaction?.sortOrder ?? nextTopSortOrder(),
    sourceFixedId: existingTransaction?.sourceFixedId,
  };

  if (editingTransactionId) {
    state.transactions = state.transactions.map((item) => (item.id === editingTransactionId ? transaction : item));
    speak("edit");
  } else {
    state.transactions.push(transaction);
    speak(transaction.type === "income" ? "earn" : "spend");
  }

  saveState();
  resetTransactionForm();
  render();
  celebrate();
}

function savePlan(event) {
  event.preventDefault();
  if (!hasCategories()) return;
  const data = getFormData(elements.planForm);
  const existing = state.plannedExpenses.find((item) => item.id === editingPlanId);
  const plan = {
    id: editingPlanId ?? uid(),
    name: data.name.trim(),
    amount: Number(data.amount),
    categoryId: data.categoryId,
    date: data.date,
    completed: existing?.completed ?? false,
    completedAt: existing?.completedAt ?? null,
    transactionId: existing?.transactionId ?? null,
    createdAt: existing?.createdAt ?? Date.now(),
  };

  state.plannedExpenses = editingPlanId
    ? state.plannedExpenses.map((item) => (item.id === editingPlanId ? plan : item))
    : [...state.plannedExpenses, plan];

  if (plan.completed && plan.transactionId) syncPlanTransaction(plan);

  saveState();
  resetPlanForm();
  render();
  speak("plan");
}

function saveFixedExpense(event) {
  event.preventDefault();
  if (!hasCategories()) return;
  const data = getFormData(elements.fixedForm);
  const fixedExpense = {
    id: editingFixedId ?? uid(),
    name: data.name.trim(),
    amount: Number(data.amount),
    categoryId: data.categoryId,
    dueDay: Math.min(31, Math.max(1, Number(data.dueDay))),
    active: data.active === "on",
    lastPostedMonth: editingFixedId
      ? state.fixedExpenses.find((item) => item.id === editingFixedId)?.lastPostedMonth ?? null
      : null,
    lastPostedTransactionId: editingFixedId
      ? state.fixedExpenses.find((item) => item.id === editingFixedId)?.lastPostedTransactionId ?? null
      : null,
  };

  state.fixedExpenses = editingFixedId
    ? state.fixedExpenses.map((item) => (item.id === editingFixedId ? fixedExpense : item))
    : [...state.fixedExpenses, fixedExpense];

  saveState();
  resetFixedForm();
  render();
  speak("fixed");
}

function saveCategory(event) {
  event.preventDefault();
  const data = getFormData(elements.categoryForm);
  const name = data.name.trim();
  if (!name) return;

  if (editingCategoryId) {
    state.categories = state.categories.map((category) =>
      category.id === editingCategoryId ? { ...category, name, color: data.color } : category,
    );
    speak("edit");
  } else {
    state.categories.push({ id: uid(), name, color: data.color });
    speak("new");
  }

  saveState();
  resetCategoryForm();
  render();
}

function handleListClick(event) {
  const checkbox = event.target.closest("input[data-toggle-plan]");
  if (checkbox) {
    togglePlan(checkbox.dataset.togglePlan, checkbox.checked);
    return;
  }

  const button = event.target.closest("button");
  if (!button) return;

  if (button.dataset.recordScope) {
    selectedRecordScope = button.dataset.recordScope;
    renderRecordFolders();
    renderTransactions();
    speak("file");
    return;
  }

  if (button.dataset.editTransaction) editTransaction(button.dataset.editTransaction);
  if (button.dataset.deleteTransaction) deleteTransaction(button.dataset.deleteTransaction);
  if (button.dataset.editPlan) editPlan(button.dataset.editPlan);
  if (button.dataset.deletePlan) deletePlan(button.dataset.deletePlan);
  if (button.dataset.editFixed) editFixed(button.dataset.editFixed);
  if (button.dataset.deleteFixed) deleteFixed(button.dataset.deleteFixed);
  if (button.dataset.postFixed) postFixed(button.dataset.postFixed);
  if (button.dataset.editCategory) editCategory(button.dataset.editCategory);
  if (button.dataset.deleteCategory) deleteCategory(button.dataset.deleteCategory);
}

function editTransaction(id) {
  const item = state.transactions.find((transaction) => transaction.id === id);
  if (!item) return;
  editingTransactionId = id;
  field(elements.transactionForm, "type").value = item.type;
  field(elements.transactionForm, "amount").value = item.amount;
  field(elements.transactionForm, "categoryId").value = item.categoryId;
  field(elements.transactionForm, "date").value = item.date;
  field(elements.transactionForm, "memo").value = item.memo;
  elements.transactionFormTitle.textContent = "기록 수정";
  elements.cancelTransactionEdit.classList.remove("hidden");
  elements.transactionForm.querySelector("button[type='submit']").textContent = "수정 저장";
  elements.transactionForm.scrollIntoView({ behavior: "smooth", block: "start" });
  speak("edit");
}

function deleteTransaction(id) {
  const transaction = state.transactions.find((item) => item.id === id);
  state.transactions = state.transactions.filter((transaction) => transaction.id !== id);
  state.plannedExpenses = state.plannedExpenses.map((plan) =>
    plan.transactionId === id ? { ...plan, completed: false, completedAt: null, transactionId: null } : plan,
  );
  if (transaction?.sourceFixedId) {
    const transactionMonth = transaction.date?.slice(0, 7);
    state.fixedExpenses = state.fixedExpenses.map((fixedExpense) => {
      const isLinked = fixedExpense.lastPostedTransactionId === id || fixedExpense.id === transaction.sourceFixedId;
      const isSameMonth = fixedExpense.lastPostedMonth === transactionMonth;
      return isLinked && isSameMonth
        ? { ...fixedExpense, lastPostedMonth: null, lastPostedTransactionId: null }
        : fixedExpense;
    });
  }
  saveState();
  resetTransactionForm();
  render();
  speak("delete");
}

function editPlan(id) {
  const item = state.plannedExpenses.find((plan) => plan.id === id);
  if (!item) return;
  editingPlanId = id;
  field(elements.planForm, "name").value = item.name;
  field(elements.planForm, "amount").value = item.amount;
  field(elements.planForm, "categoryId").value = item.categoryId;
  field(elements.planForm, "date").value = item.date;
  elements.planFormTitle.textContent = "예정 지출 수정";
  elements.cancelPlanEdit.classList.remove("hidden");
  elements.planForm.querySelector("button[type='submit']").textContent = "수정 저장";
  elements.planForm.scrollIntoView({ behavior: "smooth", block: "start" });
  speak("edit");
}

function deletePlan(id) {
  state.plannedExpenses = state.plannedExpenses.filter((plan) => plan.id !== id);
  saveState();
  resetPlanForm();
  render();
  speak("delete");
}

function togglePlan(id, completed) {
  const plan = state.plannedExpenses.find((item) => item.id === id);
  if (!plan) return;

  if (completed) {
    const transactionId = plan.transactionId ?? uid();
    const updatedPlan = { ...plan, completed: true, completedAt: todayISO(), transactionId };
    state.plannedExpenses = state.plannedExpenses.map((item) => (item.id === id ? updatedPlan : item));
    syncPlanTransaction(updatedPlan);
    speak("done");
    celebrate();
  } else {
    state.transactions = state.transactions.filter((item) => item.id !== plan.transactionId);
    state.plannedExpenses = state.plannedExpenses.map((item) =>
      item.id === id ? { ...item, completed: false, completedAt: null, transactionId: null } : item,
    );
    speak("wait");
  }

  saveState();
  render();
}

function syncPlanTransaction(plan) {
  const transaction = {
    id: plan.transactionId,
    type: "expense",
    amount: Number(plan.amount),
    categoryId: plan.categoryId,
    date: plan.completedAt ?? todayISO(),
    memo: plan.name,
    createdAt: Date.now(),
    sortOrder: state.transactions.find((item) => item.id === plan.transactionId)?.sortOrder ?? nextTopSortOrder(),
    sourcePlanId: plan.id,
  };
  const exists = state.transactions.some((item) => item.id === plan.transactionId);
  state.transactions = exists
    ? state.transactions.map((item) => (item.id === plan.transactionId ? { ...item, ...transaction } : item))
    : [...state.transactions, transaction];
}

function editFixed(id) {
  const item = state.fixedExpenses.find((fixedExpense) => fixedExpense.id === id);
  if (!item) return;
  editingFixedId = id;
  field(elements.fixedForm, "name").value = item.name;
  field(elements.fixedForm, "amount").value = item.amount;
  field(elements.fixedForm, "categoryId").value = item.categoryId;
  field(elements.fixedForm, "dueDay").value = item.dueDay;
  field(elements.fixedForm, "active").checked = item.active;
  elements.fixedFormTitle.textContent = "고정지출 수정";
  elements.cancelFixedEdit.classList.remove("hidden");
  elements.fixedForm.querySelector("button[type='submit']").textContent = "수정 저장";
  elements.fixedForm.scrollIntoView({ behavior: "smooth", block: "start" });
  speak("edit");
}

function deleteFixed(id) {
  state.fixedExpenses = state.fixedExpenses.filter((fixedExpense) => fixedExpense.id !== id);
  saveState();
  resetFixedForm();
  render();
  speak("delete");
}

function postFixed(id) {
  const item = state.fixedExpenses.find((fixedExpense) => fixedExpense.id === id);
  if (!item) return;
  const currentMonth = monthKey();
  if (item.lastPostedMonth === currentMonth) {
    speak("done");
    renderFixedExpenses();
    return;
  }

  pendingFixedPostId = id;
  elements.fixedConfirmText.textContent = `${item.name} ${formatMoney(item.amount)}을(를) 이번 달 지출로 반영할까요?`;
  elements.fixedConfirmModal.classList.remove("hidden");
  elements.fixedConfirmOk.focus();
}

function confirmFixedPost() {
  const id = pendingFixedPostId;
  const item = state.fixedExpenses.find((fixedExpense) => fixedExpense.id === id);
  const currentMonth = monthKey();
  closeFixedConfirm();
  if (!item) return;
  if (item.lastPostedMonth === currentMonth) {
    speak("done");
    renderFixedExpenses();
    return;
  }
  const transactionId = uid();
  state.transactions.push({
    id: transactionId,
    type: "expense",
    amount: Number(item.amount),
    categoryId: item.categoryId,
    date: todayISO(),
    memo: item.name,
    createdAt: Date.now(),
    sortOrder: nextTopSortOrder(),
    sourceFixedId: item.id,
  });
  state.fixedExpenses = state.fixedExpenses.map((fixedExpense) =>
    fixedExpense.id === id
      ? { ...fixedExpense, lastPostedMonth: currentMonth, lastPostedTransactionId: transactionId }
      : fixedExpense,
  );
  saveState();
  render();
  celebrate();
  speak("done");
}

function closeFixedConfirm() {
  pendingFixedPostId = null;
  elements.fixedConfirmModal.classList.add("hidden");
}

function editCategory(id) {
  const category = getCategory(id);
  if (!category) return;
  editingCategoryId = id;
  field(elements.categoryForm, "name").value = category.name;
  field(elements.categoryForm, "color").value = category.color;
  elements.categoryFormTitle.textContent = "카테고리 수정";
  elements.cancelCategoryEdit.classList.remove("hidden");
  elements.categoryForm.querySelector("button[type='submit']").textContent = "수정 저장";
  elements.categoryForm.scrollIntoView({ behavior: "smooth", block: "start" });
  speak("edit");
}

function deleteCategory(id) {
  state.categories = state.categories.filter((category) => category.id !== id);
  if (selectedRecordScope === id) selectedRecordScope = "all";
  state.transactions = state.transactions.map((transaction) =>
    transaction.categoryId === id ? { ...transaction, categoryId: "" } : transaction,
  );
  state.fixedExpenses = state.fixedExpenses.map((fixedExpense) =>
    fixedExpense.categoryId === id ? { ...fixedExpense, categoryId: "" } : fixedExpense,
  );
  state.plannedExpenses = state.plannedExpenses.map((plan) =>
    plan.categoryId === id ? { ...plan, categoryId: "" } : plan,
  );
  saveState();
  resetCategoryForm();
  render();
  speak("delete");
}

function switchTab(tabName) {
  if (tabName === "settings" && activeTab !== "settings") {
    previousMainTab = activeTab;
  }
  if (tabName !== "settings") {
    previousMainTab = tabName;
  }
  activeTab = tabName;
  document.body.classList.toggle("settings-view", tabName === "settings");
  $$(".tab").forEach((tab) => tab.classList.toggle("is-active", tab.dataset.tab === tabName));
  $$(".settings-corner-button").forEach((button) => button.classList.toggle("is-active", tabName === "settings"));
  $$(".tab-panel").forEach((panel) => panel.classList.remove("is-active"));
  $(`#${tabName}Panel`).classList.add("is-active");
}

function setPlanView(view) {
  currentPlanView = view;
  $$("[data-plan-view]").forEach((item) => item.classList.toggle("is-active", item.dataset.planView === view));
  renderPlans();
}

function moveIdBefore(ids, sourceId, targetId) {
  if (!sourceId || !targetId || sourceId === targetId) return ids;
  const next = ids.filter((id) => id !== sourceId);
  const targetIndex = next.indexOf(targetId);
  if (targetIndex === -1) return ids;
  next.splice(targetIndex, 0, sourceId);
  return next;
}

function reorderVisibleTransactions(sourceId, targetId) {
  const visibleIds = getVisibleTransactions().map((item) => item.id);
  const nextVisibleIds = moveIdBefore(visibleIds, sourceId, targetId);
  if (nextVisibleIds.join("|") === visibleIds.join("|")) return;

  const visibleSet = new Set(visibleIds);
  const sortedIds = [...state.transactions].sort(sortTransactions).map((item) => item.id);
  let visibleIndex = 0;
  const nextSortedIds = sortedIds.map((id) => (visibleSet.has(id) ? nextVisibleIds[visibleIndex++] : id));
  const rankById = new Map(nextSortedIds.map((id, index) => [id, index + 1]));

  state.transactions = state.transactions.map((item) => ({
    ...item,
    sortOrder: rankById.get(item.id) ?? transactionRank(item),
  }));
  saveState();
  renderTransactions();
  speak("sort");
}

function clearRecordDropTargets() {
  $$(".record-item.is-drop-target").forEach((item) => item.classList.remove("is-drop-target"));
  $$(".record-item.is-dragging").forEach((item) => item.classList.remove("is-dragging"));
}

function bindTransactionDrag() {
  elements.transactionList.addEventListener("dragstart", (event) => {
    const item = event.target.closest(".record-item");
    if (!item) return;
    draggedTransactionId = item.dataset.transactionId;
    item.classList.add("is-dragging");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", draggedTransactionId);
  });

  elements.transactionList.addEventListener("dragover", (event) => {
    const item = event.target.closest(".record-item");
    if (!item || !draggedTransactionId || item.dataset.transactionId === draggedTransactionId) return;
    event.preventDefault();
    clearRecordDropTargets();
    item.classList.add("is-drop-target");
  });

  elements.transactionList.addEventListener("drop", (event) => {
    const item = event.target.closest(".record-item");
    event.preventDefault();
    if (item && draggedTransactionId) reorderVisibleTransactions(draggedTransactionId, item.dataset.transactionId);
    draggedTransactionId = null;
    clearRecordDropTargets();
  });

  elements.transactionList.addEventListener("dragend", () => {
    draggedTransactionId = null;
    clearRecordDropTargets();
  });

  elements.transactionList.addEventListener("pointerdown", (event) => {
    const handle = event.target.closest(".drag-handle");
    if (!handle) return;
    const item = handle.closest(".record-item");
    if (!item) return;
    pointerTransactionDrag = {
      sourceId: item.dataset.transactionId,
      targetId: null,
      pointerId: event.pointerId,
    };
    handle.setPointerCapture(event.pointerId);
    item.classList.add("is-dragging");
  });

  document.addEventListener("pointermove", (event) => {
    if (!pointerTransactionDrag || pointerTransactionDrag.pointerId !== event.pointerId) return;
    event.preventDefault();
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest(".record-item");
    if (!target || target.dataset.transactionId === pointerTransactionDrag.sourceId) return;
    clearRecordDropTargets();
    target.classList.add("is-drop-target");
    pointerTransactionDrag.targetId = target.dataset.transactionId;
  });

  document.addEventListener("pointerup", (event) => {
    if (!pointerTransactionDrag || pointerTransactionDrag.pointerId !== event.pointerId) return;
    const { sourceId, targetId } = pointerTransactionDrag;
    pointerTransactionDrag = null;
    clearRecordDropTargets();
    if (targetId) reorderVisibleTransactions(sourceId, targetId);
  });
}

function setCharacterEnabled(enabled) {
  state.settings = {
    ...clone(fallbackState.settings),
    ...(state.settings ?? {}),
    characterEnabled: enabled,
  };
  saveState();
  render();
  if (enabled) {
    const now = performance.now();
    if (!littlemanMotion.entered) {
      const bounds = getLittlemanBounds();
      littlemanMotion.x = -elements.littleman.offsetWidth - 20;
      littlemanMotion.y = Math.min(bounds.maxY, Math.max(bounds.minY, window.innerHeight * 0.62));
      littlemanMotion.lastTime = now;
      chooseLittlemanTarget(now);
    } else {
      littlemanMotion.waitUntil = now + 900;
      littlemanMotion.nextMoodAt = now + 1800;
    }
    speak("hello");
  }
}

function setTheme(theme) {
  const allowedThemes = new Set(["mono", "bordeaux", "indigo"]);
  if (!allowedThemes.has(theme)) return;
  state.settings = {
    ...clone(fallbackState.settings),
    ...(state.settings ?? {}),
    theme,
  };
  saveState();
  applyTheme();
  speak("theme");
}

function resetData() {
  if (!confirm("저장된 모든 데이터를 초기화할까요?")) return;
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(BACKUP_STORAGE_KEY);
  OLD_KEYS.forEach((key) => localStorage.removeItem(key));
  state = clone(fallbackState);
  resetTransactionForm();
  resetPlanForm();
  resetFixedForm();
  resetCategoryForm();
  render();
  speak("reset");
}

let speechTimer;

function speak(word) {
  if (!isCharacterEnabled()) return;
  const message = String(word || chatLines[Math.floor(Math.random() * chatLines.length)]).trim();
  elements.speechBubble.textContent = message || "mono";
  elements.speechBubble.classList.add("is-visible");
  clearTimeout(speechTimer);
  speechTimer = setTimeout(() => {
    elements.speechBubble.classList.remove("is-visible");
  }, 3400);
}

function celebrate() {
  if (!isCharacterEnabled()) return;
  elements.littleman.classList.add("is-celebrating");
  setTimeout(() => elements.littleman.classList.remove("is-celebrating"), 1300);
}

function getLittlemanBounds() {
  const characterWidth = elements.littleman.offsetWidth || 156;
  const characterHeight = elements.littleman.offsetHeight || 156;
  return {
    minX: 10,
    maxX: Math.max(10, window.innerWidth - characterWidth - 10),
    minY: 54,
    maxY: Math.max(120, window.innerHeight - characterHeight - 18),
  };
}

function chooseLittlemanTarget(now = performance.now()) {
  const bounds = getLittlemanBounds();
  if (!littlemanMotion.entered) {
    littlemanMotion.x = -elements.littleman.offsetWidth - 28;
    littlemanMotion.targetX = Math.min(bounds.maxX, 28);
    littlemanMotion.targetY = Math.min(bounds.maxY, Math.max(bounds.minY, window.innerHeight * 0.62));
    littlemanMotion.vx = 0;
    littlemanMotion.vy = 0;
    littlemanMotion.waitUntil = 0;
    littlemanMotion.mood = "walk";
    littlemanMotion.entered = true;
    littlemanMotion.nextMoodAt = now + 5600;
    return;
  }
  const stayStill = Math.random() < 0.38;

  if (stayStill) {
    littlemanMotion.targetX = littlemanMotion.x;
    littlemanMotion.targetY = littlemanMotion.y;
    littlemanMotion.waitUntil = now + 1800 + Math.random() * 2600;
    littlemanMotion.mood = "idle";
  } else {
    const range = Math.min(280, Math.max(120, window.innerWidth * 0.3));
    const nextX = littlemanMotion.x + (Math.random() * range - range / 2);
    const nextY = littlemanMotion.y + (Math.random() * range - range / 2);
    littlemanMotion.targetX = Math.round(Math.min(bounds.maxX, Math.max(bounds.minX, nextX)));
    littlemanMotion.targetY = Math.round(Math.min(bounds.maxY, Math.max(bounds.minY, nextY)));
    littlemanMotion.waitUntil = 0;
    littlemanMotion.mood = "walk";
  }

  littlemanMotion.nextMoodAt = now + 4800 + Math.random() * 4200;
}

function clampLittlemanToScreen() {
  const bounds = getLittlemanBounds();
  littlemanMotion.x = Math.min(bounds.maxX, Math.max(bounds.minX, littlemanMotion.x));
  littlemanMotion.y = Math.min(bounds.maxY, Math.max(bounds.minY, littlemanMotion.y));
  littlemanMotion.targetX = Math.min(bounds.maxX, Math.max(bounds.minX, littlemanMotion.targetX));
  littlemanMotion.targetY = Math.min(bounds.maxY, Math.max(bounds.minY, littlemanMotion.targetY));
}

function animateLittleman(now) {
  if (!isCharacterEnabled()) {
    littlemanMotion.lastTime = now;
    requestAnimationFrame(animateLittleman);
    return;
  }

  if (!littlemanMotion.lastTime) {
    const bounds = getLittlemanBounds();
    littlemanMotion.x = -elements.littleman.offsetWidth - 20;
    littlemanMotion.y = Math.min(bounds.maxY, Math.max(bounds.minY, window.innerHeight * 0.62));
    littlemanMotion.targetX = littlemanMotion.x;
    littlemanMotion.targetY = littlemanMotion.y;
    littlemanMotion.waitUntil = now + 10000;
    littlemanMotion.nextMoodAt = littlemanMotion.waitUntil;
    littlemanMotion.lastTime = now;
  }

  const delta = Math.min(48, now - littlemanMotion.lastTime) / 1000;
  littlemanMotion.lastTime = now;

  if (!littlemanMotion.drag) {
    const isWaiting = littlemanMotion.waitUntil && now < littlemanMotion.waitUntil;

    if (isWaiting) {
      littlemanMotion.vx *= Math.max(0, 1 - 10 * delta);
      littlemanMotion.vy *= Math.max(0, 1 - 10 * delta);
      littlemanMotion.mood = "idle";
    } else {
      if (littlemanMotion.waitUntil && now >= littlemanMotion.waitUntil) {
        littlemanMotion.waitUntil = 0;
        chooseLittlemanTarget(now);
      }

      let dx = littlemanMotion.targetX - littlemanMotion.x;
      let dy = littlemanMotion.targetY - littlemanMotion.y;
      let distance = Math.hypot(dx, dy);
      let speed = Math.hypot(littlemanMotion.vx, littlemanMotion.vy);

      if (now > littlemanMotion.nextMoodAt) {
        chooseLittlemanTarget(now);
        dx = littlemanMotion.targetX - littlemanMotion.x;
        dy = littlemanMotion.targetY - littlemanMotion.y;
        distance = Math.hypot(dx, dy);
        speed = Math.hypot(littlemanMotion.vx, littlemanMotion.vy);
      }

      if (distance < 5 && speed < 10 && littlemanMotion.mood === "walk") {
        littlemanMotion.x = littlemanMotion.targetX;
        littlemanMotion.y = littlemanMotion.targetY;
        littlemanMotion.vx = 0;
        littlemanMotion.vy = 0;
        littlemanMotion.waitUntil = now + 1200 + Math.random() * 1800;
        littlemanMotion.nextMoodAt = littlemanMotion.waitUntil + 600;
        littlemanMotion.mood = "idle";
      } else if (distance > 1) {
      const stiffness = 18;
      const damping = 7.8;
      littlemanMotion.vx += dx * stiffness * delta;
      littlemanMotion.vy += dy * stiffness * delta;
      littlemanMotion.vx *= Math.max(0, 1 - damping * delta);
      littlemanMotion.vy *= Math.max(0, 1 - damping * delta);
      littlemanMotion.x += littlemanMotion.vx * delta;
      littlemanMotion.y += littlemanMotion.vy * delta;
      littlemanMotion.mood = speed > 4 || distance > 8 ? "walk" : "idle";
      elements.littleman.classList.toggle("is-facing-left", littlemanMotion.vx < -1);
      } else {
        littlemanMotion.vx *= Math.max(0, 1 - 10 * delta);
        littlemanMotion.vy *= Math.max(0, 1 - 10 * delta);
        littlemanMotion.mood = "idle";
      }
    }
  }

  clampLittlemanToScreen();
  const speed = Math.hypot(littlemanMotion.vx, littlemanMotion.vy);
  const moving = littlemanMotion.mood === "walk" && !littlemanMotion.drag;
  const bob = moving ? Math.sin(now / 135) * Math.min(10, 3 + speed * 0.08) : Math.sin(now / 620) * 2;
  const lean = moving ? Math.max(-4, Math.min(4, littlemanMotion.vx * 0.045)) : 0;
  elements.littleman.classList.toggle("is-idle", !moving);
  elements.littleman.style.transform = `translate3d(${littlemanMotion.x.toFixed(2)}px, ${(littlemanMotion.y + bob).toFixed(2)}px, 0) rotate(${lean.toFixed(2)}deg)`;
  requestAnimationFrame(animateLittleman);
}

function beginLittlemanDrag(event) {
  event.preventDefault();
  elements.littlemanButton.setPointerCapture(event.pointerId);
  const rect = elements.littleman.getBoundingClientRect();
  littlemanMotion.drag = {
    pointerId: event.pointerId,
    offsetX: event.clientX - rect.left,
    offsetY: event.clientY - rect.top,
    startX: event.clientX,
    startY: event.clientY,
  };
  littlemanMotion.wasDragged = false;
  littlemanMotion.vx = 0;
  littlemanMotion.vy = 0;
  littlemanMotion.mood = "idle";
  elements.littleman.classList.add("is-dragging");
}

function moveLittlemanDrag(event) {
  const drag = littlemanMotion.drag;
  if (!drag || drag.pointerId !== event.pointerId) return;
  event.preventDefault();
  const bounds = getLittlemanBounds();
  littlemanMotion.x = Math.min(bounds.maxX, Math.max(bounds.minX, event.clientX - drag.offsetX));
  littlemanMotion.y = Math.min(bounds.maxY, Math.max(bounds.minY, event.clientY - drag.offsetY));
  littlemanMotion.targetX = littlemanMotion.x;
  littlemanMotion.targetY = littlemanMotion.y;
  if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 6) {
    littlemanMotion.wasDragged = true;
  }
}

function endLittlemanDrag(event) {
  const drag = littlemanMotion.drag;
  if (!drag || drag.pointerId !== event.pointerId) return;
  if (elements.littlemanButton.hasPointerCapture(event.pointerId)) {
    elements.littlemanButton.releasePointerCapture(event.pointerId);
  }
  elements.littleman.classList.remove("is-dragging");
  littlemanMotion.drag = null;
  littlemanMotion.waitUntil = performance.now() + 1200;
  littlemanMotion.nextMoodAt = performance.now() + 2600;
  speak(littlemanMotion.wasDragged ? "here" : words[Math.floor(Math.random() * words.length)]);
  if (!littlemanMotion.wasDragged) celebrate();
}

function bindEvents() {
  $("#balanceForm").addEventListener("submit", (event) => {
    event.preventDefault();
    state.initialBalance = Number(elements.initialBalance.value) || 0;
    saveState();
    render();
    celebrate();
    speak("save");
  });

  elements.transactionForm.addEventListener("submit", saveTransaction);
  elements.planForm.addEventListener("submit", savePlan);
  elements.fixedForm.addEventListener("submit", saveFixedExpense);
  elements.categoryForm.addEventListener("submit", saveCategory);
  elements.cancelTransactionEdit.addEventListener("click", resetTransactionForm);
  elements.cancelPlanEdit.addEventListener("click", resetPlanForm);
  elements.cancelFixedEdit.addEventListener("click", resetFixedForm);
  elements.cancelCategoryEdit.addEventListener("click", resetCategoryForm);
  elements.closeSettingsButton?.addEventListener("click", () => switchTab(previousMainTab || "records"));
  elements.characterToggle?.addEventListener("change", (event) => {
    setCharacterEnabled(event.target.checked);
  });
  $$("[data-theme-choice]").forEach((button) => {
    button.addEventListener("click", () => setTheme(button.dataset.themeChoice));
  });
  elements.recordFilter.addEventListener("change", () => {
    renderRecordFolders();
    renderTransactions();
  });
  $("#resetDataButton").addEventListener("click", resetData);

  $$("[data-tab]").forEach((tab) => {
    tab.addEventListener("click", () => switchTab(tab.dataset.tab));
  });

  $$("[data-plan-view]").forEach((button) => {
    button.addEventListener("click", () => {
      setPlanView(button.dataset.planView);
    });
  });

  elements.fixedConfirmOk.addEventListener("click", confirmFixedPost);
  elements.fixedConfirmCancel.addEventListener("click", () => {
    closeFixedConfirm();
    speak("wait");
  });
  elements.fixedConfirmModal.addEventListener("click", (event) => {
    if (event.target !== elements.fixedConfirmModal) return;
    closeFixedConfirm();
    speak("wait");
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || elements.fixedConfirmModal.classList.contains("hidden")) return;
    closeFixedConfirm();
    speak("wait");
  });

  document.addEventListener("click", handleListClick);
  bindTransactionDrag();
  elements.littlemanButton.addEventListener("pointerdown", beginLittlemanDrag);
  elements.littlemanButton.addEventListener("pointermove", moveLittlemanDrag);
  elements.littlemanButton.addEventListener("pointerup", endLittlemanDrag);
  elements.littlemanButton.addEventListener("pointercancel", endLittlemanDrag);
  window.addEventListener("resize", clampLittlemanToScreen);
  window.addEventListener("pagehide", saveState);
  window.addEventListener("beforeunload", saveState);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saveState();
  });
}

function startCharacterChatter() {
  setInterval(() => {
    if (littlemanMotion.drag || !littlemanMotion.entered) return;
    if (elements.speechBubble.classList.contains("is-visible")) return;
    speak(chatLines[Math.floor(Math.random() * chatLines.length)]);
  }, 17000);
}

function boot() {
  bindEvents();
  resetTransactionForm();
  resetPlanForm();
  resetFixedForm();
  resetCategoryForm();
  render();
  setTimeout(() => speak("hello money"), 10800);
  startCharacterChatter();
  requestAnimationFrame(animateLittleman);
}

boot();
