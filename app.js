function dt(x) {
  return Number.parseFloat(x).toFixed(3).replace(/\B(?=(\d{3})+(?!\d))/g, " ")
}
function ymKey(y, m) {
  return y.toString().padStart(4, "0") + "-" + m.toString().padStart(2, "0")
}
function monthsBetween(startYm, endYm) {
  const [sy, sm] = startYm.split("-").map(Number)
  const [ey, em] = endYm.split("-").map(Number)
  const out = []
  let y = sy, m = sm
  while (y < ey || (y === ey && m <= em)) {
    out.push({ y, m, key: ymKey(y, m) })
    m++
    if (m > 12) { m = 1; y++ }
  }
  return out
}
function lastFullMonthIso(today) {
  const d = new Date(today.getFullYear(), today.getMonth(), 1)
  d.setMonth(d.getMonth() - 1)
  return d.toISOString().slice(0,7)
}
function addMonthsIso(iso, delta) {
  const [y,m] = iso.split("-").map(Number)
  const d = new Date(y, m - 1, 1)
  d.setMonth(d.getMonth() + delta)
  return d.toISOString().slice(0,7)
}
function computeSeries(startMonth, baseRent, annualPct, paidMonthly, throughMonthIso) {
  const today = new Date()
  const currentMonthIso = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().slice(0,7)
  const endIso = throughMonthIso && throughMonthIso.length === 7 ? throughMonthIso : currentMonthIso
  const months = monthsBetween(startMonth, endIso)
  const startYear = Number(startMonth.slice(0,4))
  const expected = []
  const paid = []
  const arrearsCum = []
  let acc = 0
  for (const m of months) {
    const exponent = Math.max(0, m.y - startYear)
    const expectedMonthly = baseRent * Math.pow(1 + annualPct/100, exponent)
    expected.push({ k: m.key, v: expectedMonthly })
    paid.push({ k: m.key, v: paidMonthly })
    acc += Math.max(0, expectedMonthly - paidMonthly)
    arrearsCum.push({ k: m.key, v: acc })
  }
  return { months, expected, paid, arrearsCum, endIso, currentMonthIso }
}
function summarize(series, baseRent, annualPct, paidMonthly, startMonth) {
  const totalExpected = series.expected.reduce((s,x)=>s+x.v,0)
  const totalPaid = series.paid.reduce((s,x)=>s+x.v,0)
  const y = Number(series.currentMonthIso.slice(0,4))
  const startYear = Number(startMonth.slice(0,4))
  const currentMonthly = baseRent * Math.pow(1 + annualPct/100, Math.max(0, y - startYear))
  const lastIso = lastFullMonthIso(new Date())
  const start36 = addMonthsIso(lastIso, -35)
  const arrearsRecoverable = series.expected
    .filter(x=>x.k>=start36 && x.k<=lastIso)
    .reduce((s,x)=>{
      const paidVal = series.paid.find(p=>p.k===x.k)?.v ?? 0
      return s + Math.max(0, x.v - paidVal)
    },0)
  const currentGap = Math.max(0, currentMonthly - paidMonthly)
  const claimNow = arrearsRecoverable + currentGap
  const arrearsTotal = totalExpected - totalPaid
  return { totalExpected, totalPaid, currentMonthly, lastIso, start36, arrearsRecoverable, currentGap, claimNow, arrearsTotal }
}
const highlight3years = {
  id: "highlight3years",
  beforeDatasetsDraw(chart, args, pluginOptions) {
    const { startIndex, endIndex, color } = pluginOptions
    if (startIndex == null || endIndex == null) return
    const { ctx, chartArea: { top, bottom }, scales: { x } } = chart
    const step = x.getPixelForValue(1) - x.getPixelForValue(0)
    const x1 = x.getPixelForValue(startIndex) - step/2
    const x2 = x.getPixelForValue(endIndex) + step/2
    ctx.save()
    ctx.fillStyle = color || "rgba(134,239,172,.12)"
    ctx.fillRect(x1, top, x2 - x1, bottom - top)
    ctx.restore()
  }
}
let chart
function renderChart(series, start36, lastIso) {
  const labels = series.expected.map(x=>x.k)
  const dataExpected = series.expected.map(x=>x.v)
  const dataPaid = series.paid.map(x=>x.v)
  const dataArrears = series.arrearsCum.map(x=>x.v)
  if (chart) chart.destroy()
  const ctx = document.getElementById("rentChart").getContext("2d")
  const idxStart = Math.max(0, labels.findIndex(k=>k>=start36))
  const idxEnd = Math.max(0, labels.findIndex(k=>k===lastIso))
  chart = new Chart(ctx, {
    type: "line",
    data: {
      labels,
      datasets: [
        { label: "Loyer contractuel (DT)", data: dataExpected, yAxisID: "y1", tension: .2 },
        { label: "Loyer payé (DT)", data: dataPaid, yAxisID: "y1", tension: .2 },
        { label: "Arriérés cumulés (DT)", data: dataArrears, yAxisID: "y2", tension: .2 }
      ]
    },
    options: {
      responsive: true,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { position: "top", labels: { color: "#e5e7eb" } },
        tooltip: { callbacks: { label: c => c.dataset.label + ": " + dt(c.parsed.y) + " DT" } },
        highlight3years: { startIndex: idxStart >=0 ? idxStart : null, endIndex: idxEnd >=0 ? idxEnd : null, color: "rgba(134,239,172,.12)" }
      },
      scales: {
        x: { ticks: { color: "#9aa3af", maxRotation: 0, autoSkip: true, maxTicksLimit: 16 }, grid: { color: "rgba(148,163,184,.15)" } },
        y1: { position: "left", ticks: { color: "#9aa3af" }, grid: { color: "rgba(148,163,184,.15)" } },
        y2: { position: "right", ticks: { color: "#9aa3af" }, grid: { drawOnChartArea: false } }
      }
    },
    plugins: [highlight3years]
  })
}
function setDefaults() {
  const t = new Date()
  document.getElementById("throughMonth").value = new Date(t.getFullYear(), t.getMonth(), 1).toISOString().slice(0,7)
}
function recalc() {
  const startMonth = document.getElementById("startMonth").value
  const baseRent = Number(document.getElementById("baseRent").value)
  const annualPct = Number(document.getElementById("annualPct").value)
  const paidMonthly = Number(document.getElementById("paidMonthly").value)
  const throughMonth = document.getElementById("throughMonth").value
  const series = computeSeries(startMonth, baseRent, annualPct, paidMonthly, throughMonth)
  const s = summarize(series, baseRent, annualPct, paidMonthly, startMonth)
  document.getElementById("arrearsRecoverable").textContent = dt(s.arrearsRecoverable) + " DT"
  document.getElementById("arrearsRecoverableNote").textContent = "Du " + s.start36 + " au " + s.lastIso
  document.getElementById("currentRent").textContent = dt(s.currentMonthly) + " DT"
  document.getElementById("currentRentNote").textContent = "Pour " + series.currentMonthIso
  document.getElementById("currentGap").textContent = dt(s.currentGap) + " DT"
  document.getElementById("currentGapNote").textContent = "Si paiement " + dt(paidMonthly) + " DT"
  document.getElementById("claimNow").textContent = dt(s.claimNow) + " DT"
  document.getElementById("claimNowNote").textContent = "Arriérés récupérables + écart du mois en cours"
  document.getElementById("arrearsTotal").textContent = dt(s.arrearsTotal) + " DT"
  document.getElementById("arrearsTotalNote").textContent = "Depuis " + startMonth + " jusqu’à " + series.endIso
  renderChart(series, s.start36, s.lastIso)
}
document.addEventListener("DOMContentLoaded", () => {
  setDefaults()
  recalc()
  document.getElementById("recalc").addEventListener("click", recalc)

  // Toggle base légale (global)
  const btn = document.getElementById("toggleLegal")
  const box = document.getElementById("legal")
  btn.addEventListener("click", () => {
    const open = box.classList.toggle("hidden")
    btn.textContent = open ? "Masquer la base légale" : "Afficher la base légale"
  })

  // Toggles "Afficher plus de détails" par bloc
  document.querySelectorAll(".detail-btn").forEach(b => {
    b.addEventListener("click", () => {
      const tgt = document.querySelector(b.dataset.target)
      if (!tgt) return
      const open = tgt.classList.toggle("hidden")
      b.textContent = open ? "Masquer les détails" : "Afficher plus de détails"
    })
  })
})
