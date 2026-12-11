"use client";

import { useEffect, useMemo, useState } from "react";
import { budgetHistory, monthNames } from "../budget-data";
import { customYearsToHistory, getYearStatus, type BudgetAccount, type BudgetYear, type ExpenseEntry, type MonthlyOverride } from "../budget-types";
import { exportMonthlyExcel, exportMonthlyPdf, type MonthlyExportRow } from "../export-files";

const staticHistory = budgetHistory as unknown as Record<string, readonly BudgetAccount[]>;

type LoadedAmountEdit = {
  year: number;
  month: number;
  accountName: string;
  code: string;
  originalAmount: number;
  loadedAmount: number;
  addedAmount: number;
};

const money = (value: number) =>
  new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP",
    maximumFractionDigits: 0,
  }).format(value);

export default function MonthlyDetail() {
  const [year, setYear] = useState("2026");
  const [query, setQuery] = useState("");
  const [selectedMonth, setSelectedMonth] = useState(0);
  const [entries, setEntries] = useState<ExpenseEntry[]>([]);
  const [customYears, setCustomYears] = useState<BudgetYear[]>([]);
  const [overrides, setOverrides] = useState<MonthlyOverride[]>([]);
  const [activeYear, setActiveYear] = useState<number | null>(2026);
  const [showForm, setShowForm] = useState(false);
  const [editingEntry, setEditingEntry] = useState<ExpenseEntry | null>(null);
  const [editingLoadedAmount, setEditingLoadedAmount] = useState<LoadedAmountEdit | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    Promise.all([
      fetch("/api/expenses").then((response) => response.json()),
      fetch("/api/budgets").then((response) => response.json()),
      fetch("/api/monthly-overrides").then((response) => response.json()),
    ]).then(([expenseData, budgetData, overrideData]) => {
      setEntries(expenseData.entries ?? []);
      setCustomYears(budgetData.years ?? []);
      setActiveYear(Object.prototype.hasOwnProperty.call(budgetData, "activeYear") ? budgetData.activeYear : 2026);
      setOverrides(overrideData.overrides ?? []);
    }).catch(() => setEntries([]));
  }, []);

  const history = useMemo(
    () => ({ ...staticHistory, ...customYearsToHistory(customYears) }),
    [customYears],
  );
  const years = useMemo(
    () => Object.keys(history).sort((a, b) => Number(b) - Number(a)),
    [history],
  );
  const selectedEntries = entries.filter((entry) => entry.year === Number(year));
  const isActiveYear = Number(year) === activeYear;

  const accounts = useMemo(() => {
    const base = (history[year] ?? []).map((account) => ({
      ...account,
      months: [...account.months] as number[],
      spent: account.spent,
    }));

    for (const override of overrides.filter((item) => item.year === Number(year))) {
      const account = base.find((item) => item.name === override.accountName);
      if (account) account.months[override.month] = override.amount;
    }
    for (const account of base) {
      account.spent = account.months.reduce((sum, value) => sum + value, 0);
    }
    for (const entry of selectedEntries) {
        const account = base.find((item) => item.name === entry.accountName);
        if (account) {
          account.months[entry.month] = (account.months[entry.month] ?? 0) + entry.amount;
          account.spent += entry.amount;
        }
    }
    if (selectedEntries.length > 0 || Number(year) >= 2026) {
      const salary = base.find((item) => item.group === "salary");
      const salaryOffice = base.find((item) => item.name === "CARGO A CTA SUELDO OFICINA");
      const workFees = base.find((item) => item.group === "honorarios_obra");
      if (salary && salaryOffice && workFees) {
        salary.months = monthNames.map(
          (_, index) => salaryOffice.months[index] + workFees.months[index],
        );
        salary.spent = salary.months.reduce((sum, value) => sum + value, 0);
      }
    }

    return base;
  }, [history, year, selectedEntries, overrides]);

  const tableRows = accounts.filter((item) =>
    `${item.code} ${item.name}`.toLowerCase().includes(query.toLowerCase()),
  );
  const exportRows: MonthlyExportRow[] = tableRows.map((item) => ({
    code: item.code,
    name: item.name,
    budget: item.budget,
    spent: item.spent,
    balance: item.budget - item.spent,
    months: item.months,
  }));

  function openNewEntry() {
    setEditingEntry(null);
    setShowForm(true);
  }

  function openEditEntry(entry: ExpenseEntry) {
    setEditingEntry(entry);
    setShowForm(true);
  }

  async function saveExpense(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/expenses", {
      method: editingEntry ? "PATCH" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: editingEntry?.id,
        year: Number(year),
        accountName: form.get("accountName"),
        month: Number(form.get("month")),
        amount: Number(form.get("amount")),
        note: form.get("note"),
      }),
    });
    const data = await response.json();
    setSaving(false);
    if (!response.ok) {
      setNotice(data.error ?? "No fue posible guardar el gasto.");
      return;
    }

    setEntries((current) =>
      editingEntry
        ? current.map((entry) => entry.id === data.entry.id ? data.entry : entry)
        : [data.entry, ...current],
    );
    setShowForm(false);
    setEditingEntry(null);
    setNotice(editingEntry ? "Registro actualizado correctamente." : "Gasto registrado correctamente.");
    window.setTimeout(() => setNotice(""), 4500);
  }

  async function deleteExpense(entry: ExpenseEntry) {
    if (!window.confirm(`¿Eliminar el registro de ${entry.accountName} por ${money(entry.amount)}?`)) return;
    setDeletingId(entry.id);
    const response = await fetch("/api/expenses", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: entry.id }),
    });
    const data = await response.json();
    setDeletingId(null);
    if (!response.ok) {
      setNotice(data.error ?? "No fue posible eliminar el registro.");
      return;
    }
    setEntries((current) => current.filter((item) => item.id !== entry.id));
    setNotice("Registro eliminado. Los totales fueron actualizados.");
    window.setTimeout(() => setNotice(""), 4500);
  }

  function openLoadedAmount(account: BudgetAccount, month: number) {
    const sourceAccount = (history[year] ?? []).find((item) => item.name === account.name);
    const originalAmount = sourceAccount?.months[month] ?? 0;
    const currentOverride = overrides.find(
      (item) => item.year === Number(year) && item.accountName === account.name && item.month === month,
    );
    const addedAmount = selectedEntries
      .filter((entry) => entry.accountName === account.name && entry.month === month)
      .reduce((sum, entry) => sum + entry.amount, 0);
    setEditingLoadedAmount({
      year: Number(year),
      month,
      accountName: account.name,
      code: account.code,
      originalAmount,
      loadedAmount: currentOverride?.amount ?? originalAmount,
      addedAmount,
    });
  }

  async function saveLoadedAmount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingLoadedAmount) return;
    setSaving(true);
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/monthly-overrides", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        year: editingLoadedAmount.year,
        month: editingLoadedAmount.month,
        accountName: editingLoadedAmount.accountName,
        amount: Number(form.get("amount")),
      }),
    });
    const data = await response.json();
    setSaving(false);
    if (!response.ok) {
      setNotice(data.error ?? "No fue posible guardar la corrección.");
      return;
    }
    setOverrides((current) => [
      ...current.filter((item) => !(item.year === data.override.year && item.accountName === data.override.accountName && item.month === data.override.month)),
      data.override,
    ]);
    setEditingLoadedAmount(null);
    setNotice("Monto cargado corregido. Todos los totales fueron actualizados.");
    window.setTimeout(() => setNotice(""), 4500);
  }

  async function restoreLoadedAmount() {
    if (!editingLoadedAmount) return;
    setSaving(true);
    const response = await fetch("/api/monthly-overrides", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(editingLoadedAmount),
    });
    const data = await response.json();
    setSaving(false);
    if (!response.ok) {
      setNotice(data.error ?? "No fue posible restaurar el monto original.");
      return;
    }
    setOverrides((current) => current.filter((item) => !(
      item.year === editingLoadedAmount.year &&
      item.accountName === editingLoadedAmount.accountName &&
      item.month === editingLoadedAmount.month
    )));
    setEditingLoadedAmount(null);
    setNotice("Se restauró el monto originalmente cargado.");
    window.setTimeout(() => setNotice(""), 4500);
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">GP</div>
          <div><strong>Control GP</strong><span>Gerencia de Proyectos</span></div>
        </div>
        <nav aria-label="Navegación principal">
          <a className="nav-item" href="/"><span>⌂</span>Resumen</a>
          <a className="nav-item" href="/#historico"><span>↗</span>Histórico</a>
          <a className="nav-item active" href="/detalle-mensual"><span>▦</span>Detalle mensual</a>
          <a className="nav-item" href="/#cuentas"><span>▦</span>Cuentas</a>
          <a className="nav-item" href="/#movimientos"><span>⇄</span>Movimientos</a>
          <a className="nav-item" href="/configuracion"><span>⚙</span>Configurar años</a>
        </nav>
        <div className="sidebar-bottom">
          <div className="method-note">
            <b>Vista de análisis</b>
            <span>Consulta el gasto de cada cuenta distribuido entre enero y diciembre.</span>
          </div>
          <div className="user-card">
            <div className="avatar">MT</div>
            <div><b>Marcelo Troncoso</b><span>Administrador</span></div>
          </div>
        </div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">DETALLE PRESUPUESTARIO</p>
            <h1>Cuentas por mes</h1>
            <p className="subtitle">Detalle mensual independiente del dashboard principal</p>
          </div>
          <div className="top-actions">
            {isActiveYear && <button className="primary-button" onClick={openNewEntry}>＋ Registrar gasto</button>}
            <a className="primary-button page-link-button" href="/">← Volver al dashboard</a>
          </div>
        </header>

        <div className="year-switcher" aria-label="Seleccionar año">
          {years.map((item) => (
            <button
              key={item}
              className={year === item ? "selected" : ""}
              onClick={() => setYear(item)}
            >
              <span>{item}</span>
              <small>{getYearStatus(Number(item), customYears, activeYear) === "active" ? "En ejecución" : getYearStatus(Number(item), customYears, activeYear) === "draft" ? "En preparación" : "Cerrado"}</small>
            </button>
          ))}
          <div className="year-status">
            <i className={isActiveYear ? "live-dot" : "closed-dot"} />
            {isActiveYear
              ? "Año activo · incluye los gastos registrados en la aplicación"
              : getYearStatus(Number(year), customYears, activeYear) === "draft" ? "Año en preparación · aún no recibe gastos" : "Año histórico · solo lectura"}
          </div>
        </div>

        <section className="panel accounts-panel">
          <div className="panel-header table-heading monthly-table-heading">
            <div>
              <h2>Detalle mensual por cuenta · {year}</h2>
              <p>Haz clic en cualquier monto mensual para corregir el valor originalmente cargado</p>
            </div>
            <div className="monthly-filters">
              <div className="export-actions" aria-label="Exportar detalle mensual">
                <button
                  className="export-button excel-button"
                  onClick={() => exportMonthlyExcel(year, monthNames, exportRows)}
                >
                  ↓ Excel
                </button>
                <button
                  className="export-button pdf-button"
                  onClick={() => exportMonthlyPdf(year, monthNames, exportRows)}
                >
                  ↓ PDF
                </button>
              </div>
              <label className="search">
                <span>⌕</span>
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Buscar cuenta o código"
                />
              </label>
              <label className="month-filter">
                <span>Destacar mes</span>
                <select
                  className="month-select"
                  value={selectedMonth}
                  onChange={(event) => setSelectedMonth(Number(event.target.value))}
                >
                  {monthNames.map((month, index) => (
                    <option key={month} value={index}>{month}</option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="table-scroll">
            <table className="monthly-detail-table">
              <thead>
                <tr>
                  <th>Cuenta</th>
                  <th>Presupuesto</th>
                  <th>Gastado</th>
                  <th>Saldo</th>
                  {monthNames.map((month, index) => (
                    <th className={selectedMonth === index ? "selected-month-cell" : ""} key={month}>
                      {month.slice(0, 3)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tableRows.map((item) => {
                  const isChild = item.name.startsWith("CARGO A ");
                  return (
                    <tr
                      key={`${year}-${item.name}`}
                      className={item.group === "salary" ? "salary-row" : ""}
                    >
                      <td className={isChild ? "child-account" : ""}>
                        <b>{item.name}</b>
                        <span className="code">
                          {item.code ||
                            (item.group === "salary" ? "Cuenta agrupadora" : "Subcuenta de Sueldos")}
                        </span>
                      </td>
                      <td>{money(item.budget)}</td>
                      <td>{money(item.spent)}</td>
                      <td className={item.budget - item.spent < 0 ? "danger-text" : ""}>
                        {money(item.budget - item.spent)}
                      </td>
                      {item.months.map((value, index) => {
                        const isCorrected = overrides.some((override) =>
                          override.year === Number(year) && override.accountName === item.name && override.month === index,
                        );
                        return (
                          <td
                            className={`${selectedMonth === index ? "selected-month-cell" : ""} ${isCorrected ? "corrected-month-cell" : ""}`}
                            key={`${item.name}-${index}`}
                          >
                            {item.group === "salary" ? (value ? money(value) : "—") : (
                              <button
                                type="button"
                                className="month-value-button"
                                onClick={() => openLoadedAmount(item, index)}
                                title={`Editar monto cargado de ${monthNames[index]}`}
                              >
                                {value ? money(value) : "—"}{isCorrected && <i aria-label="Monto corregido" />}
                              </button>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {isActiveYear && <section className="panel management-panel" id="movimientos">
          <div className="panel-header">
            <div>
              <h2>Registros agregados en la aplicación</h2>
              <p>Puedes editar o eliminar solamente los movimientos ingresados desde la aplicación</p>
            </div>
            <span className="movement-count">{selectedEntries.length} registros</span>
          </div>
          {selectedEntries.length > 0 ? (
            <div className="table-scroll">
              <table className="movement-table">
                <thead><tr><th>Mes</th><th>Cuenta</th><th>Descripción</th><th>Monto</th><th>Fecha</th><th>Acciones</th></tr></thead>
                <tbody>
                  {selectedEntries.map((entry) => (
                    <tr key={entry.id}>
                      <td>{monthNames[entry.month]}</td>
                      <td><b>{entry.accountName}</b></td>
                      <td>{entry.note || "Sin descripción"}</td>
                      <td><b>{money(entry.amount)}</b></td>
                      <td>{entry.createdAt ? new Date(`${entry.createdAt.replace(" ", "T")}Z`).toLocaleDateString("es-CL") : "—"}</td>
                      <td>
                        <div className="row-actions">
                          <button className="edit-action" onClick={() => openEditEntry(entry)}>Editar</button>
                          <button className="delete-action" disabled={deletingId === entry.id} onClick={() => deleteExpense(entry)}>
                            {deletingId === entry.id ? "Eliminando…" : "Eliminar"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-movements">
              <b>Aún no hay registros agregados</b>
              <span>Los gastos nuevos aparecerán aquí para que puedas administrarlos.</span>
              <button className="primary-button" onClick={openNewEntry}>＋ Registrar primer gasto</button>
            </div>
          )}
        </section>}
      </section>

      {showForm && <div className="modal-backdrop" onMouseDown={() => setShowForm(false)}>
        <form key={editingEntry?.id ?? "new"} className="modal" onSubmit={saveExpense} onMouseDown={(event) => event.stopPropagation()}>
          <div className="modal-header">
            <div>
              <p className="eyebrow">EJECUCIÓN {year}</p>
              <h2>{editingEntry ? "Editar registro" : "Registrar gasto"}</h2>
              <p>Ingresa el monto positivo. La aplicación actualizará automáticamente el presupuesto.</p>
            </div>
            <button type="button" onClick={() => setShowForm(false)}>×</button>
          </div>
          <label>Cuenta
            <select name="accountName" required defaultValue={editingEntry?.accountName ?? ""}>
              <option value="">Seleccionar cuenta</option>
              {accounts.filter((item) => item.group !== "salary").map((item) => (
                <option key={item.name} value={item.name}>{item.code ? `${item.code} · ` : ""}{item.name}</option>
              ))}
            </select>
          </label>
          <div className="form-row">
            <label>Mes
              <select name="month" defaultValue={editingEntry?.month ?? 6}>
                {monthNames.map((month, index) => <option key={month} value={index}>{month}</option>)}
              </select>
            </label>
            <label>Monto positivo
              <input name="amount" required type="number" min="1" step="1" defaultValue={editingEntry?.amount ?? ""} placeholder="$ 0" />
            </label>
          </div>
          <label>Descripción
            <input name="note" defaultValue={editingEntry?.note ?? ""} placeholder="Ej.: factura, proveedor o motivo del gasto" />
          </label>
          <div className="calculation-note">
            <b>¿Cómo se calculará?</b>
            <span>El cambio se aplicará al mes y a la cuenta seleccionados, actualizando todos los totales.</span>
          </div>
          <div className="modal-actions">
            <button type="button" className="secondary-button" onClick={() => setShowForm(false)}>Cancelar</button>
            <button disabled={saving} className="primary-button">{saving ? "Guardando…" : editingEntry ? "Guardar cambios" : "Guardar gasto"}</button>
          </div>
        </form>
      </div>}
      {editingLoadedAmount && <div className="modal-backdrop" onMouseDown={() => setEditingLoadedAmount(null)}>
        <form className="modal" onSubmit={saveLoadedAmount} onMouseDown={(event) => event.stopPropagation()}>
          <div className="modal-header">
            <div>
              <p className="eyebrow">CORRECCIÓN {editingLoadedAmount.year}</p>
              <h2>Editar monto cargado</h2>
              <p>{editingLoadedAmount.code ? `${editingLoadedAmount.code} · ` : ""}{editingLoadedAmount.accountName} · {monthNames[editingLoadedAmount.month]}</p>
            </div>
            <button type="button" onClick={() => setEditingLoadedAmount(null)}>×</button>
          </div>
          <label>Monto mensual cargado
            <input name="amount" required type="number" min="0" step="1" defaultValue={editingLoadedAmount.loadedAmount} />
          </label>
          <div className="loaded-amount-breakdown">
            <div><span>Original del archivo</span><b>{money(editingLoadedAmount.originalAmount)}</b></div>
            <div><span>Agregado desde la app</span><b>{money(editingLoadedAmount.addedAmount)}</b></div>
            <p>La corrección reemplaza solo el monto cargado. Los registros agregados desde la aplicación se conservan.</p>
          </div>
          <div className="modal-actions split-actions">
            <button type="button" className="restore-button" disabled={saving} onClick={restoreLoadedAmount}>Restaurar original</button>
            <div><button type="button" className="secondary-button" onClick={() => setEditingLoadedAmount(null)}>Cancelar</button><button disabled={saving} className="primary-button">{saving ? "Guardando…" : "Guardar corrección"}</button></div>
          </div>
        </form>
      </div>}
      {notice && <div className="toast">{notice}</div>}
    </main>
  );
}
