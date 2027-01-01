import "./drive"

window.onload = async () => {
  const params = new URLSearchParams(window.location.search);
  const vId = params.get('v');
  const eId = params.get('e');
  if (vId) {
    showScreen('view');
    await loadPublicView(vId);
    return;
  }
  if (eId) {
    showScreen('edit');
    await openEdit(eId,eId,eId);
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
      await initDriveEnv();
      await loadList();
    }
  });
};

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