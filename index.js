import "./drive.js"
const loginButton = document.querySelector("#login");
const status = document.querySelector("#status");
const list = document.querySelector("#characters");
const params = new URLSearchParams(location.search);
const viewId = params.get("v");
const editId = params.get("e");

function setStatus(message) { status.textContent = message; }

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
};

loginButton.addEventListener("click", async () => {
    loginButton.disabled = true;
    try { await login(); await refresh(); } catch (error) { setStatus(error.message); }
    finally { loginButton.disabled = false; }
  }
);

async function refresh() {
    loginButton.hidden = isLoggedIn();// logoutButton.hidden = !isLoggedIn();
    list.replaceChildren();
    if (!isLoggedIn()) { setStatus("Googleアカウントでログインしてください"); return; }
    setStatus("キャラクター一覧を取得しています…");
    try {
      await initDriveEnv();
      await loadList();
      /*
      const characters = await getCharacterList();
      if (!characters.length) { setStatus("キャラクターはまだ登録されていません"); return; }
      for (const character of characters) {
        const li = document.createElement("li");
        const link = document.createElement("a");
        link.href = `./view.html?view=${encodeURIComponent(character.fileId)}`;
        link.textContent = character.name;
        li.append(link); list.append(li);
      }
      setStatus(`${characters.length}件のキャラクターが見つかりました`);
      */
    } catch (error) { setStatus(error.message); }
  }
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