// #region Keys
/* API利用のための必要なキー類 */
const GOOGLE_CLIENT_ID = '807541768190-jpuh2t3oebpg7gfm876ns1oja171b3qr.apps.googleusercontent.com';
const GOOGLE_API_KEY = 'AIzaSyC7LDeMnEc2IPxs6hznqRFQBWMDE3PxdnE';
const GAS_VIEW_API_URL = 'https://script.google.com/macros/s/AKfycbywO9biFJVsvZhXXhX9WnOEGG4oDWDA6LZ6UO6Y-r6p4933i_kWrBgMVaksS_urf73d/exec';
// #endregion

// #region APIs
const BASE = "https://www.googleapis.com/drive/v3";
const AUTH_SCOPE = 'https://www.googleapis.com/auth/drive';
const DRIVE_API = 'https://www.googleapis.com/auth/drive.file';
const SCOPES = `${DRIVE_API}`;
// #endregion

// #region main
// #region auth login
let expiresAt = 0;
let token = null;
let tokenClient, accessToken = null;
let envIds = { folderId: null, jsonFolderId: null, sheetId: null };
let currentData = null, editFileId = null, viewFileId = null, rowIndex = null;

export function isLoggedIn()
{
    return !!token && Date.now() < expiresAt;
}

export async function Login(){
    if(isLoggedIn()){return true;}
    if (!window.google?.accounts?.oauth2) throw new Error("Google認証ライブラリが読み込まれていません");
    return new Promise((resolve, reject) => {
        if (!tokenClient) tokenClient = google.accounts.oauth2.initTokenClient({
          client_id: GOOGLE_CLIENT_ID, scope: SCOPES, callback: () => {}
        });
        tokenClient.callback = response => {
          if (response.error) return reject(new Error(response.error));
          token = response.access_token;
          expiresAt = Date.now() + Math.max(0, Number(response.expires_in || 3600) - 60) * 1000;
          resolve(true);
        };
        tokenClient.error_callback = error => reject(new Error(error.message || error.type || "認証を中断しました"));
        tokenClient.requestAccessToken({ prompt: "select_account" });
    });
}

async function api(path, options = {}) {
    if (!isLoggedIn()) throw new Error("ログインが必要です。再度ログインしてください");
    const response = await fetch(path.startsWith("https://") ? path : BASE + path, {
        ...options, headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) }
    });
    if (!response.ok) {
        const text = await response.text();
        throw new Error(`Google API ${response.status}: ${text.slice(0, 350)}`);
    }
    if (response.status === 204) return null;
    return response.json();
}

const esc = value => String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'");

async function listFiles(q) {
  const all = []; let pageToken;
  do {
    const params = new URLSearchParams({ q, fields: "nextPageToken,files(id,name,mimeType,parents,description)", pageSize: "1000" });
    if (pageToken) params.set("pageToken", pageToken);
    const data = await api(`/files?${params}`);
    all.push(...(data.files || [])); pageToken = data.nextPageToken;
  } while (pageToken);
  return all;
}

async function createFolder(name, parentId) {
  return api("/files?fields=id,name", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder", ...(parentId ? { parents: [parentId] } : {}) }) });
}

async function findFolder(name, parentId) {
  const q = `name = '${esc(name)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false` + (parentId ? ` and '${esc(parentId)}' in parents` : " and 'root' in parents");
  return (await listFiles(q))[0] || null;
}

async function ensureFolder(name, parentId) { return (await findFolder(name, parentId)) || createFolder(name, parentId); }



function handleAuthClick() { tokenClient.requestAccessToken({ prompt: 'consent' }); }

async function gFetch(url, options = {}) {
    try{
        console.log(`access to ${url}`);
        const headers = { 'Authorization': 'Bearer ' + accessToken, ...(options.headers || {}) };
        const res = await fetch(url, { ...options, headers });
        if (!res.ok) throw new Error('API Error: ' + res.status);
        return res.json();
    }catch(e){
        console.log(e.message);
        return null;
    }
}
// #endregion


// #region Initial
// 初回フォルダ＆スプレッドシート検索・自動作成
export async function initDriveEnv() {
  const q = encodeURIComponent("name='TRPG_CharacterSheets' and mimeType='application/vnd.google-apps.folder' and trashed=false");
  const search = await gFetch(`${DRIVE_API}?q=${q}&fields=files(id)`);
  if (search.files.length > 0) {
    envIds.folderId = search.files[0].id;
    const subQ = encodeURIComponent(`'${envIds.folderId}' in parents and trashed=false`);
    const subs = await gFetch(`${DRIVE_API}?q=${subQ}&fields=files(id,name,mimeType)`);
    envIds.jsonFolderId = subs.files.find(f => f.name === 'json')?.id;
    envIds.sheetId = subs.files.find(f => f.name === 'CharacterList')?.id;
    return;
  }
  // 新規作成
  // Main(TRPG_CharacterSheets)フォルダ
  const mainF = await gFetch(DRIVE_API, {
    method: 'POST', 
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'TRPG_CharacterSheets', mimeType: 'application/vnd.google-apps.folder' })
  });
  envIds.folderId = mainF.id;
  // JSON用フォルダ
  const jsonF = await gFetch(DRIVE_API, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'json', mimeType: 'application/vnd.google-apps.folder', parents: [envIds.folderId] })
  });
  envIds.jsonFolderId = jsonF.id;
  // 画像用フォルダ
  const imageF = await gFetch(DRIVE_API, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'images', mimeType: 'application/vnd.google-apps.folder', parents: [envIds.folderId] })
  });
  envIds.imageFolderId = imageF.id;

  // メイン情報JSON
  const mainJson = await saveJsonFile(null,"CharacterList",{"Characters":[]},false);
  envIds.mainId = mainJson;
}
// #endregion

