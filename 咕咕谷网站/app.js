'use strict';

const DB_NAME = 'ledgerStore';
const DB_VERSION = 1;
const STORE_NAME = 'transactions';
const CATEGORY_OPTIONS = ['餐饮', '交通', '娱乐', '工资收入', '银行收入', '其他'];

let dbInstance = null;
const state = {
  recordsMap: new Map(),
  editingId: null,
};

const form = document.getElementById('entryForm');
const submitBtn = form?.querySelector('[data-role="submit"]');
const cancelBtn = form?.querySelector('[data-action="cancel"]');
const incomeInput = document.getElementById('income');
const expenseInput = document.getElementById('expense');
const categorySelect = document.getElementById('category');
const noteInput = document.getElementById('note');
const recordsBody = document.getElementById('recordsBody');

/* ---------- IndexedDB helpers ---------- */

function openDatabase() {
  if (dbInstance) return Promise.resolve(dbInstance);

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, {
          keyPath: 'id',
          autoIncrement: true,
        });
      }
    };

    request.onerror = () => {
      console.error('IndexedDB 打开失败:', request.error);
      reject(request.error);
    };

    request.onsuccess = () => {
      dbInstance = request.result;

      dbInstance.onversionchange = () => {
        dbInstance?.close();
        dbInstance = null;
        alert('数据库版本已更新，请刷新页面以继续使用。');
      };

      dbInstance.onclose = () => {
        dbInstance = null;
      };

      resolve(dbInstance);
    };
  });
}

async function getAllTransactions() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const request = store.getAll();

    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

async function getTransactionById(id) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const request = store.get(id);

    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

async function addTransaction(data) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const request = store.add(data);
    let generatedId = null;

    request.onsuccess = () => {
      generatedId = request.result;
    };

    tx.oncomplete = () => resolve(generatedId);
    tx.onerror = () => reject(tx.error || request.error);
    tx.onabort = () => reject(tx.error || request.error);
  });
}

async function updateTransaction(id, changes) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const getRequest = store.get(id);

    getRequest.onerror = () => reject(getRequest.error);
    getRequest.onsuccess = () => {
      const record = getRequest.result;
      if (!record) {
        reject(new Error('记录不存在'));
        tx.abort();
        return;
      }

      const updated = { ...record, ...changes, id };
      const putRequest = store.put(updated);
      putRequest.onerror = () => reject(putRequest.error);

      tx.oncomplete = () => resolve(updated);
      tx.onerror = () => reject(tx.error || putRequest.error);
      tx.onabort = () => reject(tx.error || putRequest.error);
    };
  });
}

async function deleteTransaction(id) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const request = store.delete(id);

    request.onerror = () => reject(request.error);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || request.error);
    tx.onabort = () => reject(tx.error || request.error);
  });
}

/* ---------- Utilities ---------- */

function parseAmount(value) {
  if (value === undefined || value === null) return null;

  const trimmed = String(value).trim();
  if (trimmed === '') return null;

  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;

  return Number(num.toFixed(2));
}

function formatAmount(value) {
  if (value === null || value === undefined) return '';
  return Number(value).toFixed(2);
}

function formatDateTime(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '未知时间';

  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');

  return `${y}-${m}-${d} ${hh}:${mm}:${ss}`;
}

/* ---------- UI Rendering ---------- */

function renderTransactions(transactions) {
  if (!recordsBody) return;

  state.recordsMap = new Map();
  recordsBody.innerHTML = '';

  const sorted = [...transactions].sort((a, b) => {
    const aTime = new Date(a.updatedAt || a.createdAt).getTime();
    const bTime = new Date(b.updatedAt || b.createdAt).getTime();
    return bTime - aTime;
  });

  sorted.forEach((record) => {
    state.recordsMap.set(record.id, record);

    const tr = document.createElement('tr');

    const tdTime = document.createElement('td');
    tdTime.innerHTML = record.updatedAt
      ? `${formatDateTime(record.updatedAt)}<br><small style="color:#6b7280;">更新自：${formatDateTime(record.createdAt)}</small>`
      : formatDateTime(record.createdAt);

    const tdIncome = document.createElement('td');
    tdIncome.textContent = formatAmount(record.income);

    const tdExpense = document.createElement('td');
    tdExpense.textContent = formatAmount(record.expense);

    const tdCategory = document.createElement('td');
    tdCategory.textContent = CATEGORY_OPTIONS.includes(record.category) ? record.category : '其他';

    const tdNote = document.createElement('td');
    tdNote.textContent = record.note || '';

    const tdActions = document.createElement('td');
    tdActions.className = 'actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.dataset.action = 'edit';
    editBtn.dataset.id = String(record.id);
    editBtn.textContent = '编辑';

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.dataset.action = 'delete';
    deleteBtn.dataset.id = String(record.id);
    deleteBtn.textContent = '删除';

    tdActions.append(editBtn, deleteBtn);

    tr.append(tdTime, tdIncome, tdExpense, tdCategory, tdNote, tdActions);
    recordsBody.appendChild(tr);
  });
}

