// State Management
let appData = {
  tasks: JSON.parse(localStorage.getItem("hub_tasks")) || [
    {
      id: "t1",
      title: "Calculus Problem Set #4",
      category: "Math",
      priority: "High",
      dueDate: "2026-03-30",
      completed: false,
      updatedAt: Date.now(),
    },
    {
      id: "t2",
      title: "History Essay Draft",
      category: "Humanities",
      priority: "Medium",
      dueDate: "2026-04-02",
      completed: true,
      updatedAt: Date.now(),
    },
  ],
  workouts: JSON.parse(localStorage.getItem("hub_workouts")) || [
    {
      id: "w1",
      name: "Barbell Bench Press",
      weight: 135,
      sets: 3,
      reps: 8,
      date: "2026-03-25",
      updatedAt: Date.now(),
    },
    {
      id: "w2",
      name: "Barbell Squat",
      weight: 185,
      sets: 3,
      reps: 5,
      date: "2026-03-26",
      updatedAt: Date.now(),
    },
  ],
  schedule: JSON.parse(localStorage.getItem("hub_schedule")) || [
    {
      id: "s1",
      title: "Physics Midterm Exam",
      date: "2026-04-05",
      time: "10:00",
      completed: false,
      updatedAt: Date.now(),
    },
  ],
  schedulerEvents:
    JSON.parse(localStorage.getItem("hub_scheduler_events")) || [],
  promptings: JSON.parse(localStorage.getItem("hub_promptings")) || [],
};

let scriptUrl = localStorage.getItem("hub_script_url") || "";
let canvasDomain = localStorage.getItem("hub_canvas_domain") || "";
let canvasToken = localStorage.getItem("hub_canvas_token") || "";
let geminiApiKey = localStorage.getItem("hub_gemini_key") || "";
let taskFilterStatus = "pending"; // Default to pending tasks
let taskSort = { key: "dueDate", dir: "asc" };

function pad2(n) {
  return String(n).padStart(2, "0");
}

function localDateStr(d) {
  return (
    d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate())
  );
}

function normalizeDate(val) {
  if (val === null || val === undefined || val === "") return "";
  if (typeof val === "number" && Number.isFinite(val)) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(val) * 86400000);
    return isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const isoDate = str.match(/^(\d{4}-\d{2}-\d{2})T/);
  if (isoDate) return isoDate[1];
  const d = new Date(str);
  if (isNaN(d.getTime())) {
    const m = str.match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : str;
  }
  return localDateStr(d);
}

function parseCanvasDueDate(rawDue) {
  const value = String(rawDue || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(value))
    return { date: value, time: "23:59" };

  const due = new Date(value);
  if (isNaN(due.getTime()))
    throw new Error("Invalid Canvas due date: " + value);

  return {
    date: localDateStr(due),
    time: pad2(due.getHours()) + ":" + pad2(due.getMinutes()),
  };
}

function repairLegacyCanvasTaskDate(task, rawDue, dueDate, dueTime) {
  const utcDate = String(rawDue).match(/^(\d{4}-\d{2}-\d{2})T/);
  if (
    !utcDate ||
    utcDate[1] === dueDate ||
    task.dueDate !== utcDate[1] ||
    normalizeTime(task.dueTime) !== dueTime
  )
    return false;

  task.dueDate = dueDate;
  task.dueTime = dueTime;
  task.updatedAt = Date.now();
  return true;
}

function normalizeTime(val) {
  if (val === null || val === undefined || val === "") return "";
  if (typeof val === "number" && Number.isFinite(val) && val >= 0 && val < 1) {
    const totalMinutes = Math.round(val * 24 * 60) % (24 * 60);
    return pad2(Math.floor(totalMinutes / 60)) + ":" + pad2(totalMinutes % 60);
  }
  const str = String(val).trim();
  if (/^\d{1,2}:\d{2}$/.test(str))
    return pad2(str.split(":")[0]) + ":" + str.split(":")[1];
  if (/^\d{1,2}:\d{2}:\d{2}/.test(str))
    return pad2(str.split(":")[0]) + ":" + str.split(":")[1];
  const d = new Date(str);
  if (isNaN(d.getTime())) return str;
  const total = Math.round(
    d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60,
  );
  return pad2(Math.floor(total / 60) % 24) + ":" + pad2(total % 60);
}

function toBool(v) {
  return v === true || v === "TRUE" || v === "true";
}

const REPEAT_KEYS = ["never", "daily", "weekdays", "weekly", "monthly", "custom"];
function normalizeNag(v) {
  if (v === undefined || v === null || v === "") return 15;
  const n = Number(v);
  return isNaN(n) || n < 0 ? 15 : n;
}
function normalizeRepeat(v) {
  const r = String(v || "never").toLowerCase();
  return REPEAT_KEYS.includes(r) ? r : "never";
}

function normalizeTask(t) {
  t.dueDate = normalizeDate(t.dueDate);
  t.dueTime = normalizeTime(t.dueTime) || "23:59";
  t.completed = toBool(t.completed);
  t.deleted = toBool(t.deleted);
  t.updatedAt = Number(t.updatedAt) || 0;
}
function normalizeWorkout(w) {
  w.date = normalizeDate(w.date);
  w.weight = parseFloat(w.weight) || 0;
  w.sets = parseInt(w.sets) || 0;
  w.reps = parseInt(w.reps) || 0;
  w.activityType = w.activityType || "strength";
  w.unit = String(w.unit || "lbs").toLowerCase();
  w.duration = parseInt(w.duration) || 0;
  w.distance = parseFloat(w.distance) || 0;
  w.deleted = toBool(w.deleted);
  w.updatedAt = Number(w.updatedAt) || 0;
}
function normalizeScheduleItem(x) {
  x.date = normalizeDate(x.date);
  x.time = normalizeTime(x.time);
  x.completed = toBool(x.completed);
  x.deleted = toBool(x.deleted);
  x.nagInterval = normalizeNag(x.nagInterval);
  x.repeat = normalizeRepeat(x.repeat);
  const repeatDays = Array.isArray(x.repeatDays)
    ? x.repeatDays
    : String(x.repeatDays || "").split(",");
  x.repeatDays = [
    ...new Set(
      repeatDays
        .filter((day) => String(day).trim() !== "")
        .map(Number),
    ),
  ].filter(
    (day) => Number.isInteger(day) && day >= 0 && day <= 6,
  );
  x.repeatUntil = normalizeDate(x.repeatUntil);
  x.updatedAt = Number(x.updatedAt) || 0;
}

function normalizeAllData() {
  appData.tasks.forEach(normalizeTask);
  appData.workouts.forEach(normalizeWorkout);
  appData.schedule.forEach(normalizeScheduleItem);
  appData.schedulerEvents = appData.schedulerEvents || [];
  appData.promptings = appData.promptings || [];

  const taskIndexes = new Map();
  const uniqueTasks = [];
  appData.tasks.forEach((task) => {
    if (task.id === undefined || task.id === null || task.id === "") {
      uniqueTasks.push(task);
      return;
    }

    const key = String(task.id);
    if (!taskIndexes.has(key)) {
      taskIndexes.set(key, uniqueTasks.length);
      uniqueTasks.push(task);
      return;
    }

    const existingIndex = taskIndexes.get(key);
    const existing = uniqueTasks[existingIndex];
    if (
      task.updatedAt > existing.updatedAt ||
      (task.updatedAt === existing.updatedAt &&
        task.completed &&
        !existing.completed)
    ) {
      uniqueTasks[existingIndex] = task;
    }
  });
  appData.tasks = uniqueTasks;
}

function purgeTombstones() {
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  ["tasks", "workouts", "schedule"].forEach((k) => {
    appData[k] = appData[k].filter((x) => !(x.deleted && x.updatedAt < cutoff));
  });
}

const PRIORITY_RANK = { High: 3, Medium: 2, Low: 1 };

function setTaskSort(key) {
  if (taskSort.key === key) {
    taskSort.dir = taskSort.dir === "asc" ? "desc" : "asc";
  } else {
    taskSort = { key, dir: "asc" };
  }
  renderTasks();
}

function updateSortIcons() {
  document.querySelectorAll("[data-sort-icon]").forEach((icon) => {
    const active = icon.dataset.sortIcon === taskSort.key;
    icon.className =
      "fa-solid text-[10px] ml-0.5 " +
      (active
        ? taskSort.dir === "asc"
          ? "fa-sort-up text-emerald-500"
          : "fa-sort-down text-emerald-500"
        : "fa-sort opacity-40");
  });
}

function compareTasks(a, b) {
  let av, bv;
  switch (taskSort.key) {
    case "completed":
      av = a.completed ? 1 : 0;
      bv = b.completed ? 1 : 0;
      break;
    case "priority":
      av = PRIORITY_RANK[a.priority] || 0;
      bv = PRIORITY_RANK[b.priority] || 0;
      break;
    case "dueDate":
      av = a.dueDate || "";
      bv = b.dueDate || "";
      break;
    default:
      av = String(a[taskSort.key] || "").toLowerCase();
      bv = String(b[taskSort.key] || "").toLowerCase();
  }
  let cmp = av < bv ? -1 : av > bv ? 1 : 0;
  if (cmp === 0 && taskSort.key !== "dueDate") {
    cmp =
      (a.dueDate || "") < (b.dueDate || "")
        ? -1
        : (a.dueDate || "") > (b.dueDate || "")
          ? 1
          : 0;
  }
  return taskSort.dir === "asc" ? cmp : -cmp;
}

let notificationsEnabled = localStorage.getItem("hub_notif_enabled") === "true";

window.onload = function () {
  if (localStorage.getItem("hub_dark") === "true") {
    document.documentElement.classList.add("dark");
  }
  if (scriptUrl) document.getElementById("scriptUrlInput").value = scriptUrl;
  if (canvasDomain)
    document.getElementById("canvasDomainInput").value = canvasDomain;
  if (canvasToken)
    document.getElementById("canvasTokenInput").value = canvasToken;
  if (geminiApiKey)
    document.getElementById("geminiKeyInput").value = geminiApiKey;

  if (notificationsEnabled) {
    document.getElementById("notifBadge").classList.remove("hidden");
    startNotificationEngine();
  }
  normalizeAllData();
  syncExistingTasksToScheduler();
  setTaskFilterStatus("pending");
  renderAll();
};

function saveDataLocal() {
  localStorage.setItem("hub_tasks", JSON.stringify(appData.tasks));
  localStorage.setItem("hub_workouts", JSON.stringify(appData.workouts));
  localStorage.setItem("hub_schedule", JSON.stringify(appData.schedule));
  localStorage.setItem(
    "hub_scheduler_events",
    JSON.stringify(appData.schedulerEvents),
  );
  localStorage.setItem("hub_promptings", JSON.stringify(appData.promptings));
}

function renderAll() {
  renderTasks();
  renderWorkouts();
  renderSchedule();
  renderPromptings();
  if (schedulerState.initialized) renderScheduler();
  saveDataLocal();
  scheduleNativeSync();
}

