/* クラブ員とお店の共有（承認制）。
   - お店のお客さん用アプリとは別の名簿（clubDevices）を使う
   - 端末ごとに匿名ログインの番号を持ち、お店の管理者が承認した端末だけが記録を見られる
   - 試合の記録とメンバー登録ができるのは「代表」にした端末と管理者だけ。守るのは Firestore のルール */
window.CLUB = (() => {
  const CFG = { apiKey: "AIzaSyBCGbQ6fdNwbBZPE0kEVzluB_KeXEx8sGw", authDomain: "rest-billiards.firebaseapp.com", projectId: "rest-billiards", storageBucket: "rest-billiards.firebasestorage.app", messagingSenderId: "97108297064", appId: "1:97108297064:web:83c0fdb71bcf1a0063c2dd" };
  const $ = i => document.getElementById(i), esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
  const LS = { get(k) { try { return JSON.parse(localStorage.getItem("rotclub." + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem("rotclub." + k, JSON.stringify(v)); } catch {} } };
  const COL = { game: "rotGames", member: "rotMembers" };
  let auth, db, role = "", push = () => {}, offs = [], devOff = null, devs = [], me = null;

  /* お店のアプリと別のログイン状態にするため、名前を付けて初期化する（こちらのログアウトがお店のアプリに響かない） */
  try {
    const app = firebase.initializeApp(CFG, "rotation-club");
    auth = app.auth(); db = app.firestore();
    db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
  } catch {}

  const can = k => role === "owner" || (role === "rep" && k !== "del");
  const kind = () => { const u = navigator.userAgent; return /iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1) ? "iPad" : /iPhone/.test(u) ? "iPhone" : /Android/.test(u) ? (/Mobile/.test(u) ? "Android" : "Androidタブレット") : /Windows/.test(u) ? "Windows" : /Macintosh/.test(u) ? "Mac" : "その他"; };

  /* ---- 保存 ---- 送れなかった試合は端末に控えておき、次に開いたとき送り直す */
  const pend = () => LS.get("pend") || [];
  const docId = x => String(x.id).replace(/\//g, "_");
  function send(t, x) {
    return db.collection(COL[t]).doc(docId(x)).set({ j: JSON.stringify(x) })
      .then(() => { if (t === "game") LS.set("pend", pend().filter(p => p.id !== x.id)); })
      .catch(e => bar(e.code === "permission-denied" ? "記録できるのは代表だけです。この内容は共有されていません。" : "共有できませんでした。通信を確認してください。"));
  }
  const put = (t, x) => { if (t === "game") LS.set("pend", [...pend().filter(p => p.id !== x.id), x]); send(t, x); };
  const del = (t, x) => db.collection(COL[t]).doc(docId(x)).delete().catch(() => bar("削除できませんでした。"));
  const read = q => q.docs.map(d => { try { return JSON.parse(d.data().j); } catch { return null; } }).filter(Boolean);

  /* ---- 画面 ---- */
  const css = document.createElement("style");
  css.textContent = `#note b::before{content:"";display:inline-block;width:36px;height:34px;margin-right:8px;vertical-align:-10px;background:url(mrc-logo.svg) center/contain no-repeat}#gate .lg{display:flex;align-items:center;gap:14px}#gate .lg img{width:84px;height:80px}#gate .lg h2{font-size:19px;white-space:nowrap}#gate .lg small{display:block;font-size:15px;font-weight:700}#gate{position:fixed;inset:0;z-index:20;background:#6a3df0;overflow:auto;padding:24px 16px;display:grid;place-items:center}#gate>div{background:var(--bg);border-radius:22px;padding:24px;width:min(420px,100%);display:grid;gap:12px}#gate h2,#gate p{margin:0}#gate .st{background:#ffe75a;color:#1a1400;border-radius:12px;padding:12px 14px;font-weight:700}
#cbar{position:fixed;inset:auto 12px 12px;z-index:30;background:#20134a;color:#fff;border-radius:14px;padding:12px 16px;font-weight:700;display:flex;gap:12px;align-items:center;justify-content:space-between}
#club{max-width:760px;padding-bottom:40px}#club .d{border-top:1px solid var(--line);padding:12px 0;display:grid;gap:8px}#club .d b{font-size:19px}#club .d small{font-size:15px;color:var(--sub)}#club .d div{display:flex;gap:6px;flex-wrap:wrap}#club .tag{display:inline-block;border-radius:6px;padding:1px 8px;font-size:14px;font-weight:700;background:var(--soft);margin-left:6px}#club .wait{background:#ffe75a;color:#1a1400}`;
  document.head.append(css);
  function bar(t) { $("cbar")?.remove(); const b = document.createElement("div"); b.id = "cbar"; b.setAttribute("role", "alert"); b.innerHTML = `<span>${esc(t)}</span><button>閉じる</button>`; b.lastChild.onclick = () => b.remove(); document.body.append(b); }
  function gate(html, wire) { let g = $("gate"); if (!html) { g?.remove(); return; } if (!g) { g = document.createElement("div"); g.id = "gate"; document.body.append(g); } g.innerHTML = `<div><div class="lg"><img src="mrc-logo.svg" alt="MRC"><h2><small>三重ローテーションクラブ</small>ローテーション スコア</h2></div>${html}</div>`; wire?.(g); }
  const ownerBtn = `<button id="gOwn">お店の管理者はこちら</button>`;
  const wireOwn = () => $("gOwn").onclick = login;

  function login() {
    const back = me;
    gate(`<p>お店の管理者のアカウントでログインします。</p><button class="main" id="gGoogle">Googleでログイン</button><p class="hint">Googleで入れないときは、メールアドレスとパスワードで入れます。パスワードをまだ決めていないときは、アドレスを入れて「パスワードを決める」を押してください。</p><form id="gForm" style="display:grid;gap:12px"><label for="gMail">管理者のメールアドレス<input id="gMail" type="email" autocomplete="username" value="${esc(LS.get("mail"))}"></label><button type="button" id="gSet">パスワードを決める・忘れた</button><label for="gPw">パスワード<input id="gPw" type="password" autocomplete="current-password"></label><p class="err" id="gErr" role="alert"></p><button id="gGo">パスワードでログイン</button></form><button id="gBack">戻る</button>`, () => {
      const msg = (t, ok) => { const e = $("gErr"); if (e) { e.textContent = t; e.style.color = ok ? "var(--ink)" : ""; } };
      const mail = () => { const v = $("gMail").value.trim(); if (!v) { msg("メールアドレスを入れてください。"); $("gMail").focus(); return ""; } LS.set("mail", v); return v; };
      const run = async f => {
        const bs = [$("gGoogle"), $("gGo"), $("gSet")]; bs.forEach(b => b.disabled = true); msg("");
        try { await f(); }
        catch (e) {
          const c = String(e?.code || "");
          msg(/popup-closed|cancelled/.test(c) ? "ログインの画面が閉じられました。もう一度押してください。" : /popup-blocked|not-supported|web-storage/.test(c) ? "Googleの画面を開けませんでした。下の「パスワードを決める」から、パスワードで入ってください。" : /invalid-email/.test(c) ? "メールアドレスの形が正しくありません。" : /wrong-password|invalid-credential|invalid-login|user-not-found/.test(c) ? "メールアドレスかパスワードが違います。まだ決めていないときは「パスワードを決める」を押してください。" : /too-many/.test(c) ? "続けて間違えたので、少し時間をおいてください。" : /network/.test(c) ? "通信を確認してください。" : `ログインできませんでした（${c || "不明"}）。`);
          bs.forEach(b => b.disabled = false);
        }
      };
      $("gBack").onclick = () => role ? gate("") : screen(back);
      $("gGoogle").onclick = () => run(() => { const p = new firebase.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" }); return auth.signInWithPopup(p); });
      $("gSet").onclick = () => { const a = mail(); if (a) run(async () => { auth.languageCode = "ja"; await auth.sendPasswordResetEmail(a); msg("メールを送りました。メールのリンクから新しいパスワードを決めて、ここに戻って入れてください。届かないときは迷惑メールも見てください。", true); $("gGoogle").disabled = $("gGo").disabled = false; }); };
      $("gForm").onsubmit = e => { e.preventDefault(); const a = mail(), pw = $("gPw").value; if (!a) return; if (!pw) return msg("パスワードを入れてください。"); run(() => auth.signInWithEmailAndPassword(a, pw)); };
    });
  }
  const hira = t => t.normalize("NFKC").replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96)).trim();
  function form() {
    gate(`<p>クラブ員専用のアプリです。名前を入れて申請してください。お店が承認すると使えるようになります。</p><div id="gPer" style="display:grid;gap:12px"><div class="two"><label for="gSei">姓<input id="gSei" maxlength="20" placeholder="例：鈴木" autocomplete="family-name"></label><label for="gMei">名<input id="gMei" maxlength="20" placeholder="例：太郎" autocomplete="given-name"></label></div><label for="gYomi">よみ（ひらがな）<input id="gYomi" maxlength="40" placeholder="例：すずき たろう"></label></div><p class="err" id="gErr" role="alert"></p><button class="main" id="gGo">申請する</button><button id="gShop">お店の端末として申請する</button>${ownerBtn}`, () => {
      wireOwn();
      const apply = async d => { const u = auth.currentUser; if (!u) { $("gErr").textContent = "通信を確認して、もう一度押してください。"; return; }
        $("gGo").disabled = $("gShop").disabled = true;
        try { await db.collection("clubDevices").doc(u.uid).set({ ...d, kind: kind(), at: Date.now(), st: "wait", role: "member" }); }
        catch { if (!$("gErr")) return; $("gErr").textContent = "申請できませんでした。通信を確認して、もう一度押してください。"; $("gGo").disabled = $("gShop").disabled = false; } };
      $("gGo").onclick = () => { const sei = $("gSei").value.trim(), mei = $("gMei").value.trim(), yomi = hira($("gYomi").value);
        if (!sei || !mei || !yomi) { $("gErr").textContent = "姓・名・よみをすべて入れてください。"; return; }
        if (!/^[ぁ-ゖー\s]+$/.test(yomi)) { $("gErr").textContent = "よみはひらがなで入れてください。"; return; }
        apply({ name: sei + " " + mei, yomi }); };
      $("gShop").onclick = () => apply({ name: "お店の端末", yomi: "" });
    });
  }
  function screen(d) {
    if (!d) return form();
    if (d.st === "ng") return gate(`<p>この端末では利用できません。お店にお問い合わせください。</p>${ownerBtn}`, wireOwn);
    gate(`<p><b>${esc(d.name)}</b></p><p class="st">承認を待っています</p><p>お店が承認すると、この画面のまま自動で使えるようになります。</p>${ownerBtn}`, wireOwn);
  }

  /* ---- 承認の画面（管理者だけ） ---- */
  function admin() {
    const box = $("club"); if (!box) return;
    const st = d => d.st === "ok" ? (d.role === "rep" ? "代表" : "クラブ員") : d.st === "ng" ? "お断り" : "承認待ち";
    const n = devs.filter(d => d.st === "wait").length; $("goClub").textContent = n ? `承認(${n})` : "承認";
    const B = (a, t, c = "") => `<button data-a="${a}" class="${c}">${t}</button>`;
    box.innerHTML = `<h2>承認</h2><p class="hint">「代表」にした端末だけが、試合の記録とメンバー登録をできます。お店のパッドで記録するときも代表にしてください。</p>${devs.length ? [...devs].sort((a, b) => (b.st === "wait") - (a.st === "wait") || b.at - a.at).map(d => { const t = new Date(d.at); return `<div class="d" data-u="${esc(d.uid)}"><span><b>${esc(d.name)}</b><span class="tag ${d.st === "wait" ? "wait" : ""}">${st(d)}</span><br><small>${esc(d.yomi)}　${esc(d.kind)}　${t.getMonth() + 1}/${t.getDate()} 申請</small></span><div>${d.st === "ok" ? (d.role === "rep" ? B("member", "代表を外す") : B("rep", "代表にする", "main")) + B("ng", "利用を止める") : B("member", "クラブ員として承認", "main") + B("rep", "代表として承認") + (d.st === "wait" ? B("ng", "お断り") : B("rm", "名簿から消す"))}</div></div>`; }).join("") : "<p>まだ申請はありません。</p>"}<button id="cOut" style="margin-top:20px">管理者をログアウト</button>`;
    $("cOut").onclick = () => auth.signOut();
  }
  function adminTab(on) {
    if (on && !$("goClub")) {
      const b = document.createElement("button"); b.id = "goClub"; b.textContent = "承認"; document.querySelector("nav").append(b);
      const s = document.createElement("section"); s.id = "club"; s.hidden = true; document.querySelector("#rank").after(s);
      const show = v => { s.hidden = !v; b.setAttribute("aria-pressed", v); };
      b.onclick = () => { for (const x of ["play", "setup", "log", "mem", "rank", "conf", "vt"]) $(x).hidden = true; document.querySelectorAll("nav button").forEach(x => x.setAttribute("aria-pressed", false)); $("note").hidden = true; show(true); scrollTo(0, 0); };
      document.querySelector("nav").addEventListener("click", e => { const t = e.target.closest("button"); if (t && t !== b) show(false); });
      s.addEventListener("click", e => { const a = e.target.dataset.a, u = e.target.closest("[data-u]")?.dataset.u; if (!a || !u) return; const r = db.collection("clubDevices").doc(u);
        (a === "rm" ? r.delete() : r.update(a === "ng" ? { st: "ng", role: "member" } : { st: "ok", role: a })).catch(() => bar("変更できませんでした。通信を確認してください。")); });
      devs = []; admin();
    } else if (!on && $("goClub")) { if (!$("club").hidden) $("goPlay").click(); $("goClub").remove(); $("club").remove(); }
  }

  /* ---- 権限が決まったとき ---- */
  function open(r) {
    if (role === r) return gate("");
    close(); role = r; gate(""); adminTab(r === "owner");
    /* 管理者かどうかは Firestore のルールが決める。読めなければ管理者ではないので、ログアウトする */
    const fail = e => r === "owner" && e.code === "permission-denied" ? (bar("このアカウントは管理者ではありません。お店の管理者のアカウントでログインしてください。"), role === "owner" && auth.signOut()) : bar(e.code === "permission-denied" ? "共有の準備がまだ終わっていないか、このアカウントには権限がありません。" : "共有の記録を読み込めませんでした。");
    offs.push(db.collection(COL.game).onSnapshot(q => push(read(q).sort((a, b) => b.at - a.at), null), fail), db.collection(COL.member).onSnapshot(q => push(null, read(q)), fail));
    if (r === "owner") offs.push(db.collection("clubDevices").onSnapshot(q => { devs = q.docs.map(d => ({ ...d.data(), uid: d.id })); admin(); }, fail));
    if (can("rec")) pend().forEach(x => send("game", x));
  }
  function close() { offs.forEach(f => f()); offs = []; role = ""; adminTab(false); push([], []); }

  function start(cb) {
    push = cb;
    if (!db) return gate("<p>読み込めませんでした。通信を確認して、開き直してください。</p>");
    gate("<p>読み込んでいます…</p>");
    auth.onAuthStateChanged(u => {
      devOff?.(); devOff = null; let last;
      if (!u) { close(); me = null; gate("<p>読み込んでいます…</p>"); return auth.signInAnonymously().catch(() => gate("<p>つながりませんでした。通信を確認して、開き直してください。</p>")); }
      if (!u.isAnonymous) return open("owner");
      devOff = db.collection("clubDevices").doc(u.uid).onSnapshot({ includeMetadataChanges: true }, s => {
        if (!s.exists && s.metadata.fromCache && navigator.onLine) return;
        const k = JSON.stringify(s.exists ? s.data() : null); if (k === last) return; last = k;
        me = s.exists ? s.data() : null;
        if (me?.st === "ok") return open(me.role === "rep" ? "rep" : "member");
        if (role) close();
        if (!$("gPw")) screen(me);
      }, () => gate("<p>共有の準備がまだ終わっていません。お店の設定が済むまでお待ちください。</p>"));
    });
  }
  return { can, put, del, start };
})();
