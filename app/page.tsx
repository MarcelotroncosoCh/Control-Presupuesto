"use client";

import { useEffect, useMemo, useState } from "react";
import { budgetHistory, monthNames } from "./budget-data";
import { customYearsToHistory, getYearStatus, type BudgetAccount, type BudgetYear, type ExpenseEntry, type MonthlyOverride } from "./budget-types";
import { exportAccountsPdf, type AccountsExportRow } from "./export-files";

const staticHistory = budgetHistory as unknown as Record<string, readonly BudgetAccount[]>;

const money = (value: number) =>
  new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 }).format(value);
const compact = (value: number) => `$${(value / 1_000_000).toLocaleString("es-CL", { maximumFractionDigits: 1 })} MM`;

export default function Home() {
  const [year, setYear] = useState("2026");
  const [query, setQuery] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [entries, setEntries] = useState<ExpenseEntry[]>([]);
  const [customYears, setCustomYears] = useState<BudgetYear[]>([]);
  const [overrides, setOverrides] = useState<MonthlyOverride[]>([]);
  const [activeYear, setActiveYear] = useState<number | null>(2026);
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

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
  const selectedYearEntries = entries.filter((entry) => entry.year === Number(year));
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
    for (const entry of selectedYearEntries) {
        const account = base.find((item) => item.name === entry.accountName);
        if (account) {
          account.months[entry.month] = (account.months[entry.month] ?? 0) + entry.amount;
          account.spent += entry.amount;
        }
    }
    if (selectedYearEntries.length > 0 || Number(year) >= 2026) {
      const salary = base.find((item) => item.group === "salary");
      const salaryOffice = base.find((item) => item.name === "CARGO A CTA SUELDO OFICINA");
      const workFees = base.find((item) => item.group === "honorarios_obra");
      if (salary && salaryOffice && workFees) {
        salary.months = monthNames.map((_, index) => salaryOffice.months[index] + workFees.months[index]);
        salary.spent = salary.months.reduce((sum, value) => sum + value, 0);
      }
    }
    return base;
  }, [history, year, selectedYearEntries, overrides]);

  const calculationRows = accounts.filter((item) => item.group !== "salary");
  const workFees = calculationRows.find((item) => item.group === "honorarios_obra");
  const subtotalRows = calculationRows.filter((item) => item.group !== "honorarios_obra");
  const subtotalBudget = subtotalRows.reduce((sum, item) => sum + item.budget, 0);
  const subtotalSpent = subtotalRows.reduce((sum, item) => sum + item.spent, 0);
  const totalBudget = calculationRows.reduce((sum, item) => sum + item.budget, 0);
  const totalSpent = calculationRows.reduce((sum, item) => sum + item.spent, 0);
  const controlledRemaining = subtotalBudget - subtotalSpent;
  const controlledRate = subtotalBudget ? subtotalSpent / subtotalBudget * 100 : 0;
  const monthlyTotals = monthNames.map((_, index) =>
    subtotalRows.reduce((sum, item) => sum + (item.months[index] ?? 0), 0),
  );
  const maxMonth = Math.max(...monthlyTotals, 1);

  const tableRows = accounts.filter((item) =>
    `${item.code} ${item.name}`.toLowerCase().includes(query.toLowerCase()),
  );
  const accountsExportRows: AccountsExportRow[] = accounts.map((item) => {
    const execution = item.budget ? item.spent / item.budget : item.spent ? 2 : 0;
    return {
      code: item.code,
      name: item.name,
      budget: item.budget,
      spent: item.spent,
      balance: item.budget - item.spent,
      execution,
      status: execution > 1 ? "Excedido" : execution > .85 ? "Atención" : "En rango",
      isSalary: item.group === "salary",
    };
  });

  const comparison = years.map((comparisonYear) => {
    const source = (history[comparisonYear] ?? [])
      .filter((item) => item.group !== "salary" && item.group !== "honorarios_obra")
      .map((item) => ({ ...item, months: [...item.months] as number[], spent: item.spent }));
    for (const override of overrides.filter((item) => item.year === Number(comparisonYear))) {
      const account = source.find((item) => item.name === override.accountName);
      if (account) account.months[override.month] = override.amount;
    }
    for (const account of source) {
      account.spent = account.months.reduce((sum, value) => sum + value, 0);
    }
    for (const entry of entries.filter((item) => item.year === Number(comparisonYear))) {
      const account = source.find((item) => item.name === entry.accountName);
      if (account) account.spent += entry.amount;
    }
    return {
      year: comparisonYear,
      budget: source.reduce((sum, item) => sum + item.budget, 0),
      spent: source.reduce((sum, item) => sum + item.spent, 0),
    };
  });
  const comparisonMax = Math.max(...comparison.flatMap((item) => [item.budget, item.spent]), 1);

  async function saveExpense(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/expenses", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        accountName: form.get("accountName"),
        year: Number(year),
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
    setEntries((current) => [data.entry, ...current]);
    setShowForm(false);
    setNotice(`Gasto registrado. El saldo ${year} fue actualizado.`);
    window.setTimeout(() => setNotice(""), 4500);
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark">GP</div><div><strong>Control GP</strong><span>Gerencia de Proyectos</span></div></div>
        <nav aria-label="Navegación principal">
          <a className="nav-item active" href="#resumen"><span>⌂</span>Resumen</a>
          <a className="nav-item" href="#historico"><span>↗</span>Histórico</a>
          <a className="nav-item" href="/detalle-mensual"><span>▦</span>Detalle mensual</a>
          <a className="nav-item" href="#cuentas"><span>▦</span>Cuentas</a>
          <a className="nav-item" href="#movimientos"><span>⇄</span>Movimientos</a>
          <a className="nav-item" href="/configuracion"><span>⚙</span>Configurar años</a>
        </nav>
        <div className="sidebar-bottom">
          <div className="method-note"><b>Criterio de registro</b><span>Los gastos se ingresan positivos y se descuentan automáticamente del presupuesto.</span></div>
          <div className="user-card"><div className="avatar">MT</div><div><b>Marcelo Troncoso</b><span>Administrador</span></div></div>
        </div>
      </aside>

      <section className="workspace" id="resumen">
        <header className="topbar">
          <div><p className="eyebrow">CONTROL PRESUPUESTARIO</p><h1>Gerencia de Proyectos</h1><p className="subtitle">Evolución histórica y ejecución mensual por cuenta</p></div>
          <div className="top-actions">
            {isActiveYear && <button className="primary-button" onClick={() => setShowForm(true)}>＋ Registrar gasto</button>}
          </div>
        </header>

        <div className="year-switcher" aria-label="Seleccionar año">
          {years.map((item) => (
            <button key={item} className={year === item ? "selected" : ""} onClick={() => setYear(item)}>
              <span>{item}</span><small>{getYearStatus(Number(item), customYears, activeYear) === "active" ? "En ejecución" : getYearStatus(Number(item), customYears, activeYear) === "draft" ? "En preparación" : "Cerrado"}</small>
            </button>
          ))}
          <div className="year-status"><i className={isActiveYear ? "live-dot" : "closed-dot"} />{isActiveYear ? "Año activo · actualizado con nuevos gastos" : getYearStatus(Number(year), customYears, activeYear) === "draft" ? "Año en preparación · ajusta sus presupuestos en Configuración" : "Año histórico · solo lectura"}</div>
        </div>

        <section className="kpi-grid">
          <article className="kpi-card"><div className="kpi-heading"><span>Presupuesto asignado {year}</span><i className="dot blue" /></div><strong>{compact(totalBudget)}</strong><small>Total real asignado, incluida la cuenta de obra</small></article>
          <article className="kpi-card control-budget-card"><div className="kpi-heading"><span>Presupuesto bajo control</span><i className="dot amber" /></div><strong>{compact(subtotalBudget)}</strong><small>Asignado menos {compact(workFees?.budget ?? 0)} enviados a obra</small></article>
          <article className="kpi-card"><div className="kpi-heading"><span>Gastado {year}</span><i className="dot teal" /></div><strong>{compact(subtotalSpent)}</strong><small>Gastos gestionables, sin Honorarios obra</small></article>
          <article className="kpi-card"><div className="kpi-heading"><span>Saldo bajo control</span><i className={`dot ${controlledRemaining < 0 ? "red" : "amber"}`} /></div><strong className={controlledRemaining < 0 ? "danger-text" : ""}>{compact(controlledRemaining)}</strong><small>Presupuesto controlable menos gastos gestionables</small></article>
          <article className="kpi-card emphasis"><div className="kpi-heading"><span>Ejecución controlable</span><b>{Math.round(controlledRate)}%</b></div><div className="progress"><span style={{ width: `${Math.min(controlledRate, 100)}%` }} /></div><small>{isActiveYear ? "Seguimiento del año en curso" : "Resultado del período seleccionado"}</small></article>
        </section>

        <section className="summary-strip">
          <article><span>Honorarios obra</span><strong>{money(workFees?.spent ?? 0)}</strong><small>Presupuesto: {money(workFees?.budget ?? 0)}</small></article>
          <div className="summary-operation">＋</div>
          <article><span>Subtotal sin Honorarios obra</span><strong>{money(subtotalSpent)}</strong><small>Presupuesto: {money(subtotalBudget)}</small></article>
          <div className="summary-operation">＝</div>
          <article className="total-un"><span>Total gastos U.N.</span><strong>{money(totalSpent)}</strong><small>Suma consolidada del año</small></article>
        </section>

        <section className="dashboard-grid">
          <article className="panel trend-panel">
            <div className="panel-header"><div><h2>Gasto mensual controlable {year}</h2><p>Excluye la cuenta Cargo a Honorarios Obra</p></div><span className="panel-total">{compact(subtotalSpent)}</span></div>
            <div className="chart monthly-chart">
              <div className="bars">
                {monthNames.map((month, index) => (
                  <div className="bar-group" key={month} title={`${month}: ${money(monthlyTotals[index])}`}>
                    <div className="single-bar-wrap"><i className={`bar actual-bar ${monthlyTotals[index] === 0 ? "empty-bar" : ""}`} style={{ height: `${Math.max(monthlyTotals[index] / maxMonth * 100, 2)}%` }} /></div>
                    <span>{month.slice(0, 3)}</span>
                  </div>
                ))}
              </div>
            </div>
          </article>

          <article className="panel history-panel" id="historico">
            <div className="panel-header"><div><h2>Evolución {years.at(-1)}—{years[0]}</h2><p>Presupuesto bajo control comparado con gasto bajo control acumulado</p></div></div>
            <div className="history-bars">
              {comparison.map((item) => (
                <div className={`history-row ${item.year === year ? "active-year" : ""}`} key={item.year} onClick={() => setYear(item.year)}>
                  <b>{item.year}</b>
                  <div><span className="history-budget" style={{ width: `${item.budget / comparisonMax * 100}%` }} /><span className="history-spent" style={{ width: `${item.spent / comparisonMax * 100}%` }} /></div>
                  <strong>{Math.round(item.spent / item.budget * 100)}%</strong>
                </div>
              ))}
            </div>
            <div className="history-legend"><span><i className="budget-key" />Presupuesto bajo control</span><span><i className="spent-key" />Gastado bajo control</span></div>
          </article>
        </section>

        <section className="panel accounts-panel" id="cuentas">
          <div className="panel-header table-heading">
            <div><h2>Cuentas {year}</h2><p>Desde Sueldos hasta Otros gastos · {accounts.length} cuentas</p></div>
            <div className="accounts-heading-actions">
              <button className="export-button pdf-button" onClick={() => exportAccountsPdf(year, accountsExportRows)}>↓ Exportar PDF</button>
              <label className="search"><span>⌕</span><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar cuenta o código" /></label>
            </div>
          </div>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Cuenta</th><th>Presupuesto</th><th>Gastado</th><th>Saldo</th><th>Ejecución</th><th>Estado</th></tr></thead>
              <tbody>
                {tableRows.map((item) => {
                  const rate = item.budget ? item.spent / item.budget : item.spent ? 2 : 0;
                  const state = rate > 1 ? "Excedido" : rate > .85 ? "Atención" : "En rango";
                  const isChild = item.name.startsWith("CARGO A ");
                  return <tr key={`${year}-${item.name}`} className={item.group === "salary" ? "salary-row" : ""}>
                    <td className={isChild ? "child-account" : ""}><b>{item.name}</b><span className="code">{item.code || (item.group === "salary" ? "Cuenta agrupadora" : "Subcuenta de Sueldos")}</span></td>
                    <td>{money(item.budget)}</td><td>{money(item.spent)}</td><td className={item.budget - item.spent < 0 ? "danger-text" : ""}>{money(item.budget - item.spent)}</td>
                    <td><div className="execution-cell"><div className="mini-progress"><span className={state === "Excedido" ? "over" : ""} style={{ width: `${Math.min(rate * 100, 100)}%` }} /></div><b>{Math.round(rate * 100)}%</b></div></td>
                    <td><span className={`status ${state === "Excedido" ? "red-status" : state === "Atención" ? "amber-status" : "green-status"}`}>{state}</span></td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        </section>

        {isActiveYear && selectedYearEntries.length > 0 && <section className="panel recent-panel" id="movimientos">
          <div className="panel-header"><div><h2>Movimientos agregados en la aplicación</h2><p>Se suman a los valores importados del Excel</p></div></div>
          <div className="recent-list">{selectedYearEntries.slice(0, 6).map((entry) => <div key={entry.id}><span>{monthNames[entry.month]}</span><b>{entry.accountName}</b><small>{entry.note || "Sin descripción"}</small><strong>{money(entry.amount)}</strong></div>)}</div>
        </section>}
      </section>

      {showForm && <div className="modal-backdrop" onMouseDown={() => setShowForm(false)}>
        <form className="modal" onSubmit={saveExpense} onMouseDown={(event) => event.stopPropagation()}>
          <div className="modal-header"><div><p className="eyebrow">EJECUCIÓN {year}</p><h2>Registrar gasto</h2><p>Ingresa el monto positivo. La aplicación lo descontará del presupuesto.</p></div><button type="button" onClick={() => setShowForm(false)}>×</button></div>
          <label>Cuenta<select name="accountName" required defaultValue=""><option value="">Seleccionar cuenta</option>{accounts.filter((item) => item.group !== "salary").map((item) => <option key={item.name} value={item.name}>{item.code ? `${item.code} · ` : ""}{item.name}</option>)}</select></label>
          <div className="form-row">
            <label>Mes<select name="month" defaultValue="6">{monthNames.map((month, index) => <option key={month} value={index}>{month}</option>)}</select></label>
            <label>Monto positivo<input name="amount" required type="number" min="1" step="1" placeholder="$ 0" /></label>
          </div>
          <label>Descripción<input name="note" placeholder="Ej.: factura, proveedor o motivo del gasto" /></label>
          <div className="calculation-note"><b>¿Cómo se calculará?</b><span>Gasto acumulado + nuevo monto · Presupuesto − gasto acumulado = saldo</span></div>
          <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowForm(false)}>Cancelar</button><button disabled={saving} className="primary-button">{saving ? "Guardando…" : "Guardar gasto"}</button></div>
        </form>
      </div>}
      {notice && <div className="toast">{notice}</div>}
    </main>
  );
}