function switchTab(tab) {
  if (tab !== "schedule" && schedulerState.initialized) teardownScheduler();
  ["tasks", "workouts", "schedule", "promptings"].forEach((t) => {
    document.getElementById("view-" + t).classList.add("hidden");
    document.getElementById("nav-" + t).className =
      "py-3 px-1 border-b-2 font-medium text-sm transition border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 flex items-center space-x-2";
  });
  document.getElementById("view-" + tab).classList.remove("hidden");
  document.getElementById("nav-" + tab).className =
    "py-3 px-1 border-b-2 font-medium text-sm transition border-emerald-500 text-emerald-600 dark:text-emerald-400 flex items-center space-x-2";
  if (tab === "schedule" && !schedulerState.initialized)
    initScheduler(document.getElementById("schedulerMount"));
}

function updateCategoryDropdown() {
  const select = document.getElementById("taskFilterCategory");
  if (!select) return;

  const currentVal = select.value;
  const categories = Array.from(
    new Set(
      appData.tasks
        .filter((t) => !t.deleted && t.category)
        .map((t) => t.category.trim()),
    ),
  ).sort();

  select.innerHTML = '<option value="all">All Classes / Categories</option>';
  categories.forEach((cat) => {
    const opt = document.createElement("option");
    opt.value = cat;
    opt.textContent = cat;
    if (cat === currentVal) opt.selected = true;
    select.appendChild(opt);
  });
}

function renderTasks() {
  updateCategoryDropdown();
  const tbody = document.getElementById("taskTableBody");
  tbody.innerHTML = "";

  const search = document.getElementById("taskSearch").value.toLowerCase();
  const priorityFilter = document.getElementById("taskFilterPriority").value;
  const categoryFilter =
    document.getElementById("taskFilterCategory")?.value || "all";

  const activeTasks = appData.tasks.filter((t) => !t.deleted);
  let filtered = activeTasks.filter((t) => {
    const matchesSearch =
      t.title.toLowerCase().includes(search) ||
      t.category.toLowerCase().includes(search);
    const matchesPriority =
      priorityFilter === "all" || t.priority === priorityFilter;
    const matchesCategory =
      categoryFilter === "all" || t.category === categoryFilter;
    const matchesStatus =
      taskFilterStatus === "all" ||
      (taskFilterStatus === "completed" && t.completed) ||
      (taskFilterStatus === "pending" && !t.completed);
    return matchesSearch && matchesPriority && matchesCategory && matchesStatus;
  });

  filtered.sort(compareTasks);
  updateSortIcons();

  const total = activeTasks.length;
  const completed = activeTasks.filter((t) => t.completed).length;
  const pending = total - completed;
  const todayStr = localDateStr(new Date());
  const overdue = activeTasks.filter(
    (t) => !t.completed && t.dueDate < todayStr,
  ).length;

  document.getElementById("statTotal").innerText = total;
  document.getElementById("statCompleted").innerText = completed;
  document.getElementById("statPending").innerText = pending;
  document.getElementById("statOverdue").innerText = overdue;

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center py-8 text-slate-400 text-sm">No tasks found.</td></tr>`;
    return;
  }

  filtered.forEach((t) => {
    const tr = document.createElement("tr");
    tr.className =
      "hover:bg-slate-50 dark:hover:bg-slate-800/50 transition border-b border-slate-100 dark:border-slate-800/60";

    const isOverdue = !t.completed && t.dueDate < todayStr;
    const priorityColor =
      t.priority === "High"
        ? "bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400"
        : t.priority === "Medium"
          ? "bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400"
          : "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400";

    tr.innerHTML = `
            <td class="py-3 px-4 text-center">
                <input type="checkbox" ${t.completed ? "checked" : ""} onchange="toggleTaskCompletion('${t.id}')" class="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer">
            </td>
            <td class="py-3 px-4 font-medium text-slate-900 dark:text-white ${t.completed ? "line-through opacity-50" : ""}">${escapeHtml(t.title)}</td>
            <td class="py-3 px-4 text-slate-500 dark:text-slate-400">${escapeHtml(t.category)}</td>
            <td class="py-3 px-4"><span class="px-2.5 py-1 rounded-full text-xs font-semibold ${priorityColor}">${t.priority}</span></td>
            <td class="py-3 px-4 text-slate-500 dark:text-slate-400 ${isOverdue ? "text-rose-600 font-semibold" : ""}">${t.dueDate} ${escapeHtml(t.dueTime || "23:59")}${isOverdue ? " (Overdue)" : ""}</td>
            <td class="py-3 px-4 text-right space-x-2">
                <button onclick="editTask('${t.id}')" class="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"><i class="fa-solid fa-pen text-xs"></i></button>
                <button onclick="deleteTask('${t.id}')" class="p-1.5 text-slate-400 hover:text-rose-600 transition"><i class="fa-solid fa-trash text-xs"></i></button>
            </td>
        `;
    tbody.appendChild(tr);
  });
}

function setTaskFilterStatus(status) {
  taskFilterStatus = status;
  ["all", "pending", "completed"].forEach((s) => {
    const btn = document.getElementById("filter-status-" + s);
    if (s === status) {
      btn.className =
        "px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 transition";
    } else {
      btn.className =
        "px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 transition";
    }
  });
  renderTasks();
}

function openTaskModal(id = null) {
  document.getElementById("taskId").value = "";
  document.getElementById("taskTitleInput").value = "";
  document.getElementById("taskCategoryInput").value = "";
  document.getElementById("taskPriorityInput").value = "Medium";
  document.getElementById("taskDateInput").value = localDateStr(new Date());
  document.getElementById("taskTimeInput").value = "23:59";
  document.getElementById("taskModalTitle").innerText = "Add Task / Homework";

  if (id) {
    const task = appData.tasks.find((t) => t.id === id);
    if (task) {
      document.getElementById("taskId").value = task.id;
      document.getElementById("taskTitleInput").value = task.title;
      document.getElementById("taskCategoryInput").value = task.category;
      document.getElementById("taskPriorityInput").value = task.priority;
      document.getElementById("taskDateInput").value = task.dueDate;
      document.getElementById("taskTimeInput").value = task.dueTime || "23:59";
      document.getElementById("taskModalTitle").innerText =
        "Edit Task / Homework";
    }
  }
  document.getElementById("taskModal").classList.remove("hidden");
}

function closeTaskModal() {
  document.getElementById("taskModal").classList.add("hidden");
}

function handleTaskSubmit(e) {
  e.preventDefault();
  const id = document.getElementById("taskId").value;
  const title = document.getElementById("taskTitleInput").value;
  const category = document.getElementById("taskCategoryInput").value;
  const priority = document.getElementById("taskPriorityInput").value;
  const dueDate = document.getElementById("taskDateInput").value;
  const dueTime = document.getElementById("taskTimeInput").value || "23:59";

  if (id) {
    const t = appData.tasks.find((x) => x.id === id);
    if (t) {
      t.title = title;
      t.category = category;
      t.priority = priority;
      t.dueDate = dueDate;
      t.dueTime = dueTime;
      t.updatedAt = Date.now();
    }
  } else {
    appData.tasks.push({
      id: "t_" + Math.random().toString(36).substr(2, 9),
      title,
      category,
      priority,
      dueDate,
      dueTime,
      completed: false,
      updatedAt: Date.now(),
    });
  }

  syncTaskToScheduler(id || appData.tasks[appData.tasks.length - 1]?.id);
  closeTaskModal();
  renderAll();
}

function syncTaskToScheduler(taskId) {
  const task = appData.tasks.find((t) => t.id === taskId && !t.deleted);
  if (!task || !task.dueDate) return;

  const dueTime = normalizeTime(task.dueTime) || "23:59";
  const dueMinutes = minutesFromTime(dueTime);
  const startMinutes = Math.max(0, dueMinutes - 30);
  const eventId = "evt_task_" + String(task.id);
  const existingIndex = appData.schedulerEvents.findIndex(
    (event) => event.id === eventId,
  );
  const event = {
    id: eventId,
    title: task.title,
    categoryId: task.priority === "High" ? "cat_priority" : "cat_study",
    startTime: parseDateTime(
      task.dueDate,
      timeFromMinutes(startMinutes),
    ).toISOString(),
    endTime: parseDateTime(task.dueDate, dueTime).toISOString(),
    isAllDay: false,
    location: task.category || "",
    notes: "Task deadline",
    status: task.completed ? "completed" : "planned",
    recurrence: {
      frequency: "NONE",
      interval: 1,
      daysOfWeek: [],
      endDate: null,
      exceptions: [],
    },
    completedDates: task.completed ? [task.dueDate] : [],
  };

  if (existingIndex >= 0) appData.schedulerEvents[existingIndex] = event;
  else appData.schedulerEvents.push(event);
  saveDataLocal();
}

function syncExistingTasksToScheduler() {
  appData.tasks
    .filter((task) => !task.deleted)
    .forEach((task) => syncTaskToScheduler(task.id));
}

function toggleTaskCompletion(id) {
  const t = appData.tasks.find((x) => x.id === id);
  if (t) {
    t.completed = !t.completed;
    t.updatedAt = Date.now();
    syncTaskToScheduler(id);
    renderAll();
  }
}

function editTask(id) {
  openTaskModal(id);
}

function deleteTask(id) {
  const t = appData.tasks.find((x) => x.id === id);
  if (t) {
    t.deleted = true;
    t.updatedAt = Date.now();
    appData.schedulerEvents = appData.schedulerEvents.filter(
      (event) => event.id !== "evt_task_" + String(id),
    );
  }
  renderAll();
}

function saveCanvasCredentials() {
  canvasDomain = document.getElementById("canvasDomainInput").value.trim();
  canvasToken = document.getElementById("canvasTokenInput").value.trim();
  localStorage.setItem("hub_canvas_domain", canvasDomain);
  localStorage.setItem("hub_canvas_token", canvasToken);
  closeSettings();
  showMessage(
    "Credentials Saved",
    "Canvas LMS domain and access token stored securely in local browser storage.",
  );
}

function saveGeminiKey() {
  geminiApiKey = document.getElementById("geminiKeyInput").value.trim();
  localStorage.setItem("hub_gemini_key", geminiApiKey);
  closeSettings();
  showMessage("Settings Saved", "Gemini API Key saved successfully.");
}

// --- WORKOUTS ENGINE ---
function formatWorkoutMetric(workout) {
  const activityType = workout.activityType || "strength";
  if (activityType === "running" || activityType === "walking") {
    const duration = workout.duration ? `${workout.duration} min` : "";
    if (workout.unit === "mph") {
      return `${workout.weight} mph${duration ? ` · ${duration}` : ""}`;
    }
    if (workout.unit === "mi" || workout.unit === "yards") {
      return `${workout.weight} ${workout.unit}${duration ? ` · ${duration}` : ""}`;
    }
    return `${duration || "Cardio session"}`;
  }
  if (activityType === "cardio") {
    return workout.duration
      ? `${workout.duration} min · ${workout.sets || 0} rounds`
      : `${workout.sets || 0} sets × ${workout.reps || 0} reps`;
  }
  return `${workout.weight} ${workout.unit || "lbs"} × ${workout.sets} sets × ${workout.reps} reps`;
}