// #region List
export async function loadList() {
  const area = document.getElementById('characters');
  area.textContent = '読み込み中...';
  initDriveEnv();
  const data = await gFetch(`${DRIVE_API}/${envIds.mainId}?alt=media`);
  const rows = data.Characters || [];
  if (rows.length === 0) return area.textContent = 'キャラクターがいません。';
  area.innerHTML = rows.map((r, i) => `
    <div class="card">
      <strong>${r.Name || '名称未設定'}</strong> (${r.System || ''})<br><br>
      <button onclick="openEdit('${r.EditId}','${r.ViewId}',${i})">編集</button>
      <button onclick="copyViewUrl('${r.ViewId}')">閲覧URLコピー</button>
    </div>
  `).join('');
}
// #endregion

// #region Create
export function startNew() {
  editFileId = null; viewFileId = null; rowIndex = null;
  const now = new Date().toISOString();
  currentData = { Meta: { Id: crypto.randomUUID(), System: 'coc6', CreateAt: now, UpdateAt: now }, Profile: { Name: '', Memos: [] } };
  document.getElementById('input-name').value = '';
  document.getElementById('btn-copy-url').disabled = true;
  showScreen('edit');
}
// #endregion

// #region Edit
export async function openEdit(eId, vId, rIdx) {
  editFileId = eId; viewFileId = vId; rowIndex = rIdx;
  document.getElementById('input-name').value = '読み込み中...';
  showScreen('edit');
  currentData = await gFetch(`${DRIVE_API}/${eId}?alt=media`);
  document.getElementById('input-name').value = currentData.Profile?.Name || '';
  document.getElementById('btn-copy-url').disabled = !vId;
}
// #endregion

// #region Save
async function saveJsonFile(fileId, fileName, jsonObj, isPublic) {
  const content = JSON.stringify(jsonObj, null, 2);
  if (fileId) {
    await fetch(`${DRIVE_API}/${fileId}?uploadType=media`, {
      method: 'PATCH', headers: { 'Authorization': 'Bearer ' + accessToken, 'Content-Type': 'application/json' }, body: content
    });
    return fileId;
  }
  const meta = await gFetch(DRIVE_API, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: fileName, parents: [envIds.jsonFolderId], mimeType: 'application/json' })
  });
  await fetch(`${DRIVE_API}/${meta.id}?uploadType=media`, {
    method: 'PATCH', headers: { 'Authorization': 'Bearer ' + accessToken, 'Content-Type': 'application/json' }, body: content
  });
  if (isPublic) {
    await gFetch(`${DRIVE_API}/${meta.id}/permissions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'reader', type: 'anyone' })
    });
  }
  return meta.id;
}

export async function saveCharacter() {
  currentData.Profile.Name = document.getElementById('input-name').value;
  currentData.Meta.UpdateAt = new Date().toISOString();
  const id = currentData.Meta.Id;

  editFileId = await saveJsonFile(editFileId, `${id}_edit.json`, currentData, false);
  const viewData = JSON.parse(JSON.stringify(currentData));
  viewData.Profile.Memos = (viewData.Profile.Memos || []).filter(m => m.Status !== 'Closed');
  viewFileId = await saveJsonFile(viewFileId, `${id}_view.json`, viewData, true);

  const row = [[id, currentData.Profile.Name, currentData.Meta.System, '', '', currentData.Meta.CreateAt, currentData.Meta.UpdateAt, editFileId, viewFileId, '']];
  if (rowIndex) {
    await gFetch(`${SHEETS_API}/${envIds.sheetId}/values/Characters!A${rowIndex}:J${rowIndex}?valueInputOption=USER_ENTERED`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: row })
    });
  } else {
    const res = await gFetch(`{SHEETS_API}/${envIds.sheetId}/values/Characters!A:J:append?valueInputOption=USER_ENTERED`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: row })
    });
    rowIndex = Number(res.updates.updatedRange.match(/\d+$/)[0]);
  }
  document.getElementById('btn-copy-url').disabled = false;
  alert('保存しました！');
}
// #endregion

// #region Share
export function copyViewUrl(vId = viewFileId) {
  if (!vId) return;
  const base = window.location.href.split('?')[0];
  navigator.clipboard.writeText(`${base}?v=${vId}`).then(() => alert('閲覧URLをコピーしました！'));
}
// #endregion

// #region View
export async function loadPublicView(vId) {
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
// #endregion