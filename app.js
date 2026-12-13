(() => {
  "use strict";
  const bank = window.MATH_BANK;
  if (!bank || !Array.isArray(bank.questions)) {
    document.getElementById("challengeContent").innerHTML = "<p>题库载入失败，请确认 bank.js 与 index.html 在同一文件夹。</p>";
    return;
  }
  const questions = bank.questions;
  const days = bank.days;
  const byId = Object.fromEntries(questions.map(q => [q.id, q]));
  const storageKey = "digitalForest.math.v1";
  const emptyState = () => ({score:0,currentDay:1,answers:{},wrongBook:[],hearts:3,knowledgeSeen:{}});
  let state = loadState();
  let currentDay = Math.min(Math.max(Number(state.currentDay) || 1, 1), days.length);
  let currentIndex = 0;
  let currentView = "challenge";
  let retryQuestionId = null;
  let reviewMode = false;
  let knowledgeOpen = false;
  let drafts = {};
  let eraserMode = false;

  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      return saved && typeof saved === "object" ? {...emptyState(),...saved,answers:saved.answers||{},wrongBook:saved.wrongBook||[]} : emptyState();
    } catch { return emptyState(); }
  }
  function saveState() {
    state.currentDay = currentDay;
    try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch {}
  }

  /* ===== 体验增强：血条 / 今日得分 / 撒花 / 表情 / 存档 ===== */
  const MAX_HEARTS = 3;
  const WRONG_PICS = ["img/wrong1.webp","img/wrong2.webp","img/wrong3.webp","img/wrong4.webp","img/wrong5.webp"];
  const RIGHT_PICS = ["img/right1.webp","img/right2.webp","img/right3.webp","img/right4.webp"];

  function dayScore(day) {
    let total = 0;
    dayQuestions(day).forEach(q => {
      const a = state.answers[q.id];
      if (a && a.submitted && typeof a.delta === "number") total += a.delta;
    });
    return Math.max(0, Math.min(100, total));
  }
  function renderHearts() {
    const el = $("hearts");
    if (!el) return;
    const h = Math.max(0, Math.min(MAX_HEARTS, Number.isFinite(state.hearts) ? state.hearts : MAX_HEARTS));
    el.textContent = "❤️".repeat(h) + "🤍".repeat(MAX_HEARTS - h);
  }
  function buzz() { try { if (navigator.vibrate) navigator.vibrate([70, 45, 70]); } catch {} }
  let picTimer = null;
  function popPic(list) {
    try {
      let el = document.getElementById("picpop");
      if (!el) { el = document.createElement("div"); el.id = "picpop"; el.className = "picpop"; document.body.appendChild(el); }
      el.innerHTML = '<img src="' + list[Math.floor(Math.random() * list.length)] + '" alt="">';
      el.classList.add("on");
      clearTimeout(picTimer);
      picTimer = setTimeout(() => el.classList.remove("on"), 1500);
    } catch {}
  }
  function confetti() {
    try {
      const old = document.querySelector(".confetti");
      if (old) old.remove();
      const box = document.createElement("div");
      box.className = "confetti";
      const colors = ["#e6ba5c","#2e8059","#58a978","#f2d68e","#c85e50","#7fb3d5","#c9a7eb"];
      for (let i = 0; i < 14; i++) {
        const s = document.createElement("i");
        s.style.left = (6 + Math.random() * 88) + "%";
        s.style.background = colors[i % colors.length];
        s.style.animationDelay = (Math.random() * 0.2) + "s";
        s.style.animationDuration = (0.9 + Math.random() * 0.55) + "s";
        box.appendChild(s);
      }
      document.body.appendChild(box);
      setTimeout(() => box.remove(), 1900);
    } catch {}
  }
  function tipBox(msg) {
    try {
      const el = document.createElement("div");
      el.className = "tipmask";
      el.innerHTML = '<div class="tipbox"><p>' + msg + '</p><button class="button button-primary" type="button">知道啦</button></div>';
      el.addEventListener("click", ev => { if (ev.target === el || ev.target.tagName === "BUTTON") el.remove(); });
      document.body.appendChild(el);
    } catch {}
  }
  function resetDay(day) {
    dayQuestions(day).forEach(q => {
      const a = state.answers[q.id];
      if (a && typeof a.delta === "number") state.score -= a.delta;
      delete state.answers[q.id];
    });
    state.wrongBook = state.wrongBook.filter(x => x.day !== day);
    state.hearts = MAX_HEARTS;
    saveState();
  }
  function exportSave() {
    try {
      const blob = new Blob([JSON.stringify({...state, currentDay}, null, 2)], {type: "application/json"});
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "数字森林-存档-第" + currentDay + "天-" + new Date().toLocaleDateString("en-CA") + ".json";
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    } catch {}
  }
  function importSave(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (!data || typeof data !== "object") throw new Error("bad");
        state = {...emptyState(), ...data, answers: data.answers || {}, wrongBook: data.wrongBook || []};
        currentDay = Math.min(Math.max(Number(state.currentDay) || 1, 1), days.length);
        currentIndex = 0; reviewMode = false; retryQuestionId = null;
        saveState(); render();
        tipBox("存档已导入 ✅");
      } catch { alert("这不是有效的存档文件"); }
      e.target.value = "";
    };
    reader.readAsText(file);
  }
  function resetAll() {
    if (!confirm("清空所有进度、错题本和爱心？")) return;
    state = emptyState();
    currentDay = 1; currentIndex = 0; reviewMode = false; retryQuestionId = null;
    saveState(); render();
  }
  function dayQuestions(day) { return questions.filter(q => q.day === day); }
  function dayDone(day) { return dayQuestions(day).every(q => state.answers[q.id]?.submitted); }
  function unlocked(day) { return day === 1 || dayDone(day - 1); }
  function answeredCount(day) { return dayQuestions(day).filter(q => state.answers[q.id]?.submitted).length; }
  function activeMistakes() { return state.wrongBook.filter(x => !x.mastered); }
  function answerDisplay(q) {
    if (q.type === "choice") {
      const option = q.options.find(o => o.id === q.answer.optionId);
      return option ? q.answer.optionId + ". " + option.text : q.answer.optionId;
    }
    if (q.type === "fill") return q.answer.value;
    return q.answer.referenceAnswer;
  }
  function answerText(q, response) {
    if (q.type === "choice") {
      const option = q.options.find(o => o.id === response);
      return option ? response + ". " + option.text : response || "未作答";
    }
    return response || "未填写";
  }
  function render() {
    renderStats();
    renderDayList();
    document.querySelectorAll(".tab-button").forEach(btn => btn.classList.toggle("active", btn.dataset.view === currentView));
    $("challengePanel").classList.toggle("hidden", currentView !== "challenge");
    $("wrongbookPanel").classList.toggle("hidden", currentView !== "wrongbook");
    if (currentView === "challenge") {
      const seen = state.knowledgeSeen && state.knowledgeSeen[currentDay];
      if (knowledgeOpen || !seen) renderKnowledge();
      else renderChallenge();
    } else renderWrongBook();
  }
  function renderKnowledge() {
    const k = (window.MATH_KNOWLEDGE || {})[String(currentDay)];
    if (!k) {
      state.knowledgeSeen = state.knowledgeSeen || {};
      state.knowledgeSeen[currentDay] = true;
      knowledgeOpen = false;
      saveState();
      renderChallenge();
      return;
    }
    const sections = (k.sections || []).map(s =>
      '<section class="know-section"><h3>' + esc(s.h) + '</h3><ul class="know-list">'
      + s.items.map(i => '<li>' + esc(i) + '</li>').join('')
      + '</ul></section>'
    ).join('');
    const formulas = (k.formulas || []).length
      ? '<div class="know-formula"><b>常用公式</b>' + k.formulas.map(f => '<code>' + esc(f) + '</code>').join('') + '</div>'
      : '';
    $("challengeContent").innerHTML =
      '<div class="challenge-head"><div><p class="eyebrow">DAY ' + String(currentDay).padStart(2, "0") + ' · 知识点</p><h2>' + esc(k.title) + '</h2><p>' + esc(k.chapter) + '</p></div><span class="chapter-chip">先看知识点，再答题</span></div>'
      + '<p class="know-intro">' + esc(k.intro) + '</p>'
      + '<div class="know-grid">' + sections + '</div>'
      + formulas
      + '<div class="know-tip"><span>✧</span><p><strong>小提醒</strong><br>' + esc(k.tip) + '</p></div>'
      + '<div class="question-actions"><button class="button button-primary" id="startQuiz">看完了，开始答题 →</button><span class="know-count">共 ' + dayQuestions(currentDay).length + ' 道题</span></div>';
    $("startQuiz").addEventListener("click", () => {
      state.knowledgeSeen = state.knowledgeSeen || {};
      state.knowledgeSeen[currentDay] = true;
      knowledgeOpen = false;
      saveState();
      render();
    });
  }
  function renderStats() {
    const totalDone = days.filter(d => dayDone(d.day)).length;
    const count = answeredCount(currentDay);
    $("scoreValue").textContent = state.score;
    $("dayScoreValue").textContent = dayScore(currentDay);
    renderHearts();
    $("daysValue").textContent = totalDone;
    $("mistakesValue").textContent = activeMistakes().length;
    $("wrongTabCount").textContent = activeMistakes().length;
    $("heroProgressText").textContent = "今日进度 " + count + " / 10";
    $("heroProgressPercent").textContent = Math.round(count * 10) + "%";
    $("heroProgressBar").style.width = count * 10 + "%";
  }
  function renderDayList() {
    $("dayList").innerHTML = days.map(d => {
      const open = unlocked(d.day), done = dayDone(d.day), count = answeredCount(d.day);
      return '<button class="day-card '+(currentDay===d.day?"active ":"")+(done?"done ":"")+'" data-day="'+d.day+'" '+(!open?"disabled":"")+'>'
        +'<span class="day-number">'+(done?"✓":String(d.day).padStart(2,"0"))+'</span>'
        +'<span class="day-text"><strong>'+esc(d.title)+'</strong><small>'+ (open ? (done?"已完成":"已答 "+count+"/10") : "完成前一天后解锁")+'</small></span>'
        +'<span class="day-status">'+(open?(done?"✦":"›"):"⌑")+'</span></button>';
    }).join("");
    $("dayList").querySelectorAll("[data-day]").forEach(btn => btn.addEventListener("click", () => {
      currentDay = Number(btn.dataset.day);
      state.currentDay = currentDay;
      state.hearts = MAX_HEARTS;
      knowledgeOpen = false;
      retryQuestionId = null;
      reviewMode = false;
      const qs = dayQuestions(currentDay);
      const firstPending = qs.findIndex(q => !state.answers[q.id]?.submitted);
      currentIndex = firstPending < 0 ? 0 : firstPending;
      saveState(); render();
    }));
  }
  function renderChallenge() {
    const day = days.find(d => d.day === currentDay);
    const qs = dayQuestions(currentDay);
    if (dayDone(currentDay) && retryQuestionId === null && !reviewMode) {
      const next = days.find(d => d.day === currentDay + 1);
      $("challengeContent").innerHTML = '<div class="all-done"><div class="big-leaf">🌳</div><p class="eyebrow">DAY '+currentDay+' COMPLETE</p><h2>今天的森林长高了一点！</h2><p>本日 10 道题已全部判分。答对加 10 分，答错扣 5 分；错题和解析已收进错题本。</p><span class="completion-badge">今日闯关完成 · 能量 '+state.score+' 分</span><div class="question-actions" style="justify-content:center;margin-top:22px"><button class="button button-secondary" id="reviewDay">回看本日题目</button>'+(next?'<button class="button button-primary" id="nextDay">进入第 '+next.day+' 天</button>':'')+'</div></div>';
      $("reviewDay").addEventListener("click",()=>{currentIndex=0;reviewMode=true;renderReviewQuestion();});
      if(next) $("nextDay").addEventListener("click",()=>{currentDay=next.day;state.currentDay=currentDay;state.hearts=MAX_HEARTS;currentIndex=0;reviewMode=false;saveState();render();});
      return;
    }
    currentIndex = Math.min(Math.max(currentIndex,0),qs.length-1);
    const q = qs[currentIndex];
    const prior = state.answers[q.id];
    const retrying = retryQuestionId === q.id;
    const submitted = !!prior?.submitted && !retrying;
    const draft = drafts[q.id] || {};
    const progress = answeredCount(currentDay);
    $("challengeContent").innerHTML =
      '<div class="challenge-head"><div><p class="eyebrow">DAY '+String(currentDay).padStart(2,"0")+' · '+esc(day.focus)+'</p><h2>'+esc(day.title)+'</h2><p>'+esc(day.chapter)+'　·　按顺序完成 10 道题，提交后立即判分。</p></div><span class="head-right"><button class="button button-secondary button-small" id="openKnowledge">📖 知识点</button><span class="chapter-chip">'+progress+' / 10 完成</span></span></div>'
      +'<div class="day-progress"><div class="progress-label"><span>今日闯关进度</span><span>'+progress*10+'%</span></div><div class="progress-track"><span style="width:'+progress*10+'%"></span></div></div>'
      +'<article class="question-card"><div class="question-top"><span class="q-index">QUESTION '+String(currentIndex+1).padStart(2,"0")+' / 10</span><span class="type-chip">'+typeLabel(q.type)+'　·　'+esc(q.difficulty)+'</span></div>'
      +'<p class="question-prompt">'+esc(q.prompt)+'</p>'+renderAnswerInput(q,draft,prior,submitted,retrying)
      +(submitted?renderFeedback(q,prior):"")
      +'<div class="question-actions">'+(currentIndex>0?'<button class="button button-secondary" id="prevQuestion">← 上一题</button>':'')
      +(!submitted?'<button class="button button-primary" id="submitAnswer">提交并评分</button>':'<button class="button button-secondary" id="nextQuestion">'+(currentIndex===9?(reviewMode?"返回闯关":"回到第 1 题"):"下一题 →")+'</button>')
      +(submitted&&prior.delta!==0?'<span class="score-change '+(prior.delta<0?"negative":"")+'">'+(prior.delta>0?"+":"")+prior.delta+' 分</span>':"")
      +(retrying?'<span class="score-change">复习作答不重复加减分</span>':"")
      +'</div></article>';
    bindQuestion(q,prior,submitted,retrying);
    const kb = $("openKnowledge");
    if (kb) kb.addEventListener("click", () => { knowledgeOpen = true; render(); });
  }
  function typeLabel(type) { return type==="choice"?"选择题":type==="fill"?"填空题":"手写问答"; }
  function renderAnswerInput(q,draft,prior,submitted,retrying) {
    const response = submitted ? prior.response : retrying ? "" : (draft.response ?? "");
    if(q.type==="choice") return '<div class="choices">'+q.options.map(o=>{
      const chosen=response===o.id, correct=submitted&&prior.correct&&q.answer.optionId===o.id, wrong=submitted&&!prior.correct&&chosen;
      return '<button class="choice-option '+(chosen?"selected ":"")+(correct?"correct ":"")+(wrong?"wrong":"")+'" data-option="'+o.id+'" '+(submitted?"disabled":"")+'><span class="choice-key">'+o.id+'</span><span>'+esc(o.text)+'</span>'+(correct?'<span class="day-status">✓</span>':"")+'</button>';
    }).join("")+'</div>';
    if(q.type==="fill") return '<input id="fillAnswer" class="answer-input" autocomplete="off" placeholder="输入答案后提交，例如：(-1, 3)" value="'+esc(response)+'" '+(submitted?"disabled":"")+'>';
    return '<p class="written-help">在画布写出过程，并在下方文字框填写关键步骤和结果。网页会根据评分要点自动判分；画布笔迹会一并保存。</p>'
      +'<div class="canvas-wrap"><div class="canvas-toolbar"><span>手写答题区 · 支持鼠标、触屏和触控笔</span><button class="tool-button active" id="penTool" type="button">✎ 画笔</button><button class="tool-button" id="eraserTool" type="button">⌫ 橡皮</button><button class="tool-button" id="clearCanvas" type="button">清空</button></div><canvas class="answer-canvas" id="answerCanvas" aria-label="手写答题区域"></canvas></div>'
      +'<label class="written-label" for="writtenAnswer">评分用文字（关键步骤与最终答案）</label><textarea id="writtenAnswer" class="written-input" placeholder="例如：定义域 x>1；解得 x=3。" '+(submitted?"disabled":"")+'>'+esc(response)+'</textarea>';
  }
  function renderFeedback(q,record) {
    const correct = record.correct;
    return '<div class="feedback '+(correct?"good":"bad")+'"><h3>'+(correct?"✓ 回答正确":"✦ 这题答错了")+' · '+(correct?"获得 10 分":"扣除 5 分")+'</h3>'
      +'<p><strong>正确答案：</strong><span class="answer-reveal">'+esc(answerDisplay(q))+'</span></p>'
      +'<p><strong>解析：</strong>'+esc(q.explanation)+'</p>'
      +(q.type==="written"?'<p>自动判分依据本题评分要点关键词；手写内容已保存在本机。</p>':"")
      +'</div>';
  }
  function bindQuestion(q,prior,submitted,retrying) {
    if(q.type==="choice"&&!submitted){
      document.querySelectorAll("[data-option]").forEach(btn=>btn.addEventListener("click",()=>{
        drafts[q.id]={...(drafts[q.id]||{}),response:btn.dataset.option};
        document.querySelectorAll("[data-option]").forEach(b=>b.classList.toggle("selected",b===btn));
      }));
    }
    if(q.type==="fill"&&!submitted){$("fillAnswer").addEventListener("input",e=>{drafts[q.id]={...(drafts[q.id]||{}),response:e.target.value};});}
    if(q.type==="written"){
      const canvas=$("answerCanvas");
      initCanvas(canvas,submitted?prior.drawing:retrying?null:(drafts[q.id]?.drawing||prior?.drawing||null),q.id,!submitted);
      if(!submitted){
        $("writtenAnswer").addEventListener("input",e=>{drafts[q.id]={...(drafts[q.id]||{}),response:e.target.value};});
        $("penTool").addEventListener("click",()=>setCanvasTool(false));
        $("eraserTool").addEventListener("click",()=>setCanvasTool(true));
        $("clearCanvas").addEventListener("click",()=>{const ctx=canvas.getContext("2d");ctx.clearRect(0,0,canvas.width,canvas.height);ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);drafts[q.id]={...(drafts[q.id]||{}),drawing:null};});
      }
    }
    const submit=$("submitAnswer");
    if(submit)submit.addEventListener("click",()=>submitQuestion(q,retrying));
    const prev=$("prevQuestion");
    if(prev)prev.addEventListener("click",()=>{currentIndex--;retryQuestionId=null;render();});
    const next=$("nextQuestion");
    if(next)next.addEventListener("click",()=>{if(currentIndex<9){currentIndex++;retryQuestionId=null;render();}else if(reviewMode){reviewMode=false;retryQuestionId=null;render();}else{currentIndex=0;retryQuestionId=null;render();}});
  }
  function setCanvasTool(eraser) {
    eraserMode=eraser;
    $("penTool").classList.toggle("active",!eraser);
    $("eraserTool").classList.toggle("active",eraser);
  }
  function initCanvas(canvas,imageData,questionId,interactive) {
    const rect=canvas.getBoundingClientRect(), ratio=window.devicePixelRatio||1, cssHeight=canvas.clientHeight||170;
    canvas.width=Math.max(1,Math.floor(rect.width*ratio));canvas.height=Math.floor(cssHeight*ratio);
    const ctx=canvas.getContext("2d");ctx.setTransform(ratio,0,0,ratio,0,0);ctx.fillStyle="#fff";ctx.fillRect(0,0,rect.width,cssHeight);
    if(imageData){const image=new Image();image.onload=()=>ctx.drawImage(image,0,0,rect.width,cssHeight);image.src=imageData;}
    if(!interactive){canvas.style.pointerEvents="none";return;}
    let drawing=false;
    const point=e=>{const r=canvas.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};};
    canvas.addEventListener("pointerdown",e=>{drawing=true;canvas.setPointerCapture(e.pointerId);const p=point(e);ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.globalCompositeOperation=eraserMode?"destination-out":"source-over";ctx.strokeStyle="#244b38";ctx.lineWidth=eraserMode?18:2.6;ctx.lineCap="round";ctx.lineJoin="round";ctx.lineTo(p.x+.01,p.y+.01);ctx.stroke();});
    canvas.addEventListener("pointermove",e=>{if(!drawing)return;const p=point(e);ctx.lineTo(p.x,p.y);ctx.stroke();});
    const end=()=>{if(!drawing)return;drawing=false;ctx.globalCompositeOperation="source-over";drafts[questionId]={...(drafts[questionId]||{}),drawing:canvas.toDataURL("image/png")};};
    canvas.addEventListener("pointerup",end);canvas.addEventListener("pointercancel",end);
  }
  function normalize(value) { return String(value??"").normalize("NFKC").toLowerCase().replace(/[\s，,。；;]/g,"").replace(/π/g,"pi"); }
  function grade(q,response) {
    if(q.type==="choice")return response===q.answer.optionId;
    if(q.type==="fill"){
      const value=normalize(response);
      return (q.answer.acceptedAnswers||[q.answer.value]).some(a=>normalize(a)===value);
    }
    const rules=writtenRules[q.id]||[];
    const text=normalize(response);
    return text.length>0&&rules.length>0&&rules.every(group=>group.some(token=>text.includes(normalize(token))));
  }
  const writtenRules={
    "d1-q9":[["充分"],["不必要"],["x=2","x为2"]],
    "d1-q10":[["A⊆B"],["A∩B=A"],["x∈A"],["x∈B"]],
    "d2-q9":[["x(10-x)","x(10−x)"],["≥21",">=21"],["[3,7]","3≤x≤7","3<=x<=7"]],
    "d2-q10":[["(x-1)(x-3)","(x−1)(x−3)","x²-4x+3"],["[1,3]","1≤x≤3","1<=x<=3"],["端点","等号"]],
    "d3-q9":[["x≥-1","x>=-1"],["x<2"],["[-1,2)","-1≤x<2","-1<=x<2"]],
    "d3-q10":[["单调递增"],["f(1)=2","最小值2","最小值为2"],["[2,+∞)","[2,+∞","y≥2","y>=2"]],
    "d4-q9":[["x>1"],["log₂(x²-1)=3","log2(x^2-1)=3","x²-1=8","x^2-1=8"],["x=3"]],
    "d4-q10":[["16"],["log₂4=2","log2(4)=2","=2"],["大于",">"]],
    "d5-q9":[["sin2α=2sinαcosα","sin(2α)=2sinαcosα","sin2α=2sinαcosα"],["24/25"]],
    "d5-q10":[["π/6","pi/6"],["5π/6","5pi/6"],["第一","第二"]]
  };
  Object.entries(writtenRules).forEach(([id,groups])=>{
    if(byId[id]) byId[id].grading={mode:"requiredKeywordGroups",requiredKeywordGroups:groups,correctPoints:10,incorrectPoints:-5,unansweredPoints:0};
  });
  bank.appConfig.interaction.written="画布保存手写过程；评分文字栏由网页按本题必需答案要点自动判分。浏览器不含手写 OCR，因此关键步骤和结论需同时输入文字栏。";
  function submitQuestion(q,retrying) {
    let response="",drawing=null;
    if(q.type==="choice")response=drafts[q.id]?.response||"";
    else if(q.type==="fill")response=$("fillAnswer").value.trim();
    else{response=$("writtenAnswer").value.trim();drawing=$("answerCanvas").toDataURL("image/png");}
    if(!response){alert(q.type==="written"?"请先填写评分用文字，手写画布本身无法被浏览器自动识别。":"请先作答再提交。");return;}
    const correct=grade(q,response),previous=state.answers[q.id],first=!previous;
    const delta=first?(correct?10:-5):0;
    state.score+=delta;
    state.answers[q.id]={submitted:true,response,correct,drawing,delta,attempts:(previous?.attempts||0)+1,mastered:correct||previous?.mastered||false};
    updateWrongBook(q,response,correct);
    if(correct){
      state.hearts = Math.min(MAX_HEARTS, Number.isFinite(state.hearts) ? state.hearts + 1 : MAX_HEARTS);
      confetti(); popPic(RIGHT_PICS);
    } else {
      state.hearts = Math.max(0, (Number.isFinite(state.hearts) ? state.hearts : MAX_HEARTS) - 1);
      buzz(); popPic(WRONG_PICS);
    }
    retryQuestionId=null;
    saveState();render();
    if(!correct && state.hearts===0){
      setTimeout(()=>{
        resetDay(currentDay);
        currentIndex=0;reviewMode=false;retryQuestionId=null;
        render();
        tipBox("爱心用完啦，第 "+currentDay+" 天从头再来 💪");
      },700);
    }
  }
  function updateWrongBook(q,response,correct) {
    let item=state.wrongBook.find(x=>x.questionId===q.id);
    if(!correct){
      if(!item){item={questionId:q.id,day:q.day,prompt:q.prompt,wrongCount:0,mastered:false};state.wrongBook.push(item);}
      item.wrongCount++;item.lastWrongAt=new Date().toISOString();item.learnerAnswer=answerText(q,response);item.correctAnswer=answerDisplay(q);item.explanation=q.explanation;item.mastered=false;
    } else if(item && item.wrongCount>0)item.mastered=true;
  }
  function renderWrongBook() {
    const items=[...state.wrongBook].sort((a,b)=>Number(a.mastered)-Number(b.mastered)||b.day-a.day);
    if(items.length===0){
      $("wrongbookContent").innerHTML='<div class="empty-state"><span>🌿</span><h3>错题本还是空的</h3><p>闯关中答错的题会自动收录在这里，<br>解析和正确答案也会一起保存。</p></div>';return;
    }
    $("wrongbookContent").innerHTML='<div class="wrong-head"><div><p class="eyebrow">REVIEW GARDEN</p><h2>错题复习</h2><p>每一道错题都能长成新的经验。</p></div><span class="chapter-chip">'+activeMistakes().length+' 道待复习</span></div><div class="wrong-list">'
      +items.map(item=>{const q=byId[item.questionId];if(!q)return"";return '<article class="wrong-card"><div class="wrong-card-top"><strong>第 '+item.day+' 天 · '+esc(q.knowledgePoint)+'</strong><span class="wrong-pill '+(item.mastered?"mastered":"")+'">'+(item.mastered?"已掌握":"错 "+item.wrongCount+" 次")+'</span></div><h3>'+esc(q.prompt)+'</h3><p><strong>你的答案：</strong>'+esc(item.learnerAnswer||"—")+'</p><p><strong>正确答案：</strong>'+esc(item.correctAnswer||answerDisplay(q))+'</p><p><span class="explain-label">解析</span>：'+esc(item.explanation||q.explanation)+'</p><button class="button button-secondary" data-retry="'+q.id+'">再练一次 · 不重复计分</button></article>';}).join("")+'</div>';
    $("wrongbookContent").querySelectorAll("[data-retry]").forEach(btn=>btn.addEventListener("click",()=>{const q=byId[btn.dataset.retry];currentDay=q.day;state.currentDay=currentDay;currentIndex=q.order-1;retryQuestionId=q.id;currentView="challenge";drafts[q.id]={};saveState();render();}));
  }
  function renderReviewQuestion() {
    currentView="challenge";
    render();
  }
  document.querySelectorAll(".tab-button").forEach(btn=>btn.addEventListener("click",()=>{currentView=btn.dataset.view;retryQuestionId=null;render();}));
  $("exportSave").addEventListener("click",exportSave);
  $("importSaveBtn").addEventListener("click",()=>$("importFile").click());
  $("importFile").addEventListener("change",importSave);
  $("resetSave").addEventListener("click",resetAll);
  render();
})();