function renderWorkouts() {
  const grid = document.getElementById("workoutGrid");
  grid.innerHTML = "";

  const activeWorkouts = appData.workouts.filter((w) => !w.deleted);
  if (activeWorkouts.length === 0) {
    grid.innerHTML = `<div class="col-span-full text-center py-12 text-slate-400 text-sm">No workouts logged yet.</div>`;
    return;
  }

  const grouped = {};
  activeWorkouts.forEach((w) => {
    if (!grouped[w.name]) grouped[w.name] = [];
    grouped[w.name].push(w);
  });

  for (const [name, logs] of Object.entries(grouped)) {
    logs.sort((a, b) => new Date(b.date) - new Date(a.date));
    const latest = logs[0];
    const card = document.createElement("div");
    card.className =
      "bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 space-y-4";

    card.innerHTML = `
            <div class="flex items-center justify-between">
                <h3 class="font-bold text-slate-900 dark:text-white text-lg">${escapeHtml(name)}</h3>
                <span class="px-2.5 py-1 bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 rounded-full text-xs font-semibold">${logs.length} sessions</span>
            </div>
            <div class="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl space-y-2">
                <p class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Latest Session (${latest.date})</p>
                <div class="flex justify-between items-center text-sm font-medium">
                    <span class="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold uppercase">${escapeHtml(latest.activityType || "strength")}</span>
                    <strong class="text-emerald-600 text-right">${escapeHtml(formatWorkoutMetric(latest))}</strong>
                </div>
            </div>
            <div class="space-y-1">
                <p class="text-xs font-medium text-slate-400">Previous History</p>
                <div class="max-h-28 overflow-y-auto custom-scrollbar space-y-1 text-xs">
                    ${
                      logs
                        .slice(1)
                        .map(
                          (l) =>
                          `<div class="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800 text-slate-600 dark:text-slate-400"><span>${l.date}</span><span>${escapeHtml(formatWorkoutMetric(l))}</span></div>`,
                        )
                        .join("") ||
                      '<span class="text-slate-400 italic">No prior sessions</span>'
                    }
                </div>
            </div>
        `;
    grid.appendChild(card);
  }
}

const IRONPULSE_HISTORY_KEY = "ironpulse_workout_history_v1";

function getIronPulseHistory() {
  const rawHistory = localStorage.getItem(IRONPULSE_HISTORY_KEY);
  if (!rawHistory) return [];

  const history = JSON.parse(rawHistory);
  if (!Array.isArray(history)) {
    throw new Error("IronPulse workout history is not a valid list.");
  }
  return history;
}

function makeIronPulseWorkoutId(sessionId, setIndex) {
  return `ironpulse_${encodeURIComponent(String(sessionId))}_${setIndex}`;
}

function isIronPulseWorkout(workout) {
  return (
    workout.sourceApp === "ironpulse" ||
    String(workout.id).startsWith("ironpulse_")
  );
}

function getImportedIronPulseSetIdentity(workout) {
  const match = String(workout.id).match(/^ironpulse_(.*)_(\d+)$/);
  if (!match) return null;

  let sessionId = workout.sourceSessionId;
  if (!sessionId) {
    try {
      sessionId = decodeURIComponent(match[1]);
    } catch (err) {
      sessionId = match[1];
    }
  }

  const sourceSetIndex = Number(workout.sourceSetIndex);
  return {
    sessionId: String(sessionId),
    setIndex:
      Number.isInteger(sourceSetIndex) && sourceSetIndex >= 0
        ? sourceSetIndex
        : Number(match[2]),
  };
}

function importIronPulseWorkouts() {
  try {
    const history = getIronPulseHistory();
    const existingIds = new Set(appData.workouts.map((workout) => String(workout.id)));
    let importedCount = 0;
    let skippedCount = 0;

    history.forEach((session, sessionIndex) => {
      if (session && session.sourceApp === "productivity-hub") return;
      if (!session || !session.name || !Array.isArray(session.sets)) {
        skippedCount++;
        return;
      }

      const sessionId =
        session.id || `${session.startTime || "unknown"}_${session.name}_${sessionIndex}`;
      const date = normalizeDate(session.startTime);
      session.sets.forEach((set, setIndex) => {
        if (
          !set ||
          set.weight === null ||
          set.weight === "" ||
          set.reps === null ||
          set.reps === "" ||
          !Number.isFinite(Number(set.weight)) ||
          !Number.isFinite(Number(set.reps))
        ) {
          skippedCount++;
          return;
        }

        const id = makeIronPulseWorkoutId(sessionId, setIndex);
        if (existingIds.has(id)) {
          skippedCount++;
          return;
        }

        const unit = String(session.unit || "lbs").toLowerCase();
        const activityType =
          ["mph", "mi", "yards"].includes(unit)
            ? "running"
            : ["minutes", "seconds"].includes(unit)
              ? "cardio"
              : "strength";
        const weight = Number(set.weight);
        const reps = Number(set.reps);
        appData.workouts.push({
          id,
          name: String(session.name),
          weight,
          sets: 1,
          reps,
          activityType,
          unit,
          duration: activityType === "cardio" || unit === "mph" ? reps : 0,
          distance: ["mi", "yards"].includes(unit) ? weight : 0,
          date,
          sourceApp: "ironpulse",
          sourceSessionId: String(sessionId),
          sourceSetIndex: setIndex,
          updatedAt: Date.parse(session.endTime || session.startTime) || Date.now(),
        });
        existingIds.add(id);
        importedCount++;
      });
    });

    renderAll();
    showMessage(
      "IronPulse Import Complete",
      `Imported ${importedCount} set(s) from IronPulse.${skippedCount ? ` Skipped ${skippedCount} duplicate or invalid item(s).` : ""}`,
    );
  } catch (err) {
    console.error("IronPulse import error:", err);
    showMessage("IronPulse Import Error", err.message);
  }
}

function syncWorkoutsToIronPulse() {
  try {
    const history = getIronPulseHistory();
    const hubWorkouts = appData.workouts.filter(
      (workout) => !workout.deleted && !isIronPulseWorkout(workout),
    );
    const existingByHubId = new Map(
      history
        .filter((session) => session && session.sourceApp === "productivity-hub")
        .map((session) => [String(session.hubWorkoutId), session]),
    );
    const existingIronPulseSessionIds = new Set(
      history
        .filter(
          (session) =>
            session &&
            session.id !== undefined &&
            session.id !== null &&
            session.sourceApp !== "productivity-hub",
        )
        .map((session) => String(session.id)),
    );
    const importedSetsBySession = new Map();
    appData.workouts
      .filter((workout) => !workout.deleted && isIronPulseWorkout(workout))
      .forEach((workout) => {
        const identity = getImportedIronPulseSetIdentity(workout);
        if (!identity) return;
        if (!importedSetsBySession.has(identity.sessionId)) {
          importedSetsBySession.set(identity.sessionId, []);
        }
        importedSetsBySession.get(identity.sessionId).push({
          workout,
          setIndex: identity.setIndex,
        });
      });
    let syncedCount = 0;
    let restoredCount = 0;

    hubWorkouts.forEach((workout) => {
      const hubWorkoutId = String(workout.id);
      const startTime = `${normalizeDate(workout.date)}T12:00:00`;
      const setCount = Math.max(1, Number(workout.sets) || 1);
      const session = {
        id: `hub_${encodeURIComponent(hubWorkoutId)}`,
        sourceApp: "productivity-hub",
        hubWorkoutId,
        name: workout.name,
        unit: workout.unit || "lbs",
        startTime,
        endTime: startTime,
        routineName: "Productivity Hub",
        defaultRest: 90,
        sets: Array.from({ length: setCount }, (_, index) => ({
          setNum: index + 1,
          weight: Number(workout.weight) || 0,
          reps: Number(workout.reps) || 0,
          timestamp: "",
          weightChanged: false,
          previousWeight: Number(workout.weight) || 0,
        })),
      };
      const existing = existingByHubId.get(hubWorkoutId);
      if (existing) {
        Object.assign(existing, session);
      } else {
        history.unshift(session);
      }
      syncedCount++;
    });

    importedSetsBySession.forEach((importedSets, sessionId) => {
      if (existingIronPulseSessionIds.has(sessionId)) return;

      importedSets.sort((a, b) => a.setIndex - b.setIndex);
      const firstWorkout = importedSets[0].workout;
      const name = String(firstWorkout.name || "").trim();
      if (!name) return;

      const date = normalizeDate(firstWorkout.date);
      const startTime = date
        ? `${date}T12:00:00`
        : new Date(Number(firstWorkout.updatedAt) || Date.now()).toISOString();
      const unit = String(firstWorkout.unit || "lbs").toLowerCase();
      history.unshift({
        id: sessionId,
        sourceApp: "ironpulse",
        name,
        unit,
        startTime,
        endTime: startTime,
        routineName: "Restored from Productivity Hub",
        defaultRest: 90,
        sets: importedSets.map(({ workout, setIndex }) => ({
          setNum: setIndex + 1,
          weight: Number(workout.weight) || 0,
          reps: Number(workout.reps) || 0,
          timestamp: "",
          weightChanged: false,
          previousWeight: Number(workout.weight) || 0,
        })),
      });
      existingIronPulseSessionIds.add(sessionId);
      restoredCount++;
    });

    localStorage.setItem(IRONPULSE_HISTORY_KEY, JSON.stringify(history));
    showMessage(
      "IronPulse Sync Complete",
      `Synced ${syncedCount} productivity tracker workout(s) and restored ${restoredCount} imported IronPulse session(s). Open or refresh IronPulse to see them in workout history.`,
    );
  } catch (err) {
    console.error("IronPulse sync error:", err);
    showMessage("IronPulse Sync Error", err.message);
  }
}

function openWorkoutModal() {
  document.getElementById("workoutNameInput").value = "";
  document.getElementById("workoutWeightInput").value = "";
  document.getElementById("workoutSetsInput").value = "3";
  document.getElementById("workoutRepsInput").value = "8";
  document.getElementById("workoutActivityInput").value = "strength";
  updateWorkoutUnitOptions();
  document.getElementById("workoutDateInput").value = localDateStr(new Date());
  document.getElementById("workoutModal").classList.remove("hidden");
}

function updateWorkoutUnitOptions() {
  const activity = document.getElementById("workoutActivityInput").value;
  const unitSelect = document.getElementById("workoutUnitInput");
  const options = activity === "strength"
    ? ["lbs", "kg"]
    : activity === "running" || activity === "walking"
      ? ["mph", "minutes", "mi", "yards"]
      : ["minutes", "seconds", "rounds"];
  unitSelect.innerHTML = options.map((unit) =>
    `<option value="${unit}">${unit}</option>`
  ).join("");
  if (activity === "running") {
    document.getElementById("workoutWeightInput").value = "5.0";
  } else if (activity === "walking") {
    document.getElementById("workoutWeightInput").value = "3.5";
  } else if (activity !== "strength") {
    document.getElementById("workoutWeightInput").value = "0";
  }
}

function closeWorkoutModal() {
  document.getElementById("workoutModal").classList.add("hidden");
}

