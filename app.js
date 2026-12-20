(() => {
  "use strict";

  const DATA_KEY = "dayByDayData";
  const GEMINI_KEY = "dayByDayGeminiKey";
  const PROOF_REJECTION = "Oh man, I have passed your age, I've been a child too! Try to be a little smarter—go do the work correctly and bring me real proof.";
  const STATUS_NAMES = { pending: "Pending", partial: "Partial", done: "Done" };
  const TODAY = localDateString(new Date());
  const $ = (selector) => document.querySelector(selector);

  function localDateString(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function addDays(dateString, amount) {
    const [year, month, day] = dateString.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day + amount));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
  }

  function daysBetween(earlier, later) {
    const [y1, m1, d1] = earlier.split("-").map(Number);
    const [y2, m2, d2] = later.split("-").map(Number);
    return Math.floor((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
  }

  function validDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }

  function emptyData(name) {
    return { name, tasks: [], events: [], scores: {}, savedDate: TODAY, streak: 0 };
  }

  function loadData() {
    try {
      const raw = localStorage.getItem(DATA_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.tasks) || !Array.isArray(parsed.events) || !parsed.scores || typeof parsed.scores !== "object") {
        throw new Error("Saved productivity data has an invalid format.");
      }
      return {
        name: typeof parsed.name === "string" && parsed.name.trim() ? parsed.name.trim() : "",
        tasks: parsed.tasks.filter((task) => task && typeof task.id === "string" && typeof task.title === "string" && validDate(task.createdDate) && STATUS_NAMES[task.status]),
        events: parsed.events.filter((event) => event && typeof event.taskId === "string" && STATUS_NAMES[event.status] && validDate(event.date) && Number.isFinite(event.at)),
        scores: Object.fromEntries(Object.entries(parsed.scores).filter(([date, score]) => validDate(date) && score && Number.isFinite(score.score))),
        savedDate: validDate(parsed.savedDate) ? parsed.savedDate : TODAY,
        streak: Number.isInteger(parsed.streak) && parsed.streak >= 0 ? parsed.streak : 0
      };
    } catch (error) {
      console.error("Could not load saved app data:", error);
      showToast(`Saved data could not be loaded: ${error.message}`, true);
      return null;
    }
  }

  function saveData() {
    try {
      localStorage.setItem(DATA_KEY, JSON.stringify(data));
    } catch (error) {
      console.error("Could not save app data:", error);
      showToast(`Your changes could not be saved: ${error.message}`, true);
    }
  }

  let data = loadData();
  let proofTaskId = null;
  let proofPreviewUrl = "";
  if (!data || !data.name) {
    const enteredName = window.prompt("Welcome! What is your full name?", data && data.name ? data.name : "");
    const name = (enteredName || "").trim() || "Friend";
    data = data || emptyData(name);
    data.name = name;
    saveData();
  }

  function showToast(message, isError) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.classList.toggle("toast-error", Boolean(isError));
    toast.classList.add("is-visible");
    clearTimeout(showToast.timeout);
    showToast.timeout = setTimeout(() => toast.classList.remove("is-visible"), 4200);
  }

  function eventsForTask(taskId) {
    return data.events.filter((event) => event.taskId === taskId).sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at);
  }

  function statusAtEndOfDay(task, date) {
    if (task.createdDate > date) return null;
    let status = "pending";
    for (const event of eventsForTask(task.id)) {
      if (event.date <= date) status = event.status;
      else break;
    }
    return status;
  }

  function calculateDay(date) {
    const dayEvents = data.events.filter((event) => event.date === date);
    const done = dayEvents.filter((event) => event.status === "done").length;
    const partial = dayEvents.filter((event) => event.status === "partial").length;
    const overdue = data.tasks.filter((task) => statusAtEndOfDay(task, date) === "pending" && daysBetween(task.createdDate, date) >= 2).length;
    return { score: done + partial * 0.5 - overdue, penalties: overdue, activity: done + partial > 0, done, partial };
  }

  function earliestTrackedDate() {
    const dates = [
      ...Object.keys(data.scores).filter(validDate),
      ...data.tasks.map((task) => task.createdDate),
      ...data.events.map((event) => event.date)
    ];
    return dates.length ? dates.sort()[0] : TODAY;
  }

  function updateDailySnapshots() {
    let date = earliestTrackedDate();
    while (date <= TODAY) {
      if (date === TODAY || !data.scores[date]) data.scores[date] = calculateDay(date);
      date = addDays(date, 1);
    }
    let streak = 0;
    for (let day = TODAY; data.scores[day]; day = addDays(day, -1)) {
      const snapshot = data.scores[day];
      if (snapshot.penalties === 0 && snapshot.activity) streak += 1;
      else break;
    }
    data.streak = streak;
    data.savedDate = TODAY;
    saveData();
  }

  function nickname() {
    const firstName = data.name.trim().split(/\s+/)[0] || "champ";
    const chars = Array.from(firstName);
    const root = chars.slice(0, Math.min(4, chars.length)).join("");
    return `${root}aaa`;
  }

  function overdueTasks() {
    return data.tasks.filter((task) => !task.archived && task.status === "pending" && daysBetween(task.createdDate, TODAY) >= 2);
  }

  function activeTasks() {
    return data.tasks.filter((task) => !task.archived);
  }

  function currentMood() {
    if (overdueTasks().length) return { text: "Disappointed 😠", className: "disappointed" };
    const doneToday = data.events.some((event) => event.date === TODAY && event.status === "done");
    if (doneToday) return { text: "Proud Dad 😎", className: "proud" };
    return { text: "Watching You 👀", className: "" };
  }

  function updateHeaderAndStats() {
    const mood = currentMood();
    $("#moodText").textContent = mood.text;
    $("#moodBadge").className = `mood-badge ${mood.className}`;
    $("#avatar").textContent = Array.from(data.name.trim())[0].toLocaleUpperCase();
    $("#todayTaskCount").textContent = String(activeTasks().length);
    $("#todayScore").textContent = Number(data.scores[TODAY]?.score || 0).toFixed(1);
    $("#streakValue").textContent = String(data.streak);
    $("#todayLabel").textContent = `YOUR DAILY CHECK-IN · ${new Date().toLocaleDateString(undefined, { weekday: "long" }).toUpperCase()}`;
    $("#boardDate").textContent = new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
  }

  function renderTask(task) {
    const overdue = task.status === "pending" && daysBetween(task.createdDate, TODAY) >= 2;
    const age = Math.max(0, daysBetween(task.createdDate, TODAY));
    const labels = ["pending", "partial", "done"];
    const actions = labels.map((status) => `<button class="task-action ${task.status === status ? "current" : ""}" data-task-action="status" data-task-id="${escapeHTML(task.id)}" data-status="${status}" ${task.status === status ? "disabled" : ""}>${STATUS_NAMES[status]}</button>`).join("");
    const archive = task.status === "done" ? `<button class="task-action archive-action" data-task-action="archive" data-task-id="${escapeHTML(task.id)}">Archive</button>` : "";
    return `<article class="task-card"><p class="task-title">${escapeHTML(task.title)}</p><div class="task-meta"><span>Added ${escapeHTML(task.createdDate)}</span>${overdue ? `<span class="overdue-pill">−1 overdue · ${age}d</span>` : ""}</div><div class="task-controls">${actions}${archive}</div></article>`;
  }

  function renderBoard() {
    for (const status of ["pending", "partial", "done"]) {
      const tasks = activeTasks().filter((task) => task.status === status);
      const container = $(`#${status}Tasks`);
      container.innerHTML = tasks.map(renderTask).join("");
      $(`#${status}Count`).textContent = String(tasks.length);
      $(`#${status}Empty`).classList.toggle("is-hidden", tasks.length > 0);
    }
  }

  let chart = null;
  function renderChart() {
    const dates = Object.keys(data.scores).filter(validDate).sort();
    const chartEl = $("#developmentChart");
    $("#chartEmpty").classList.toggle("is-hidden", dates.length > 1 || data.tasks.length > 0);
    chartEl.classList.toggle("is-hidden", dates.length === 0);
    if (!window.Chart || !dates.length) return;
    let cumulative = 0;
    const labels = dates.map((date) => {
      const [, month, day] = date.split("-");
      return `${month}/${day}`;
    });
    const dailyScores = dates.map((date) => Number(data.scores[date].score || 0));
    const cumulativeScores = dailyScores.map((score) => {
      cumulative += score;
      return Number(cumulative.toFixed(2));
    });
    const context = chartEl.getContext("2d");
    if (chart) chart.destroy();
    chart = new Chart(context, {
      type: "bar",
      data: {
        labels,
        datasets: [
          { type: "bar", label: "Daily net score", data: dailyScores, backgroundColor: "rgba(196, 242, 105, .68)", hoverBackgroundColor: "#c4f269", borderRadius: 4, maxBarThickness: 26, yAxisID: "y" },
          { type: "line", label: "Cumulative growth", data: cumulativeScores, borderColor: "#84a8f4", backgroundColor: "rgba(132,168,244,.12)", pointBackgroundColor: "#a8c0ff", pointRadius: dates.length > 30 ? 0 : 2.5, borderWidth: 2, tension: .32, fill: false, yAxisID: "y1" }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 450 },
        interaction: { intersect: false, mode: "index" },
        plugins: {
          legend: { display: false },
          tooltip: { backgroundColor: "#20242c", borderColor: "#373e49", borderWidth: 1, titleColor: "#f3f4f6", bodyColor: "#c8cdd5", padding: 10, callbacks: { label: (context) => ` ${context.dataset.label}: ${Number(context.parsed.y).toFixed(1)}` } }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: "#747b86", maxTicksLimit: 10, maxRotation: 0, font: { family: "DM Sans", size: 9 } }, border: { display: false } },
          y: { position: "left", grid: { color: "rgba(255,255,255,.055)" }, ticks: { color: "#737a84", maxTicksLimit: 5, font: { size: 9 } }, border: { display: false } },
          y1: { position: "right", grid: { display: false }, ticks: { color: "#737a84", maxTicksLimit: 5, font: { size: 9 } }, border: { display: false } }
        }
      }
    });
  }

  function renderDashboard() {
    updateHeaderAndStats();
    renderBoard();
    renderChart();
  }

  function addTask(title) {
    const task = { id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`, title, createdDate: TODAY, status: "pending", archived: false };
    data.tasks.push(task);
    data.events.push({ taskId: task.id, status: "pending", date: TODAY, at: Date.now() });
    updateDailySnapshots();
    renderDashboard();
  }

  function setTaskStatus(taskId, status) {
    if (!STATUS_NAMES[status]) return;
    const task = data.tasks.find((item) => item.id === taskId && !item.archived);
    if (!task || task.status === status) return;
    if (status === "done") {
      openProofModal(task);
      return;
    }
    task.status = status;
    data.events.push({ taskId, status, date: TODAY, at: Date.now() });
    updateDailySnapshots();
    renderDashboard();
  }

  function archiveTask(taskId) {
    const task = data.tasks.find((item) => item.id === taskId);
    if (!task || task.status !== "done") {
      showToast("Tasks can only be archived after they are Done.", true);
      return;
    }
    task.archived = true;
    task.archivedDate = TODAY;
    saveData();
    renderDashboard();
    showToast("Task archived. Your progress stays in your history.");
  }

  function rolloverDoneTasks() {
    if (data.savedDate >= TODAY) return;
    for (const task of data.tasks) {
      if (task.status === "done" && !task.archived && task.createdDate < TODAY) {
        task.archived = true;
        task.archivedDate = TODAY;
      }
    }
  }

  function localCallout() {
    const name = nickname();
    const overdue = overdueTasks();
    const partial = activeTasks().filter((task) => task.status === "partial");
    if (overdue.length) {
      return `${name}, ${overdue.length} Pending task${overdue.length === 1 ? "" : "s"} ${overdue.length === 1 ? "is" : "are"} overdue and costing you points. No excuses—move ${overdue.length === 1 ? "it" : "one"} forward today.`;
    }
    if (partial.length) return `${name}, ${partial.length} task${partial.length === 1 ? " is" : "s are"} already in Partial. That's progress—now finish the next small piece.`;
    const pending = activeTasks().filter((task) => task.status === "pending");
    if (pending.length) return `${name}, ${pending.length} Pending task${pending.length === 1 ? " is" : "s are"} waiting. Pick one and get moving; you've got this.`;
    return `${name}, no overdue tasks today. Choose one meaningful thing and show yourself what you can do.`;
  }

  function setDadCallout(message, tone) {
    const banner = $("#dadCallout");
    banner.classList.remove("is-warning", "is-approved");
    if (tone === "warning") banner.classList.add("is-warning");
    if (tone === "approved") banner.classList.add("is-approved");
    $("#calloutMessage").textContent = message;
  }

  function setProofFeedback(message, tone) {
    const feedback = $("#proofFeedback");
    feedback.textContent = message;
    feedback.classList.toggle("is-hidden", !message);
    feedback.classList.toggle("is-approved", tone === "approved");
  }

  function clearProofPreview() {
    if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    proofPreviewUrl = "";
    $("#proofPreviewImage").removeAttribute("src");
    $("#proofPreview").classList.add("is-hidden");
  }

  function resetProofForm() {
    proofTaskId = null;
    clearProofPreview();
    $("#proofForm").reset();
    setProofFeedback("", "");
    $("#submitProofButton").disabled = false;
    $("#submitProofButton").textContent = "Submit Proof to Dad";
  }

  function openProofModal(task) {
    resetProofForm();
    proofTaskId = task.id;
    $("#proofTaskTitle").textContent = task.title;
    $("#proofModeHelp").textContent = localStorage.getItem(GEMINI_KEY)
      ? "Upload a clear image of your completed work. Your image and note are sent to Gemini for this check only; neither is saved in browser storage."
      : "Offline mode: your photo is optional, but write at least 15 characters describing what you completed. This summary will not be stored.";
    $("#proofModalBackdrop").classList.remove("is-hidden");
    setTimeout(() => $("#proofImage").focus(), 0);
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("The selected image could not be read."));
      reader.onload = () => {
        const result = typeof reader.result === "string" ? reader.result : "";
        const separator = result.indexOf(",");
        if (separator < 0) {
          reject(new Error("The selected image could not be converted."));
          return;
        }
        resolve(result.slice(separator + 1));
      };
      reader.readAsDataURL(file);
    });
  }

  async function verifyProofWithGemini(task, file, note) {
    const apiKey = localStorage.getItem(GEMINI_KEY);
    if (!apiKey) throw new Error("Your Gemini API key is no longer available. Save it in Settings and try again.");
    const base64 = await fileToBase64(file);
    const proofPrompt = [
      "Inspect this image as strict proof of completed work.",
      `Task title: ${task.title}`,
      `User's full name: ${data.name}`,
      `Dad-style nickname to use in your response: ${nickname()}`,
      `User's note: ${note.trim() || "(no note provided)"}`,
      "Approve only if the image genuinely and clearly shows completed work matching the task. Reject blank images, memes, unrelated images, blurry or fake attempts, and missing or insufficient proof. Do not approve based only on the user's note.",
      `If approved, return proud, encouraging praise and address the user as ${nickname()}. If rejected, scold them in the spirit of this exact message: "${PROOF_REJECTION}"`,
      'Return ONLY a valid JSON object with exactly these fields: {"approved": boolean, "dadMessage": string}.'
    ].join("\n");
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: "You are the user's strict, experienced father inspecting proof of work. Be fair, skeptical, and specific. Return only the requested JSON." }] },
        contents: [{
          role: "user",
          parts: [
            { text: proofPrompt },
            { inlineData: { mimeType: file.type, data: base64 } }
          ]
        }],
        generationConfig: { maxOutputTokens: 220, responseMimeType: "application/json" }
      })
    });
    const payload = await response.json();
    if (!response.ok) {
      const message = payload.error && payload.error.message ? payload.error.message : `Gemini verification failed (${response.status}).`;
      throw new Error(message);
    }
    const responseText = payload.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("").trim();
    if (!responseText) throw new Error("Gemini did not return a proof verdict.");
    const jsonText = responseText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    let verdict;
    try {
      verdict = JSON.parse(jsonText);
    } catch {
      throw new Error("Gemini returned an invalid proof verdict. Your task was not changed.");
    }
    if (typeof verdict.approved !== "boolean" || typeof verdict.dadMessage !== "string" || !verdict.dadMessage.trim()) {
      throw new Error("Gemini returned an incomplete proof verdict. Your task was not changed.");
    }
    return { approved: verdict.approved, dadMessage: verdict.dadMessage.trim() };
  }

  function saveRejectedProof(task, message) {
    task.dadMessage = message;
    task.verifiedAt = new Date().toISOString();
    saveData();
    setDadCallout(message, "warning");
    setProofFeedback(message, "warning");
  }

  function completeVerifiedTask(task, message) {
    const now = Date.now();
    task.status = "done";
    task.dadMessage = message;
    task.verifiedAt = new Date(now).toISOString();
    data.events.push({ taskId: task.id, status: "done", date: TODAY, at: now });
    updateDailySnapshots();
    renderDashboard();
    setDadCallout(message, "approved");
    closeModal("#proofModalBackdrop");
    showToast("Proof accepted. Task moved to Done.");
  }

  async function submitProof(event) {
    event.preventDefault();
    const task = data.tasks.find((item) => item.id === proofTaskId && !item.archived);
    if (!task || !["pending", "partial"].includes(task.status)) {
      setProofFeedback("This task is no longer available for verification. Close this window and refresh the board.", "warning");
      return;
    }
    const note = $("#proofNote").value.trim();
    const file = $("#proofImage").files[0] || null;
    const apiKey = localStorage.getItem(GEMINI_KEY);
    const submitButton = $("#submitProofButton");
    submitButton.disabled = true;
    submitButton.textContent = "Checking your proof…";
    setProofFeedback("", "");
    try {
      if (apiKey) {
        if (!file) {
          saveRejectedProof(task, `No image was uploaded, so I can't verify the work. ${PROOF_REJECTION}`);
          return;
        }
        if (!file.type.startsWith("image/")) {
          setProofFeedback("Choose a valid image file to submit proof.", "warning");
          return;
        }
        const verdict = await verifyProofWithGemini(task, file, note);
        if (!verdict.approved) {
          saveRejectedProof(task, verdict.dadMessage || PROOF_REJECTION);
          return;
        }
        const dadMessage = verdict.dadMessage.toLowerCase().includes(nickname().toLowerCase())
          ? verdict.dadMessage
          : `Proud of you, ${nickname()}! ${verdict.dadMessage}`;
        completeVerifiedTask(task, dadMessage);
        return;
      }
      if (note.length < 15) {
        setProofFeedback("Offline completion needs a written proof summary of at least 15 characters.", "warning");
        return;
      }
      completeVerifiedTask(task, `Proud of you, ${nickname()}! You backed up your work with a real summary. Keep that standard.`);
    } catch (error) {
      console.error("Proof verification failed:", error);
      setProofFeedback(`Verification couldn't be completed: ${error.message} Your task is still in ${STATUS_NAMES[task.status]}.`, "warning");
    } finally {
      submitButton.disabled = false;
      if (submitButton.isConnected) submitButton.textContent = "Submit Proof to Dad";
    }
  }

  function geminiContext() {
    const dailyHistory = Array.from({ length: 7 }, (_, index) => {
      const date = addDays(TODAY, index - 6);
      const snapshot = data.scores[date] || { score: 0, penalties: 0, activity: false, done: 0, partial: 0 };
      return {
        date,
        score: Number(snapshot.score || 0),
        penalties: Number(snapshot.penalties || 0),
        activity: Boolean(snapshot.activity),
        done: Number(snapshot.done || 0),
        partial: Number(snapshot.partial || 0)
      };
    });
    const active = activeTasks().map((task) => ({
      id: task.id,
      title: task.title,
      createdDate: task.createdDate,
      status: task.status,
      daysOld: Math.max(0, daysBetween(task.createdDate, TODAY)),
      overdue: task.status === "pending" && daysBetween(task.createdDate, TODAY) >= 2
    }));
    return { activeTasks: active, dailyHistory };
  }

  function systemPrompt() {
    return "Act like a real, caring but no-nonsense father. Use only the active task and seven-day daily history JSON provided with the user's message. Be blunt and demanding about Pending tasks, especially any 2+ day overdue tasks costing -1 point each; do not excuse avoidance. Be warmly encouraging about Partial and Done work. Keep replies specific, human, and concise. Do not claim access to other memory or facts.";
  }

  async function askGemini(userMessage) {
    const apiKey = localStorage.getItem(GEMINI_KEY);
    if (!apiKey) throw new Error("Add a Gemini API key in Settings to use Dad's AI features.");
    const context = JSON.stringify(geminiContext());
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt() }] },
        contents: [{ role: "user", parts: [{ text: `${userMessage}\n\nCurrent active tasks and last seven days of daily history (JSON):\n${context}` }] }],
        generationConfig: { maxOutputTokens: 220 }
      })
    });
    const payload = await response.json();
    if (!response.ok) {
      const message = payload.error && payload.error.message ? payload.error.message : `Gemini request failed (${response.status}).`;
      throw new Error(message);
    }
    const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("").trim();
    if (!text) throw new Error("Gemini returned an empty response.");
    return text;
  }

  function appendChatMessage(text, sender) {
    const bubble = document.createElement("div");
    bubble.className = `chat-message ${sender === "user" ? "user-message" : "dad-message"}`;
    if (sender !== "user") {
      const avatar = document.createElement("span");
      avatar.className = "message-avatar";
      avatar.textContent = "D";
      bubble.append(avatar);
    }
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    bubble.append(paragraph);
    $("#chatMessages").append(bubble);
    $("#chatMessages").scrollTop = $("#chatMessages").scrollHeight;
  }

  function openModal(id) {
    $(id).classList.remove("is-hidden");
    const focusTarget = $(id).querySelector("input:not([type=file])");
    if (focusTarget) setTimeout(() => focusTarget.focus(), 0);
  }

  function closeModal(id) {
    if (id === "#proofModalBackdrop") resetProofForm();
    $(id).classList.add("is-hidden");
  }

  function startDashboard() {
    rolloverDoneTasks();
    updateDailySnapshots();
    renderDashboard();
    $("#introScreen").classList.add("is-leaving");
    const dashboard = $("#dashboard");
    dashboard.classList.remove("is-hidden");
    dashboard.classList.add("is-entering");
    requestAnimationFrame(() => requestAnimationFrame(() => dashboard.classList.remove("is-entering")));
    setDadCallout(localCallout());
    if (localStorage.getItem(GEMINI_KEY)) $("#chatPanel").classList.remove("is-hidden");
  }

  document.querySelectorAll(".intro-button").forEach((button) => {
    button.addEventListener("click", () => {
      const yes = button.dataset.answer === "yes";
      $("#introQuestion").textContent = yes ? "That's the spirit." : "A rough day isn't the end.";
      $("#introCopy").textContent = yes ? "I believe in you, you will accomplish your goal." : "F*** you!!!!";
      $("#introActions").classList.add("is-hidden");
      setTimeout(startDashboard, 1800);
    });
  });

  $("#addTaskButton").addEventListener("click", () => openModal("#taskModalBackdrop"));
  $("#proofForm").addEventListener("submit", submitProof);
  $("#proofImage").addEventListener("change", (event) => {
    clearProofPreview();
    const file = event.target.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      event.target.value = "";
      setProofFeedback("Choose a valid image file to submit proof.", "warning");
      return;
    }
    proofPreviewUrl = URL.createObjectURL(file);
    $("#proofPreviewImage").src = proofPreviewUrl;
    $("#proofPreview").classList.remove("is-hidden");
    setProofFeedback("", "");
  });
  $("#taskForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const title = $("#taskTitle").value.trim();
    if (!title) return;
    addTask(title);
    $("#taskForm").reset();
    closeModal("#taskModalBackdrop");
    showToast("Task added to Pending.");
  });

  document.querySelectorAll(".lane-cards").forEach((lane) => {
    lane.addEventListener("click", (event) => {
      const button = event.target.closest("[data-task-action]");
      if (!button) return;
      if (button.dataset.taskAction === "status") setTaskStatus(button.dataset.taskId, button.dataset.status);
      if (button.dataset.taskAction === "archive") archiveTask(button.dataset.taskId);
    });
  });

  $("#settingsButton").addEventListener("click", () => {
    $("#fullName").value = data.name;
    $("#geminiKey").value = localStorage.getItem(GEMINI_KEY) || "";
    $("#settingsFeedback").textContent = "";
    $("#settingsFeedback").classList.remove("error");
    openModal("#settingsModalBackdrop");
  });
  $("#footerSettings").addEventListener("click", () => $("#settingsButton").click());
  $("#settingsForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const name = $("#fullName").value.trim();
    if (!name) {
      $("#settingsFeedback").textContent = "Please enter your full name.";
      $("#settingsFeedback").classList.add("error");
      return;
    }
    data.name = name;
    const key = $("#geminiKey").value.trim();
    if (key) localStorage.setItem(GEMINI_KEY, key);
    else localStorage.removeItem(GEMINI_KEY);
    saveData();
    updateHeaderAndStats();
    $("#chatPanel").classList.toggle("is-hidden", !key);
    $("#settingsFeedback").textContent = "Settings saved.";
    $("#settingsFeedback").classList.remove("error");
    setDadCallout(localCallout());
    setTimeout(() => closeModal("#settingsModalBackdrop"), 650);
  });

  $("#exportBackup").addEventListener("click", () => {
    const backup = {};
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key === DATA_KEY || key === GEMINI_KEY) backup[key] = localStorage.getItem(key);
    }
    const blob = new Blob([JSON.stringify({ app: "day-by-day", version: 1, exportedAt: new Date().toISOString(), localStorage: backup }, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `day-by-day-backup-${TODAY}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
    $("#settingsFeedback").textContent = "Backup exported.";
    $("#settingsFeedback").classList.remove("error");
  });

  $("#importBackup").addEventListener("click", () => $("#importFile").click());
  $("#importFile").addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const backup = JSON.parse(await file.text());
      const saved = backup && backup.localStorage;
      if (!saved || typeof saved[DATA_KEY] !== "string") throw new Error("This file is not a valid Day by Day backup.");
      const parsedData = JSON.parse(saved[DATA_KEY]);
      if (!parsedData || !Array.isArray(parsedData.tasks) || !Array.isArray(parsedData.events) || !parsedData.scores || typeof parsedData.name !== "string") throw new Error("The backup data is incomplete or invalid.");
      localStorage.setItem(DATA_KEY, JSON.stringify(parsedData));
      if (typeof saved[GEMINI_KEY] === "string" && saved[GEMINI_KEY]) localStorage.setItem(GEMINI_KEY, saved[GEMINI_KEY]);
      else localStorage.removeItem(GEMINI_KEY);
      data = loadData();
      if (!data || !data.name) throw new Error("The imported backup does not contain a valid name.");
      updateDailySnapshots();
      renderDashboard();
      $("#fullName").value = data.name;
      $("#geminiKey").value = localStorage.getItem(GEMINI_KEY) || "";
      $("#chatPanel").classList.toggle("is-hidden", !localStorage.getItem(GEMINI_KEY));
      $("#settingsFeedback").textContent = "Backup imported successfully.";
      $("#settingsFeedback").classList.remove("error");
      setDadCallout(localCallout());
    } catch (error) {
      console.error("Backup import failed:", error);
      $("#settingsFeedback").textContent = error.message;
      $("#settingsFeedback").classList.add("error");
    } finally {
      event.target.value = "";
    }
  });

  $("#refreshCallout").addEventListener("click", () => {
    setDadCallout(localCallout());
  });

  $("#chatClose").addEventListener("click", () => $("#chatPanel").classList.add("is-hidden"));
  $("#chatForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = $("#chatInput");
    const prompt = input.value.trim();
    if (!prompt) return;
    appendChatMessage(prompt, "user");
    input.value = "";
    const submit = $("#chatForm button");
    submit.disabled = true;
    try {
      appendChatMessage(await askGemini(prompt), "dad");
    } catch (error) {
      console.error("Dad's chat request failed:", error);
      appendChatMessage(`I couldn't get through just now: ${error.message}`, "dad");
    } finally {
      submit.disabled = false;
      input.focus();
    }
  });

  document.querySelectorAll("[data-close]").forEach((button) => {
    button.addEventListener("click", () => closeModal(`#${button.dataset.close}`));
  });
  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) closeModal(`#${backdrop.id}`);
    });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") document.querySelectorAll(".modal-backdrop:not(.is-hidden)").forEach((backdrop) => closeModal(`#${backdrop.id}`));
  });

  const firstName = data.name.trim().split(/\s+/)[0];
  $("#introCopy").textContent = `Ready to make today count, ${firstName}?`;
})();
