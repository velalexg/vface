import React, { useEffect, useMemo, useRef, useState } from "react";

/**
 * VFACE — Very Friendly Article & Catalog Entry
 * Single-file React starter that:
 *  - Captures item records (Item Name, Item Code, Quantity, AOQ, Description, Specifications, Shipping Details, Cost)
 *  - Validates inputs with lightweight checks
 *  - Persists to localStorage
 *  - Lets you edit/delete/search/sort/export/import
 *  - Exports a JSON Schema + OpenAPI (as strings) for agentic/LLM workflows
 *  - Provides a tiny in-memory mock API to simulate CRUD
 *
 * Notes
 *  - Drop this file into any Vite/Next/CRA project. Tailwind classes are included but optional.
 *  - Replace the MockApi with your real backend later (Nest/Express/FastAPI/etc.).
 *  - The JSON Schema + OpenAPI blocks are opinionated but practical; adjust as needed.
 */

// ---------- Types ----------
export type VfaceItem = {
  id: string;
  itemName: string;
  itemCode: string;
  quantity: number;      // on-hand quantity
  aoq: number;           // Average order quantity or MOQ — clarify for your domain
  description?: string;
  specifications?: string;   // freeform markdown or key:value lines
  shippingDetails?: string;  // incoterms, lead time, weight, dimensions, etc.
  cost?: number;             // unit cost in your base currency
  currency?: string;         // ISO 4217, default "USD"
  createdAt: string;         // ISO timestamp
  updatedAt: string;         // ISO timestamp
};

// ---------- Utilities ----------
const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const nowIso = () => new Date().toISOString();