function handleWorkoutSubmit(e) {
  e.preventDefault();
  const name = document.getElementById("workoutNameInput").value;
  const weight = parseFloat(
    document.getElementById("workoutWeightInput").value,
  );
  const sets = parseInt(document.getElementById("workoutSetsInput").value);
  const reps = parseInt(document.getElementById("workoutRepsInput").value);
  const date = document.getElementById("workoutDateInput").value;
  const activityType = document.getElementById("workoutActivityInput").value;
  const unit = document.getElementById("workoutUnitInput").value;

  appData.workouts.push({
    id: "w_" + Math.random().toString(36).substr(2, 9),
    name,
    weight,
    sets,
    reps,
    activityType,
    unit,
    duration: ["running", "walking", "cardio"].includes(activityType) ? reps : 0,
    distance: ["running", "walking"].includes(activityType) &&
      ["mi", "yards"].includes(unit) ? weight : 0,
    date,
    updatedAt: Date.now(),
  });

  closeWorkoutModal();
  renderAll();
}

async function fetchAITrainingAdvice() {
  if (!geminiApiKey) {
    openSettings();
    showMessage(
      "Gemini Key Required",
      "Please enter your Gemini API key in Settings to use the AI Coach.",
    );
    return;
  }

  const card = document.getElementById("aiAdviceCard");
  const content = document.getElementById("aiAdviceContent");
  card.classList.remove("hidden");
  content.innerHTML = `<div class="flex items-center space-x-2 text-purple-600"><i class="fa-solid fa-spinner fa-spin"></i><span>Analyzing progressive overload logs with Gemini AI...</span></div>`;

  const activeLogs = appData.workouts.filter((w) => !w.deleted);
  if (activeLogs.length === 0) {
    content.innerHTML = `<span class="text-amber-500">No active workout logs found. Log a workout first!</span>`;
    return;
  }

  const prompt = `Act as an elite strength and conditioning coach. Review these workout logs and provide progressive overload recommendations, weight increases, or volume adjustments:\n${JSON.stringify(activeLogs)}`;

  const payload = {
    contents: [{ parts: [{ text: prompt }] }],
    systemInstruction: {
      parts: [
        {
          text: "Provide concise, actionable progressive overload advice in bullet points.",
        },
      ],
    },
  };

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${geminiApiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
    const result = await response.json();

    if (result.error) {
      throw new Error(result.error.message || "API error");
    }

    const text =
      result.candidates?.[0]?.content?.parts?.[0]?.text ||
      "Unable to generate advice at this time.";
    content.innerHTML = `<div class="prose dark:prose-invert text-xs leading-relaxed">${text.replace(/\n/g, "<br>")}</div>`;
  } catch (err) {
    console.error(err);
    content.innerHTML = `<span class="text-rose-500">Error generating AI analysis: ${escapeHtml(err.message)}</span>`;
  }
}

// --- SCHEDULE & NAGGING REMINDERS ENGINE ---
const REPEAT_LABELS = {
  never: "Does not repeat",
  daily: "Repeats daily",
  weekdays: "Repeats weekdays",
  weekly: "Repeats weekly",
  monthly: "Repeats monthly",
  custom: "Custom days",
};
const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function scheduleRepeatLabel(s) {
  if (s.repeat === "custom" && s.repeatDays.length) {
    return (
      "Repeats " +
      s.repeatDays.map((day) => WEEKDAY_LABELS[day]).join(", ")
    );
  }
  return REPEAT_LABELS[s.repeat] || REPEAT_LABELS.never;
}

function toggleCustomRepeatOptions() {
  const repeat = document.getElementById("scheduleRepeatInput").value;
  document
    .getElementById("scheduleRepeatOptions")
    .classList.toggle("hidden", repeat === "never");
  document
    .getElementById("scheduleCustomDays")
    .classList.toggle("hidden", repeat !== "custom");
}

function nagLabel(m) {
  m = Number(m) || 0;
  if (!m) return "Alerts once";
  if (m % 60 === 0) return "Nags every " + m / 60 + " hr";
  return "Nags every " + m + " min";
}

function dueDateTime(s) {
  return new Date(`${s.date}T${s.time || "00:00"}:00`);
}

function renderSchedule() {
  const list = document.getElementById("scheduleList");
  list.innerHTML = "";

  const items = appData.schedule.filter((s) => !s.deleted);
  if (items.length === 0) {
    list.innerHTML = `<div class="text-center py-8 text-slate-400 text-sm">No schedule items or reminders.</div>`;
    return;
  }

  items.sort((a, b) => dueDateTime(a) - dueDateTime(b));
  const now = Date.now();

  items.forEach((s) => {
    const isOverdue = !s.completed && dueDateTime(s).getTime() < now;
    const div = document.createElement("div");
    div.className =
      "flex items-center justify-between p-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border " +
      (isOverdue
        ? "border-rose-300 dark:border-rose-900"
        : "border-slate-200 dark:border-slate-700");

    const repeatBadge =
      s.repeat !== "never"
        ? `<span class="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 text-[11px] font-medium"><i class="fa-solid fa-repeat mr-1"></i>${escapeHtml(scheduleRepeatLabel(s))}${s.repeatUntil ? ` through ${escapeHtml(s.repeatUntil)}` : ""}</span>`
        : "";

    div.innerHTML = `
            <div class="flex items-center space-x-4">
                <input type="checkbox" ${s.completed ? "checked" : ""} onchange="toggleScheduleCompletion('${s.id}')" class="w-5 h-5 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer">
                <div class="space-y-1">
                    <h4 class="font-bold text-slate-900 dark:text-white ${s.completed ? "line-through opacity-50" : ""}">${escapeHtml(s.title)}</h4>
                    <p class="text-xs ${isOverdue ? "text-rose-600 font-semibold" : "text-slate-500 dark:text-slate-400"}"><i class="fa-regular fa-calendar mr-1"></i>${s.date} at ${s.time}${isOverdue ? " (Overdue)" : ""}</p>
                    <div class="flex flex-wrap gap-1.5">
                        <span class="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 text-[11px] font-medium"><i class="fa-solid fa-bell mr-1"></i>${nagLabel(s.nagInterval)}</span>
                        ${repeatBadge}
                    </div>
                </div>
            </div>
            <div class="flex items-center space-x-1">
                <button onclick="openScheduleModal('${s.id}')" class="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"><i class="fa-solid fa-pen text-xs"></i></button>
                <button onclick="deleteSchedule('${s.id}')" class="p-2 text-slate-400 hover:text-rose-600 transition"><i class="fa-solid fa-trash text-sm"></i></button>
            </div>
        `;
    list.appendChild(div);
  });
}

function openScheduleModal(id = null) {
  document.getElementById("scheduleId").value = "";
  document.getElementById("scheduleTitleInput").value = "";
  document.getElementById("scheduleDateInput").value = localDateStr(new Date());
  document.getElementById("scheduleTimeInput").value = "12:00";
  document.getElementById("scheduleNagInput").value = "15";
  document.getElementById("scheduleRepeatInput").value = "never";
  document.getElementById("scheduleRepeatUntilInput").value = "";
  document
    .querySelectorAll('input[name="scheduleRepeatDay"]')
    .forEach((input) => (input.checked = false));
  document.getElementById("scheduleRepeatDaysError").classList.add("hidden");
  document
    .getElementById("scheduleRepeatUntilError")
    .classList.add("hidden");
  document.getElementById("scheduleModalTitle").innerText =
    "Add Schedule & Reminder Item";

  if (id) {
    const s = appData.schedule.find((x) => x.id === id);
    if (s) {
      document.getElementById("scheduleId").value = s.id;
      document.getElementById("scheduleTitleInput").value = s.title;
      document.getElementById("scheduleDateInput").value = s.date;
      document.getElementById("scheduleTimeInput").value = s.time;
      document.getElementById("scheduleNagInput").value = String(s.nagInterval);
      document.getElementById("scheduleRepeatInput").value = s.repeat;
      document.getElementById("scheduleRepeatUntilInput").value =
        s.repeatUntil || "";
      document
        .querySelectorAll('input[name="scheduleRepeatDay"]')
        .forEach((input) => {
          input.checked = s.repeatDays.includes(Number(input.value));
        });
      document.getElementById("scheduleModalTitle").innerText =
        "Edit Schedule & Reminder Item";
    }
  }
  toggleCustomRepeatOptions();
  document.getElementById("scheduleModal").classList.remove("hidden");
}

function closeScheduleModal() {
  document.getElementById("scheduleModal").classList.add("hidden");
}

function handleScheduleSubmit(e) {
  e.preventDefault();
  const id = document.getElementById("scheduleId").value;
  const title = document.getElementById("scheduleTitleInput").value;
  const date = document.getElementById("scheduleDateInput").value;
  const time = document.getElementById("scheduleTimeInput").value;
  const nagInterval =
    Number(document.getElementById("scheduleNagInput").value) || 0;
  const repeat = document.getElementById("scheduleRepeatInput").value;
  const repeatDays = Array.from(
    document.querySelectorAll('input[name="scheduleRepeatDay"]:checked'),
    (input) => Number(input.value),
  );
  const repeatUntil =
    repeat === "never"
      ? ""
      : document.getElementById("scheduleRepeatUntilInput").value;
  const repeatDaysError = document.getElementById("scheduleRepeatDaysError");
  repeatDaysError.classList.toggle(
    "hidden",
    repeat !== "custom" || repeatDays.length > 0,
  );
  const repeatUntilError = document.getElementById("scheduleRepeatUntilError");
  const invalidRepeatUntil = Boolean(repeatUntil && repeatUntil < date);
  repeatUntilError.classList.toggle("hidden", !invalidRepeatUntil);
  if (repeat === "custom" && repeatDays.length === 0) {
    document.querySelector('input[name="scheduleRepeatDay"]').focus();
    return;
  }
  if (invalidRepeatUntil) {
    document.getElementById("scheduleRepeatUntilInput").focus();
    return;
  }

  if (id) {
    const s = appData.schedule.find((x) => x.id === id);
    if (s) {
      Object.assign(s, {
        title,
        date,
        time,
        nagInterval,
        repeat,
        repeatDays,
        repeatUntil,
      });
      s.completed = false;
      s.updatedAt = Date.now();
    }
  } else {
    appData.schedule.push({
      id: "s_" + Math.random().toString(36).substr(2, 9),
      title,
      date,
      time,
      nagInterval,
      repeat,
      repeatDays,
      repeatUntil,
      completed: false,
      deleted: false,
      updatedAt: Date.now(),
    });
  }

  closeScheduleModal();
  renderAll();
  checkReminders();
}

function nextOccurrence(s) {
  if (s.repeat === "custom" && !s.repeatDays.length) return null;

  const [y, m, d] = s.date.split("-").map(Number);
  const [hh, mm] = (s.time || "00:00").split(":").map(Number);
  let cur = new Date(y, m - 1, d, 12, 0, 0);
  const baseDay = d;

  const step = () => {
    if (s.repeat === "weekly") {
      cur.setDate(cur.getDate() + 7);
    } else if (s.repeat === "monthly") {
      const nm = cur.getMonth() + 1;
      const dim = new Date(cur.getFullYear(), nm + 1, 0).getDate();
      cur = new Date(cur.getFullYear(), nm, Math.min(baseDay, dim), 12, 0, 0);
    } else if (s.repeat === "custom") {
      do {
        cur.setDate(cur.getDate() + 1);
      } while (!s.repeatDays.includes(cur.getDay()));
    } else {
      cur.setDate(cur.getDate() + 1);
      if (s.repeat === "weekdays") {
        while (cur.getDay() === 0 || cur.getDay() === 6)
          cur.setDate(cur.getDate() + 1);
      }
    }
  };
  const stamp = () =>
    new Date(
      cur.getFullYear(),
      cur.getMonth(),
      cur.getDate(),
      hh,
      mm,
    ).getTime();

  step();
  let guard = 0;
  while (stamp() <= Date.now() && guard++ < 2000) step();
  if (
    guard >= 2000 ||
    (s.repeatUntil && localDateStr(cur) > s.repeatUntil)
  )
    return null;
  return localDateStr(cur);
}

