import {isLoggedIn, Login, initDriveEnv, loadList} from "./drive.js"
const loginButton = document.querySelector("#login");
const status = document.querySelector("#status");
const list = document.querySelector("#characters");
const params = new URLSearchParams(location.search);
const viewId = params.get("v");
const editId = params.get("e");


if(viewId)
{
  location.replace(`./view.html?view=${encodeURIComponent(viewId)}`);
}else{
  console.log("Ver 0.0.004");
  function setStatus(message) { status.textContent = message; }
  async function refresh() {
    loginButton.hidden = isLoggedIn();// logoutButton.hidden = !isLoggedIn();
    //list.replaceChildren();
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

  loginButton.addEventListener("click", async () => {
      loginButton.disabled = true;
      try { await Login(); await refresh(); } catch (error) { setStatus(error.message); }
      finally { loginButton.disabled = false; }
    }
  );
  refresh();
}


  