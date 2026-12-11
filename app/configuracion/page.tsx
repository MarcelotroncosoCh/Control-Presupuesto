"use client";

import { useEffect, useMemo, useState } from "react";
import { budgetHistory } from "../budget-data";
import {
  customYearsToHistory,
  type BudgetAccount,
  type BudgetYear,
} from "../budget-types";

const money = (value: number) =>
  new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP",
    maximumFractionDigits: 0,
  }).format(value);

const staticHistory = budgetHistory as unknown as Record<string, readonly BudgetAccount[]>;

export default function ConfigurationPage() {
  const [customYears, setCustomYears] = useState<BudgetYear[]>([]);
  const [activeYear, setActiveYear] = useState<number | null>(2026);
  const [sourceYear, setSourceYear] = useState("2026");
  const [editingYear, setEditingYear] = useState<number | null>(null);
  const [yearValue, setYearValue] = useState(2027);
  const [accounts, setAccounts] = useState<BudgetAccount[]>([]);
  const [saving, setSaving] = useState(false);
  const [showCloseYear, setShowCloseYear] = useState(false);
  const [yearToClose, setYearToClose] = useState("2026");
  const [closing, setClosing] = useState(false);
  const [notice, setNotice] = useState("");

  const history = useMemo(
    () => ({ ...staticHistory, ...customYearsToHistory(customYears) }),
    [customYears],
  );
  const years = useMemo(
    () => Object.keys(history).sort((a, b) => Number(b) - Number(a)),
    [history],
  );

  async function loadYears() {
    const response = await fetch("/api/budgets");
    const data = await response.json();
    setCustomYears(data.years ?? []);
    setActiveYear(Object.prototype.hasOwnProperty.call(data, "activeYear") ? data.activeYear : 2026);
    return data.years as BudgetYear[] | undefined;
  }

  useEffect(() => {
    loadYears().catch(() => setNotice("No fue posible leer la configuración."));
  }, []);

  function cloneAccounts(year: string) {
    return (history[year] ?? []).map((account) => ({
      ...account,
      months: Array(12).fill(0) as number[],
      spent: 0,
    }));
  }

  function startNewYear() {
    const nextYear = Math.max(...years.map(Number), 2026) + 1;
    const source = years[0] ?? "2026";
    setEditingYear(null);
    setYearValue(nextYear);
    setSourceYear(source);
    setAccounts(cloneAccounts(source));
  }

  function startEditYear(item: BudgetYear) {
    setEditingYear(item.year);
    setYearValue(item.year);
    setSourceYear(String(item.year));
    setAccounts(item.accounts.map((account) => ({ ...account, months: [...account.months] })));
  }

  function changeSource(year: string) {
    setSourceYear(year);
    setAccounts(cloneAccounts(year));
  }

  function changeBudget(index: number, value: string) {
    const budget = Math.max(0, Math.round(Number(value) || 0));
    setAccounts((current) =>
      current.map((account, accountIndex) =>
        accountIndex === index ? { ...account, budget } : account,
      ),
    );
  }

  async function saveYear(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    const response = await fetch("/api/budgets", {
      method: editingYear ? "PATCH" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        year: yearValue,
        action: editingYear ? "save" : undefined,
        accounts: accounts.map(({ code, name, group, budget }) => ({ code, name, group, budget })),
      }),
    });
    const data = await response.json();
    setSaving(false);
    if (!response.ok) {
      setNotice(data.error ?? "No fue posible guardar el año.");
      return;
    }
    await loadYears();
    setAccounts([]);
    setEditingYear(null);
    setNotice(editingYear ? `Presupuesto ${yearValue} actualizado.` : `Año ${yearValue} creado en preparación.`);
    window.setTimeout(() => setNotice(""), 5000);
  }

  async function activateYear(year: number) {
    if (!window.confirm(`¿Activar ${year} para registrar gastos? El año activo actual quedará cerrado.`)) return;
    const response = await fetch("/api/budgets", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ year, action: "activate" }),
    });
    const data = await response.json();
    if (!response.ok) {
      setNotice(data.error ?? "No fue posible activar el año.");
      return;
    }
    await loadYears();
    setNotice(`${year} quedó como año activo.`);
    window.setTimeout(() => setNotice(""), 5000);
  }

  function openCloseYear() {
    if (activeYear === null) return;
    setYearToClose(String(activeYear));
    setShowCloseYear(true);
  }

  async function closeYear(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const year = Number(yearToClose);
    setClosing(true);
    const response = await fetch("/api/budgets", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ year, action: "close" }),
    });
    const data = await response.json();
    setClosing(false);
    if (!response.ok) {
      setNotice(data.error ?? "No fue posible cerrar el año.");
      return;
    }
    await loadYears();
    setShowCloseYear(false);
    setNotice(`${year} quedó cerrado y disponible como período histórico.`);
    window.setTimeout(() => setNotice(""), 5000);
  }

  const totalBudget = accounts
    .filter((account) => account.group !== "salary")
    .reduce((sum, account) => sum + account.budget, 0);

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark">GP</div><div><strong>Control GP</strong><span>Gerencia de Proyectos</span></div></div>
        <nav aria-label="Navegación principal">
          <a className="nav-item" href="/"><span>⌂</span>Resumen</a>
          <a className="nav-item" href="/detalle-mensual"><span>▦</span>Detalle mensual</a>
          <a className="nav-item active" href="/configuracion"><span>⚙</span>Configurar años</a>
        </nav>
        <div className="sidebar-bottom">
          <div className="method-note"><b>Administración anual</b><span>Copia las cuentas, ajusta sus presupuestos y activa el año cuando corresponda.</span></div>
          <div className="user-card"><div className="avatar">MT</div><div><b>Marcelo Troncoso</b><span>Administrador</span></div></div>
        </div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div><p className="eyebrow">CONFIGURACIÓN</p><h1>Años y presupuestos</h1><p className="subtitle">Prepara el próximo período sin alterar el histórico</p></div>
          <div className="top-actions">
            <button className="close-year-button" disabled={activeYear === null} onClick={openCloseYear}>Cerrar año</button>
            <button className="primary-button" onClick={startNewYear}>＋ Crear nuevo año</button>
            <a className="secondary-button page-link-button" href="/">← Volver</a>
          </div>
        </header>

        <section className="configuration-summary">
          <article><span>Año activo</span><strong>{activeYear ?? "—"}</strong><small>{activeYear === null ? "Activa un período para registrar gastos" : "Disponible para registrar gastos"}</small></article>
          <article><span>Años históricos</span><strong>{years.length}</strong><small>Incluye períodos cerrados y en preparación</small></article>
          <article><span>Próximo sugerido</span><strong>{Math.max(...years.map(Number), 2026) + 1}</strong><small>Copiará las mismas cuentas</small></article>
        </section>

        <section className="panel year-management-panel">
          <div className="panel-header"><div><h2>Períodos disponibles</h2><p>Los años en preparación no reciben gastos hasta que los actives</p></div></div>
          <div className="year-management-list">
            {years.map((year) => {
              const custom = customYears.find((item) => item.year === Number(year));
              const status = Number(year) === activeYear ? "active" : custom?.status ?? "closed";
              return (
                <div className="year-management-row" key={year}>
                  <div><strong>{year}</strong><span className={`status ${status === "active" ? "green-status" : status === "draft" ? "amber-status" : ""}`}>{status === "active" ? "Activo" : status === "draft" ? "En preparación" : "Cerrado"}</span></div>
                  <span>{history[year]?.length ?? 0} cuentas</span>
                  <span>{money((history[year] ?? []).filter((account) => account.group !== "salary").reduce((sum, account) => sum + account.budget, 0))}</span>
                  <div className="row-actions">
                    {custom && custom.accounts.length > 0 && <button className="edit-action" onClick={() => startEditYear(custom)}>Editar presupuesto</button>}
                    {custom?.status === "draft" && <button className="primary-button compact-button" onClick={() => activateYear(custom.year)}>Activar año</button>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {accounts.length > 0 && (
          <form className="panel budget-editor" onSubmit={saveYear}>
            <div className="panel-header">
              <div><p className="eyebrow">{editingYear ? "EDITAR PERÍODO" : "NUEVO PERÍODO"}</p><h2>{editingYear ? `Presupuesto ${editingYear}` : `Crear año ${yearValue}`}</h2><p>Los gastos comienzan en cero; solo debes ajustar los montos asignados.</p></div>
              <strong className="editor-total">{money(totalBudget)}</strong>
            </div>
            <div className="year-editor-controls">
              <label>Año<input type="number" min="2027" max="2200" value={yearValue} disabled={Boolean(editingYear)} onChange={(event) => setYearValue(Number(event.target.value))} /></label>
              <label>Copiar cuentas desde<select value={sourceYear} disabled={Boolean(editingYear)} onChange={(event) => changeSource(event.target.value)}>{years.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
              <div className="draft-note"><b>Se guardará en preparación</b><span>Podrás activarlo cuando comience el nuevo período.</span></div>
            </div>
            <div className="budget-account-list">
              <div className="budget-account-header"><span>Cuenta</span><span>Presupuesto asignado</span></div>
              {accounts.map((account, index) => (
                <label className={`budget-account-row ${account.group === "salary" ? "salary-budget-row" : ""}`} key={account.name}>
                  <span><b>{account.name}</b><small>{account.code || "Cuenta agrupadora"}</small></span>
                  <input type="number" min="0" step="1" value={account.budget} onChange={(event) => changeBudget(index, event.target.value)} />
                </label>
              ))}
            </div>
            <div className="modal-actions">
              <button type="button" className="secondary-button" onClick={() => { setAccounts([]); setEditingYear(null); }}>Cancelar</button>
              <button className="primary-button" disabled={saving}>{saving ? "Guardando…" : editingYear ? "Guardar presupuestos" : "Crear año"}</button>
            </div>
          </form>
        )}
      </section>
      {showCloseYear && activeYear !== null && (
        <div className="modal-backdrop">
          <form className="modal" onSubmit={closeYear}>
            <div className="modal-header"><div><p className="eyebrow">CIERRE DE PERÍODO</p><h2>Cerrar año presupuestario</h2><p>El período quedará terminado y pasará a modo histórico de solo lectura.</p></div><button type="button" onClick={() => setShowCloseYear(false)}>×</button></div>
            <label>Año que deseas cerrar<select value={yearToClose} onChange={(event) => setYearToClose(event.target.value)}><option value={activeYear}>{activeYear}</option></select></label>
            <div className="close-year-warning"><b>Los datos no se eliminarán</b><span>Se conservarán las cuentas, presupuestos, gastos y reportes. Ya no podrás registrar nuevos gastos hasta activar otro año.</span></div>
            <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowCloseYear(false)}>Cancelar</button><button className="danger-button" disabled={closing}>{closing ? "Cerrando…" : `Cerrar ${yearToClose}`}</button></div>
          </form>
        </div>
      )}
      {notice && <div className="toast">{notice}</div>}
    </main>
  );
}