function toggleScheduleCompletion(id) {
  const s = appData.schedule.find((x) => x.id === id);
  if (!s) return;

  if (!s.completed && s.repeat !== "never") {
    const nextDate = nextOccurrence(s);
    if (nextDate) {
      s.date = nextDate;
      s.completed = false;
    } else {
      s.completed = true;
    }
    s.updatedAt = Date.now();
    renderAll();
    showMessage(
      "Done!",
      nextDate
        ? `"${s.title}" is complete. Next reminder: ${s.date} at ${s.time}.`
        : `"${s.title}" is complete. No further repeats are scheduled.`,
    );
    return;
  }

  s.completed = !s.completed;
  s.updatedAt = Date.now();
  renderAll();
}

function deleteSchedule(id) {
  const s = appData.schedule.find((x) => x.id === id);
  if (s) {
    s.deleted = true;
    s.updatedAt = Date.now();
  }
  renderAll();
}

// --- NOTIFICATIONS ---
let lastNotified = {};
try {
  lastNotified = JSON.parse(localStorage.getItem("hub_last_notified")) || {};
} catch (e) {
  lastNotified = {};
}
let notifInterval = null;

async function requestNotificationPermission() {
  try {
    const LN =
      window.Capacitor &&
      window.Capacitor.Plugins &&
      window.Capacitor.Plugins.LocalNotifications;
    if (LN) await LN.requestPermissions();
    else if ("Notification" in window && Notification.permission === "default")
      await Notification.requestPermission();
  } catch (e) {
    console.warn("Notification permission request failed", e);
  }
}

function toggleNotifications() {
  notificationsEnabled = !notificationsEnabled;
  localStorage.setItem("hub_notif_enabled", notificationsEnabled);
  if (notificationsEnabled) {
    document.getElementById("notifBadge").classList.remove("hidden");
    requestNotificationPermission();
    startNotificationEngine();
    scheduleNativeSync();
    showMessage(
      "Nagging Reminders Enabled",
      "Once a schedule item passes its due time, you'll be reminded at its chosen interval until it is marked done.",
    );
  } else {
    document.getElementById("notifBadge").classList.add("hidden");
    if (notifInterval) clearInterval(notifInterval);
    scheduleNativeSync();
    showMessage(
      "Nagging Reminders Disabled",
      "Notifications have been turned off.",
    );
  }
}

function startNotificationEngine() {
  if (notifInterval) clearInterval(notifInterval);
  checkReminders();
  notifInterval = setInterval(checkReminders, 30000);
}

function checkReminders() {
  if (!notificationsEnabled) return;
  const now = Date.now();
  const firing = [];
  const activeKeys = {};

  appData.schedule.forEach((s) => {
    if (s.deleted || s.completed) return;
    if (s.repeatUntil && s.date > s.repeatUntil) return;
    const due = dueDateTime(s).getTime();
    if (isNaN(due)) return;
    const key = s.id + "|" + s.date + "|" + s.time;
    if (lastNotified[key]) activeKeys[key] = lastNotified[key];
    if (now < due) return;

    const last = lastNotified[key] || 0;
    const intervalMs = (Number(s.nagInterval) || 0) * 60000;
    if (!last || (intervalMs > 0 && now - last >= intervalMs)) {
      activeKeys[key] = now;
      firing.push(s);
    }
  });

  lastNotified = activeKeys;
  localStorage.setItem("hub_last_notified", JSON.stringify(lastNotified));

  if (firing.length) {
    const title =
      firing.length === 1
        ? "Reminder: " + firing[0].title
        : firing.length + " reminders pending";
    const body = firing
      .map((s) => `${s.title} (due ${s.date} ${s.time})`)
      .join("\n");
    deliverNotification(title, body);
  }
}

function deliverNotification(title, body) {
  let shownNatively = false;
  try {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(title, { body, tag: "hub-reminder" });
      shownNatively = true;
    }
  } catch (e) {}

  if (!shownNatively || document.visibilityState === "visible") {
    showMessage(title, body + "\n\nMark it done to stop these reminders.");
  }
}

function hashId(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(h) % 2000000000;
}

function buildNagSchedule() {
  const out = [];
  const now = Date.now();
  const horizon = now + 48 * 3600 * 1000;
  appData.schedule.forEach((s) => {
    if (s.deleted || s.completed) return;
    if (s.repeatUntil && s.date > s.repeatUntil) return;
    const due = dueDateTime(s).getTime();
    if (isNaN(due)) return;
    const stepMs = (Number(s.nagInterval) || 0) * 60000;
    let t = due;
    if (t <= now) {
      if (!stepMs) return;
      t = due + Math.ceil((now + 5000 - due) / stepMs) * stepMs;
    }
    let n = 0;
    while (t <= horizon && n < 20) {
      out.push({
        id: hashId(s.id + "|" + t),
        title: "Reminder: " + s.title,
        body: `Due ${s.date} ${s.time}. Mark it done to stop reminders.`,
        schedule: { at: new Date(t), allowWhileIdle: true },
      });
      n++;
      if (!stepMs) break;
      t += stepMs;
    }
  });
  return out.sort((a, b) => a.schedule.at - b.schedule.at).slice(0, 60);
}

let nativeSyncTimer = null;
function scheduleNativeSync() {
  clearTimeout(nativeSyncTimer);
  nativeSyncTimer = setTimeout(syncNativeNotifications, 1000);
}

async function syncNativeNotifications() {
  const LN =
    window.Capacitor &&
    window.Capacitor.Plugins &&
    window.Capacitor.Plugins.LocalNotifications;
  if (!LN) return;
  try {
    const pending = await LN.getPending();
    if (pending.notifications && pending.notifications.length)
      await LN.cancel({ notifications: pending.notifications });
    if (!notificationsEnabled) return;
    const list = buildNagSchedule();
    if (list.length) await LN.schedule({ notifications: list });
  } catch (e) {
    console.warn("Native notification scheduling failed", e);
  }
}

// --- TWO-WAY GOOGLE SHEETS SYNC ENGINE ---
// --- CANVAS IMPORT ENGINE ---
async function importCanvasAssignments() {
  scriptUrl = document.getElementById("scriptUrlInput").value.trim();
  canvasDomain = document.getElementById("canvasDomainInput").value.trim();
  canvasToken = document.getElementById("canvasTokenInput").value.trim();

  if (!scriptUrl || !canvasDomain || !canvasToken) {
    openSettings();
    showMessage(
      "Canvas Config Required",
      "Please fill in your Apps Script URL, Canvas Domain, and Access Token in Settings.",
    );
    return;
  }

  const canvasIcon = document.getElementById("canvasIcon");
  if (canvasIcon) canvasIcon.className = "fa-solid fa-spinner fa-spin";

  const today = new Date();
  const nextWeek = new Date(today.getTime() + 14 * 24 * 60 * 60 * 1000); // Expanded window to 14 days

  const startDate = localDateStr(today);
  const endDate = localDateStr(nextWeek);

  try {
    const response = await fetch(scriptUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "fetch_canvas",
        domain: canvasDomain,
        token: canvasToken,
        startDate: startDate,
        endDate: endDate,
      }),
    });

    const plannerItems = await response.json();
    if (!Array.isArray(plannerItems)) {
      throw new Error(
        plannerItems.message || "Invalid response from Canvas API.",
      );
    }

    let importedCount = 0;
    plannerItems.forEach((item) => {
      const plannable = item.plannable || {};
      const title =
        item.plannable_title || plannable.title || "Canvas Assignment";
      const rawDue = item.plannable_date || plannable.due_at;
      if (!rawDue) return;

      const { date: dueDate, time: dueTime } = parseCanvasDueDate(rawDue);
      const category = item.context_name || item.course_name || "Canvas";
      const canvasId =
        plannable.id || item.id || Math.random().toString(36).substr(2, 9);
      const uniqueId = "canvas_" + canvasId;

      const existingTask = appData.tasks.find(
        (task) => String(task.id) === uniqueId,
      );
      if (existingTask) {
        if (
          repairLegacyCanvasTaskDate(
            existingTask,
            rawDue,
            dueDate,
            dueTime,
          )
        ) {
          const reminder = appData.schedule.find(
            (item) => item.id === uniqueId,
          );
          const utcDate = String(rawDue).match(/^(\d{4}-\d{2}-\d{2})T/);
          if (reminder && utcDate && reminder.date === utcDate[1]) {
            reminder.date = dueDate;
            reminder.updatedAt = Date.now();
          }
          syncTaskToScheduler(uniqueId);
        }
      } else {
        appData.tasks.push({
          id: uniqueId,
          title: title,
          category: category,
          priority: "High",
          dueDate: dueDate,
          dueTime: dueTime,
          completed: Boolean(item.submissions && item.submissions.submitted),
          deleted: false,
          updatedAt: Date.now(),
        });
        appData.schedule.push({
          id: "canvas_" + canvasId,
          title: "School work: " + title,
          date: dueDate,
          time: "20:00",
          nagInterval: 30,
          repeat: "never",
          completed: false,
          deleted: false,
          category: category,
          updatedAt: Date.now(),
        });
        appData.schedulerEvents = appData.schedulerEvents.filter(
          (event) => event.id !== "evt_canvas_" + canvasId,
        );
        syncTaskToScheduler(uniqueId);
        importedCount++;
      }
    });

    renderAll();
    await triggerTwoWaySync(); // Automatically trigger sync to write imported items to Sheet immediately
    showMessage(
      "Canvas Import Complete",
      `Successfully imported ${importedCount} assignment(s).`,
    );
  } catch (err) {
    console.error(err);
    showMessage(
      "Canvas Import Error",
      "Failed to fetch assignments: " + err.message,
    );
  } finally {
    if (canvasIcon) canvasIcon.className = "fa-solid fa-graduation-cap";
  }
}

// --- TWO-WAY GOOGLE SHEETS SYNC ENGINE ---
async function triggerTwoWaySync() {
  scriptUrl = document.getElementById("scriptUrlInput").value.trim();
  if (!scriptUrl) {
    openSettings();
    showMessage(
      "Setup Required",
      "Please enter your Google Apps Script Web App URL in settings first.",
    );
    return;
  }

  const syncIcon = document.getElementById("syncIcon");
  const syncDot = document.getElementById("syncDot");
  const syncText = document.getElementById("syncText");

  if (syncIcon) syncIcon.classList.add("fa-spin");
  if (syncDot) syncDot.className = "w-2 h-2 rounded-full bg-amber-400";
  if (syncText) syncText.innerText = "Syncing...";

  try {
    // Step 1: Pull current remote state
    const response = await fetch(scriptUrl);
    const remoteData = await response.json();

    if (remoteData.status === "success") {
      mergeRemoteData(remoteData);
      purgeTombstones();
      syncExistingTasksToScheduler();
    }

    normalizeAllData();
    const pushResponse = await fetch(scriptUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(appData),
    });

    const pushResult = await pushResponse.json();
    if (pushResult.status !== "success") {
      throw new Error(pushResult.message || "Failed pushing state to Sheet.");
    }

    if (syncDot) syncDot.className = "w-2 h-2 rounded-full bg-emerald-500";
    if (syncText) syncText.innerText = "Synced Successfully";
    renderAll();
    setTimeout(() => {
      if (syncText) syncText.innerText = "Sync Ready";
    }, 3000);
  } catch (err) {
    console.error("Sync Error:", err);
    if (syncDot) syncDot.className = "w-2 h-2 rounded-full bg-rose-500";
    if (syncText) syncText.innerText = "Sync Failed";
    showMessage(
      "Sync Error",
      "Could not complete two-way synchronization: " + err.message,
    );
  } finally {
    if (syncIcon) syncIcon.classList.remove("fa-spin");
  }
}

