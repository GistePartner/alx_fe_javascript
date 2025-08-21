document.addEventListener("DOMContentLoaded", () => {
  // ---------- DOM ----------
  const quoteDisplay = document.getElementById("quoteDisplay");
  const categoryFilter = document.getElementById("categoryFilter");
  const newQuoteBtn = document.getElementById("newQuote");
  const addQuoteBtn = document.getElementById("addQuoteBtn");
  const newQuoteText = document.getElementById("newQuoteText");
  const newQuoteCategory = document.getElementById("newQuoteCategory");
  const exportBtn = document.getElementById("exportBtn");
  const importFile = document.getElementById("importFile");
  const syncNowBtn = document.getElementById("syncNow");
  const statusEl = document.getElementById("status");
  const conflictsEl = document.getElementById("conflicts");

  // ---------- Local Storage Helpers ----------
  const LS_QUOTES = "quotes";
  const LS_SELECTED_CAT = "selectedCategory";

  function loadLocalQuotes() {
    return JSON.parse(localStorage.getItem(LS_QUOTES)) || [
      { id: genId(), text: "The best way to predict the future is to invent it.", category: "Inspiration", updatedAt: Date.now() - 60000, source: "local" },
      { id: genId(), text: "Life is 10% what happens to us and 90% how we react to it.", category: "Life", updatedAt: Date.now() - 50000, source: "local" },
      { id: genId(), text: "Code is like humor. When you have to explain it, it’s bad.", category: "Programming", updatedAt: Date.now() - 40000, source: "local" },
    ];
  }

  function saveLocalQuotes(arr) {
    localStorage.setItem(LS_QUOTES, JSON.stringify(arr));
  }

  function getSelectedCategory() {
    return localStorage.getItem(LS_SELECTED_CAT) || "all";
  }

  function setSelectedCategory(cat) {
    localStorage.setItem(LS_SELECTED_CAT, cat);
  }

  // ---------- Mock Server (Simulated) ----------
  // Uses localStorage as "server DB" to keep this demo self-contained.
  // Simulates network delay and periodic external changes.
  const SRV_KEY = "server_quotes";

  const server = {
    async fetchQuotes() {
      await delay(rand(100, 300));
      const data = JSON.parse(localStorage.getItem(SRV_KEY)) || seedServerIfEmpty();
      return structuredClone(data);
    },
    async upsertQuote(quote) {
      await delay(rand(100, 300));
      let data = JSON.parse(localStorage.getItem(SRV_KEY)) || [];
      const idx = data.findIndex(q => q.id === quote.id);
      const record = { ...quote, source: "server", updatedAt: Date.now() };
      if (idx === -1) data.push(record);
      else data[idx] = record;
      localStorage.setItem(SRV_KEY, JSON.stringify(data));
      return structuredClone(record);
    },
    async upsertMany(quotes) {
      for (const q of quotes) {
        // eslint-disable-next-line no-await-in-loop
        await this.upsertQuote(q);
      }
      return this.fetchQuotes();
    },
    async simulateExternalChange() {
      // Occasionally edit or add a server quote to force conflicts.
      const data = JSON.parse(localStorage.getItem(SRV_KEY)) || [];
      if (data.length === 0) return;
      const flip = Math.random();
      if (flip < 0.5) {
        // Edit an existing quote
        const idx = Math.floor(Math.random() * data.length);
        data[idx] = {
          ...data[idx],
          text: data[idx].text + " [srv edit]",
          updatedAt: Date.now(),
        };
      } else {
        // Add a new server-only quote
        data.push({
          id: genId(),
          text: "New server-only quote " + Math.floor(Math.random() * 1000),
          category: ["Inspiration", "Life", "Programming"][Math.floor(Math.random() * 3)],
          updatedAt: Date.now(),
          source: "server",
        });
      }
      localStorage.setItem(SRV_KEY, JSON.stringify(data));
    }
  };

  function seedServerIfEmpty() {
    const seed = [
      { id: genId(), text: "Stay hungry, stay foolish.", category: "Inspiration", updatedAt: Date.now() - 55000, source: "server" },
      { id: genId(), text: "Simplicity is the soul of efficiency.", category: "Programming", updatedAt: Date.now() - 53000, source: "server" },
    ];
    localStorage.setItem(SRV_KEY, JSON.stringify(seed));
    return seed;
  }

  // ---------- State ----------
  let quotes = loadLocalQuotes();
  saveLocalQuotes(quotes); // ensure saved
  let syncing = false;
  const SYNC_INTERVAL_MS = 15000;

  // ---------- Utilities ----------
  function genId() {
    return "q_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
  function delay(ms) {
    return new Promise(res => setTimeout(res, ms));
  }
  function rand(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }
  function setStatus(msg, muted = false) {
    statusEl.textContent = msg;
    statusEl.classList.toggle("muted", muted);
  }

  // ---------- UI: Categories & Display ----------
  function populateCategories() {
    const categories = ["all", ...new Set(quotes.map(q => q.category))];
    const selected = getSelectedCategory();
    categoryFilter.innerHTML = "";
    categories.forEach(cat => {
      const opt = document.createElement("option");
      opt.value = cat;
      opt.textContent = cat;
      categoryFilter.appendChild(opt);
    });
    categoryFilter.value = categories.includes(selected) ? selected : "all";
  }

  function showRandomQuote() {
    const cat = categoryFilter.value;
    const filtered = cat === "all" ? quotes : quotes.filter(q => q.category === cat);
    if (!filtered.length) {
      quoteDisplay.textContent = "No quotes available in this category.";
      return;
    }
    const q = filtered[Math.floor(Math.random() * filtered.length)];
    quoteDisplay.textContent = `"${q.text}" — ${q.category}`;
  }

  // ---------- Add / Import / Export ----------
  async function addQuote() {
    const text = newQuoteText.value.trim();
    const category = newQuoteCategory.value.trim();
    if (!text || !category) {
      alert("Please enter both a quote and a category.");
      return;
    }
    const newQ = { id: genId(), text, category, updatedAt: Date.now(), source: "local" };
    quotes.push(newQ);
    saveLocalQuotes(quotes);
    populateCategories();
    newQuoteText.value = "";
    newQuoteCategory.value = "";

    // Push immediately to server (optimistic)
    await server.upsertQuote(newQ);
    setStatus("Quote added locally and synced to server.", true);
  }

  function exportToJsonFile() {
    const blob = new Blob([JSON.stringify(quotes, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "quotes.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  function importFromJsonFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async e => {
      try {
        const imported = JSON.parse(e.target.result);
        if (!Array.isArray(imported)) {
          alert("Invalid JSON format.");
          return;
        }
        // Merge (local wins on identical IDs by timestamp)
        const map = new Map(quotes.map(q => [q.id, q]));
        for (const q of imported) {
          if (!q.id) q.id = genId();
          if (!q.updatedAt) q.updatedAt = Date.now();
          const existing = map.get(q.id);
          if (!existing || q.updatedAt > existing.updatedAt) {
            map.set(q.id, { ...q, source: "local" });
          }
        }
        quotes = Array.from(map.values());
        saveLocalQuotes(quotes);
        populateCategories();
        setStatus("Imported quotes locally. Syncing to server…");
        await server.upsertMany(quotes);
        setStatus("Import synced to server.", true);
      } catch {
        alert("Error parsing JSON file.");
      }
    };
    reader.readAsText(file);
  }

  // ---------- Conflicts ----------
  function renderConflict(conflict) {
    // conflict = { id, local, server, resolved: false }
    const wrap = document.createElement("div");
    wrap.className = "conflict";
    wrap.innerHTML = `
      <div><strong>Conflict detected:</strong></div>
      <div>Local: "${conflict.local.text}" — ${conflict.local.category}</div>
      <div>Server: "${conflict.server.text}" — ${conflict.server.category}</div>
      <div style="margin-top:8px; display:flex; gap:8px; flex-wrap:wrap;">
        <button data-action="keep-server">Keep Server Version</button>
        <button data-action="keep-local">Keep Local Version</button>
      </div>
    `;
    wrap.querySelector('[data-action="keep-server"]').addEventListener("click", async () => {
      // Overwrite local with server
      const idx = quotes.findIndex(q => q.id === conflict.id);
      if (idx !== -1) {
        quotes[idx] = { ...conflict.server, source: "local" };
      } else {
        quotes.push({ ...conflict.server, source: "local" });
      }
      saveLocalQuotes(quotes);
      populateCategories();
      wrap.remove();
      setStatus("Conflict resolved: kept server version.", true);
    });
    wrap.querySelector('[data-action="keep-local"]').addEventListener("click", async () => {
      // Overwrite server with local
      await server.upsertQuote(conflict.local);
      wrap.remove();
      setStatus("Conflict resolved: kept local version (pushed to server).", true);
    });
    conflictsEl.appendChild(wrap);
  }

  // ---------- Sync Logic ----------
  // Strategy: server-wins by default, but if both changed, raise conflict UI.
  async function syncWithServer() {
    if (syncing) return;
    syncing = true;
    setStatus("Syncing with server…");

    try {
      // Occasionally let the server mutate to simulate other clients
      if (Math.random() < 0.3) {
        await server.simulateExternalChange();
      }

      const serverQuotes = await server.fetchQuotes();
      const localMap = new Map(quotes.map(q => [q.id, q]));
      const serverMap = new Map(serverQuotes.map(q => [q.id, q]));
      const newLocal = [];
      const conflicts = [];

      // Reconcile: iterate through union of IDs
      const allIds = new Set([...localMap.keys(), ...serverMap.keys()]);
      for (const id of allIds) {
        const L = localMap.get(id);
        const S = serverMap.get(id);

        if (L && !S) {
          // Present locally only -> push to server
          await server.upsertQuote(L);
          newLocal.push(L);
        } else if (!L && S) {
          // Present on server only -> pull to local
          newLocal.push({ ...S, source: "local" });
          setStatus("Pulled new server quote.", true);
        } else if (L && S) {
          // Both exist -> compare timestamps
          if (L.updatedAt === S.updatedAt && L.text === S.text && L.category === S.category) {
            newLocal.push(L); // identical
          } else {
            // Detect potential conflict: both changed since last sync (allowing server-wins by default)
            if (S.updatedAt >= L.updatedAt) {
              // Server newer -> overwrite local (server-wins default)
              newLocal.push({ ...S, source: "local" });
              // If local is also "recently" updated (within last 10s), surface conflict for manual resolve
              if (Date.now() - L.updatedAt < 10000) {
                conflicts.push({ id, local: L, server: S });
              }
            } else {
              // Local newer -> (server-wins policy) still let server win but surface conflict to let user keep-local
              newLocal.push({ ...S, source: "local" });
              conflicts.push({ id, local: L, server: S });
            }
          }
        }
      }

      quotes = newLocal;
      saveLocalQuotes(quotes);
      populateCategories();

      // Render conflicts (if any)
      conflictsEl.innerHTML = "";
      conflicts.forEach(c => renderConflict(c));

      setStatus(conflicts.length ? `Synced with conflicts (${conflicts.length}).` : "Synced successfully.", true);
    } catch (e) {
      setStatus("Sync failed. Will retry automatically.", true);
      // console.error(e);
    } finally {
      syncing = false;
    }
  }

  // ---------- Events ----------
  newQuoteBtn.addEventListener("click", showRandomQuote);
  addQuoteBtn.addEventListener("click", addQuote);
  exportBtn.addEventListener("click", exportToJsonFile);
  importFile.addEventListener("change", importFromJsonFile);
  categoryFilter.addEventListener("change", () => {
    setSelectedCategory(categoryFilter.value);
    showRandomQuote();
  });
  syncNowBtn.addEventListener("click", () => {
    syncWithServer();
  });

  // ---------- Init ----------
  populateCategories();
  showRandomQuote();
  setStatus("Idle. Auto-sync every 15s.", true);

  // Start periodic sync
  setInterval(syncWithServer, 15000);
});
