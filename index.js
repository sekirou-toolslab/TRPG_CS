const GOOGLE_CLIENT_ID = '807541768190-jpuh2t3oebpg7gfm876ns1oja171b3qr.apps.googleusercontent.com';
const GOOGLE_API_KEY = 'AIzaSyC7LDeMnEc2IPxs6hznqRFQBWMDE3PxdnE';
const GAS_VIEW_API_URL = 'https://script.google.com/macros/s/AKfycbywO9biFJVsvZhXXhX9WnOEGG4oDWDA6LZ6UO6Y-r6p4933i_kWrBgMVaksS_urf73d/exec';
const SCOPES = 'https://www.googleapis.com/auth/drive';

let tokenClient, accessToken = null;
let envIds = { folderId: null, jsonFolderId: null, sheetId: null };
let currentData = null, editFileId = null, viewFileId = null, rowIndex = null;

window.onload = async () => {
  const params = new URLSearchParams(window.location.search);
  const vId = params.get('v');
  if (vId) {
    showScreen('view');
    await loadPublicView(vId);
    return;
  }
  showScreen('login');
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope: SCOPES,
    callback: async (res) => {
      if (res.error) return alert('認証エラー: ' + res.error);
      accessToken = res.access_token;
      showScreen('list');
      await initDriveEnv();
      await loadList();
    }
  });
};

function handleAuthClick() { tokenClient.requestAccessToken({ prompt: 'consent' }); }

function showScreen(mode) {
  ['login', 'list', 'sheet'].forEach(id => document.getElementById('screen-' + id).classList.add('hidden'));
  if (mode === 'login') return document.getElementById('screen-login').classList.remove('hidden');
  if (mode === 'list') return document.getElementById('screen-list').classList.remove('hidden');
  
  document.getElementById('screen-sheet').classList.remove('hidden');
  const isView = (mode === 'view');
  document.getElementById('mode-label').textContent = isView ? '閲覧モード' : '編集モード';
  document.querySelectorAll('.edit-only').forEach(el => el.style.display = isView ? 'none' : '');
  document.getElementById('input-name').disabled = isView;
}

async function gFetch(url, options = {}) {
  const headers = { 'Authorization': 'Bearer ' + accessToken, ...(options.headers || {}) };
  const res = await fetch(url, { ...options, headers });
  if (!res.ok) throw new Error('API Error: ' + res.status);
  return res.json();
}

// 初回フォルダ＆スプレッドシート検索・自動作成
async function initDriveEnv() {
  const q = encodeURIComponent("name='TRPG_CharacterSheets' and mimeType='application/vnd.google-apps.folder' and trashed=false");
  const search = await gFetch(`https://googleapis.com{q}&fields=files(id)`);
  if (search.files.length > 0) {
    envIds.folderId = search.files[0].id;
    const subQ = encodeURIComponent(`'${envIds.folderId}' in parents and trashed=false`);
    const subs = await gFetch(`https://googleapis.com{subQ}&fields=files(id,name,mimeType)`);
    envIds.jsonFolderId = subs.files.find(f => f.name === 'json')?.id;
    envIds.sheetId = subs.files.find(f => f.mimeType === 'application/vnd.google-apps.spreadsheet')?.id;
    return;
  }
  // 新規作成
  const mainF = await gFetch('https://googleapis.com', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'TRPG_CharacterSheets', mimeType: 'application/vnd.google-apps.folder' })
  });
  envIds.folderId = mainF.id;
  const jsonF = await gFetch('https://googleapis.com', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'json', mimeType: 'application/vnd.google-apps.folder', parents: [envIds.folderId] })
  });
  envIds.jsonFolderId = jsonF.id;
  const ss = await gFetch('https://googleapis.com', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ properties: { title: 'キャラクターデータブック' }, sheets: [{ properties: { title: 'Characters' } }] })
  });
  envIds.sheetId = ss.spreadsheetId;
  await gFetch(`https://googleapis.com{envIds.sheetId}?addParents=${envIds.folderId}&removeParents=root`, { method: 'PATCH' });
  const headers = [['ID','識別名','システム','タグ','ステータス','作成日','最終更新日','編集用JSONFileID','公開用JSONFileID','アイコンURL']];
  await gFetch(`https://googleapis.com{envIds.sheetId}/values/Characters!A1:J1?valueInputOption=USER_ENTERED`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: headers })
  });
}