const parseNumber = (v: string) => {
  if (v === "" || v === undefined || v === null) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

const downloadText = (filename: string, text: string) => {
  const blob = new Blob([text], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

// ---------- Local Storage Store (fixed) ----------
const STORAGE_KEY = "vface.items.v1";

function readStore(): VfaceItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch (e) {
    console.warn("Read localStorage failed:", e);
    return [];
  }
}

function writeStore(items: VfaceItem[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch (e) {
    console.error("Write localStorage failed:", e);
  }
}

function useVfaceStore() {
  // IMPORTANT: initialize from storage to avoid “empty array overwrite” on first render
  const [items, setItems] = useState<VfaceItem[]>(() => readStore());

  // Persist whenever items changes
  useEffect(() => {
    writeStore(items);
  }, [items]);

  // Debug (optional)
  useEffect(() => {
    console.log("VFACE items (mounted):", readStore());
  }, []);

  return { items, setItems } as const;
}

// ---------- Mock API (writes storage on each op) ----------
const MockApi = {
  async list(): Promise<VfaceItem[]> {
    return readStore();
  },
  async create(input: Omit<VfaceItem, "id" | "createdAt" | "updatedAt">): Promise<VfaceItem> {
    const item: VfaceItem = { ...input, id: uid(), createdAt: nowIso(), updatedAt: nowIso() } as VfaceItem;
    const next = [item, ...readStore()];
    writeStore(next);
    return item;
  },
  async update(id: string, patch: Partial<VfaceItem>): Promise<VfaceItem | null> {
    const list = readStore();
    const idx = list.findIndex((x) => x.id === id);
    if (idx === -1) return null;
    const updated = { ...list[idx], ...patch, updatedAt: nowIso() } as VfaceItem;
    const next = [...list];
    next[idx] = updated;
    writeStore(next);
    return updated;
  },
  async remove(id: string): Promise<boolean> {
    const next = readStore().filter((x) => x.id !== id);
    const changed = next.length !== readStore().length;
    writeStore(next);
    return changed;
  },
};

// ---------- Validation ----------
function validate(item: Partial<VfaceItem>) {
  const errors: Record<string, string> = {};
  if (!item.itemName || item.itemName.trim().length < 2) errors.itemName = "Item Name is required (min 2 chars).";
  if (!item.itemCode || item.itemCode.trim().length < 1) errors.itemCode = "Item Code is required.";
  if (item.quantity === undefined || item.quantity === null || isNaN(Number(item.quantity)) || Number(item.quantity) < 0) errors.quantity = "Quantity must be a non-negative number.";
  if (item.aoq === undefined || item.aoq === null || isNaN(Number(item.aoq)) || Number(item.aoq) < 0) errors.aoq = "AOQ must be a non-negative number.";
  if (item.cost !== undefined && (isNaN(Number(item.cost)) || Number(item.cost) < 0)) errors.cost = "Cost must be a non-negative number.";
  if (item.currency && !/^[A-Z]{3}$/.test(item.currency)) errors.currency = "Currency must be a 3-letter code (ISO 4217).";
  return errors;
}

// ---------- JSON Schema (agent-friendly) ----------
const VFACE_ITEM_JSON_SCHEMA = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://vface.app/schemas/v1/VfaceItem.json",
  title: "VfaceItem",
  type: "object",
  additionalProperties: false,
  required: ["itemName", "itemCode", "quantity", "aoq", "createdAt", "updatedAt", "id"],
  properties: {
    id: { type: "string", description: "Unique identifier" },
    itemName: { type: "string", minLength: 2 },
    itemCode: { type: "string" },
    quantity: { type: "number", minimum: 0 },
    aoq: { type: "number", minimum: 0, description: "Average order quantity or MOQ" },
    description: { type: "string" },
    specifications: { type: "string", description: "Freeform text: key:value per line or markdown" },
    shippingDetails: { type: "string" },
    cost: { type: "number", minimum: 0 },
    currency: { type: "string", pattern: "^[A-Z]{3}$", default: "USD" },
    createdAt: { type: "string", format: "date-time" },
    updatedAt: { type: "string", format: "date-time" },
  },
} as const;

// ---------- OpenAPI (starter) ----------
const OPENAPI_YAML = `openapi: 3.1.0
info:
  title: VFACE API
  version: 0.1.0
  description: CRUD for catalog items used by VFACE and agentic workflows.
servers:
  - url: https://api.vface.local
paths:
  /items:
    get:
      summary: List items
      parameters:
        - in: query
          name: q
          schema:
            type: string
          description: Optional search query
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: array
                items:
                  $ref: '#/components/schemas/VfaceItem'
    post:
      summary: Create item
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/VfaceItem'
      responses:
        '201':
          description: Created
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/VfaceItem'
  /items/{id}:
    get:
      summary: Get item by id
      parameters:
        - in: path
          name: id
          required: true
          schema:
            type: string
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/VfaceItem'
    patch:
      summary: Update item
      parameters:
        - in: path
          name: id
          required: true
          schema:
            type: string
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
    delete:
      summary: Delete item
      parameters:
        - in: path
          name: id
          required: true
          schema:
            type: string
      responses:
        '204':
          description: Deleted
components:
  schemas:
    VfaceItem:
      type: object
      required: [id, itemName, itemCode, quantity, aoq, createdAt, updatedAt]
      additionalProperties: false
      properties:
        id: { type: string }
        itemName: { type: string }
        itemCode: { type: string }
        quantity: { type: number, minimum: 0 }
        aoq: { type: number, minimum: 0 }
        description: { type: string }
        specifications: { type: string }
        shippingDetails: { type: string }
        cost: { type: number, minimum: 0 }
        currency: { type: string, pattern: '^[A-Z]{3}$', default: 'USD' }
        createdAt: { type: string, format: date-time }
        updatedAt: { type: string, format: date-time }
`;

// ---------- Main Component ----------
export default function VFACE() {
  const { items, setItems } = useVfaceStore();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<keyof VfaceItem>("updatedAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  // Form state
  const [form, setForm] = useState<Partial<VfaceItem>>({ currency: "USD", quantity: 0, aoq: 0, cost: undefined });
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setErrors({});
  }, [form.itemName, form.itemCode, form.quantity, form.aoq, form.cost, form.currency]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = [...items];
    const sorted = base.sort((a, b) => {
      const A = String(a[sortKey] ?? "");
      const B = String(b[sortKey] ?? "");
      return sortDir === "asc" ? A.localeCompare(B) : B.localeCompare(A);
    });
    if (!q) return sorted;
    return sorted.filter((x) =>
      [x.itemName, x.itemCode, x.description, x.specifications, x.shippingDetails]
        .filter(Boolean)
        .some((s) => String(s).toLowerCase().includes(q))
    );
  }, [items, query, sortKey, sortDir]);

  function resetForm() {
    setForm({ currency: "USD", quantity: 0, aoq: 0, cost: undefined });
    setEditingId(null);
    setErrors({});
  }

  async function submitForm(e: React.FormEvent) {
    e.preventDefault();
    const candidate: Partial<VfaceItem> = {
      ...form,
      itemName: (form.itemName ?? "").trim(),
      itemCode: (form.itemCode ?? "").trim(),
      quantity: Number(form.quantity),
      aoq: Number(form.aoq),
      cost: form.cost !== undefined && form.cost !== null && form.cost !== ("" as any) ? Number(form.cost) : undefined,
      currency: form.currency || "USD",
    };

    const v = validate(candidate);
    setErrors(v);
    if (Object.keys(v).length > 0) return;

    if (editingId) {
      const updated = await MockApi.update(editingId, candidate as VfaceItem);
      if (updated) setItems((prev) => prev.map((x) => (x.id === editingId ? updated : x)));
    } else {
      const created = await MockApi.create(candidate as VfaceItem);
      setItems((prev) => [created, ...prev]);
    }
    resetForm();
  }

  async function onEdit(item: VfaceItem) {
    setEditingId(item.id);
    setForm({ ...item });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function onDelete(id: string) {
    if (!confirm("Delete this item?")) return;
    await MockApi.remove(id);
    setItems((prev) => prev.filter((x) => x.id !== id));
  }

  function exportJson() {
    const payload = { schema: VFACE_ITEM_JSON_SCHEMA, items };
    downloadText(`vface-export-${new Date().toISOString()}.json`, JSON.stringify(payload, null, 2));
  }

  function exportOpenApi() {
    downloadText("vface-openapi.yaml", OPENAPI_YAML);
  }

  function importJson(ev: React.ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed)) {
          setItems(parsed);
        } else if (parsed && Array.isArray(parsed.items)) {
          setItems(parsed.items);
        } else {
          alert("Invalid file: expected an array or {items: [...]}.");
        }
      } catch (e: any) {
        alert("Failed to import: " + (e?.message ?? e));
      }
    };
    reader.readAsText(file);
    // reset input so selecting same file again triggers onChange
    (ev.target as HTMLInputElement).value = "";
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-10 backdrop-blur bg-white/80 border-b border-slate-200">
        <div className="max-w-6xl mx-auto p-4 flex items-center justify-between">
          <h1 className="text-2xl font-bold tracking-tight">VFACE</h1>
          <div className="flex gap-2">
            <button onClick={exportJson} className="px-3 py-2 rounded-xl bg-slate-900 text-white text-sm shadow">Export JSON</button>
            <button onClick={exportOpenApi} className="px-3 py-2 rounded-xl bg-slate-900 text-white text-sm shadow">Export OpenAPI</button>
            <label className="px-3 py-2 rounded-xl bg-white border text-sm shadow cursor-pointer">
              Import JSON
              <input type="file" className="hidden" accept="application/json" onChange={importJson} />
            </label>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-4 grid gap-8">
        {/* Form */}
        <section className="bg-white rounded-2xl shadow p-6 border border-slate-200">
          <h2 className="text-lg font-semibold mb-4">Add / Edit Item</h2>
          <form onSubmit={submitForm} className="grid md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium">Item Name *</label>
              <input
                className={`mt-1 w-full rounded-xl border px-3 py-2 ${errors.itemName ? "border-red-500" : "border-slate-300"}`}
                value={form.itemName ?? ""}
                onChange={(e) => setForm((f) => ({ ...f, itemName: e.target.value }))}
                placeholder="e.g., Stainless Steel Bolt"
              />
              {errors.itemName && <p className="text-red-600 text-xs mt-1">{errors.itemName}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium">Item Code *</label>
              <input
                className={`mt-1 w-full rounded-xl border px-3 py-2 ${errors.itemCode ? "border-red-500" : "border-slate-300"}`}
                value={form.itemCode ?? ""}
                onChange={(e) => setForm((f) => ({ ...f, itemCode: e.target.value }))}
                placeholder="e.g., BOLT-SS-8MM"
              />
              {errors.itemCode && <p className="text-red-600 text-xs mt-1">{errors.itemCode}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium">Quantity *</label>
              <input
                type="number"
                className={`mt-1 w-full rounded-xl border px-3 py-2 ${errors.quantity ? "border-red-500" : "border-slate-300"}`}
                value={form.quantity ?? 0}
                min={0}
                onChange={(e) => setForm((f) => ({ ...f, quantity: parseNumber(e.target.value) ?? 0 }))}
              />
              {errors.quantity && <p className="text-red-600 text-xs mt-1">{errors.quantity}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium">AOQ *</label>
              <input
                type="number"
                className={`mt-1 w-full rounded-xl border px-3 py-2 ${errors.aoq ? "border-red-500" : "border-slate-300"}`}
                value={form.aoq ?? 0}
                min={0}
                onChange={(e) => setForm((f) => ({ ...f, aoq: parseNumber(e.target.value) ?? 0 }))}
              />
              {errors.aoq && <p className="text-red-600 text-xs mt-1">{errors.aoq}</p>}
            </div>

            <div className="md:col-span-2">
              <label className="block text-sm font-medium">Description</label>
              <textarea
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
                rows={2}
                value={form.description ?? ""}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Short description"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-sm font-medium">Specifications</label>
              <textarea
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                rows={3}
                value={form.specifications ?? ""}
                onChange={(e) => setForm((f) => ({ ...f, specifications: e.target.value }))}
                placeholder={`Use freeform text, e.g.\nmaterial: SS304\nthread: M8\nlength: 30mm`}
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-sm font-medium">Shipping Details</label>
              <textarea
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
                rows={2}
                value={form.shippingDetails ?? ""}
                onChange={(e) => setForm((f) => ({ ...f, shippingDetails: e.target.value }))}
                placeholder="Incoterms, lead time, dimensions, weight, HS code, etc."
              />
            </div>

            <div>
              <label className="block text-sm font-medium">Cost</label>
              <input
                type="number"
                step="0.0001"
                min={0}
                className={`mt-1 w-full rounded-xl border px-3 py-2 ${errors.cost ? "border-red-500" : "border-slate-300"}`}
                value={form.cost ?? ""}
                onChange={(e) => setForm((f) => ({ ...f, cost: parseNumber(e.target.value) }))}
                placeholder="e.g., 2.75"
              />
              {errors.cost && <p className="text-red-600 text-xs mt-1">{errors.cost}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium">Currency</label>
              <input
                className={`mt-1 w-full rounded-xl border px-3 py-2 ${errors.currency ? "border-red-500" : "border-slate-300"}`}
                value={form.currency ?? "USD"}
                onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value.toUpperCase().slice(0, 3) }))}
                placeholder="USD"
                maxLength={3}
              />
              {errors.currency && <p className="text-red-600 text-xs mt-1">{errors.currency}</p>}
            </div>

            <div className="md:col-span-2 flex gap-3 pt-2">
              <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white shadow">
                {editingId ? "Save Changes" : "Add Item"}
              </button>
              {editingId && (
                <button type="button" onClick={resetForm} className="px-4 py-2 rounded-xl bg-slate-200 text-slate-900">
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>

        {/* List & Tools */}
        <section className="bg-white rounded-2xl shadow p-6 border border-slate-200">
          <div className="flex flex-col md:flex-row md:items-center gap-3 justify-between">
            <h2 className="text-lg font-semibold">Items</h2>
            <div className="flex gap-2 items-center">
              <input
                className="w-64 rounded-xl border border-slate-300 px-3 py-2"
                placeholder="Search..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <select
                className="rounded-xl border border-slate-300 px-3 py-2"
                value={`${String(sortKey)}:${sortDir}`}
                onChange={(e) => {
                  const [k, d] = e.target.value.split(":");
                  setSortKey(k as keyof VfaceItem);
                  setSortDir(d as "asc" | "desc");
                }}
              >
                {[
                  ["updatedAt", "desc"],
                  ["updatedAt", "asc"],
                  ["itemName", "asc"],
                  ["itemName", "desc"],
                  ["itemCode", "asc"],
                  ["itemCode", "desc"],
                ].map(([k, d]) => (
                  <option key={`${k}:${d}`} value={`${k}:${d}`}>{k} {d}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4 overflow-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-slate-600">
                  <th className="p-2">Item Name</th>
                  <th className="p-2">Code</th>
                  <th className="p-2">Qty</th>
                  <th className="p-2">AOQ</th>
                  <th className="p-2">Cost</th>
                  <th className="p-2">Currency</th>
                  <th className="p-2">Updated</th>
                  <th className="p-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-4 text-center text-slate-500">No items yet.</td>
                  </tr>
                ) : (
                  filtered.map((x) => (
                    <tr key={x.id} className="border-t">
                      <td className="p-2 font-medium">{x.itemName}</td>
                      <td className="p-2">{x.itemCode}</td>
                      <td className="p-2">{x.quantity}</td>
                      <td className="p-2">{x.aoq}</td>
                      <td className="p-2">{x.cost ?? "-"}</td>
                      <td className="p-2">{x.currency ?? "USD"}</td>
                      <td className="p-2">{new Date(x.updatedAt).toLocaleString()}</td>
                      <td className="p-2">
                        <div className="flex gap-2">
                          <button onClick={() => onEdit(x)} className="px-2 py-1 rounded-lg bg-amber-200">Edit</button>
                          <button onClick={() => onDelete(x.id)} className="px-2 py-1 rounded-lg bg-rose-200">Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Detail Drawer substitute */}
          <div className="mt-6 grid gap-2">
            <details className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <summary className="cursor-pointer font-medium">Agentic JSON Schema</summary>
              <pre className="mt-3 text-xs overflow-x-auto whitespace-pre-wrap">{JSON.stringify(VFACE_ITEM_JSON_SCHEMA, null, 2)}</pre>
              <div className="mt-3">
                <button onClick={() => navigator.clipboard.writeText(JSON.stringify(VFACE_ITEM_JSON_SCHEMA, null, 2))} className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs">Copy Schema</button>
              </div>
            </details>

            <details className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <summary className="cursor-pointer font-medium">OpenAPI YAML (starter)</summary>
              <pre className="mt-3 text-xs overflow-x-auto whitespace-pre-wrap">{OPENAPI_YAML}</pre>
              <div className="mt-3">
                <button onClick={() => navigator.clipboard.writeText(OPENAPI_YAML)} className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs">Copy OpenAPI</button>
              </div>
            </details>

            <details className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <summary className="cursor-pointer font-medium">Debug / Current Items JSON</summary>
              <pre className="mt-3 text-xs overflow-x-auto whitespace-pre-wrap">{JSON.stringify(items, null, 2)}</pre>
            </details>
          </div>
        </section>

        {/* Implementation Hints for Backend */}
        <section className="bg-white rounded-2xl shadow p-6 border border-slate-200">
          <h3 className="font-semibold mb-2">Next steps for production</h3>
          <ol className="list-decimal list-inside text-sm space-y-1 text-slate-700">
            <li>Swap MockApi with real endpoints (use the exported OpenAPI as a contract).</li>
            <li>Add authentication (e.g., JWT or OAuth) and role-based access (viewer/editor/admin).</li>
            <li>Store specifications as structured key:value pairs or markdown; optionally parse to JSON.</li>
            <li>Add attachments (images, PDFs) and version history.</li>
            <li>Set up environments (dev/staging/prod) and CI/CD.</li>
            <li>Create embeddings (description/specs) for semantic search with your agent.</li>
          </ol>
        </section>
      </main>

      <footer className="max-w-6xl mx-auto p-4 text-xs text-slate-500">
        Built with ❤️ for agentic workflows. This is a local prototype; no data leaves your browser.
      </footer>
    </div>
  );
}