function mergeRemoteData(remote) {
  ["tasks", "workouts", "schedule", "schedulerEvents", "promptings"].forEach(
    (key) => {
      if (remote[key] && Array.isArray(remote[key])) {
        remote[key].forEach((remoteItem) => {
          if (!remoteItem || !remoteItem.id) return;
          const localIndex = appData[key].findIndex(
            (i) => String(i.id) === String(remoteItem.id),
          );
          const remoteUpdated = Number(remoteItem.updatedAt) || 0;

          if (localIndex !== -1) {
            const localUpdated =
              Number(appData[key][localIndex].updatedAt) || 0;
            if (remoteUpdated >= localUpdated) {
              appData[key][localIndex] = remoteItem;
            }
          } else {
            appData[key].push(remoteItem);
          }
        });
      }
    },
  );
}

function openSettings() {
  document.getElementById("settingsModal").classList.remove("hidden");
}
function closeSettings() {
  document.getElementById("settingsModal").classList.add("hidden");
}

function saveScriptUrl() {
  scriptUrl = document.getElementById("scriptUrlInput").value.trim();
  localStorage.setItem("hub_script_url", scriptUrl);
  closeSettings();
  showMessage(
    "Settings Saved",
    "Google Apps Script Web App URL updated successfully.",
  );
}

function toggleDarkMode() {
  const isDark = document.documentElement.classList.toggle("dark");
  localStorage.setItem("hub_dark", isDark);
}

function showMessage(title, body) {
  document.getElementById("messageTitle").innerText = title;
  document.getElementById("messageBody").innerText = body;
  document.getElementById("messageModal").classList.remove("hidden");
}

function closeMessageModal() {
  document.getElementById("messageModal").classList.add("hidden");
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// --- PMG-STYLE SCHEDULER ---
const schedulerCategories = [
  {
    id: "cat_study",
    name: "Academics / Study",
    colorHex: "#2563EB",
    bgTintHex: "rgba(37,99,235,.14)",
    visible: true,
  },
  {
    id: "cat_work",
    name: "Projects / Work",
    colorHex: "#D97706",
    bgTintHex: "rgba(217,119,6,.14)",
    visible: true,
  },
  {
    id: "cat_health",
    name: "Health & Fitness",
    colorHex: "#16A34A",
    bgTintHex: "rgba(22,163,74,.14)",
    visible: true,
  },
  {
    id: "cat_personal",
    name: "Personal & Routine",
    colorHex: "#7C3AED",
    bgTintHex: "rgba(124,58,237,.14)",
    visible: true,
  },
  {
    id: "cat_priority",
    name: "Deadlines & Priority",
    colorHex: "#DC2626",
    bgTintHex: "rgba(220,38,38,.14)",
    visible: true,
  },
];

const schedulerState = {
  initialized: false,
  currentView:
    window.matchMedia && window.matchMedia("(max-width: 640px)").matches
      ? "day"
      : "week",
  anchorDate: new Date(),
  categories: schedulerCategories,
  dragState: null,
  timer: null,
  listeners: [],
};

const SchedulerStorage = {
  async getEvents() {
    return appData.schedulerEvents || [];
  },
  async saveEvent(event) {
    const i = appData.schedulerEvents.findIndex((e) => e.id === event.id);
    if (i >= 0) appData.schedulerEvents[i] = event;
    else appData.schedulerEvents.push(event);
    saveDataLocal();
  },
  async deleteEvent(id) {
    appData.schedulerEvents = appData.schedulerEvents.filter(
      (e) => e.id !== id,
    );
    saveDataLocal();
  },
};

function initScheduler(containerEl) {
  if (!containerEl || schedulerState.initialized) return;
  schedulerState.initialized = true;
  containerEl.innerHTML = `
        <div class="scheduler-header">
            <div class="scheduler-nav"><button id="schedulerToday" class="scheduler-btn">Today</button><button id="schedulerPrev" class="scheduler-icon-btn" title="Previous"><i class="fa-solid fa-chevron-left"></i></button><button id="schedulerNext" class="scheduler-icon-btn" title="Next"><i class="fa-solid fa-chevron-right"></i></button><strong id="schedulerRange"></strong></div>
            <div class="scheduler-view-switch"><button data-view="day">Day</button><button data-view="week" class="active">Week</button><button data-view="month">Month</button></div>
            <button id="schedulerNew" class="scheduler-primary"><i class="fa-solid fa-plus"></i><span>New Event</span></button>
        </div>
        <div id="schedulerCanvas" class="scheduler-canvas"></div>`;

  document.getElementById("schedulerToday").onclick = () => {
    schedulerState.anchorDate = new Date();
    renderScheduler();
  };
  document.getElementById("schedulerPrev").onclick = () =>
    navigateScheduler(-1);
  document.getElementById("schedulerNext").onclick = () => navigateScheduler(1);
  document.getElementById("schedulerNew").onclick = () =>
    openSchedulerEventModal(
      null,
      localDateStr(schedulerState.anchorDate),
      "09:00",
      "10:00",
    );
  containerEl.querySelectorAll("[data-view]").forEach(
    (btn) =>
      (btn.onclick = () => {
        schedulerState.currentView = btn.dataset.view;
        containerEl
          .querySelectorAll("[data-view]")
          .forEach((b) => b.classList.toggle("active", b === btn));
        renderScheduler();
      }),
  );
  schedulerState.timer = setInterval(updateSchedulerCurrentTime, 60000);
  renderScheduler();
}

function teardownScheduler() {
  if (schedulerState.timer) clearInterval(schedulerState.timer);
  schedulerState.timer = null;
  schedulerState.dragState = null;
  schedulerState.listeners.forEach((r) => r());
  schedulerState.listeners = [];
  schedulerState.initialized = false;
}

function navigateScheduler(direction) {
  const d = schedulerState.anchorDate;
  if (schedulerState.currentView === "month")
    d.setMonth(d.getMonth() + direction);
  else
    d.setDate(
      d.getDate() + (schedulerState.currentView === "week" ? 7 : 1) * direction,
    );
  renderScheduler();
}

function startOfWeek(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return d;
}
function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}
function parseDateTime(dateStr, timeStr) {
  const time = timeStr || "00:00";
  const match = time.match(/^(\d{1,2}):(\d{2})$/);
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) {
    throw new Error("Invalid time value: " + time);
  }
  const [h, m] = match.slice(1).map(Number);
  const d = new Date(dateStr + "T00:00:00");
  if (isNaN(d.getTime()) || localDateStr(d) !== dateStr) {
    throw new Error("Invalid date value: " + dateStr);
  }
  d.setHours(h, m, 0, 0);
  return d;
}
function minutesFromTime(time) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}
function timeFromMinutes(minutes) {
  const m = Math.max(0, Math.min(1439, minutes));
  return pad2(Math.floor(m / 60)) + ":" + pad2(m % 60);
}

function expandEventsForRange(masterEvents, rangeStart, rangeEnd) {
  const instances = [];
  for (const event of masterEvents) {
    const start = new Date(event.startTime);
    const end = new Date(event.endTime);
    const recur = event.recurrence || { frequency: "NONE" };
    if (recur.frequency === "NONE") {
      if (end >= rangeStart && start <= rangeEnd)
        instances.push({
          masterEventId: event.id,
          instanceDateStr: localDateStr(start),
          instanceStart: start,
          instanceEnd: end,
        });
      continue;
    }
    for (
      let d = new Date(rangeStart);
      d <= rangeEnd;
      d.setDate(d.getDate() + 1)
    ) {
      const dateStr = localDateStr(d);
      if (
        d < new Date(localDateStr(start) + "T00:00:00") ||
        (recur.endDate && d > new Date(recur.endDate))
      )
        continue;
      if ((recur.exceptions || []).includes(dateStr)) continue;
      const diffDays = Math.round(
        (d - new Date(localDateStr(start) + "T00:00:00")) / 86400000,
      );
      let matches =
        recur.frequency === "DAILY"
          ? diffDays % (recur.interval || 1) === 0
          : false;
      if (recur.frequency === "WEEKLY")
        matches =
          (recur.daysOfWeek || []).includes(d.getDay()) && diffDays >= 0;
      if (recur.frequency === "MONTHLY")
        matches = d.getDate() === start.getDate();
      if (matches) {
        const instanceStart = new Date(d);
        instanceStart.setHours(start.getHours(), start.getMinutes(), 0, 0);
        const duration = end - start;
        const instanceEnd = new Date(instanceStart.getTime() + duration);
        instances.push({
          masterEventId: event.id,
          instanceDateStr: dateStr,
          instanceStart,
          instanceEnd,
        });
      }
    }
  }
  return instances;
}

function getSchedulerRange() {
  if (schedulerState.currentView === "month") {
    const d = schedulerState.anchorDate;
    const start = new Date(d.getFullYear(), d.getMonth(), 1);
    start.setDate(1 - start.getDay());
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    end.setDate(end.getDate() + (6 - end.getDay()));
    return [start, end];
  }
  if (schedulerState.currentView === "week") {
    const start = startOfWeek(schedulerState.anchorDate);
    return [start, addDays(start, 6)];
  }
  const d = new Date(schedulerState.anchorDate);
  d.setHours(0, 0, 0, 0);
  return [d, d];
}

function renderScheduler() {
  const canvas = document.getElementById("schedulerCanvas");
  if (!canvas) return;
  canvas.dataset.view = schedulerState.currentView;
  const [rangeStart, rangeEnd] = getSchedulerRange();
  const options = { month: "short", day: "numeric", year: "numeric" };
  document.getElementById("schedulerRange").textContent =
    `${rangeStart.toLocaleDateString(undefined, options)} – ${rangeEnd.toLocaleDateString(undefined, options)}`;
  if (schedulerState.currentView === "month")
    renderSchedulerMonth(canvas, rangeStart, rangeEnd);
  else renderSchedulerGrid(canvas, rangeStart, rangeEnd);
}