async function loadList() {
  const area = document.getElementById('list-area');
  area.textContent = '読み込み中...';
  const data = await gFetch(`https://googleapis.com{envIds.sheetId}/values/Characters!A2:J`);
  const rows = data.values || [];
  if (rows.length === 0) return area.textContent = 'キャラクターがいません。';
  area.innerHTML = rows.map((r, i) => `
    <div class="card">
      <strong>${r[1] || '名称未設定'}</strong> (${r[2] || ''})<br><br>
      <button onclick="openEdit('${r[7]}','${r[8]}',${i + 2})">編集</button>
      <button onclick="copyViewUrl('${r[8]}')">閲覧URLコピー</button>
    </div>
  `).join('');
}

function startNew() {
  editFileId = null; viewFileId = null; rowIndex = null;
  const now = new Date().toISOString();
  currentData = { Meta: { Id: crypto.randomUUID(), System: 'coc6', CreateAt: now, UpdateAt: now }, Profile: { Name: '', Memos: [] } };
  document.getElementById('input-name').value = '';
  document.getElementById('btn-copy-url').disabled = true;
  showScreen('edit');
}

async function openEdit(eId, vId, rIdx) {
  editFileId = eId; viewFileId = vId; rowIndex = rIdx;
  document.getElementById('input-name').value = '読み込み中...';
  showScreen('edit');
  currentData = await gFetch(`https://googleapis.com{eId}?alt=media`);
  document.getElementById('input-name').value = currentData.Profile?.Name || '';
  document.getElementById('btn-copy-url').disabled = !vId;
}

async function saveJsonFile(fileId, fileName, jsonObj, isPublic) {
  const content = JSON.stringify(jsonObj, null, 2);
  if (fileId) {
    await fetch(`https://googleapis.com{fileId}?uploadType=media`, {
      method: 'PATCH', headers: { 'Authorization': 'Bearer ' + accessToken, 'Content-Type': 'application/json' }, body: content
    });
    return fileId;
  }
  const meta = await gFetch('https://googleapis.com', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: fileName, parents: [envIds.jsonFolderId], mimeType: 'application/json' })
  });
  await fetch(`https://googleapis.com{meta.id}?uploadType=media`, {
    method: 'PATCH', headers: { 'Authorization': 'Bearer ' + accessToken, 'Content-Type': 'application/json' }, body: content
  });
  if (isPublic) {
    await gFetch(`https://googleapis.com{meta.id}/permissions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'reader', type: 'anyone' })
    });
  }
  return meta.id;
}

async function saveCharacter() {
  currentData.Profile.Name = document.getElementById('input-name').value;
  currentData.Meta.UpdateAt = new Date().toISOString();
  const id = currentData.Meta.Id;

  editFileId = await saveJsonFile(editFileId, `${id}_edit.json`, currentData, false);
  const viewData = JSON.parse(JSON.stringify(currentData));
  viewData.Profile.Memos = (viewData.Profile.Memos || []).filter(m => m.Status !== 'Closed');
  viewFileId = await saveJsonFile(viewFileId, `${id}_view.json`, viewData, true);

  const row = [[id, currentData.Profile.Name, currentData.Meta.System, '', '', currentData.Meta.CreateAt, currentData.Meta.UpdateAt, editFileId, viewFileId, '']];
  if (rowIndex) {
    await gFetch(`https://googleapis.com{envIds.sheetId}/values/Characters!A${rowIndex}:J${rowIndex}?valueInputOption=USER_ENTERED`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: row })
    });
  } else {
    const res = await gFetch(`https://googleapis.com{envIds.sheetId}/values/Characters!A:J:append?valueInputOption=USER_ENTERED`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: row })
    });
    rowIndex = Number(res.updates.updatedRange.match(/\d+$/)[0]);
  }
  document.getElementById('btn-copy-url').disabled = false;
  alert('保存しました！');
}

function copyViewUrl(vId = viewFileId) {
  if (!vId) return;
  const base = window.location.href.split('?')[0];
  navigator.clipboard.writeText(`${base}?v=${vId}`).then(() => alert('閲覧URLをコピーしました！'));
}

async function loadPublicView(vId) {
  document.getElementById('input-name').value = '読み込み中...';
  try {
    const res = await fetch(`${GAS_VIEW_API_URL}?api=1&v=${encodeURIComponent(vId)}`);
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    document.getElementById('input-name').value = data.Profile?.Name || '';
  } catch (e) {
    alert('閲覧データの取得に失敗しました: ' + e.message);
  }
}
