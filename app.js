
    // =========================================================================
    // 1. EXTRACTED & ENRICHED VOCABULARY DATASET (WORDS 51–100)
    // =========================================================================
    

    // =========================================================================
    // 2. UNIQUE STORAGE KEYS (ISOLATED FROM OTHER DASHBOARDS)
    // =========================================================================
    const STATE_KEY = "net_vocab_prep_51_100_state_v1";
    const HISTORY_KEY = "net_vocab_prep_51_100_history_v1";

    let state = {
      currentTab: "words",
      wordFilter: "ALL",
      searchQuery: "",
      allCardsExpanded: false,
      expandedCardIds: {},
      expandedRootIds: {},
      wordMastery: {},
      unseenWordIds: VOCAB_DATA.map(w => w.id),
      usedOptionSignatures: [],
      quizMode: "custom",
      customLength: 50,
      quizQuestions: [],
      currentQuizIndex: 0,
      focusLabel: "",
      daily: { goal: 10, assigned: {} },
      dailyLog: {}
    };

    let cardLimit = 60;
    let retestSel = {};
    let attemptHistory = [];
    let pendingAction = null;

    let weakDrill = {
      questions: [],
      currentIndex: 0,
      answeredCurrent: false,
      selectedIndex: null,
      correctCount: 0,
      attemptedCount: 0
    };

    // =========================================================================
    // 3. AUDIO PRONUNCIATION (WEB SPEECH API)
    // =========================================================================
    function speakWord(text, e) {
      if (e) e.stopPropagation();
      if (!('speechSynthesis' in window)) {
        showToast("⚠️ Speech synthesis is not supported in this browser.");
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-US';
      utter.rate = 0.92;
      window.speechSynthesis.speak(utter);
    }

    function speakCurrentQuizWord() {
      const q = state.quizQuestions[state.currentQuizIndex];
      if (q && q.wordObj) speakWord(q.wordObj.word);
    }

    function speakCurrentWeakWord() {
      const q = weakDrill.questions[weakDrill.currentIndex];
      if (q && q.wordObj) speakWord(q.wordObj.word);
    }

    // =========================================================================
    // 4. STORAGE & WORD STATUS HELPERS
    // =========================================================================
    function loadPersistedData() {
      try {
        const rawState = localStorage.getItem(STATE_KEY);
        if (rawState) {
          const parsed = JSON.parse(rawState);
          state = {
            ...state,
            ...parsed,
            allCardsExpanded: false,
            expandedCardIds: {},
            expandedRootIds: {}
          };
          (state.quizQuestions || []).forEach(q => { q.wordObj = VOCAB_DATA.find(w => w.id === q.wordId); });
          state.quizQuestions = (state.quizQuestions || []).filter(q => q.wordObj);
          if (!Array.isArray(state.unseenWordIds) || state.unseenWordIds.length === 0) {
            state.unseenWordIds = VOCAB_DATA.map(w => w.id);
          }
        }
      } catch (err) {
        console.warn("Failed to load state:", err);
      }

      try {
        const rawHist = localStorage.getItem(HISTORY_KEY);
        if (rawHist) {
          const parsedHist = JSON.parse(rawHist);
          if (Array.isArray(parsedHist)) attemptHistory = parsedHist;
        }
      } catch (err) {
        console.warn("Failed to load history:", err);
      }
    }

    function saveState() {
      try {
        localStorage.setItem(STATE_KEY, JSON.stringify({
          wordFilter: state.wordFilter,
          searchQuery: state.searchQuery,
          wordMastery: state.wordMastery,
          unseenWordIds: state.unseenWordIds,
          usedOptionSignatures: state.usedOptionSignatures.slice(-400),
          quizMode: state.quizMode,
          customLength: state.customLength,
          quizQuestions: (state.quizQuestions || []).map(q => ({ ...q, wordObj: undefined })),
          currentQuizIndex: state.currentQuizIndex,
          focusLabel: state.focusLabel,
          daily: state.daily,
          dailyLog: state.dailyLog
        }));
      } catch (err) {
        console.warn("Failed to save state:", err);
      }
    }

    function saveHistory() {
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(attemptHistory));
      } catch (err) {
        console.warn("Failed to save history:", err);
      }
    }

    function getWordStatus(wordId) {
      const rec = state.wordMastery[wordId];
      if (!rec || !rec.attempts || rec.attempts === 0) return "YELLOW";
      return (rec.last === false || (rec.last === undefined && rec.wrongCount > 0)) ? "RED" : "GREEN";
    }

    function recordWordResult(wordId, isCorrect) {
      const prev = state.wordMastery[wordId] || { attempts: 0, correctCount: 0, wrongCount: 0 };
      prev.attempts += 1;
      prev.last = !!isCorrect;
      logDaily(wordId, isCorrect);
      if (isCorrect) {
        prev.correctCount += 1;
      } else {
        prev.wrongCount += 1;
      }
      state.wordMastery[wordId] = prev;
      state.unseenWordIds = state.unseenWordIds.filter(id => id !== wordId);
      if (state.unseenWordIds.length === 0) {
        state.unseenWordIds = VOCAB_DATA.map(w => w.id);
      }
      saveState();
    }

    function getCategorizedWords() {
      const green = [];
      const red = [];
      const yellow = [];
      VOCAB_DATA.forEach(w => {
        const st = getWordStatus(w.id);
        if (st === "GREEN") green.push(w);
        else if (st === "RED") red.push(w);
        else yellow.push(w);
      });
      return { green, red, yellow };
    }

    function updateMasteryHeader() {
      const { green, red } = getCategorizedWords();
      const total = VOCAB_DATA.length;
      const wb = document.querySelector('#tab-btn-words span'); if (wb) wb.textContent = `📚 Word Cards (${total})`;
      const pct = Math.round((green.length / total) * 100);
      document.getElementById("mastery-percent-text").textContent = `${pct}% Mastered`;
      document.getElementById("mastery-ratio-circle").textContent = `${green.length}/${total}`;
      document.getElementById("weak-count-badge").textContent = red.length;
      document.getElementById("weak-mode-badge").textContent = `${red.length} Red Word${red.length === 1 ? "" : "s"}`;
    }

    // =========================================================================
    // 5. TAB NAVIGATION
    // =========================================================================
    function switchTab(tabName) {
      state.currentTab = tabName;
      document.querySelectorAll(".tab-panel").forEach(p => p.classList.add("hidden"));
      document.getElementById(`tab-${tabName}`).classList.remove("hidden");

      document.querySelectorAll(".tab-btn").forEach(btn => {
        btn.classList.remove("bg-indigo-600", "text-white", "shadow-sm");
        btn.classList.add("text-slate-600", "hover:bg-slate-100");
      });
      const active = document.getElementById(`tab-btn-${tabName}`);
      active.classList.remove("text-slate-600", "hover:bg-slate-100");
      active.classList.add("bg-indigo-600", "text-white", "shadow-sm");

      updateMasteryHeader();
      if (tabName === "words") renderWordCards();
      if (tabName === "quiz") {
        if (!state.quizQuestions || state.quizQuestions.length === 0) {
          buildQuizQuestions(state.quizMode, state.customLength, false);
        }
        renderQuizUI();
      }
      if (tabName === "weak") initWeakPractice();
      if (tabName === "daily") renderDaily();
      if (tabName === "report") renderProgressAndHistory();
    }

    // =========================================================================
    // 6. TAB 1 — INTERACTIVE WORD CARDS & STRICT EXPAND RULES
    // =========================================================================
    function renderWordCards() {
      const container = document.getElementById("word-cards-container");
      const query = state.searchQuery.trim().toLowerCase();
      const filter = state.wordFilter;

      const filtered = VOCAB_DATA.filter(item => {
        const status = getWordStatus(item.id);
        if (state.onlyIds && !state.onlyIds.includes(item.id)) return false;
        if (filter === "MEDIUM" && item.difficulty !== "Medium") return false;
        if (filter === "ADVANCED" && item.difficulty !== "Advanced") return false;
        if (filter === "GREEN" && status !== "GREEN") return false;
        if (filter === "RED" && status !== "RED") return false;
        if (filter === "YELLOW" && status !== "YELLOW") return false;

        if (query) {
          const hay = [
            item.word,
            item.definition,
            item.urdu,
            item.origin,
            item.breakdown,
            item.urduRoot,
            item.connection,
            item.memoryTrick,
            ...item.synonyms,
            ...item.antonyms
          ].join(" ").toLowerCase();
          return hay.includes(query);
        }
        return true;
      });

      document.getElementById("word-list-count-label").innerHTML = (state.onlyIds ? '<button onclick="state.onlyIds=null;renderWordCards()" class="mr-2 px-2 py-0.5 rounded bg-indigo-600 text-white font-bold">Today\'s words only — show all ✕</button>' : "") + `Showing ${filtered.length} of ${VOCAB_DATA.length} words (${VOCAB_DATA.filter(w => w.origin).length} with root details, ${VOCAB_DATA.filter(w => w.urdu).length} with Urdu) • Tap card header to expand`;

      if (filtered.length === 0) {
        container.innerHTML = `
          <div class="col-span-full bg-white rounded-2xl border border-slate-200 p-8 text-center">
            <p class="text-sm font-bold text-slate-700">No matching words found.</p>
            <p class="text-xs text-slate-500 mt-1">Adjust your search query or filter pill.</p>
          </div>
        `;
        return;
      }

      const shown = filtered.slice(0, cardLimit);
      container.innerHTML = shown.map(item => {
        const status = getWordStatus(item.id);
        const isMainExpanded = state.allCardsExpanded || !!state.expandedCardIds[item.id];
        const isRootExpanded = !!state.expandedRootIds[item.id];

        const dotClass =
          status === "GREEN" ? "bg-emerald-500 ring-4 ring-emerald-100" :
          status === "RED" ? "bg-rose-500 ring-4 ring-rose-100" :
          "bg-amber-400 ring-4 ring-amber-100";

        const borderClass =
          status === "GREEN" ? "border-emerald-200" :
          status === "RED" ? "border-rose-200" :
          "border-slate-200/90";

        const diffBadgeClass =
          item.difficulty === "Advanced"
            ? "bg-purple-50 text-purple-700 border-purple-200"
            : "bg-sky-50 text-sky-700 border-sky-200";

        return `
          <div class="bg-white rounded-2xl shadow-xs border ${borderClass} overflow-hidden transition hover:shadow-md">
            <!-- Compact Top Header Row (Stacked cleanly so English badges & Urdu meaning never overlap) -->
            <div onclick="toggleCardMain(${item.id})" role="button" tabindex="0" class="w-full text-left p-3.5 sm:p-4 flex flex-col gap-2 cursor-pointer select-none">
              <div class="flex items-center justify-between gap-2">
                <div class="flex flex-wrap items-center gap-2 min-w-0">
                  <span class="w-2.5 h-2.5 rounded-full shrink-0 ${dotClass}" title="Status: ${status}"></span>
                  <span class="text-xs font-extrabold text-slate-400 shrink-0">#${item.id}</span>
                  <h3 class="text-base sm:text-lg font-extrabold text-slate-900 break-words">${item.word}</h3>
                  <span class="text-xs font-mono text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md shrink-0">
                    ${item.pronunciation ? '/' + item.pronunciation + '/' : ''}
                  </span>
                  <button type="button" onclick="speakWord('${item.word.replace(/'/g, "\\'")}', event)" title="Pronounce ${item.word}" class="w-7 h-7 rounded-full bg-indigo-100 hover:bg-indigo-200 text-indigo-700 flex items-center justify-center text-xs transition shrink-0">
                    🔊
                  </button>
                  <span class="text-[11px] font-bold px-2 py-0.5 rounded-md border ${diffBadgeClass} shrink-0">
                    ${item.difficulty}
                  </span>
                </div>

                <span class="w-7 h-7 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center text-xs font-bold shrink-0 transition-transform ${isMainExpanded ? 'rotate-180 bg-indigo-100 text-indigo-700' : ''}">
                  ▼
                </span>
              </div>

              <!-- Urdu Meaning placed cleanly below on its own line -->
              <div class="w-full pt-1.5 border-t border-slate-100/90 flex items-center justify-end">
                <span class="urdu-text text-sm sm:text-base font-bold text-slate-800 text-right leading-loose" dir="rtl">
                  ${item.urdu}
                </span>
              </div>
            </div>

            <!-- Main Expandable Details -->
            <div class="${isMainExpanded ? 'block' : 'hidden'} px-4 pb-4 pt-2.5 border-t border-slate-100 bg-slate-50/60 space-y-3 text-xs sm:text-sm animate-fade-in">
              <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span class="font-mono bg-white px-2 py-0.5 rounded border border-slate-200">${item.pronunciation ? '/' + item.pronunciation + '/' : ''}</span>
                <span class="font-semibold">Status: <strong class="${status === 'GREEN' ? 'text-emerald-700' : status === 'RED' ? 'text-rose-700' : 'text-amber-700'}">${status}</strong></span>
              </div>

              <div>
                <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">English Definition</span>
                <p class="text-slate-800 font-medium mt-0.5">${item.definition}</p>
              </div>
              ${item.origin ? '' : '<div class="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">🌱 Root word, example sentence and memory trick for this word are still being added.</div>'}

              <div class="${item.enriched ? 'grid' : 'hidden'} grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div class="bg-emerald-50/70 border border-emerald-100 rounded-xl p-2.5">
                  <span class="text-[11px] font-bold uppercase tracking-wider text-emerald-700 block mb-1.5">Synonyms (${item.synonyms.length})</span>
                  <div class="flex flex-wrap gap-1">
                    ${item.synonyms.map(s => `<span class="px-2 py-0.5 bg-white text-emerald-800 border border-emerald-200 rounded-md text-xs font-semibold">${s}</span>`).join("")}
                  </div>
                </div>

                <div class="bg-rose-50/70 border border-rose-100 rounded-xl p-2.5">
                  <span class="text-[11px] font-bold uppercase tracking-wider text-rose-700 block mb-1.5">Antonyms (${item.antonyms.length})</span>
                  <div class="flex flex-wrap gap-1">
                    ${item.antonyms.map(a => `<span class="px-2 py-0.5 bg-white text-rose-800 border border-rose-200 rounded-md text-xs font-semibold">${a}</span>`).join("")}
                  </div>
                </div>
              </div>

              <div class="${item.example ? '' : 'hidden'} bg-white border border-slate-200/80 rounded-xl p-2.5">
                <span class="text-[11px] font-bold uppercase tracking-wider text-indigo-600 block mb-0.5">Example Sentence</span>
                <p class="text-slate-700 italic">"${item.example}"</p>
              </div>

              <!-- Strictly Manual Per-Word Collapsible Root Section -->
              <div class="${item.origin ? '' : 'hidden'} bg-amber-50/60 border border-amber-200/80 rounded-xl overflow-hidden">
                <button type="button" onclick="toggleCardRoot(${item.id}, event)" class="w-full px-3 py-2 flex items-center justify-between text-left text-xs font-extrabold text-amber-900 hover:bg-amber-100/60 transition">
                  <span>🌱 Root Word, Origin &amp; Memory Trick</span>
                  <span>${isRootExpanded ? 'Hide ▲' : 'Show ▼'}</span>
                </button>
                <div class="${isRootExpanded ? 'block' : 'hidden'} px-3 pb-3 pt-1.5 border-t border-amber-200/70 space-y-2 text-xs text-slate-700 animate-fade-in">
                  <div><strong class="text-slate-900">Origin &amp; Root:</strong> ${item.origin}</div>
                  <div><strong class="text-slate-900">Component Breakdown:</strong> <span class="font-mono text-indigo-700">${item.breakdown}</span></div>
                  <div>
                    <strong class="text-slate-900 block mb-0.5">Urdu Root Explanation:</strong>
                    <span class="urdu-text text-sm text-slate-800 block" dir="rtl">${item.urduRoot}</span>
                  </div>
                  <div><strong class="text-slate-900">Connection to Meaning:</strong> ${item.connection}</div>
                  <div class="bg-white/90 border border-amber-200 rounded-lg p-2">
                    <strong class="text-amber-800">Memory Trick:</strong> ${item.memoryTrick}
                  </div>
                </div>
              </div>
            </div>
          </div>
        `;
      }).join("") + (filtered.length > shown.length ? `<div class="col-span-full text-center"><button onclick="cardLimit+=60;renderWordCards()" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-bold">Load more (${filtered.length - shown.length} left)</button></div>` : "");
    }

    function toggleCardMain(wordId) {
      if (state.allCardsExpanded) {
        state.allCardsExpanded = false;
        VOCAB_DATA.forEach(w => {
          state.expandedCardIds[w.id] = w.id !== wordId;
        });
        document.getElementById("toggle-expand-all-btn").textContent = "Expand All";
      } else {
        state.expandedCardIds[wordId] = !state.expandedCardIds[wordId];
      }
      renderWordCards();
    }

    function toggleCardRoot(wordId, e) {
      if (e) e.stopPropagation();
      state.expandedRootIds[wordId] = !state.expandedRootIds[wordId];
      renderWordCards();
    }

    function toggleExpandAllCards() {
      state.allCardsExpanded = !state.allCardsExpanded;
      if (!state.allCardsExpanded) {
        state.expandedCardIds = {};
      }
      document.getElementById("toggle-expand-all-btn").textContent =
        state.allCardsExpanded ? "Collapse All" : "Expand All";
      renderWordCards();
    }

    document.getElementById("word-search-input").addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      saveState();
      renderWordCards();
    });

    document.querySelectorAll(".filter-pill").forEach(pill => {
      pill.addEventListener("click", () => {
        state.wordFilter = pill.dataset.filter;
        saveState();
        document.querySelectorAll(".filter-pill").forEach(p => {
          if (p.dataset.filter === "GREEN") p.className = "filter-pill px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap transition";
          else if (p.dataset.filter === "RED") p.className = "filter-pill px-3 py-1.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap transition";
          else if (p.dataset.filter === "YELLOW") p.className = "filter-pill px-3 py-1.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap transition";
          else p.className = "filter-pill px-3 py-1.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 whitespace-nowrap transition";
        });
        pill.className = "filter-pill px-3 py-1.5 rounded-full text-xs font-bold bg-indigo-600 text-white whitespace-nowrap transition";
        renderWordCards();
      });
    });

    // =========================================================================
    // 7. TAB 2 — MULTI-MODE DYNAMIC NET QUIZ
    // =========================================================================
    function shuffleArray(arr) {
      const copy = [...arr];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    }

    function createOptionSignature(wordId, askAntonym, options) {
      const sorted = [...options].map(o => o.toLowerCase()).sort().join("|");
      return `${wordId}:${askAntonym ? "ANT" : "SYN"}:${sorted}`;
    }

    function getAllCandidatePool(excludeWordId, forbidSet) {
      const pool = [];
      VOCAB_DATA.forEach(w => {
        if (w.id === excludeWordId) return;
        w.synonyms.forEach(s => {
          if (!forbidSet.has(s.toLowerCase())) pool.push(s);
        });
      });
      return [...new Set(pool)];
    }

    function makeQuestionForWord(wordObj, qNum, styleMode, allowNuanceTrap, avoidRepeatSignature) {
      if (!wordObj.synonyms.length) return makeMeaningQuestion(wordObj, qNum, styleMode);
      const askAntonym = (qNum % 2 === 0) && wordObj.antonyms.length > 0;
      const correctAnswer = askAntonym
        ? wordObj.antonyms[qNum % wordObj.antonyms.length]
        : wordObj.synonyms[qNum % wordObj.synonyms.length];

      const forbid = new Set([
        correctAnswer.toLowerCase(),
        ...wordObj.synonyms.map(s => s.toLowerCase()),
        ...wordObj.antonyms.map(a => a.toLowerCase())
      ]);

      const mine = new Set([...wordObj.synonyms, ...wordObj.antonyms].map(x => x.toLowerCase()));
      VOCAB_DATA.forEach(o => {
        if (o.id !== wordObj.id && o.synonyms.some(x => mine.has(x.toLowerCase()))) o.synonyms.forEach(x => forbid.add(x.toLowerCase()));
      });
      let distractors = [];
      if (allowNuanceTrap && Math.random() < 0.5) {
        const sameDiff = [];
        VOCAB_DATA.forEach(other => {
          if (other.id !== wordObj.id && other.difficulty === wordObj.difficulty) {
            other.synonyms.forEach(s => {
              if (!forbid.has(s.toLowerCase())) sameDiff.push(s);
            });
          }
        });
        distractors = shuffleArray([...new Set(sameDiff)]).slice(0, 3);
      }

      if (distractors.length < 3) {
        const fallback = shuffleArray(getAllCandidatePool(wordObj.id, forbid));
        for (const cand of fallback) {
          if (!distractors.includes(cand)) distractors.push(cand);
          if (distractors.length === 3) break;
        }
      }

      let options = shuffleArray([correctAnswer, ...distractors.slice(0, 3)]);
      let sig = createOptionSignature(wordObj.id, askAntonym, options);

      if (avoidRepeatSignature) {
        const usedSet = new Set(state.usedOptionSignatures);
        for (let attempt = 0; attempt < 8; attempt++) {
          if (!usedSet.has(sig)) break;
          options = shuffleArray([correctAnswer, ...shuffleArray(distractors).slice(0, 3)]);
          sig = createOptionSignature(wordObj.id, askAntonym, options);
        }
      }

      state.usedOptionSignatures.push(sig);

      const typeLabel = askAntonym ? "Most Appropriate Antonym" : "Closest Synonym";
      const instruction = askAntonym
        ? "Select the word most opposite in meaning to:"
        : "Select the word closest in meaning to:";

      const correctIndex = options.indexOf(correctAnswer);
      const shortDef = wordObj.definition.split(";")[0].toLowerCase();
      const distractorReasons = options
        .map((opt, idx) => idx === correctIndex ? null : `${opt} does not match ${wordObj.word} (${shortDef})`)
        .filter(Boolean)
        .slice(0, 2)
        .join("; ");

      return {
        qNumber: qNum,
        wordId: wordObj.id,
        wordObj,
        type: typeLabel,
        styleLabel: styleMode,
        instruction,
        promptWord: wordObj.word.toUpperCase(),
        options,
        correctIndex,
        explanation: `"${correctAnswer}" is the ${askAntonym ? "antonym" : "synonym"} for ${wordObj.word} (${wordObj.definition}). Distractor check: ${distractorReasons}.`,
        selectedIndex: null,
        isCorrect: null
      };
    }

    function buildQuizQuestions(mode, len, avoidRepeat) {
      state.quizMode = mode;
      if (len) state.customLength = len;

      const generated = [];
      if (mode === "sequential") {
        VOCAB_DATA.forEach((w, idx) => {
          generated.push(makeQuestionForWord(w, idx + 1, "Foundation", false, false));
        });
      } else if (mode === "custom") {
        const targetCount = state.customLength || 50;
        const unseenIds = new Set(state.unseenWordIds);
        const unseenList = shuffleArray(VOCAB_DATA.filter(w => unseenIds.has(w.id)));
        const seenList = shuffleArray(VOCAB_DATA.filter(w => !unseenIds.has(w.id)));
        const orderedPool = [...unseenList, ...seenList];

        for (let i = 0; i < targetCount; i++) {
          const wordObj = orderedPool[i % orderedPool.length];
          const isNuance = (i % 2 === 1);
          generated.push(
            makeQuestionForWord(
              wordObj,
              i + 1,
              isNuance ? "NET Nuance Trap" : "Standard",
              isNuance,
              true
            )
          );
        }
      } else {
        const shuffledWords = shuffleArray(VOCAB_DATA);
        shuffledWords.forEach((w, idx) => {
          const isNuance = idx % 2 === 1;
          generated.push(
            makeQuestionForWord(
              w,
              idx + 1,
              isNuance ? "NET Nuance" : "Standard",
              isNuance,
              avoidRepeat
            )
          );
        });
      }

      state.quizQuestions = generated;
      state.currentQuizIndex = 0;
      saveState();
    }

    function getSolvedCountInActiveQuiz() {
      return (state.quizQuestions || []).filter(q => q.selectedIndex !== null).length;
    }

    function requestModeSwitch(targetMode, optionalLen) {
      const solved = getSolvedCountInActiveQuiz();
      if (solved >= 1) {
        pendingAction = () => {
          if (optionalLen) state.customLength = optionalLen;
          buildQuizQuestions(targetMode, optionalLen || state.customLength, targetMode === "random");
          renderQuizUI();
        };
        document.getElementById("conditional-save-desc").textContent =
          `You have solved ${solved} question(s) in the current quiz. Save this attempt before moving on?`;
        document.getElementById("conditional-save-modal").classList.remove("hidden");
        return;
      }

      if (optionalLen) state.customLength = optionalLen;
      buildQuizQuestions(targetMode, optionalLen || state.customLength, targetMode === "random");
      renderQuizUI();
    }

    function selectCustomLength(len) {
      if (state.quizMode === "custom" && state.customLength === len) return;
      requestModeSwitch("custom", len);
    }

    function cancelPendingAction() {
      pendingAction = null;
      document.getElementById("conditional-save-modal").classList.add("hidden");
    }

    function resolveConditionalSave(shouldSave) {
      document.getElementById("conditional-save-modal").classList.add("hidden");
      if (shouldSave) {
        saveCurrentQuizAttemptToHistory(false);
      }
      const act = pendingAction;
      pendingAction = null;
      if (typeof act === "function") act();
    }

    function renderModeControls() {
      const seqBtn = document.getElementById("mode-seq-btn");
      const custBtn = document.getElementById("mode-custom-btn");
      const randBtn = document.getElementById("mode-random-btn");
      const custBox = document.getElementById("custom-length-controls");
      const desc = document.getElementById("quiz-mode-description");

      const activeCls = "px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold bg-indigo-600 text-white shadow-xs transition";
      const idleCls = "px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition";

      seqBtn.className = state.quizMode === "sequential" ? activeCls : idleCls;
      custBtn.className = state.quizMode === "custom" ? activeCls : idleCls;
      randBtn.className = state.quizMode === "random" ? activeCls : idleCls;

      if (state.quizMode === "custom") {
        custBox.classList.remove("hidden");
        desc.textContent = `Custom Length (${state.customLength} MCQs): Prioritizes unseen words first across sessions with a 50/50 mix of standard & NET nuance-trap distractors.`;
      } else if (state.quizMode === "focus") {
        custBox.classList.add("hidden");
        desc.textContent = `${state.focusLabel || "Focus"}: a test built only from your chosen words.`;
      } else if (state.quizMode === "random") {
        custBox.classList.add("hidden");
        desc.textContent = "Random / Regenerate: Freshly shuffled questions with brand-new 4-option combinations that avoid repeating previous option sets.";
      } else {
        custBox.classList.add("hidden");
        desc.textContent = `Sequential Mode: Tests all ${VOCAB_DATA.length} words in order with direct questions (words without synonym data get meaning questions).`;
      }

      document.querySelectorAll(".custom-len-btn").forEach(btn => {
        const l = parseInt(btn.dataset.len, 10);
        if (l === state.customLength) {
          btn.className = "custom-len-btn px-2.5 py-1 rounded-lg text-xs font-extrabold bg-indigo-600 text-white border border-indigo-600 transition";
        } else {
          btn.className = "custom-len-btn px-2.5 py-1 rounded-lg text-xs font-extrabold bg-white text-indigo-700 border border-indigo-200 hover:bg-indigo-600 hover:text-white transition";
        }
      });
    }

    function renderQuizScoreboard() {
      const qs = state.quizQuestions || [];
      const total = qs.length;
      const attempted = qs.filter(q => q.selectedIndex !== null).length;
      const correct = qs.filter(q => q.isCorrect === true).length;
      const incorrect = qs.filter(q => q.isCorrect === false).length;
      const remaining = total - attempted;
      const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;

      document.getElementById("q-stat-total").textContent = total;
      document.getElementById("q-stat-attempted").textContent = attempted;
      document.getElementById("q-stat-correct").textContent = correct;
      document.getElementById("q-stat-incorrect").textContent = incorrect;
      document.getElementById("q-stat-remaining").textContent = remaining;
      document.getElementById("q-stat-accuracy").textContent = `${accuracy}%`;

      const banner = document.getElementById("quiz-complete-banner");
      if (total > 0 && attempted === total) {
        banner.classList.remove("hidden");
        document.getElementById("quiz-complete-summary").textContent =
          `Score: ${correct} / ${total} (${accuracy}% accuracy) in ${state.quizMode.toUpperCase()} mode.`;
      } else {
        banner.classList.add("hidden");
      }
    }

    function renderQuizNavigator() {
      const grid = document.getElementById("quiz-navigator-grid");
      const qs = state.quizQuestions || [];
      grid.innerHTML = qs.map((q, idx) => {
        const isCurrent = idx === state.currentQuizIndex;
        let cls = "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100";
        if (q.selectedIndex !== null) {
          cls = q.isCorrect
            ? "bg-emerald-500 text-white border-emerald-600"
            : "bg-rose-500 text-white border-rose-600";
        }
        if (isCurrent) cls += " ring-2 ring-indigo-600 ring-offset-1 font-extrabold";

        return `
          <button type="button" onclick="jumpMainQuiz(${idx})" class="w-7 h-7 rounded-lg text-[11px] font-bold border transition flex items-center justify-center ${cls}">
            ${q.qNumber}
          </button>
        `;
      }).join("");
    }

    function jumpMainQuiz(idx) {
      if (idx >= 0 && idx < state.quizQuestions.length) {
        state.currentQuizIndex = idx;
        saveState();
        renderQuizUI();
      }
    }

    function renderQuizUI() {
      renderModeControls();
      renderQuizScoreboard();
      renderQuizNavigator();

      const qs = state.quizQuestions || [];
      if (qs.length === 0) return;

      const idx = Math.min(state.currentQuizIndex, qs.length - 1);
      state.currentQuizIndex = idx;
      const q = qs[idx];
      const w = q.wordObj || VOCAB_DATA.find(item => item.id === q.wordId);

      document.getElementById("quiz-q-number").textContent = `Question ${q.qNumber} of ${qs.length}`;
      document.getElementById("quiz-q-type").textContent = q.type;
      document.getElementById("quiz-q-style").textContent = q.styleLabel;
      document.getElementById("quiz-word-pronunciation").textContent = `/${w.pronunciation}/`;
      document.getElementById("quiz-instruction").textContent = q.instruction;
      document.getElementById("quiz-target-word").textContent = q.promptWord;

      const letters = ["A", "B", "C", "D"];
      const answered = q.selectedIndex !== null;

      document.getElementById("quiz-options-container").innerHTML = q.options.map((opt, optIdx) => {
        let btnClass = "bg-slate-50 hover:bg-indigo-50/70 border-slate-200 text-slate-800 cursor-pointer";
        let badgeClass = "bg-white border-slate-300 text-slate-700";
        let badgeTag = "";
        let disabled = "";

        if (answered) {
          disabled = "disabled";
          if (optIdx === q.correctIndex) {
            btnClass = "bg-emerald-600 border-emerald-700 text-white font-bold shadow-sm cursor-not-allowed";
            badgeClass = "bg-emerald-800 border-emerald-500 text-white";
            badgeTag = `<span class="ml-auto text-xs font-extrabold bg-white/20 px-2 py-0.5 rounded-md">✓ Correct</span>`;
          } else if (optIdx === q.selectedIndex && !q.isCorrect) {
            btnClass = "bg-rose-600 border-rose-700 text-white font-bold shadow-sm cursor-not-allowed";
            badgeClass = "bg-rose-800 border-rose-500 text-white";
            badgeTag = `<span class="ml-auto text-xs font-extrabold bg-white/20 px-2 py-0.5 rounded-md">✗ Selected</span>`;
          } else {
            btnClass = "bg-slate-100 border-slate-200 text-slate-400 opacity-70 cursor-not-allowed";
            badgeClass = "bg-slate-200 border-slate-300 text-slate-500";
          }
        }

        return `
          <button type="button" ${disabled} onclick="selectMainQuizOption(${optIdx})" class="w-full text-left p-3.5 sm:p-4 rounded-xl border-2 transition flex items-center gap-3.5 ${btnClass}">
            <span class="w-8 h-8 rounded-lg border flex items-center justify-center text-xs font-extrabold shrink-0 ${badgeClass}">
              ${letters[optIdx]}
            </span>
            <span class="text-sm sm:text-base font-semibold">${opt}</span>
            ${badgeTag}
          </button>
        `;
      }).join("");

      const feedbackBox = document.getElementById("quiz-feedback-box");
      const lockHint = document.getElementById("quiz-lock-hint");
      const prevBtn = document.getElementById("quiz-prev-btn");
      const nextBtn = document.getElementById("quiz-next-btn");

      prevBtn.disabled = idx === 0;
      nextBtn.disabled = idx === qs.length - 1;

      if (answered) {
        feedbackBox.classList.remove("hidden");
        feedbackBox.className = q.isCorrect
          ? "mt-5 rounded-2xl p-4 border bg-emerald-50 border-emerald-200 animate-fade-in"
          : "mt-5 rounded-2xl p-4 border bg-rose-50 border-rose-200 animate-fade-in";

        const titleEl = document.getElementById("quiz-feedback-title");
        titleEl.className = `text-sm sm:text-base font-extrabold ${q.isCorrect ? "text-emerald-800" : "text-rose-800"}`;
        titleEl.textContent = q.isCorrect
          ? "✅ Correct Answer!"
          : "❌ Incorrect — Word Marked Red";

        document.getElementById("quiz-feedback-reason").textContent = q.explanation;
        document.getElementById("quiz-feedback-urdu").textContent = w.urdu;
        lockHint.textContent = "Answered • Swipe or click Next";
      } else {
        feedbackBox.classList.add("hidden");
        lockHint.textContent = "Tap any option for instant checking";
      }
    }

    function selectMainQuizOption(optIdx) {
      const q = state.quizQuestions[state.currentQuizIndex];
      if (!q || q.selectedIndex !== null) return;

      const isCorrect = optIdx === q.correctIndex;
      q.selectedIndex = optIdx;
      q.isCorrect = isCorrect;

      recordWordResult(q.wordId, isCorrect);
      updateMasteryHeader();
      renderQuizUI();
    }

    function navigateMainQuiz(delta) {
      const nextIdx = state.currentQuizIndex + delta;
      if (nextIdx >= 0 && nextIdx < state.quizQuestions.length) {
        state.currentQuizIndex = nextIdx;
        saveState();
        renderQuizUI();
        const card = document.getElementById("main-quiz-card");
        card.classList.remove("swipe-next", "swipe-prev");
        void card.offsetWidth;
        card.classList.add(delta > 0 ? "swipe-next" : "swipe-prev");
      }
    }

    function saveCurrentQuizAttemptToHistory(showMsg) {
      const qs = state.quizQuestions || [];
      const attempted = qs.filter(q => q.selectedIndex !== null).length;
      if (attempted === 0) {
        if (showMsg) showToast("⚠️ Solve at least 1 question before saving.");
        return;
      }
      const correct = qs.filter(q => q.isCorrect === true).length;
      const accuracy = Math.round((correct / attempted) * 100);
      const cats = getCategorizedWords();

      const entry = {
        attemptNumber: attemptHistory.length + 1,
        mode: state.quizMode === "custom" ? `Custom (${state.customLength})` : state.quizMode === "random" ? "Random / Regenerate" : state.quizMode === "focus" ? (state.focusLabel || "Focus") : "Sequential",
        timestamp: new Date().toLocaleString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit"
        }),
        score: `${correct}/${qs.length} (${attempted} attempted)`,
        accuracy: `${accuracy}%`,
        greenWords: cats.green.map(w => w.word),
        redWords: cats.red.map(w => w.word)
      };

      attemptHistory.unshift(entry);
      saveHistory();
      if (showMsg) {
        showToast("💾 Quiz attempt saved to Progress & Report!");
        renderProgressAndHistory();
      }
    }

    (function attachMainQuizSwipe() {
      const card = document.getElementById("main-quiz-card");
      let startX = 0;
      let startY = 0;
      let tracking = false;

      card.addEventListener("touchstart", (e) => {
        if (e.touches.length !== 1) return;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        tracking = true;
      }, { passive: true });

      card.addEventListener("touchmove", (e) => {
        if (!tracking || e.touches.length !== 1) return;
      }, { passive: true });

      card.addEventListener("touchend", (e) => {
        if (!tracking) return;
        tracking = false;
        const endX = e.changedTouches[0].clientX;
        const endY = e.changedTouches[0].clientY;
        const dx = endX - startX;
        const dy = endY - startY;
        if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          if (dx < 0) navigateMainQuiz(1);
          else navigateMainQuiz(-1);
        }
      });
    })();

    // =========================================================================
    // 8. TAB 3 — WEAK WORDS PRACTICE
    // =========================================================================
    function generateWeakQuestion(wordObj) {
      if (!wordObj.synonyms.length) return makeMeaningQuestion(wordObj, 0, "Weak");
      const askAntonym = Math.random() > 0.5 && wordObj.antonyms.length > 0;
      const correctAns = askAntonym
        ? wordObj.antonyms[Math.floor(Math.random() * wordObj.antonyms.length)]
        : wordObj.synonyms[Math.floor(Math.random() * wordObj.synonyms.length)];

      const forbid = new Set([
        correctAns.toLowerCase(),
        ...wordObj.synonyms.map(s => s.toLowerCase()),
        ...wordObj.antonyms.map(a => a.toLowerCase())
      ]);

      const distractors = shuffleArray(getAllCandidatePool(wordObj.id, forbid)).slice(0, 3);
      const options = shuffleArray([correctAns, ...distractors]);
      const correctIndex = options.indexOf(correctAns);

      return {
        wordObj,
        type: askAntonym ? "Antonym Drill" : "Synonym Drill",
        instruction: askAntonym
          ? "Select the word most opposite in meaning to:"
          : "Select the word closest in meaning to:",
        options,
        correctIndex
      };
    }

    function initWeakPractice() {
      const { red } = getCategorizedWords();
      const emptyEl = document.getElementById("weak-empty-state");
      const cardEl = document.getElementById("weak-quiz-card");
      const btnEl = document.getElementById("restart-weak-btn");

      if (red.length === 0) {
        emptyEl.classList.remove("hidden");
        cardEl.classList.add("hidden");
        btnEl.classList.add("hidden");
        return;
      }

      emptyEl.classList.add("hidden");
      cardEl.classList.remove("hidden");
      btnEl.classList.remove("hidden");

      weakDrill = {
        questions: shuffleArray(red).map(w => generateWeakQuestion(w)),
        currentIndex: 0,
        answeredCurrent: false,
        selectedIndex: null,
        correctCount: 0,
        attemptedCount: 0
      };

      renderWeakQuestion();
    }

    function renderWeakQuestion() {
      const q = weakDrill.questions[weakDrill.currentIndex];
      const total = weakDrill.questions.length;

      document.getElementById("weak-q-number").textContent = `Weak Word ${weakDrill.currentIndex + 1} of ${total}`;
      document.getElementById("weak-q-type").textContent = q.type;
      document.getElementById("weak-drill-score").textContent = `Drill Score: ${weakDrill.correctCount} / ${weakDrill.attemptedCount}`;
      document.getElementById("weak-instruction").textContent = q.instruction;
      document.getElementById("weak-target-word").textContent = q.wordObj.word.toUpperCase();
      document.getElementById("weak-pronunciation").textContent = `/${q.wordObj.pronunciation}/`;

      const letters = ["A", "B", "C", "D"];
      document.getElementById("weak-options-container").innerHTML = q.options.map((opt, idx) => {
        let btnClass = "bg-slate-50 hover:bg-rose-50/60 border-slate-200 text-slate-800 cursor-pointer";
        let badgeClass = "bg-white border-slate-300 text-slate-700";
        let tag = "";
        let disabled = "";

        if (weakDrill.answeredCurrent) {
          disabled = "disabled";
          if (idx === q.correctIndex) {
            btnClass = "bg-emerald-600 border-emerald-700 text-white font-bold shadow-sm cursor-not-allowed";
            badgeClass = "bg-emerald-800 border-emerald-500 text-white";
            tag = `<span class="ml-auto text-xs font-extrabold bg-white/20 px-2 py-0.5 rounded-md">✓ Correct</span>`;
          } else if (idx === weakDrill.selectedIndex) {
            btnClass = "bg-rose-600 border-rose-700 text-white font-bold shadow-sm cursor-not-allowed";
            badgeClass = "bg-rose-800 border-rose-500 text-white";
            tag = `<span class="ml-auto text-xs font-extrabold bg-white/20 px-2 py-0.5 rounded-md">✗ Incorrect</span>`;
          } else {
            btnClass = "bg-slate-100 border-slate-200 text-slate-400 opacity-70 cursor-not-allowed";
            badgeClass = "bg-slate-200 border-slate-300 text-slate-500";
          }
        }

        return `
          <button type="button" ${disabled} onclick="handleWeakOption(${idx})" class="w-full text-left p-3.5 sm:p-4 rounded-xl border-2 transition flex items-center gap-3.5 ${btnClass}">
            <span class="w-8 h-8 rounded-lg border flex items-center justify-center text-xs font-extrabold shrink-0 ${badgeClass}">
              ${letters[idx]}
            </span>
            <span class="text-sm sm:text-base font-semibold">${opt}</span>
            ${tag}
          </button>
        `;
      }).join("");

      const box = document.getElementById("weak-feedback-box");
      const nextBtn = document.getElementById("weak-next-btn");
      const hint = document.getElementById("weak-lock-hint");

      if (weakDrill.answeredCurrent) {
        const ok = weakDrill.selectedIndex === q.correctIndex;
        box.classList.remove("hidden");
        box.className = ok
          ? "mt-5 rounded-2xl p-4 border bg-emerald-50 border-emerald-200 animate-fade-in"
          : "mt-5 rounded-2xl p-4 border bg-rose-50 border-rose-200 animate-fade-in";

        const title = document.getElementById("weak-feedback-title");
        title.className = `text-sm sm:text-base font-extrabold ${ok ? "text-emerald-800" : "text-rose-800"}`;
        title.textContent = ok ? "✅ Correct Recall!" : "❌ Missed Again — Keep Practicing";

        document.getElementById("weak-feedback-explanation").innerHTML =
          `<strong>${q.wordObj.word}</strong>: ${q.wordObj.definition} (Answer: <strong>${q.options[q.correctIndex]}</strong>)`;
        document.getElementById("weak-feedback-urdu").textContent = q.wordObj.urdu;

        nextBtn.classList.remove("hidden");
        nextBtn.textContent = weakDrill.currentIndex < total - 1 ? "Next Weak Word →" : "🔄 Reshuffle Weak Drill";
        hint.textContent = "Answered • Swipe left or tap Next";
      } else {
        box.classList.add("hidden");
        nextBtn.classList.add("hidden");
        hint.textContent = "Tap an option or swipe left for next";
      }
    }

    function handleWeakOption(idx) {
      if (weakDrill.answeredCurrent) return;
      const q = weakDrill.questions[weakDrill.currentIndex];
      weakDrill.answeredCurrent = true;
      weakDrill.selectedIndex = idx;
      weakDrill.attemptedCount += 1;
      recordWordResult(q.wordObj.id, idx === q.correctIndex);
      updateMasteryHeader();
      if (idx === q.correctIndex) weakDrill.correctCount += 1;
      renderWeakQuestion();
    }

    function nextWeakQuestion() {
      const card = document.getElementById("weak-quiz-card");
      if (weakDrill.currentIndex < weakDrill.questions.length - 1) {
        weakDrill.currentIndex += 1;
        weakDrill.answeredCurrent = false;
        weakDrill.selectedIndex = null;
        renderWeakQuestion();
        card.classList.remove("swipe-next");
        void card.offsetWidth;
        card.classList.add("swipe-next");
      } else {
        initWeakPractice();
      }
    }

    (function attachWeakSwipe() {
      const card = document.getElementById("weak-quiz-card");
      let startX = 0;
      let startY = 0;
      let tracking = false;

      card.addEventListener("touchstart", (e) => {
        if (e.touches.length !== 1) return;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        tracking = true;
      }, { passive: true });

      card.addEventListener("touchend", (e) => {
        if (!tracking) return;
        tracking = false;
        const dx = e.changedTouches[0].clientX - startX;
        const dy = e.changedTouches[0].clientY - startY;
        if (dx < -55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          if (weakDrill.currentIndex < weakDrill.questions.length - 1) {
            nextWeakQuestion();
          } else {
            initWeakPractice();
          }
        }
      });
    })();

    // =========================================================================
    // 9. TAB 4 — PROGRESS, SAVED HISTORY & COPYABLE REPORT
    // =========================================================================
    function renderProgressAndHistory() {
      const { green, red, yellow } = getCategorizedWords();

      document.getElementById("green-count-pill").textContent = green.length;
      document.getElementById("red-count-pill").textContent = red.length;
      document.getElementById("yellow-count-pill").textContent = yellow.length;

      document.getElementById("green-words-list").innerHTML = green.length
        ? green.map(w => `<span class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold">${w.word}</span>`).join("")
        : `<span class="text-xs text-slate-400 italic">No Green words yet</span>`;

      document.getElementById("red-words-list").innerHTML = red.length
        ? red.map(w => `<span class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-800 border border-rose-200 text-xs font-semibold">${w.word}</span>`).join("")
        : `<span class="text-xs text-slate-400 italic">No Red words</span>`;

      document.getElementById("yellow-words-list").innerHTML = yellow.length
        ? yellow.map(w => `<span class="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold">${w.word}</span>`).join("")
        : `<span class="text-xs text-emerald-600 font-semibold">All 50 words attempted</span>`;

      const histContainer = document.getElementById("history-list-container");
      if (attemptHistory.length === 0) {
        histContainer.innerHTML = `<p class="text-xs text-slate-400 italic">No saved quiz attempts yet. Complete a quiz and click "Save Report" or confirm saving when switching modes.</p>`;
      } else {
        histContainer.innerHTML = attemptHistory.map(item => `
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs sm:text-sm space-y-1.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="font-extrabold text-slate-900">Attempt #${item.attemptNumber} • ${item.mode}</span>
              <span class="text-xs text-slate-500">${item.timestamp}</span>
            </div>
            <div class="flex flex-wrap items-center gap-3 text-xs font-bold">
              <span class="text-indigo-700">Score: ${item.score}</span>
              <span class="text-emerald-700">Accuracy: ${item.accuracy}</span>
              <span class="text-emerald-600">Green: ${item.greenWords.length}</span>
              <span class="text-rose-600">Red: ${item.redWords.length}</span>
            </div>
            ${item.redWords.length ? `<div class="text-xs text-rose-700">Weak Words: ${item.redWords.join(", ")}</div>` : ""}
          </div>
        `).join("");
      }

      const total = VOCAB_DATA.length;
      const attemptedCount = green.length + red.length;
      const masteryPct = Math.round((green.length / total) * 100);

      const reportLines = [
        `==================================================`,
        `NET VOCABULARY PREPARATION PROGRESS REPORT`,
        `==================================================`,
        `Word Set: Barron's 800 High-Frequency Words (Total: ${total})`,
        `Attempted Words: ${attemptedCount} / ${total}`,
        `Green (Mastered): ${green.length} (${masteryPct}%)`,
        `Red (Weak / Priority): ${red.length}`,
        `Yellow (Unattempted): ${yellow.length}`,
        `Saved Quiz Attempts: ${attemptHistory.length}`,
        `--------------------------------------------------`,
        `GREEN WORDS: ${green.length ? green.map(w => w.word).join(", ") : "None"}`,
        `RED WORDS: ${red.length ? red.map(w => w.word).join(", ") : "None"}`,
        `YELLOW WORDS: ${yellow.length ? yellow.map(w => w.word).join(", ") : "None"}`,
        `==================================================`
      ];

      document.getElementById("report-preview-box").textContent = reportLines.join("\n");
    }

    function copyProgressReport() {
      const txt = document.getElementById("report-preview-box").textContent;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt)
          .then(() => showToast("📋 Progress Report copied to clipboard!"))
          .catch(() => fallbackCopy(txt));
      } else {
        fallbackCopy(txt);
      }
    }

    function fallbackCopy(txt) {
      const ta = document.createElement("textarea");
      ta.value = txt;
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        showToast("📋 Progress Report copied to clipboard!");
      } catch (e) {
        showToast("⚠️ Please copy manually from the report box.");
      }
      document.body.removeChild(ta);
    }

    function clearAttemptHistory() {
      attemptHistory = [];
      saveHistory();
      renderProgressAndHistory();
      showToast("🗑️ Saved quiz attempt history cleared.");
    }

    function openResetAllModal() {
      document.getElementById("reset-all-modal").classList.remove("hidden");
    }

    function closeResetAllModal() {
      document.getElementById("reset-all-modal").classList.add("hidden");
    }

    function confirmResetAllData() {
      localStorage.removeItem(STATE_KEY);
      localStorage.removeItem(HISTORY_KEY);
      attemptHistory = [];
      state = {
        currentTab: "report",
        wordFilter: "ALL",
        searchQuery: "",
        allCardsExpanded: false,
        expandedCardIds: {},
        expandedRootIds: {},
        wordMastery: {},
        unseenWordIds: VOCAB_DATA.map(w => w.id),
        usedOptionSignatures: [],
        quizMode: "custom",
        customLength: 50,
        quizQuestions: [],
        currentQuizIndex: 0,
        focusLabel: "",
        daily: { goal: 10, assigned: {} },
        dailyLog: {}
      };
      buildQuizQuestions("custom", 50, false);
      updateMasteryHeader();
      renderWordCards();
      renderQuizUI();
      renderProgressAndHistory();
      closeResetAllModal();
      showToast("🔄 All dashboard data reset.");
    }

    function showToast(msg) {
      const el = document.getElementById("toast-notification");
      el.textContent = msg;
      el.classList.remove("hidden");
      clearTimeout(window._netToastTimer);
      window._netToastTimer = setTimeout(() => el.classList.add("hidden"), 2800);
    }

    // =========================================================================
    // 9b. MEANING QUESTIONS, DAILY PLAN, TESTED WORDS & RE-TEST
    // =========================================================================
    function shortDef(w) {
      const d = w.definition.split(";")[0].trim();
      return d.length > 95 ? d.slice(0, 92) + "…" : d;
    }
    function contentWords(s) {
      return new Set(s.toLowerCase().split(/[^a-z]+/).filter(x => x.length > 4));
    }
    function makeMeaningQuestion(wordObj, qNum, styleMode) {
      const correct = shortDef(wordObj);
      const cw = contentWords(correct);
      const dis = [];
      for (const w of shuffleArray(VOCAB_DATA.filter(x => x.id !== wordObj.id))) {
        const s = shortDef(w);
        if (s === correct || dis.includes(s)) continue;
        if ([...contentWords(s)].some(x => cw.has(x))) continue;
        dis.push(s);
        if (dis.length === 3) break;
      }
      const options = shuffleArray([correct, ...dis]);
      state.usedOptionSignatures.push(createOptionSignature(wordObj.id, false, options));
      return {
        qNumber: qNum, wordId: wordObj.id, wordObj, type: "Meaning", styleLabel: styleMode,
        instruction: "Select the best meaning of:", promptWord: wordObj.word.toUpperCase(),
        options, correctIndex: options.indexOf(correct),
        explanation: `${wordObj.word}: ${wordObj.definition}`,
        selectedIndex: null, isCorrect: null
      };
    }

    function todayStr() { return new Date().toLocaleDateString("en-CA"); }
    function dayStr(off) { const d = new Date(); d.setDate(d.getDate() - off); return d.toLocaleDateString("en-CA"); }
    function logDaily(id, ok) {
      const t = todayStr();
      const l = state.dailyLog[t] || (state.dailyLog[t] = { attempted: 0, correct: 0, ids: [] });
      l.attempted++; if (ok) l.correct++;
      if (!l.ids.includes(id)) l.ids.push(id);
    }
    function ensureToday() {
      const t = todayStr(), a = state.daily.assigned;
      const goal = Math.min(100, Math.max(1, parseInt(state.daily.goal, 10) || 10));
      const other = new Set();
      Object.keys(a).forEach(d => { if (d !== t) a[d].forEach(i => other.add(i)); });
      let list = (a[t] || []).filter(i => !other.has(i));
      while (list.length > goal) {
        let k = -1;
        for (let i = list.length - 1; i >= 0; i--) if (!state.wordMastery[list[i]]) { k = i; break; }
        list.splice(k >= 0 ? k : list.length - 1, 1);
      }
      for (const w of VOCAB_DATA) {
        if (list.length >= goal) break;
        if (!other.has(w.id) && !list.includes(w.id)) list.push(w.id);
      }
      a[t] = list;
      return list;
    }
    function calcStreak() {
      let s = 0, i = (state.dailyLog[todayStr()] || {}).attempted ? 0 : 1;
      for (; ; i++) { const l = state.dailyLog[dayStr(i)]; if (l && l.attempted > 0) s++; else break; }
      return s;
    }

    function buildFocusQuiz(ids, label) {
      state.quizMode = "focus"; state.focusLabel = label;
      const ws = shuffleArray(ids.map(id => VOCAB_DATA.find(w => w.id === id)).filter(Boolean));
      state.quizQuestions = ws.map((w, i) => makeQuestionForWord(w, i + 1, label, i % 2 === 1, true));
      state.currentQuizIndex = 0;
      saveState();
    }
    function startFocusQuiz(ids, label) {
      if (!ids.length) { showToast("⚠️ No words to test yet."); return; }
      const go = () => { buildFocusQuiz(ids, label); switchTab("quiz"); };
      const solved = getSolvedCountInActiveQuiz();
      if (solved >= 1) {
        pendingAction = go;
        document.getElementById("conditional-save-desc").textContent =
          `You have solved ${solved} question(s) in the current quiz. Save this attempt before starting a new one?`;
        document.getElementById("conditional-save-modal").classList.remove("hidden");
      } else go();
    }
    function testedWords() {
      return VOCAB_DATA.filter(w => state.wordMastery[w.id] && state.wordMastery[w.id].attempts > 0);
    }
    function startTodayTest() { startFocusQuiz(ensureToday(), "Today's Test"); }
    function studyTodayWords() { state.onlyIds = ensureToday(); cardLimit = 60; switchTab("words"); }
    function retestAll() { startFocusQuiz(testedWords().map(w => w.id), "Re-test (all tested)"); }
    function retestRed() { startFocusQuiz(testedWords().filter(w => getWordStatus(w.id) === "RED").map(w => w.id), "Re-test (weak words)"); }
    function retestSelected() {
      startFocusQuiz(Object.keys(retestSel).filter(k => retestSel[k]).map(Number), "Re-test (selected)");
    }
    function toggleRetest(id) { retestSel[id] = !retestSel[id]; }
    function selectAllRetest(flag) { testedWords().forEach(w => retestSel[w.id] = flag); renderDaily(); }
    function setDailyGoal() {
      const v = parseInt(document.getElementById("daily-goal").value, 10);
      if (!v || v < 1) { showToast("⚠️ Enter a goal of at least 1 word."); return; }
      state.daily.goal = Math.min(100, v);
      ensureToday(); saveState(); renderDaily();
      showToast(`🎯 Daily goal set to ${state.daily.goal} words.`);
    }

    function renderDaily() {
      const root = document.getElementById("daily-root");
      const ids = ensureToday(); saveState();
      const log = state.dailyLog[todayStr()] || { attempted: 0, correct: 0, ids: [] };
      const done = ids.filter(i => log.ids.includes(i)).length;
      const tested = testedWords();
      const untested = VOCAB_DATA.filter(w => !(state.wordMastery[w.id] && state.wordMastery[w.id].attempts > 0)).length;
      const stCls = s => s === "GREEN" ? "bg-emerald-50 text-emerald-800 border-emerald-200" : s === "RED" ? "bg-rose-50 text-rose-800 border-rose-200" : "bg-amber-50 text-amber-800 border-amber-200";
      const chips = ids.map(i => { const w = VOCAB_DATA.find(x => x.id === i); return `<span class="px-2 py-1 rounded-lg border text-xs font-bold ${stCls(getWordStatus(i))}">${w.word}</span>`; }).join("");
      let strip = "";
      for (let o = 13; o >= 0; o--) {
        const l = state.dailyLog[dayStr(o)]; const on = l && l.attempted > 0;
        strip += `<div title="${dayStr(o)}${on ? ' • ' + l.attempted + ' answers' : ''}" class="w-6 h-6 rounded-md text-[10px] font-bold flex items-center justify-center ${on ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-400'} ${o === 0 ? 'ring-2 ring-indigo-400' : ''}">${dayStr(o).slice(8)}</div>`;
      }
      const rows = tested.map(w => {
        const r = state.wordMastery[w.id], st = getWordStatus(w.id);
        const acc = Math.round((r.correctCount / r.attempts) * 100);
        return `<label class="flex items-center gap-2 px-3 py-2 border-b border-slate-100 text-sm cursor-pointer hover:bg-slate-50">
          <input type="checkbox" ${retestSel[w.id] ? "checked" : ""} onchange="toggleRetest(${w.id})" class="w-4 h-4">
          <span class="font-bold text-slate-800 flex-1">${w.word}</span>
          <span class="text-xs px-2 py-0.5 rounded-md border font-bold ${stCls(st)}">${r.last ? "✓" : "✗"} ${acc}%</span>
          <span class="text-xs text-slate-400 w-12 text-right">${r.attempts}×</span></label>`;
      }).join("");
      const btn = "px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition";
      root.innerHTML = `
        <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div><h2 class="text-base sm:text-lg font-extrabold text-slate-900">📅 Today — ${todayStr()}</h2>
              <p class="text-xs text-slate-500">${done}/${ids.length} of today's words tested • ${untested} words never tested</p></div>
            <div class="px-4 py-2 rounded-2xl bg-orange-50 border border-orange-200 text-orange-700 font-extrabold text-sm">🔥 ${calcStreak()} day streak</div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <label class="text-sm font-bold text-slate-700">Words per day:</label>
            <input id="daily-goal" type="number" min="1" max="100" value="${state.daily.goal}" class="w-20 border border-slate-300 rounded-lg px-2 py-1.5 text-sm font-bold">
            <button onclick="setDailyGoal()" class="${btn} bg-slate-800 text-white">Save goal</button>
          </div>
          <div class="flex flex-wrap gap-1.5">${chips}</div>
          <div class="flex flex-wrap gap-2">
            <button onclick="studyTodayWords()" class="${btn} bg-slate-100 hover:bg-slate-200 text-slate-800">📚 Study today's words</button>
            <button onclick="startTodayTest()" class="${btn} bg-indigo-600 hover:bg-indigo-700 text-white">⚡ Take today's test</button>
          </div>
          <div><div class="text-[11px] uppercase tracking-wider font-bold text-slate-400 mb-1">Last 14 days</div><div class="flex flex-wrap gap-1">${strip}</div></div>
        </div>
        <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
          <div class="p-4 space-y-2.5 border-b border-slate-100">
            <h2 class="text-base sm:text-lg font-extrabold text-slate-900">✅ Tested Words (${tested.length})</h2>
            <p class="text-xs text-slate-500">Every word you've been tested on lands here. Tick the ones you want and re-test them any time.</p>
            <div class="flex flex-wrap gap-2">
              <button onclick="selectAllRetest(true)" class="${btn} bg-slate-100 text-slate-700">Select all</button>
              <button onclick="selectAllRetest(false)" class="${btn} bg-slate-100 text-slate-700">Clear</button>
              <button onclick="retestSelected()" class="${btn} bg-indigo-600 text-white">Re-test selected</button>
              <button onclick="retestAll()" class="${btn} bg-indigo-100 text-indigo-800">Re-test all</button>
              <button onclick="retestRed()" class="${btn} bg-rose-100 text-rose-800">Re-test weak only</button>
            </div>
          </div>
          <div class="max-h-96 overflow-y-auto">${rows || '<p class="p-6 text-center text-sm text-slate-500">Nothing tested yet — take today\'s test to start your list.</p>'}</div>
        </div>`;
    }

    // =========================================================================
    // 10. INITIALIZATION
    // =========================================================================
    window.addEventListener("DOMContentLoaded", () => {
      loadPersistedData();
      if (!Array.isArray(state.quizQuestions) || state.quizQuestions.length === 0) {
        buildQuizQuestions(state.quizMode || "sequential", state.customLength || 50, false);
      }
      updateMasteryHeader();
      renderWordCards();
      renderQuizUI();
      renderProgressAndHistory();
    });
  