function resetForm() {
  state.editingId = null;
  form?.reset();
  if (categorySelect) categorySelect.value = '';
  if (noteInput) noteInput.value = '';
  if (submitBtn) submitBtn.textContent = '添加';
  if (cancelBtn) cancelBtn.hidden = true;
  incomeInput?.focus();
}

function fillForm(record) {
  if (!record) return;
  if (!incomeInput || !expenseInput || !categorySelect || !noteInput) return;

  incomeInput.value = record.income !== null && record.income !== undefined ? String(record.income) : '';
  expenseInput.value = record.expense !== null && record.expense !== undefined ? String(record.expense) : '';
  categorySelect.value = CATEGORY_OPTIONS.includes(record.category) ? record.category : '';
  noteInput.value = record.note || '';
  if (submitBtn) submitBtn.textContent = '保存';
  if (cancelBtn) cancelBtn.hidden = false;
  incomeInput?.focus();
}

/* ---------- Event Handlers ---------- */

async function handleSubmit(event) {
  event.preventDefault();
  if (!incomeInput || !expenseInput || !categorySelect || !noteInput) return;

  const income = parseAmount(incomeInput?.value);
  const expense = parseAmount(expenseInput?.value);

  if (income === null && expense === null) {
    incomeInput?.focus();
    return;
  }

  const selectedCategory = categorySelect?.value || '';
  const category = CATEGORY_OPTIONS.includes(selectedCategory) ? selectedCategory : '其他';
  const note = noteInput?.value.trim() || '';
  const timestamp = new Date().toISOString();

  try {
    if (state.editingId !== null) {
      await updateTransaction(state.editingId, {
        income,
        expense,
        category,
        note,
        updatedAt: timestamp,
      });
    } else {
      await addTransaction({
        income,
        expense,
        category,
        note,
        createdAt: timestamp,
        updatedAt: null,
      });
    }

    resetForm();
    const allRecords = await getAllTransactions();
    renderTransactions(allRecords);
  } catch (error) {
    console.error('保存记录失败:', error);
  }
}

async function handleTableClick(event) {
  const target = event.target;
  if (!(target instanceof HTMLButtonElement)) return;

  const id = Number(target.dataset.id);
  if (!Number.isInteger(id)) return;

  const action = target.dataset.action;
  if (action === 'delete') {
    if (state.editingId === id) {
      resetForm();
    }

    try {
      await deleteTransaction(id);
      const allRecords = await getAllTransactions();
      renderTransactions(allRecords);
    } catch (error) {
      console.error('删除记录失败:', error);
    }
  } else if (action === 'edit') {
    const record = state.recordsMap.get(id) || await getTransactionById(id);
    if (!record) return;

    if (!CATEGORY_OPTIONS.includes(record.category)) {
      record.category = '其他';
    }

    state.editingId = id;
    fillForm(record);
  }
}

function handleCancelEdit() {
  resetForm();
}

/* ---------- Init ---------- */

async function init() {
  if (!form || !recordsBody) return;

  try {
    await openDatabase();
    const allRecords = await getAllTransactions();
    renderTransactions(allRecords);
  } catch (error) {
    console.error('初始化失败:', error);
  }

  form.addEventListener('submit', handleSubmit);
  recordsBody.addEventListener('click', handleTableClick);
  cancelBtn?.addEventListener('click', handleCancelEdit);

  resetForm();
}

init();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('sw.js')
      .catch((error) => console.error('Service worker 注册失败:', error));
  });
}