function renderSchedulerMonth(canvas, rangeStart, rangeEnd) {
  const masters = appData.schedulerEvents || [];
  const instances = expandEventsForRange(masters, rangeStart, rangeEnd);
  let html =
    '<div class="scheduler-month"><div class="scheduler-month-weekdays">' +
    ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
      .map((d) => `<div>${d}</div>`)
      .join("") +
    '</div><div class="scheduler-month-grid">';
  for (
    let d = new Date(rangeStart);
    d <= rangeEnd;
    d.setDate(d.getDate() + 1)
  ) {
    const dateStr = localDateStr(d);
    const dayInstances = instances.filter((i) => i.instanceDateStr === dateStr);
    const inMonth = d.getMonth() === schedulerState.anchorDate.getMonth();
    html += `<div class="scheduler-month-cell ${inMonth ? "" : "outside"}" data-date="${dateStr}"><button class="month-date">${d.getDate()}</button>${dayInstances
      .slice(0, 3)
      .map((i) => {
        const master = masters.find((e) => e.id === i.masterEventId);
        const cat =
          schedulerCategories.find((c) => c.id === master.categoryId) ||
          schedulerCategories[0];
        return `<button class="month-pill" style="border-left-color:${cat.colorHex}" data-event="${master.id}" data-instance="${dateStr}">${escapeHtml(master.title)}</button>`;
      })
      .join(
        "",
      )}${dayInstances.length > 3 ? `<button class="month-more">+${dayInstances.length - 3} more</button>` : ""}</div>`;
  }
  html += "</div></div>";
  canvas.innerHTML = html;
  canvas.querySelectorAll(".scheduler-month-cell").forEach(
    (cell) =>
      (cell.onclick = (e) => {
        if (e.target === cell || e.target.classList.contains("month-date"))
          openSchedulerEventModal(null, cell.dataset.date, "09:00", "10:00");
      }),
  );
  canvas.querySelectorAll(".month-pill").forEach(
    (btn) =>
      (btn.onclick = (e) => {
        e.stopPropagation();
        openSchedulerEventModal(btn.dataset.event, btn.dataset.instance);
      }),
  );
  canvas.querySelectorAll(".month-more").forEach(
    (btn) =>
      (btn.onclick = (e) => {
        e.stopPropagation();
        schedulerState.anchorDate = new Date(
          btn.closest(".scheduler-month-cell").dataset.date + "T00:00:00",
        );
        schedulerState.currentView = "day";
        renderScheduler();
      }),
  );
}

