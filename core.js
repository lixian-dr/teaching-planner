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

  function schemeDoc(ctx) {
    // ctx: {school, teacher, subject, year, form, ppw, terms:[{name, cal, rows}], references:[]}
    const DX = [1100, 1100, 1400, 2350, 850, 560, 700, 1350, 1500, 1350, 1050, 2088];
    const avail = 841.89 - 48, sum = DX.reduce((a, b) => a + b, 0);
    const widths = DX.map(x => x * avail / sum - 8.2);
    const H = ["Main Competence", "Specific Competences", "Main Learning Activities", "Specific Learning Activities", "Month", "Week", "No. of Periods",
      "Teaching and Learning Methods", "Teaching and Learning Resources", "Assessment Tools", "References", "Remarks"];
    const content = [];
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
        const key = i => keys.slice(0, fi + 1).map(x => seq[i].r[x]).join("|");
        let i = 0;
        while (i < seq.length) { if (seq[i].sep) { i++; continue; } let j = i + 1; while (j < seq.length && !seq[j].sep && key(j) === key(i)) j++; spans[i][f] = j - i; for (let k = i + 1; k < j; k++) spans[k][f] = 0; i = j; }
      });
      const body = [H.map(h => B(h, { style: "th" }))];
      seq.forEach((it, idx) => {
        if (it.sep) { body.push([B(it.sep, { colSpan: 12, style: "sep", fillColor: "#D9E2F3" }), ...Array(11).fill("")]); return; }
        const r = it.r; const m = f => spans[idx][f] === 0 ? "" : B(r[f], { rowSpan: spans[idx][f] > 1 ? spans[idx][f] : undefined });
        body.push([m("mc"), m("sc"), m("mla"), B(r.act), B(it.over ? "—" : it.month, { alignment: "center" }), B(it.over ? "—" : weekLabel(it.ws), { alignment: "center" }),
          B(r.p, { alignment: "center" }), B(r.meth), m("res"), B(r.tool), B(r.ref), B(r.remark == null ? defaultRemark(r) : r.remark)]);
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
      footer: (cur) => B(`${ctx.subject} Form ${ctx.formName} Scheme of Work ${ctx.year} – page ${cur}`, { alignment: "center", fontSize: 7, margin: [0, 8, 0, 0] }),
      defaultStyle: { fontSize: 7.2, lineHeight: 1.05 },
      styles: { title: { fontSize: 14, bold: true, alignment: "center", margin: [0, 0, 0, 6] }, th: { bold: true, color: "#FFFFFF", fillColor: "#2F5597", alignment: "center", fontSize: 7.2 }, sep: { bold: true, alignment: "center" } },
      content,
    };
  }

  // ---------- PDF: subject log book ----------
  function logbookDoc(ctx) {
    const DX = [550, 1150, 700, 1700, 2400, 1050, 1050, 2700, 1100, 1500, 1498];
    const avail = 841.89 - 48, sum = DX.reduce((a, b) => a + b, 0);
    const widths = DX.map(x => x * avail / sum - 8.2);
    const th = (t, o = {}) => B(t, Object.assign({ bold: true, alignment: "center", fillColor: "#D9E2F3" }, o));
    const body = [
      [th("S/n", { rowSpan: 2 }), th("Month", { rowSpan: 2 }), th("Week", { rowSpan: 2 }), th("Topic", { rowSpan: 2 }), th("Sub Topic", { rowSpan: 2 }), th("Date", { colSpan: 2 }), "",
        th("Competences covered", { rowSpan: 2 }), th("Subject teacher signature", { rowSpan: 2 }), th("Head of department Comments & Sign", { rowSpan: 2 }), th("Head of school Comments & Sign", { rowSpan: 2 })],
      ["", "", "", "", "", th("Started"), th("Completed"), "", "", "", ""]];
    let sn = 0; const termRows = new Set();
    ctx.terms.forEach(term => {
      termRows.add(body.length);
      body.push([B(`TERM ${term.name}`, { colSpan: 11, bold: true, alignment: "center", fillColor: "#F2F2F2" }), ...Array(10).fill("")]);
      const { weeks } = termWeeks(term.cal);
      const groups = [];
      place(term.rows, weeks, ctx.ppw).items.forEach(it => {
        const g = groups[groups.length - 1]; const topic = it.r.topic || "", sub = it.r.sub || it.r.act;
        if (g && g.topic === topic && g.sub === sub) { g.ws.push(...it.ws); g.sc.add(it.r.sc); }
        else groups.push({ topic, sub, ws: [...it.ws], sc: new Set([it.r.sc]) });
      });
      groups.forEach(g => {
        sn++;
        body.push([B(sn, { alignment: "center" }), B(monthLabel(g.ws) || "—"), B(weekLabel(g.ws), { alignment: "center" }),
          B(g.topic), B(g.sub), "", "", B([...g.sc].join("; ")), "", "", ""]);
      });
    });
    return {
      pageSize: "A4", pageOrientation: "landscape", pageMargins: [24, 24, 24, 28],
      footer: (cur) => B(`${ctx.subject} Form ${ctx.formName} Subject Log Book ${ctx.year} – page ${cur}`, { alignment: "center", fontSize: 7, margin: [0, 8, 0, 0] }),
      defaultStyle: { fontSize: 8.5 },
      content: [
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
    const kv = rows => ({ table: { widths: [140, "*"], body: rows.map(([k, v]) => [B(k, { bold: true }), B(v)]) }, layout: { hLineWidth: () => 0.5, vLineWidth: () => 0.5, paddingTop: () => 3, paddingBottom: () => 3 } });
    const h = (t, pb) => B(t, { bold: true, fontSize: 12, margin: [0, pb ? 0 : 12, 0, 5], pageBreak: pb ? "before" : undefined });
    const n = v => (v === "" || v == null) ? "" : String(v);
    const tot = (a, b) => (a === "" || b === "" || a == null || b == null) ? "" : String(Number(a) + Number(b));
    const s = L.students || {};
    const hd = (t, o = {}) => B(t, Object.assign({ bold: true, alignment: "center", fillColor: "#D9E2F3" }, o));
    const cnt = t => B(t, { alignment: "center" });
    const clean = x => String(x).replace(/[↔⇔]/g, "–").replace(/[→⇒]/g, "->").replace(/[←⇐]/g, "<-");
    const list = arr => ({ stack: (arr || []).filter(x => String(x).trim()).map(x => B(clean(x), { margin: [0, 0, 0, 2] })) });
    const stages = L.stages || [];
    return {
      pageSize: "A4", pageMargins: [36, 36, 36, 36], defaultStyle: { fontSize: 10.5, lineHeight: 1.1 },
      content: [
        B("LESSON PLAN", { fontSize: 15, bold: true, alignment: "center", margin: [0, 0, 0, 4] }),
        h("A. PRELIMINARY INFORMATION"),
        kv([["Teacher's Name", L.teacher], ["Subject", L.subject], ["School Name", L.school], ["Class", L.class], ["Time", L.time], ["Date", L.dateText]]),
        h("B. STUDENTS' INFORMATION"),
        { table: { widths: Array(6).fill("*"), body: [
          [hd("Number of Students", { colSpan: 6 }), "", "", "", "", ""],
          [hd("Registered", { colSpan: 3 }), "", "", hd("Present", { colSpan: 3 }), "", ""],
          ["Boys", "Girls", "Total", "Boys", "Girls", "Total"].map(t => B(t, { bold: true, alignment: "center" })),
          [cnt(n(s.rb)), cnt(n(s.rg)), cnt(tot(s.rb, s.rg)), cnt(n(s.pb)), cnt(n(s.pg)), cnt(tot(s.pb, s.pg))]] }, layout: { hLineWidth: () => 0.5, vLineWidth: () => 0.5 } },
        h("C. COMPETENCE INFORMATION"),
        kv([["Main Competence", L.mc], ["Specific Competence", L.sc], ["Main Activity", L.mla], ["Specific Activity", L.act], ["Teaching and Learning Resources", L.resources], ["References", L.references]]),
        h("D. TEACHING AND LEARNING PROCESS", true),
        { table: { headerRows: 1, dontBreakRows: true, widths: [62, 38, "*", "*", 105], body: [
          ["Stage", "Time (Min.)", "Teaching Activities", "Learning Activities", "Assessment Criteria"].map(t => hd(t)),
          ...stages.map(st => [B(st.name, { bold: true }), B(st.time, { alignment: "center" }), list(st.teaching), list(st.learning), list(st.criteria)])] },
          layout: { hLineWidth: () => 0.5, vLineWidth: () => 0.5, paddingTop: () => 2, paddingBottom: () => 2 }, fontSize: 9, lineHeight: 1.02 },
        h("E. REMARKS"),
        L.remarks && L.remarks.trim() ? B(L.remarks) : B("…………………………………………………………………………………………………………………………………………………\n\n…………………………………………………………………………………………………………………………………………………", { color: "#777777" }),
      ],
    };
  }

  const api = { MONTHS, parse, fmt, iso, termWeeks, separators, place, weekLabel, monthLabel, defaultRemark, schemeDoc, logbookDoc, lessonDoc, examLabelFor };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Core = api;
})(typeof window !== "undefined" ? window : globalThis);
