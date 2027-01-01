import "./drive.js"
const loginButton = document.querySelector("#login");
const logoutButton = document.querySelector("#logout");
const status = document.querySelector("#status");
const list = document.querySelector("#characters");
const params = new URLSearchParams(location.search);
const viewId = params.get("v");
const editId = params.get("e");

window.onload = async () => {
  if (viewId) {
    showScreen('view');
    await loadPublicView(viewId);
    return;
  }
  if (editId) {
    showScreen('edit');
    await openEdit(editId,editId,editId);
    return;
  }
  showScreen('login');
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope: AUTH_SCOPE,
    callback: async (res) => {
      if (res.error) return alert('認証エラー: ' + res.error);
      accessToken = res.access_token;
      showScreen('list');
      await loadList();
    }
  });
};
loginButton.addEventListener("click", async () => {
    loginButton.disabled = true;
    try { await login(); await refresh(); } catch (error) { setStatus(error.message); }
    finally { loginButton.disabled = false; }
  }
);
logoutButton.addEventListener("click", () => { logout(); refresh(); });

// #region viewPage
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
// #endregion