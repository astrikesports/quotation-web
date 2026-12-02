import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";

const parseSizes = (value = "") => String(value).split(",").map((part) => {
  const [size, qty] = part.trim().split("-");
  return size ? { size: size.trim(), qty: Number(qty || 0) } : null;
}).filter((entry) => entry && entry.qty > 0);

export default function PendingItemsPanel() {
  const [quotations, setQuotations] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [selectedPending, setSelectedPending] = useState([]);
  const [allPending, setAllPending] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [viewMode, setViewMode] = useState("party");

  const load = async () => {
    setLoading(true);
    // Pending Items tab mein sirf wahi quotations dikhayein jinka linked order
    // Order Status mein abhi "pending" hai.
    const { data: pendingOrders, error: ordersError } = await supabase
      .from("order_status")
      .select("quotation_no")
      .eq("status", "pending");

    if (ordersError) {
      setMessage(`Pending orders load nahi ho paaye: ${ordersError.message}`);
      setLoading(false);
      return;
    }

    const pendingQuotationNos = [...new Set((pendingOrders || [])
      .map((order) => String(order.quotation_no || "").trim())
      .filter(Boolean))];

    if (pendingQuotationNos.length === 0) {
      setQuotations([]);
      setAllPending([]);
      setSelectedId("");
      setSelectedPending([]);
      setLoading(false);
      return;
    }

    const { data, error } = await supabase.from("quotations")
      .select("id, quotation_no, party, created_at, items, pending_items")
      .in("quotation_no", pendingQuotationNos)
      .order("created_at", { ascending: false });
    if (error) {
      setMessage(`Quotations load nahi ho paaye: ${error.message}`);
    } else {
      setQuotations(data || []);
      setAllPending((data || []).flatMap((q) => (q.pending_items || []).map((p) => ({ ...p, quotationId: q.id, quotationNo: q.quotation_no, party: q.party }))));
      if (selectedId && !(data || []).some((q) => String(q.id) === String(selectedId))) {
        setSelectedId("");
        setSelectedPending([]);
      }
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const selectedQuotation = quotations.find((q) => String(q.id) === String(selectedId));
  const filteredQuotations = useMemo(() => quotations.filter((q) =>
    `${q.quotation_no || ""} ${q.party || ""}`.toLowerCase().includes(search.toLowerCase())
  ), [quotations, search]);

  const toggleSize = (itemIndex, sizeEntry, item) => {
    const key = `${itemIndex}:${sizeEntry.size}`;
    setSelectedPending((prev) => {
      const exists = prev.some((p) => p.key === key);
      if (exists) return prev.filter((p) => p.key !== key);
      return [...prev.filter((p) => p.itemIndex !== itemIndex || !p.allItem), {
        key, itemIndex, itemName: item.desc || `Item ${itemIndex + 1}`,
        size: sizeEntry.size, qty: sizeEntry.qty, allItem: false,
      }];
    });
  };

  const toggleWholeItem = (itemIndex, item, sizes) => {
    setSelectedPending((prev) => {
      const everySizeSelected = sizes.length > 0 && sizes.every((size) =>
        prev.some((p) => p.itemIndex === itemIndex && p.size === size.size)
      );
      if (everySizeSelected) return prev.filter((p) => p.itemIndex !== itemIndex);
      const otherItems = prev.filter((p) => p.itemIndex !== itemIndex);
      return [...otherItems, ...sizes.map((entry) => ({
        key: `${itemIndex}:${entry.size}`, itemIndex,
        itemName: item.desc || `Item ${itemIndex + 1}`,
        size: entry.size, qty: entry.qty, allItem: false,
      }))];
    });
  };

  const chooseQuotation = (id) => {
    setSelectedId(id);
    const q = quotations.find((entry) => String(entry.id) === String(id));
    setSelectedPending((q?.pending_items || []).map((p) => ({ ...p })));
    setMessage("");
  };

  const savePending = async () => {
    if (!selectedQuotation) return;
    setSaving(true); setMessage("");
    const payload = selectedPending.map(({ key, ...entry }) => entry);
    const { error } = await supabase.from("quotations")
      .update({ pending_items: payload }).eq("id", selectedQuotation.id);
    if (error) setMessage(`Save nahi hua: ${error.message}`);
    else {
      setQuotations((prev) => prev.map((q) => q.id === selectedQuotation.id ? { ...q, pending_items: payload } : q));
      setAllPending((prev) => [
        ...prev.filter((p) => p.quotationId !== selectedQuotation.id),
        ...payload.map((p) => ({ ...p, quotationId: selectedQuotation.id, quotationNo: selectedQuotation.quotation_no, party: selectedQuotation.party }))
      ]);
      setMessage("Pending items successfully save ho gaye.");
    }
    setSaving(false);
  };

  const removePendingGroup = async (q, entries) => {
    const keys = new Set(entries.map((entry) => `${entry.itemIndex}:${entry.size}`));
    const next = (q.pending_items || []).filter((entry) => !keys.has(`${entry.itemIndex}:${entry.size}`));
    const { error } = await supabase.from("quotations").update({ pending_items: next }).eq("id", q.id);
    if (error) { setMessage(`Remove nahi hua: ${error.message}`); return; }
    setQuotations((prev) => prev.map((item) => item.id === q.id ? { ...item, pending_items: next } : item));
    setAllPending((prev) => prev.filter((entry) => !(entry.quotationId === q.id && keys.has(`${entry.itemIndex}:${entry.size}`))));
    if (String(selectedId) === String(q.id)) setSelectedPending(next.map((entry) => ({ ...entry, key: `${entry.itemIndex}:${entry.size}` })));
  };

  const removePending = async (entry) => {
    const q = quotations.find((item) => item.id === entry.quotationId);
    if (!q) return;
    const next = (q.pending_items || []).filter((p) => !(p.itemIndex === entry.itemIndex && p.size === entry.size));
    const { error } = await supabase.from("quotations").update({ pending_items: next }).eq("id", q.id);
    if (error) { setMessage(`Remove nahi hua: ${error.message}`); return; }
    setQuotations((prev) => prev.map((item) => item.id === q.id ? { ...item, pending_items: next } : item));
    setAllPending((prev) => prev.filter((p) => !(p.quotationId === q.id && p.itemIndex === entry.itemIndex && p.size === entry.size)));
    if (String(selectedId) === String(q.id)) setSelectedPending(next.map((p) => ({ ...p, key: `${p.itemIndex}:${p.size}` })));
  };

  const pendingRows = quotations.flatMap((q) => (q.items || []).map((item, itemIndex) => {
    const entries = allPending.filter((entry) => entry.quotationId === q.id && entry.itemIndex === itemIndex);
    if (!entries.length) return null;
    const quantities = Object.fromEntries(entries.filter((entry) => entry.size !== "ALL").map((entry) => [entry.size, Number(entry.qty || 0)]));
    const legacyAll = entries.find((entry) => entry.size === "ALL");
    if (legacyAll) parseSizes(item.size).forEach((sizeEntry) => { quantities[sizeEntry.size] = sizeEntry.qty; });
    const totalBoxes = Object.values(quantities).reduce((sum, qty) => sum + qty, 0);
    return { q, item, itemIndex, entries, quantities, totalBoxes };
  }).filter(Boolean));

  const partyGroups = Object.values(pendingRows.reduce((groups, row) => {
    const key = String(row.q.party || "No Party").trim();
    if (!groups[key]) groups[key] = { party: key, rows: [], totalBoxes: 0 };
    groups[key].rows.push(row);
    groups[key].totalBoxes += row.totalBoxes;
    return groups;
  }, {}));

  // Item-wise view intentionally combines the same item across all parties/quotations.
  const itemWiseRows = Object.values(pendingRows.reduce((groups, row) => {
    const itemName = String(row.item.desc || `Item ${row.itemIndex + 1}`).trim();
    if (!groups[itemName]) groups[itemName] = { itemName, pktValues: new Set(), quantities: {}, totalBoxes: 0 };
    const group = groups[itemName];
    const pkt = row.item.pcsPerBox;
    if (pkt !== undefined && pkt !== null && pkt !== "") group.pktValues.add(String(pkt));
    ["S", "M", "L", "XL", "2XL", "3XL", "4XL"].forEach((size) => {
      group.quantities[size] = (group.quantities[size] || 0) + Number(row.quantities[size] || 0);
    });
    group.totalBoxes += row.totalBoxes;
    return groups;
  }, {}));

  const renderPendingTableRows = (rows) => rows.map(({ q, item, itemIndex, entries, quantities, totalBoxes }) =>
    <tr key={`${q.id}-${itemIndex}`} className="border-b hover:bg-slate-50">
      <td className="p-3 font-bold">{q.quotation_no}</td>
      <td className="p-3">{q.party}</td>
      <td className="p-3 font-bold">{item.desc || `Item ${itemIndex + 1}`}</td>
      <td className="p-3 text-center">{item.pcsPerBox || "-"}</td>
      {["S", "M", "L", "XL", "2XL", "3XL", "4XL"].map((size) => <td key={size} className="p-3 text-center">{quantities[size] || 0}</td>)}
      <td className="p-3 text-center font-black">{totalBoxes}</td>
      <td className="p-3 text-center"><button onClick={() => removePendingGroup(q, entries)} className="text-red-600 font-bold">Remove</button></td>
    </tr>
  );

  const tableHeader = <thead className="bg-slate-800 text-white"><tr>
    <th className="p-3 text-left">QUOTATION</th><th className="p-3 text-left">PARTY</th><th className="p-3 text-left">ITEM</th><th className="p-3 text-center">PKT</th>
    {["S", "M", "L", "XL", "2XL", "3XL", "4XL"].map((size) => <th key={size} className="p-3 text-center">{size}</th>)}
    <th className="p-3 text-center">TOTAL BOX</th><th className="p-3 text-center">ACTION</th>
  </tr></thead>;

  return <div className="space-y-6">
    <div className="bg-white rounded-3xl border border-gray-100 p-5 md:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div><h2 className="text-2xl font-black">Quotation se Pending Select Karein</h2><p className="text-sm text-gray-500 mt-1">Sirf Order Status mein Pending wale orders ki quotations yahan dikhengi. Quotation choose karke single size ya poora item pending mark karein</p></div>
        <span className="rounded-xl bg-red-50 text-red-700 px-4 py-2 font-black">{allPending.length} Pending Sizes</span>
      </div>
      <div className="grid md:grid-cols-[1fr_1fr] gap-3 mb-5">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Quotation no. / Party search..." className="h-12 rounded-xl border px-4 outline-none" />
        <select value={selectedId} onChange={(e) => chooseQuotation(e.target.value)} className="h-12 rounded-xl border px-4 bg-white font-semibold">
          <option value="">Select Quotation</option>
          {filteredQuotations.map((q) => <option key={q.id} value={q.id}>{q.quotation_no || "No number"} — {q.party || "No party"}</option>)}
        </select>
      </div>
      {loading ? <p className="py-8 text-center text-gray-500">Loading quotations...</p> : selectedQuotation ? <div className="space-y-4">
        <div className="rounded-2xl bg-gray-50 p-4 flex flex-wrap justify-between gap-2"><div><b>{selectedQuotation.quotation_no}</b><p className="text-sm text-gray-500">{selectedQuotation.party}</p></div><span className="text-sm font-semibold">{(selectedQuotation.items || []).length} Items</span></div>
        {(selectedQuotation.items || []).map((item, itemIndex) => {
          const sizes = parseSizes(item.size);
          const wholeSelected = sizes.length > 0 && sizes.every((entry) => selectedPending.some((p) => p.itemIndex === itemIndex && p.size === entry.size));
          return <div key={itemIndex} className="border rounded-2xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3"><div><h3 className="font-black">{item.desc || `Item ${itemIndex + 1}`}</h3><p className="text-xs text-gray-500">Total: {sizes.reduce((sum, s) => sum + s.qty, 0)} BOX</p></div>
              <button onClick={() => toggleWholeItem(itemIndex, item, sizes)} className={`px-4 py-2 rounded-xl text-sm font-bold ${wholeSelected ? "bg-red-600 text-white" : "bg-gray-100 text-gray-800"}`}>{wholeSelected ? "✓ All Item Pending" : "Select All Item"}</button></div>
            <div className="flex flex-wrap gap-2">{sizes.map((entry) => {
              const checked = wholeSelected || selectedPending.some((p) => p.itemIndex === itemIndex && p.size === entry.size);
              return <button key={entry.size} disabled={wholeSelected} onClick={() => toggleSize(itemIndex, entry, item)} className={`rounded-xl border px-4 py-2 text-sm font-bold ${checked ? "bg-red-600 text-white border-red-600" : "bg-white hover:bg-red-50"}`}>{entry.size} · {entry.qty} BOX {checked ? "✓" : ""}</button>;
            })}</div>
          </div>;
        })}
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-gray-500">Selected: <b>{selectedPending.length}</b> pending size/item entries</p><button disabled={saving} onClick={savePending} className="px-7 py-3 rounded-xl bg-black text-white font-black disabled:opacity-50">{saving ? "Saving..." : "Save Pending Items"}</button></div>
      </div> : <p className="text-center py-8 text-gray-400">Pending order wali quotation select karein. Jis quotation ka order pending nahi hai, woh yahan nahi dikhegi.</p>}
      {message && <p className="mt-4 text-sm font-semibold text-blue-700">{message}</p>}
    </div>

    <div className="bg-white rounded-3xl border border-gray-100 overflow-hidden">
      <div className="p-5 md:p-7 border-b flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-2xl font-black">Pending Items</h2><p className="text-sm text-gray-500 mt-1">Party-wise aur Item-wise dono tarah se pending BOX dekh sakte hain</p></div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setViewMode("party")} className={`px-4 py-2 rounded-xl font-bold ${viewMode === "party" ? "bg-slate-800 text-white" : "bg-gray-100 text-gray-700"}`}>Party Wise</button>
          <button onClick={() => setViewMode("item")} className={`px-4 py-2 rounded-xl font-bold ${viewMode === "item" ? "bg-slate-800 text-white" : "bg-gray-100 text-gray-700"}`}>Item Wise</button>
          <button onClick={load} className="px-4 py-2 rounded-xl bg-gray-100 font-bold">Refresh</button>
        </div>
      </div>
      {pendingRows.length === 0 ? <p className="text-center py-12 text-gray-400">Abhi koi pending item select nahi hai.</p> : <div className="overflow-x-auto">
        {viewMode === "item" ? <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-slate-800 text-white"><tr>
            <th className="p-3 text-left">ITEM</th><th className="p-3 text-center">PKT</th>
            {["S", "M", "L", "XL", "2XL", "3XL", "4XL"].map((size) => <th key={size} className="p-3 text-center">{size}</th>)}
            <th className="p-3 text-center">TOTAL BOX</th>
          </tr></thead>
          <tbody>{itemWiseRows.map((row) => <tr key={row.itemName} className="border-b hover:bg-slate-50">
            <td className="p-3 font-bold">{row.itemName}</td>
            <td className="p-3 text-center">{row.pktValues.size === 1 ? [...row.pktValues][0] : row.pktValues.size > 1 ? [...row.pktValues].join(" / ") : "-"}</td>
            {["S", "M", "L", "XL", "2XL", "3XL", "4XL"].map((size) => <td key={size} className="p-3 text-center">{row.quantities[size] || 0}</td>)}
            <td className="p-3 text-center font-black">{row.totalBoxes}</td>
          </tr>)}</tbody>
        </table> : <div className="space-y-5 p-4">
          {partyGroups.map((group) => <section key={group.party} className="border rounded-2xl overflow-hidden">
            <div className="bg-slate-100 px-4 py-3 flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-black text-slate-900">{group.party}</h3><p className="text-xs text-slate-500">{group.rows.length} pending items · {new Set(group.rows.map((row) => row.q.quotation_no)).size} quotations</p></div><div className="font-black">Total: {group.totalBoxes} BOX</div></div>
            <table className="w-full min-w-[1100px] text-sm">{tableHeader}<tbody>{renderPendingTableRows(group.rows)}</tbody></table>
          </section>)}
        </div>}
        <p className="px-4 py-3 text-xs text-gray-500">Sabhi size quantities BOX mein hain. PKT mein per-box pieces dikhaye gaye hain.</p>
      </div>}
    </div>
  </div>;
}
