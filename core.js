// Calendar placement and PDF document definitions (pdfmake). Shared by the page and node tests.
(function (root) {
  const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  const DAY = 864e5;
  const parse = s => { const [y, m, d] = String(s).split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const fmt = d => `${String(d.getUTCDate()).padStart(2, "0")} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  const fmtShort = d => `${String(d.getUTCDate()).padStart(2, "0")} ${MONTHS[d.getUTCMonth()].slice(0, 3)}`;
  const iso = d => d.toISOString().slice(0, 10);

  // term: {name, open, bclose, bopen, close, tests:[n], exams:n}
  function termWeeks(t) {
    const open = parse(t.open), close = parse(t.close), bc = parse(t.bclose), bo = parse(t.bopen);
    if (!(open <= close)) return { weeks: [], error: "Term dates are not in order" };
    const isSchool = d => { const wd = d.getUTCDay(); return wd >= 1 && wd <= 5 && d >= open && d <= close && !(d > bc && d < bo); };
    let mon = new Date(open.getTime() - ((open.getUTCDay() + 6) % 7) * DAY);
    const weeks = []; let n = 0, prevBreak = false;
    while (mon <= close) {
      const days = []; for (let i = 0; i < 5; i++) { const d = new Date(mon.getTime() + i * DAY); if (isSchool(d)) days.push(d); }
      if (days.length) {
        n++;
        const wed = new Date(mon.getTime() + 2 * DAY); // a week belongs to the month of its Wednesday
        weeks.push({ n, first: days[0], last: days[days.length - 1], afterBreak: prevBreak && n > 1, month: wed.getUTCMonth(), wom: Math.min(4, Math.ceil(wed.getUTCDate() / 7)) });
        prevBreak = false;
      }
      else if (n > 0) prevBreak = true;
      mon = new Date(mon.getTime() + 7 * DAY);
    }
    const tests = new Set((t.tests || []).map(Number));
    const exams = Math.max(0, Number(t.exams) || 0);
    weeks.forEach(w => { w.kind = tests.has(w.n) ? "test" : (w.n > weeks.length - exams ? "exam" : "teach"); });
    return { weeks };
  }

  function separators(t, weeks, examLabel) {
    const out = [];
    const range = ws => `${fmtShort(ws[0].first)} – ${fmt(ws[ws.length - 1].last)}`;
    weeks.filter(w => w.kind === "test").forEach(w => out.push({ after: w.n - 1, order: 1, text: `${range([w])}: MID-TERM TEST` }));
    const brk = weeks.find(w => w.afterBreak);
    if (brk) out.push({ after: brk.n - 1, order: 2, text: `SHORT BREAK: school closes ${fmt(parse(t.bclose))} and reopens ${fmt(parse(t.bopen))}` });
    const ex = weeks.filter(w => w.kind === "exam");
    if (ex.length) out.push({ after: ex[0].n - 1, order: 3, text: `${range(ex)}: ${examLabel} AND CLOSING (term closes ${fmt(parse(t.close))})` });
    return out.sort((a, b) => a.after - b.after || a.order - b.order);
  }

  // place rows of one term onto teaching weeks
  function place(rows, weeks, ppw) {
    const teach = weeks.filter(w => w.kind === "teach");
    let p = 0;
    const items = rows.map(r => {
      const s = p, e = p + Number(r.p || 0) - 1; p += Number(r.p || 0);
      const ws = [];
      for (let k = Math.floor(s / ppw); k <= Math.floor(e / ppw); k++) if (teach[k]) ws.push(teach[k]);
      const over = Math.floor(e / ppw) >= teach.length;
      return { r, ws, over, month: monthLabel(ws) };
    });
    return { items, used: p, cap: teach.length * ppw };
  }
  // Week = week of the month (1–4); a row that crosses months shows one range per month, e.g. "4 / 1"
  function segments(ws) {
    const segs = [];
    ws.forEach(w => { const g = segs[segs.length - 1]; if (g && g.m === w.month) { if (!g.w.includes(w.wom)) g.w.push(w.wom); } else segs.push({ m: w.month, w: [w.wom] }); });
    return segs;
  }
  function monthLabel(ws) { return segments(ws).map(g => MONTHS[g.m]).filter((m, i, a) => a.indexOf(m) === i).join(" / "); }
  function weekLabel(ws) {
    if (!ws.length) return "—";
    return segments(ws).map(g => { const w = [...g.w].sort((a, b) => a - b); return w.length === 1 ? String(w[0]) : (w.every((x, i) => i === 0 || x === w[i - 1] + 1) ? `${w[0]}–${w[w.length - 1]}` : w.join(", ")); }).join(" / ");
  }
  function defaultRemark(r) {
    const m = String(r.meth || "").toLowerCase();
    let x = "a few students were not fully engaged. Way forward: assign group roles and use oral questions";
    if (/experiment|practical|laboratory/.test(m)) x = "a few students needed help with apparatus and recording. Way forward: extra practical time with peer support";
    else if (/ict|simulation/.test(m)) x = "some students could not follow the video on one phone. Way forward: revise using a chalkboard chart";
    else if (/field|trip|guest/.test(m)) x = "some students struggled to link observations to the topic. Way forward: a short follow-up discussion";
    else if (/project|presentation/.test(m)) x = "a few groups did not finish on time. Way forward: a short extension guided by the rubric";
    else if (/problem/.test(m)) x = "a few students made errors in the problems. Way forward: more practice questions corrected together";
    return `The activity has been facilitated and completed. However, ${x}.`;
  }


  // ---------- PDF: scheme of work ----------
  const B = (t, o = {}) => Object.assign({ text: t == null ? "" : String(t) }, o);
  function examLabelFor(form, term) { return term === "I" ? "TERMINAL EXAMINATIONS" : (form === "IV" ? "FORM FOUR NATIONAL EXAMINATIONS (CSEE)" : `FORM ${form} ANNUAL EXAMINATION`); }

  // Full APA reference for a row: textbook with pages, or the syllabus; anything typed by hand is kept as typed
  function fullRef(ref, bookApa, sylApa) {
    const s = String(ref || "").trim();
    if (/^MoEST\b/.test(s)) return sylApa || s;
    const m = s.match(/^TIE \(\d{4}\)(?:,\s*(pp?\.\s*[\d–,\s-]*\d))?$/);
    if (!m || !bookApa) return s;
    const pg = m[1];
    if (!pg) return bookApa;
    return bookApa.includes("(Rev. ed.)") ? bookApa.replace("(Rev. ed.)", `(Rev. ed., ${pg})`) : bookApa.replace(/\. (Tanzania Institute of Education\.)$/, ` (${pg}). $1`);
  }

  // ---------- cover page (scheme of work and log book): government heading, council, school, then the details on the left ----------
  const COVER_GOV = ["THE UNITED REPUBLIC OF TANZANIA", "PRIME MINISTER'S OFFICE", "REGIONAL ADMINISTRATION AND LOCAL GOVERNMENT"];
  function coverContent(ctx, title) {
    const out = [{ text: COVER_GOV.join("\n"), alignment: "center", bold: true, fontSize: 12, lineHeight: 1.25, characterSpacing: 0.6, margin: [0, 34, 0, 0] }];
    if (ctx.council) out.push(B(String(ctx.council).toUpperCase(), { alignment: "center", bold: true, fontSize: 12, characterSpacing: 0.6, margin: [0, 8, 0, 0] }));
    out.push(B(String(ctx.school || "").toUpperCase(), { alignment: "center", bold: true, fontSize: 20, color: "#1D3557", characterSpacing: 1, margin: [0, 8, 0, 0] }));
    if (ctx.region) out.push(B(ctx.region, { alignment: "center", fontSize: 11, color: "#444444", margin: [0, 2, 0, 0] }));
    out.push({ canvas: [{ type: "line", x1: 0, y1: 0, x2: 470, y2: 0, lineWidth: 1.6, lineColor: "#1D3557" }], alignment: "center", margin: [0, 16, 0, 16] });
    out.push(B(title, { alignment: "center", bold: true, fontSize: 32, color: "#1D3557", characterSpacing: 2, margin: [0, 0, 0, 22] }));
    const rows = [["Subject", ctx.subject], ["Form", ctx.formName], ["Year", ctx.year], ["Terms", "Term I and Term II"], ["Subject Teacher", ctx.teacher]]
      .map(([k, v]) => [B(k, { bold: true, color: "#1D3557" }), B(v)]);
    out.push({ table: { widths: [150, 330], body: rows }, fontSize: 13, margin: [150, 0, 0, 0],
      layout: { hLineWidth: (i, node) => (i === 0 ? 0 : 0.5), vLineWidth: () => 0, hLineColor: () => "#C9D0DA", paddingTop: () => 6, paddingBottom: () => 6, paddingLeft: () => 4 },
      pageBreak: "after" });
    return out;
  }
  // a double frame on the cover page only; later pages count from 1
  const coverFrame = (cur, size) => cur === 1 ? { canvas: [
    { type: "rect", x: 28, y: 28, w: size.width - 56, h: size.height - 56, lineWidth: 2.2, lineColor: "#1D3557" },
    { type: "rect", x: 38, y: 38, w: size.width - 76, h: size.height - 76, lineWidth: 0.7, lineColor: "#1D3557" }] } : null;

  function schemeDoc(ctx, pageOf) {
    // ctx: {school, teacher, subject, year, form, ppw, terms:[{name, cal, rows}], references:[], bookApa, syllabusApa}
    // pageOf: {rowId: pageNumber} from a previous layout pass, so merged cells never run across a page break
    pageOf = pageOf || {};
    const DX = [1150, 1150, 1350, 2250, 930, 520, 640, 1200, 1600, 1200, 2220, 1138];
    const avail = 841.89 - 48, sum = DX.reduce((a, b) => a + b, 0);
    const widths = DX.map(x => x * avail / sum - 8.2);
    const H = ["Main Competence", "Specific Competences", "Main Learning Activities", "Specific Learning Activities", "Month", "Week", "No. of Periods",
      "Teaching and Learning Methods", "Teaching and Learning Resources", "Assessment Tools", "References", "Remarks"];
    const content = coverContent(ctx, "SCHEME OF WORK");
    ctx.terms.forEach((term, ti) => {
      const { weeks } = termWeeks(term.cal);
      const pl = place(term.rows, weeks, ctx.ppw);
      const seps = separators(term.cal, weeks, examLabelFor(ctx.form, term.name));
      const seq = []; const sp = [...seps];
      pl.items.forEach(it => { const first = it.ws.length ? it.ws[0].n : Infinity; while (sp.length && first > sp[0].after) seq.push({ sep: sp.shift().text }); seq.push(it); });
      sp.forEach(s => seq.push({ sep: s.text }));
      const keys = ["mc", "sc", "mla", "res"];
      const spans = seq.map(() => ({}));
      keys.forEach((f, fi) => {
        const kf = f === "res" ? ["mc", "sc", "res"] : keys.slice(0, fi + 1);
        const key = i => kf.map(x => seq[i].r[x]).join("|") + "|p" + (pageOf[`t${ti}r${i}`] || 0);
        let i = 0;
        while (i < seq.length) { if (seq[i].sep) { i++; continue; } let j = i + 1; while (j < seq.length && !seq[j].sep && key(j) === key(i)) j++; spans[i][f] = j - i; for (let k = i + 1; k < j; k++) spans[k][f] = 0; i = j; }
      });
      const body = [H.map(h => B(h, { style: "th" }))];
      seq.forEach((it, idx) => {
        if (it.sep) { body.push([B(it.sep, { colSpan: 12, style: "sep", fillColor: "#D9E2F3" }), ...Array(11).fill("")]); return; }
        const r = it.r; const m = f => spans[idx][f] === 0 ? "" : B(r[f], { rowSpan: spans[idx][f] > 1 ? spans[idx][f] : undefined });
        body.push([m("mc"), m("sc"), m("mla"), B(r.act, { id: `t${ti}r${idx}` }), B(it.over ? "—" : it.month, { alignment: "center" }), B(it.over ? "—" : weekLabel(it.ws), { alignment: "center" }),
          B(r.p, { alignment: "center" }), B(r.meth), m("res"), B(r.tool), B(fullRef(r.ref, ctx.bookApa, ctx.syllabusApa)), B(r.remark || "")]);
      });
      content.push(
        B("SCHEME OF WORK", { style: "title", pageBreak: ti > 0 ? "before" : undefined }),
        { columns: [
          { width: "42%", text: [{ text: "Name of School: ", bold: true }, ctx.school] },
          { width: "33%", text: [{ text: "Teacher's Name: ", bold: true }, ctx.teacher] },
          { width: "25%", text: [{ text: "Subject: ", bold: true }, ctx.subject] }], fontSize: 10, margin: [0, 0, 0, 2] },
        { columns: [
          { width: "42%", text: [{ text: "Year: ", bold: true }, String(ctx.year)] },
          { width: "33%", text: [{ text: "Term: ", bold: true }, term.name] },
          { width: "25%", text: [{ text: "Form: ", bold: true }, ctx.formName] }], fontSize: 10, margin: [0, 0, 0, 6] },
        { table: { headerRows: 1, dontBreakRows: true, widths, body }, layout: { hLineWidth: () => 0.5, vLineWidth: () => 0.5, paddingLeft: () => 3, paddingRight: () => 3, paddingTop: () => 2, paddingBottom: () => 2 } });
    });
    if (ctx.references && ctx.references.length) {
      content.push(B("References", { bold: true, fontSize: 10, margin: [0, 12, 0, 4] }));
      ctx.references.forEach(t => content.push(B(t, { fontSize: 9, margin: [18, 0, 0, 3] })));
    }
    return {
      pageSize: "A4", pageOrientation: "landscape", pageMargins: [24, 24, 24, 28],
      footer: (cur) => cur === 1 ? null : B(`${ctx.subject} Form ${ctx.formName} Scheme of Work ${ctx.year} – page ${cur - 1}`, { alignment: "center", fontSize: 7, margin: [0, 8, 0, 0] }),
      background: coverFrame,
      defaultStyle: { fontSize: 7.2, lineHeight: 1.05 },
      styles: { title: { fontSize: 14, bold: true, alignment: "center", margin: [0, 0, 0, 6] }, th: { bold: true, color: "#FFFFFF", fillColor: "#2F5597", alignment: "center", fontSize: 7.2 }, sep: { bold: true, alignment: "center" } },
      content,
    };
  }

  // Lay the document out, note the page of every row, and rebuild until merged cells stop at each page end
  async function stable(build, layout) {
    // Cuts only accumulate (a row once found at the top of a page always starts a new merge group),
    // so the passes cannot swing between two layouts; stop when no merge group crosses a page.
    const cuts = new Set(); let segs = {};
    for (let pass = 0; pass < 25; pass++) {
      const doc = build(segs), seen = {}, order = [];
      doc.pageBreakBefore = node => { if (node.id && node.startPosition && !(node.id in seen)) { seen[node.id] = node.startPosition.pageNumber; order.push(node.id); } return false; };
      await layout(doc);
      let added = false;
      for (let i = 1; i < order.length; i++) if (seen[order[i]] !== seen[order[i - 1]] && !cuts.has(order[i])) { cuts.add(order[i]); added = true; }
      let s = 0; segs = {}; order.forEach(id => { if (cuts.has(id)) s++; segs[id] = s + 1; });
      if (!added) break;
    }
    return build(segs);
  }
  const schemeDocStable = (ctx, layout) => stable(p => schemeDoc(ctx, p), layout);
  const logbookDocStable = (ctx, layout) => stable(p => logbookDoc(ctx, p), layout);

  // ---------- PDF: subject log book ----------
  function logbookDoc(ctx, pageOf) {
    // One row per specific learning activity; Main and Specific Competence cells merge within a page only
    pageOf = pageOf || {};
    const DX = [450, 900, 600, 1500, 1700, 3000, 1000, 1000, 1200, 1800, 2248];
    const avail = 841.89 - 48, sum = DX.reduce((a, b) => a + b, 0);
    const widths = DX.map(x => x * avail / sum - 8.2);
    const th = (t, o = {}) => B(t, Object.assign({ bold: true, alignment: "center", fillColor: "#D9E2F3" }, o));
    const body = [
      [th("S/n", { rowSpan: 2 }), th("Month", { rowSpan: 2 }), th("Week", { rowSpan: 2 }), th("Main Competence", { rowSpan: 2 }), th("Specific Competence", { rowSpan: 2 }),
        th("Specific Learning Activities", { rowSpan: 2 }), th("Date", { colSpan: 2 }), "",
        th("Subject teacher signature", { rowSpan: 2 }), th("Head of department Comments & Sign", { rowSpan: 2 }), th("Head of school Comments & Sign", { rowSpan: 2 })],
      ["", "", "", "", "", "", th("Started"), th("Completed"), "", "", ""]];
    let sn = 0; const termRows = new Set();
    ctx.terms.forEach((term, ti) => {
      termRows.add(body.length);
      body.push([B(`TERM ${term.name}`, { colSpan: 11, bold: true, alignment: "center", fillColor: "#F2F2F2" }), ...Array(10).fill("")]);
      const { weeks } = termWeeks(term.cal);
      const items = place(term.rows, weeks, ctx.ppw).items;
      const id = i => `lt${ti}r${i}`;
      const spans = items.map(() => ({}));
      [["mc"], ["mc", "sc"]].forEach((fs, k) => {
        const f = fs[fs.length - 1], key = i => fs.map(x => items[i].r[x]).join("|") + "|p" + (pageOf[id(i)] || 0);
        let i = 0;
        while (i < items.length) { let j = i + 1; while (j < items.length && key(j) === key(i)) j++; spans[i][f] = j - i; for (let q = i + 1; q < j; q++) spans[q][f] = 0; i = j; }
      });
      items.forEach((it, i) => {
        sn++;
        const m = f => spans[i][f] === 0 ? "" : B(it.r[f], { rowSpan: spans[i][f] > 1 ? spans[i][f] : undefined });
        body.push([B(sn, { alignment: "center", id: id(i) }), B(it.over ? "—" : (it.month || "—")), B(it.over ? "—" : weekLabel(it.ws), { alignment: "center" }),
          m("mc"), m("sc"), B(it.r.act), "", "", "", "", ""]);
      });
    });
    return {
      pageSize: "A4", pageOrientation: "landscape", pageMargins: [24, 24, 24, 28],
      footer: (cur) => cur === 1 ? null : B(`${ctx.subject} Form ${ctx.formName} Subject Log Book ${ctx.year} – page ${cur - 1}`, { alignment: "center", fontSize: 7, margin: [0, 8, 0, 0] }),
      background: coverFrame,
      defaultStyle: { fontSize: 8.5 },
      content: [
        ...coverContent(ctx, "SUBJECT LOG BOOK"),
        B("SUBJECT LOG BOOK", { fontSize: 14, bold: true, alignment: "center", margin: [0, 0, 0, 4] }),
        { text: [{ text: "NAME OF SCHOOL: ", bold: true }, ctx.school.toUpperCase()], alignment: "center", fontSize: 11, margin: [0, 0, 0, 4] },
        { columns: [
          { width: "20%", text: [{ text: "SUBJECT: ", bold: true }, ctx.subject] },
          { width: "20%", text: [{ text: "CLASS/FORM: ", bold: true }, `Form ${ctx.formName}`] },
          { width: "15%", text: [{ text: "YEAR: ", bold: true }, String(ctx.year)] },
          { width: "45%", text: [{ text: "TEACHER'S NAME: ", bold: true }, ctx.teacher] }], fontSize: 9.5, margin: [0, 0, 0, 6] },
        { table: { headerRows: 2, dontBreakRows: true, widths, heights: (i) => (i > 1 && !termRows.has(i)) ? 28 : undefined, body }, layout: { hLineWidth: () => 0.5, vLineWidth: () => 0.5 } },
      ],
    };
  }

  // ---------- PDF: lesson plan ----------
  function lessonDoc(L) {
    // Layout follows the TIE example lesson plan: details on page 1, teaching and learning process and remarks on page 2
    const n = v => (v === "" || v == null) ? "" : String(v);
    const tot = (a, b) => (a === "" || b === "" || a == null || b == null) ? "" : String(Number(a) + Number(b));
    const s = L.students || {};
    const line = (k, v, o = {}) => ({ text: [{ text: k + ": ", bold: true }, String(v == null ? "" : v)], margin: [0, 0, 0, o.gap == null ? 7 : o.gap], alignment: o.align });
    const cell = (t, o = {}) => B(t, Object.assign({ alignment: "center" }, o));
    const hd = t => cell(t, { bold: true });
    const clean = x => String(x).replace(/[↔⇔]/g, "–").replace(/[→⇒]/g, "->").replace(/[←⇐]/g, "<-");
    const list = arr => ({ stack: (arr || []).filter(x => String(x).trim()).map(x => B(clean(x), { margin: [0, 0, 0, 2] })) });
    const thin = { hLineWidth: () => 0.6, vLineWidth: () => 0.6, paddingTop: () => 2, paddingBottom: () => 2 };
    return {
      pageSize: "A4", pageMargins: [40, 40, 40, 36], defaultStyle: { fontSize: 11, lineHeight: 1.15 },
      content: [
        B("LESSON PLAN", { fontSize: 13, bold: true, alignment: "center", margin: [0, 0, 0, 10] }),
        line("Teacher's Name", L.teacher, { align: "center", gap: 4 }),
        line("Subject", L.subject, { align: "center", gap: 22 }),
        line("Name of School", L.school), line("Class", L.class), line("Time", L.time), line("Date", L.dateText, { gap: 18 }),
        { margin: [40, 0, 40, 20], table: { widths: Array(6).fill("*"), body: [
          [hd("Number of Pupils"), {}, {}, {}, {}, {}].map((c, i) => i === 0 ? Object.assign(c, { colSpan: 6 }) : ""),
          [Object.assign(hd("Registered"), { colSpan: 3 }), "", "", Object.assign(hd("Present"), { colSpan: 3 }), "", ""],
          ["Girls", "Boys", "Total", "Girls", "Boys", "Total"].map(hd),
          [cell(n(s.rg), { bold: true }), cell(n(s.rb), { bold: true }), cell(tot(s.rg, s.rb), { bold: true }), cell(n(s.pg), { bold: true }), cell(n(s.pb), { bold: true }), cell(tot(s.pg, s.pb), { bold: true })],
        ] }, layout: thin },
        line("Main Competence", L.mc, { gap: 9 }), line("Specific Competence", L.sc, { gap: 9 }), line("Main Activity", L.mla, { gap: 9 }),
        line("Specific Activities", L.act, { gap: 9 }), line("Teaching and Learning Resources", L.resources, { gap: 9 }), line("References", L.references),
        B("Teaching and Learning Process", { bold: true, fontSize: 12, alignment: "center", pageBreak: "before", margin: [0, 0, 0, 8] }),
        { table: { headerRows: 1, dontBreakRows: true, widths: [68, 40, "*", "*", 118], body: [
          ["Stage", "Time\n(Minutes)", "Teaching Activities", "Learning Activities", "Assessment Criteria"].map(hd),
          ...(L.stages || []).map(st => [B(st.name, { margin: [0, 2, 0, 0] }), cell(n(st.time)), list(st.teaching), list(st.learning), list(st.criteria)])] },
          layout: { hLineWidth: () => 0.6, vLineWidth: () => 0.6, paddingTop: () => 2, paddingBottom: () => 2 }, fontSize: 9, lineHeight: 1.02 },
        { margin: [0, 14, 0, 0], text: [{ text: "Remarks: ", bold: true }, L.remarks && L.remarks.trim() ? L.remarks : "……………………………………………………………………………………………………………………………………………"] },
      ],
    };
  }


  const api = { MONTHS, parse, fmt, iso, termWeeks, separators, place, weekLabel, monthLabel, defaultRemark, fullRef, schemeDocStable, logbookDocStable, schemeDoc, logbookDoc, lessonDoc, examLabelFor };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Core = api;
})(typeof window !== "undefined" ? window : globalThis);