function layoutSchedulerOverlaps(dayInstances) {
  const sorted = dayInstances
    .map((instance) => {
      const start =
        instance.instanceStart.getHours() * 60 +
        instance.instanceStart.getMinutes();
      const end =
        instance.instanceEnd.getHours() * 60 +
        instance.instanceEnd.getMinutes();
      return {
        instance,
        start,
        end,
        key: instance.masterEventId + "|" + instance.instanceDateStr,
      };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const layout = new Map();
  let cluster = [];
  let clusterEnd = -1;

  const finishCluster = () => {
    if (!cluster.length) return;

    const columnEnds = [];
    cluster.forEach((item) => {
      let column = columnEnds.findIndex((end) => end <= item.start);
      if (column === -1) column = columnEnds.length;
      item.column = column;
      columnEnds[column] = item.end;
    });

    const totalColumns = Math.max(1, columnEnds.length);
    cluster.forEach((item) => {
      layout.set(item.key, { column: item.column, totalColumns });
    });
  };

  sorted.forEach((item) => {
    if (cluster.length && item.start >= clusterEnd) {
      finishCluster();
      cluster = [];
      clusterEnd = -1;
    }

    cluster.push(item);
    clusterEnd =
      cluster.length === 1 ? item.end : Math.max(clusterEnd, item.end);
  });
  finishCluster();

  return layout;
}

function renderSchedulerGrid(canvas, rangeStart, rangeEnd) {
  const days =
    schedulerState.currentView === "day"
      ? [new Date(rangeStart)]
      : Array.from({ length: 7 }, (_, i) => addDays(rangeStart, i));
  const hourHeight = 60;
  let html = `<div class="scheduler-grid" style="grid-template-columns:64px repeat(${days.length}, minmax(120px,1fr))"><div class="scheduler-corner"></div>${days.map((d) => `<div class="scheduler-day-header ${localDateStr(d) == localDateStr(new Date()) ? "today" : ""}"><span>${d.toLocaleDateString(undefined, { weekday: "short" })}</span><strong>${d.getDate()}</strong></div>`).join("")}<div class="scheduler-gutter">${Array.from({ length: 24 }, (_, h) => `<div style="height:${hourHeight}px">${h === 0 ? "12 AM" : h < 12 ? h + " AM" : h === 12 ? "12 PM" : h - 12 + " PM"}</div>`).join("")}</div>${days.map((d) => `<div class="scheduler-column" data-date="${localDateStr(d)}" style="height:${24 * hourHeight}px"></div>`).join("")}</div>`;
  canvas.innerHTML = html;
  const masters = appData.schedulerEvents || [];
  const instances = expandEventsForRange(
    masters,
    new Date(rangeStart),
    new Date(
      rangeEnd.getFullYear(),
      rangeEnd.getMonth(),
      rangeEnd.getDate(),
      23,
      59,
    ),
  );
  days.forEach((day) => {
    const col = canvas.querySelector(
      `.scheduler-column[data-date="${localDateStr(day)}"]`,
    );
    if (!col) return;
    const dayInstances = instances.filter(
      (i) => i.instanceDateStr === localDateStr(day),
    );
    const overlapLayout = layoutSchedulerOverlaps(dayInstances);
    dayInstances.forEach((i) => {
      const master = masters.find((e) => e.id === i.masterEventId);
      if (!master) return;
      const cat =
        schedulerCategories.find((c) => c.id === master.categoryId) ||
        schedulerCategories[0];
      const start =
        i.instanceStart.getHours() * 60 + i.instanceStart.getMinutes();
      const end = i.instanceEnd.getHours() * 60 + i.instanceEnd.getMinutes();
      const completed = (master.completedDates || []).includes(
        i.instanceDateStr,
      );
      const card = document.createElement("div");
      card.className = "scheduler-event-card" + (completed ? " completed" : "");
      card.dataset.event = master.id;
      card.dataset.instance = i.instanceDateStr;
      card.style.top = (start / 60) * hourHeight + "px";
      card.style.height =
        Math.max(15, ((end - start) / 60) * hourHeight) + "px";
      const overlap = overlapLayout.get(
        master.id + "|" + i.instanceDateStr,
      ) || {
        column: 0,
        totalColumns: 1,
      };
      card.style.left = `calc(${(100 / overlap.totalColumns) * overlap.column}% + 2px)`;
      card.style.width = `calc(${100 / overlap.totalColumns}% - 4px)`;
      card.style.zIndex = String(5 + overlap.column);
      card.style.borderLeftColor = cat.colorHex;
      card.style.background = cat.bgTintHex;
      card.innerHTML = `<div class="resize-handle-top"></div><div class="scheduler-event-main"><input type="checkbox" ${completed ? "checked" : ""} class="scheduler-check"><strong>${escapeHtml(master.title)}</strong><small>${timeFromMinutes(start)}–${timeFromMinutes(end)}${master.location ? " · " + escapeHtml(master.location) : ""}</small></div><div class="resize-handle-bottom"></div>`;
      col.appendChild(card);
    });
    attachGridCreate(col, hourHeight);
    attachCardInteractions(col, hourHeight);
  });
  updateSchedulerCurrentTime();
}

function attachGridCreate(col, hourHeight) {
  col.onpointerdown = (e) => {
    if (e.target.closest(".scheduler-event-card")) return;
    col.setPointerCapture(e.pointerId);
    const rect = col.getBoundingClientRect();
    const date = col.dataset.date;
    const start =
      Math.round(
        Math.max(
          0,
          Math.min(1440, ((e.clientY - rect.top) / hourHeight) * 60),
        ) / 15,
      ) * 15;
    const ghost = document.createElement("div");
    ghost.className = "scheduler-event-ghost";
    ghost.style.top = (start / 60) * hourHeight + "px";
    ghost.style.height = (30 / 60) * hourHeight + "px";
    ghost.innerHTML = `<strong>${timeFromMinutes(start)}</strong>`;
    col.appendChild(ghost);
    schedulerState.dragState = {
      mode: "create",
      pointerId: e.pointerId,
      col,
      date,
      start,
      ghost,
      hourHeight,
      rect,
    };
    const move = (ev) => {
      if (schedulerState.dragState?.mode !== "create") return;
      const cur =
        Math.round(
          Math.max(
            0,
            Math.min(1440, ((ev.clientY - rect.top) / hourHeight) * 60),
          ) / 15,
        ) * 15;
      const a = Math.min(schedulerState.dragState.start, cur);
      const b = Math.max(schedulerState.dragState.start, cur, a + 15);
      ghost.style.top = (a / 60) * hourHeight + "px";
      ghost.style.height = ((b - a) / 60) * hourHeight + "px";
      ghost.innerHTML = `<strong>${timeFromMinutes(a)}–${timeFromMinutes(b)}</strong>`;
      schedulerState.dragState.end = b;
      schedulerState.dragState.startDrag = Math.min(
        schedulerState.dragState.start,
        cur,
      );
    };
    const up = () => {
      const ds = schedulerState.dragState;
      if (ds?.mode === "create") {
        ghost.remove();
        const a = ds.startDrag ?? ds.start;
        const b = ds.end ?? a + 30;
        openSchedulerEventModal(
          null,
          date,
          timeFromMinutes(a),
          timeFromMinutes(Math.min(1440, b)),
        );
      }
      schedulerState.dragState = null;
      col.removeEventListener("pointermove", move);
      col.removeEventListener("pointerup", up);
    };
    col.addEventListener("pointermove", move);
    col.addEventListener("pointerup", up);
  };
}

function attachCardInteractions(col, hourHeight) {
  col.querySelectorAll(".scheduler-event-card").forEach((card) => {
    card.querySelector(".scheduler-check").onchange = (e) =>
      toggleSchedulerCompletion(
        card.dataset.event,
        card.dataset.instance,
        e.target.checked,
      );
    card.querySelector(".scheduler-event-main").ondblclick = () =>
      openSchedulerEventModal(card.dataset.event, card.dataset.instance);
    card.querySelectorAll(".resize-handle-top,.resize-handle-bottom").forEach(
      (handle) =>
        (handle.onpointerdown = (e) => {
          e.stopPropagation();
          card.setPointerCapture(e.pointerId);
          const master = appData.schedulerEvents.find(
            (x) => x.id === card.dataset.event,
          );
          if (!master) return;
          const instance = parseDateTime(
            card.dataset.instance,
            localDateStr(master.startTime)
              ? timeFromMinutes(minutesFromTime(localDateStr(master.startTime)))
              : "00:00",
          );
          const ds = expandEventsForRange(
            [master],
            parseDateTime(card.dataset.instance, "00:00"),
            parseDateTime(card.dataset.instance, "23:59"),
          )[0];
          if (!ds) return;
          const origStart =
            ds.instanceStart.getHours() * 60 + ds.instanceStart.getMinutes();
          const origEnd =
            ds.instanceEnd.getHours() * 60 + ds.instanceEnd.getMinutes();
          schedulerState.dragState = {
            mode: handle.classList.contains("resize-handle-top")
              ? "resize-top"
              : "resize-bottom",
            pointerId: e.pointerId,
            initialY: e.clientY,
            origStart,
            origEnd,
            card,
            master,
            instanceDate: card.dataset.instance,
            hourHeight,
          };
          const move = (ev) => {
            const dsr = schedulerState.dragState;
            if (!dsr) return;
            const delta =
              Math.round((ev.clientY - dsr.initialY) / (hourHeight / 4)) * 15;
            let start = dsr.origStart,
              end = dsr.origEnd;
            if (dsr.mode === "resize-top")
              start = Math.min(end - 15, Math.max(0, start + delta));
            else end = Math.max(start + 15, Math.min(1440, end + delta));
            dsr.card.style.top = (start / hourHeight) * hourHeight + "px";
            dsr.card.style.height = ((end - start) / 60) * hourHeight + "px";
            dsr.card.querySelector("small").textContent =
              timeFromMinutes(start) + "–" + timeFromMinutes(end);
            dsr.newStart = start;
            dsr.newEnd = end;
          };
          const up = () => {
            const dsr = schedulerState.dragState;
            if (dsr?.newStart !== undefined || dsr?.newEnd !== undefined) {
              commitSchedulerResize(dsr);
            }
            schedulerState.dragState = null;
            handle.removeEventListener("pointermove", move);
            handle.removeEventListener("pointerup", up);
          };
          handle.addEventListener("pointermove", move);
          handle.addEventListener("pointerup", up);
        }),
    );
  });
}

async function commitSchedulerResize(ds) {
  const master = ds.master;
  const next = {
    ...master,
    startTime: new Date(master.startTime),
    endTime: new Date(master.endTime),
  };
  const base = parseDateTime(
    ds.instanceDate,
    timeFromMinutes(ds.newStart ?? ds.origStart),
  );
  next.startTime = base;
  next.endTime = parseDateTime(
    ds.instanceDate,
    timeFromMinutes(ds.newEnd ?? ds.origEnd),
  );
  const changed = {
    ...master,
    startTime: next.startTime.toISOString(),
    endTime: next.endTime.toISOString(),
  };
  if ((master.recurrence?.frequency || "NONE") === "NONE")
    await SchedulerStorage.saveEvent(changed);
  else await applyRecurringScope(master, ds.instanceDate, changed);
  renderAll();
}

function openSchedulerEventModal(
  id = null,
  date = null,
  start = "09:00",
  end = "10:00",
) {
  const categorySelect = document.getElementById("schedulerEventCategory");
  categorySelect.innerHTML = schedulerCategories
    .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
    .join("");
  document.getElementById("schedulerEventId").value = "";
  document.getElementById("schedulerEventTitle").value = "";
  document.getElementById("schedulerEventDate").value =
    date || localDateStr(new Date());
  document.getElementById("schedulerEventStart").value = start;
  document.getElementById("schedulerEventEnd").value = end;
  document.getElementById("schedulerEventLocation").value = "";
  document.getElementById("schedulerEventNotes").value = "";
  document.getElementById("schedulerEventRepeat").value = "NONE";
  document.getElementById("schedulerEventDelete").classList.add("hidden");
  document.getElementById("schedulerEventModalTitle").textContent =
    "New Time Block";
  if (id) {
    const master = appData.schedulerEvents.find((e) => e.id === id);
    if (master) {
      document.getElementById("schedulerEventId").value = master.id;
      document.getElementById("schedulerEventTitle").value = master.title;
      categorySelect.value = master.categoryId;
      document.getElementById("schedulerEventDate").value =
        date || localDateStr(new Date(master.startTime));
      const st = new Date(master.startTime),
        et = new Date(master.endTime);
      document.getElementById("schedulerEventStart").value = timeFromMinutes(
        st.getHours() * 60 + st.getMinutes(),
      );
      document.getElementById("schedulerEventEnd").value = timeFromMinutes(
        et.getHours() * 60 + et.getMinutes(),
      );
      document.getElementById("schedulerEventLocation").value =
        master.location || "";
      document.getElementById("schedulerEventNotes").value = master.notes || "";
      document.getElementById("schedulerEventRepeat").value =
        master.recurrence?.frequency || "NONE";
      document
        .getElementById("schedulerEventDelete")
        .classList.remove("hidden");
      document.getElementById("schedulerEventModalTitle").textContent =
        "Edit Time Block";
    }
  }
  document.getElementById("schedulerEventModal").classList.remove("hidden");
}
function closeSchedulerEventModal() {
  document.getElementById("schedulerEventModal").classList.add("hidden");
}

async function handleSchedulerEventSubmit(e) {
  e.preventDefault();
  const id = document.getElementById("schedulerEventId").value;
  const date = document.getElementById("schedulerEventDate").value;
  const start = document.getElementById("schedulerEventStart").value;
  const end = document.getElementById("schedulerEventEnd").value;
  if (minutesFromTime(end) <= minutesFromTime(start)) {
    showMessage(
      "Invalid Time Block",
      "End time must be later than start time.",
    );
    return;
  }
  const repeat = document.getElementById("schedulerEventRepeat").value;
  const updated = {
    id: id || "evt_" + Date.now(),
    title: document.getElementById("schedulerEventTitle").value.trim(),
    categoryId: document.getElementById("schedulerEventCategory").value,
    startTime: parseDateTime(date, start).toISOString(),
    endTime: parseDateTime(date, end).toISOString(),
    isAllDay: false,
    location: document.getElementById("schedulerEventLocation").value.trim(),
    notes: document.getElementById("schedulerEventNotes").value.trim(),
    status: "planned",
    recurrence: {
      frequency: repeat,
      interval: 1,
      daysOfWeek:
        repeat === "WEEKLY" ? [parseDateTime(date, start).getDay()] : [],
      endDate: null,
      exceptions: [],
    },
    completedDates: [],
  };
  const existing = id ? appData.schedulerEvents.find((x) => x.id === id) : null;
  if (existing && (existing.recurrence?.frequency || "NONE") !== "NONE") {
    await applyRecurringScope(existing, date, updated);
  } else if (existing) {
    Object.assign(existing, updated);
    existing.updatedAt = Date.now();
    saveDataLocal();
  } else {
    await SchedulerStorage.saveEvent(updated);
  }
  closeSchedulerEventModal();
  renderAll();
}

async function applyRecurringScope(master, instanceDate, updated) {
  if (!master.recurrence || master.recurrence.frequency === "NONE") {
    await SchedulerStorage.saveEvent(updated);
    return;
  }
  const choice = window.prompt(
    "Recurring event: enter 1 for this event only, 2 for this and following, or 3 for all events.",
    "3",
  );
  if (choice === "1") {
    master.recurrence.exceptions = [
      ...new Set([...(master.recurrence.exceptions || []), instanceDate]),
    ];
    updated.id = "evt_" + Date.now();
    updated.recurrence = {
      frequency: "NONE",
      interval: 1,
      daysOfWeek: [],
      endDate: null,
      exceptions: [],
    };
    await SchedulerStorage.saveEvent(updated);
  } else if (choice === "2") {
    const before = new Date(instanceDate + "T00:00:00");
    before.setDate(before.getDate() - 1);
    master.recurrence.endDate = before.toISOString();
    updated.id = "evt_" + Date.now();
    await SchedulerStorage.saveEvent(updated);
  } else {
    Object.assign(master, updated, { id: master.id });
  }
  saveDataLocal();
}

async function toggleSchedulerCompletion(id, date, checked) {
  const master = appData.schedulerEvents.find((e) => e.id === id);
  if (!master) return;
  master.completedDates = [...(master.completedDates || [])];
  if (checked && !master.completedDates.includes(date))
    master.completedDates.push(date);
  if (!checked)
    master.completedDates = master.completedDates.filter((d) => d !== date);
  master.status = master.completedDates.length ? "completed" : "planned";
  master.updatedAt = Date.now();
  saveDataLocal();
  renderScheduler();
}

async function deleteSchedulerEvent() {
  const id = document.getElementById("schedulerEventId").value;
  if (!id) return;
  const master = appData.schedulerEvents.find((e) => e.id === id);
  if (master?.recurrence?.frequency !== "NONE") {
    const choice = window.prompt(
      "Recurring event deletion: enter 1 for this event only, 2 for this and following, or 3 for all events.",
      "3",
    );
    const date = document.getElementById("schedulerEventDate").value;
    if (choice === "1") {
      master.recurrence.exceptions = [
        ...(master.recurrence.exceptions || []),
        date,
      ];
    } else if (choice === "2") {
      const before = new Date(date + "T00:00:00");
      before.setDate(before.getDate() - 1);
      master.recurrence.endDate = before.toISOString();
    } else await SchedulerStorage.deleteEvent(id);
  } else await SchedulerStorage.deleteEvent(id);
  closeSchedulerEventModal();
  renderAll();
}

function updateSchedulerCurrentTime() {
  document
    .querySelectorAll(".scheduler-current-time")
    .forEach((e) => e.remove());
  const now = new Date();
  const minutes = now.getHours() * 60 + now.getMinutes();
  document.querySelectorAll(".scheduler-column").forEach((col) => {
    if (col.dataset.date === localDateStr(now)) {
      const line = document.createElement("div");
      line.className = "scheduler-current-time";
      line.style.top = (minutes / 60) * 60 + "px";
      col.appendChild(line);
    }
  });
}

function openPromptingModal() {
  document.getElementById("promptingText").value = "";
  document.getElementById("promptingModal").classList.remove("hidden");
  setTimeout(() => document.getElementById("promptingText").focus(), 50);
}
function closePromptingModal() {
  document.getElementById("promptingModal").classList.add("hidden");
}
function handlePromptingSubmit(e) {
  e.preventDefault();
  const text = document.getElementById("promptingText").value.trim();
  if (!text) return;
  appData.promptings.push({
    id: "p_" + Date.now(),
    text,
    completed: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  closePromptingModal();
  renderAll();
}
function togglePrompting(id) {
  const p = appData.promptings.find((x) => x.id === id);
  if (p) {
    p.completed = !p.completed;
    p.updatedAt = Date.now();
    renderAll();
  }
}
function deletePrompting(id) {
  const p = appData.promptings.find((x) => x.id === id);
  if (p) {
    p.deleted = true;
    p.updatedAt = Date.now();
    renderAll();
  }
}
function renderPromptings() {
  const list = document.getElementById("promptingsList");
  if (!list) return;
  const active = appData.promptings
    .filter((p) => !p.deleted)
    .sort((a, b) => b.createdAt - a.createdAt);
  if (!active.length) {
    list.innerHTML =
      '<div class="text-center py-12 text-slate-400 text-sm">No promptings recorded yet.</div>';
    return;
  }
  list.innerHTML = active
    .map(
      (p) =>
        `<div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-start gap-3"><input type="checkbox" ${p.completed ? "checked" : ""} onchange="togglePrompting('${p.id}')" class="mt-1 w-5 h-5 rounded text-emerald-600"><div class="flex-1"><p class="text-sm text-slate-800 dark:text-slate-200 ${p.completed ? "line-through opacity-50" : ""}">${escapeHtml(p.text)}</p><p class="text-xs text-slate-400 mt-2">${new Date(p.createdAt).toLocaleString()}</p></div><button onclick="deletePrompting('${p.id}')" class="p-2 text-slate-400 hover:text-rose-600"><i class="fa-solid fa-trash text-xs"></i></button></div>`,
    )
    .join("");
}
