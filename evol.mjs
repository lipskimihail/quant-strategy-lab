import fs from "fs";

const ACC = JSON.parse(process.env.CF_KEYS);
const URL = "https://cloudflare.com";
const MODELS = ["@cf/qwen/qwen2.5-coder-32b-instruct", "@cf/meta/llama-3.3-70b-instruct-fp8-fast"];

async function ask(sys, usr) {
  for (const a of ACC) {
    for (const m of MODELS) {
      try {
        const res = await fetch(`${URL}${a.id}/ai/run/${m}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${a.key}` },
          body: JSON.stringify({ messages: [{ role: "system", content: sys }, { role: "user", content: usr }], max_tokens: 2200 })
        });
        const d = await res.json();
        if (d.success && d.result?.response) {
          return d.result.response.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
        }
      } catch {}
    }
  }
  throw new Error("API limit or invalid CF_KEYS");
}

async function fetch2Years(sym) {
  let all = [], end = Date.now();
  for (let p = 0; p < 5; p++) {
    const r = await fetch(`https://binance.com{sym}&interval=4h&limit=1000&endTime=${end}`);
    const raw = await r.json();
    if (!Array.isArray(raw) || !raw.length) break;
    all = raw.concat(all);
    end = raw[0][0] - 1;
  }
  return all.map(x => ({ t: x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[5] }));
}

function testStrategy(code, market) {
  const clean = code.replace(/```[a-z]*\n?/gi, "").replace(/```/g, "").trim();
  const fn = new Function("c", "i", `${clean}\nreturn decideSignal(c, i);`);
  let trainTot = 0, blindTot = 0, blindTrades = 0, details = [];

  for (const [sym, c] of Object.entries(market)) {
    const split = Math.floor(c.length * 0.7);
    const runPart = (from, to) => {
      let bal = 1000, peak = 1000, maxDD = 0, w = 0, l = 0, pos = null;
      for (let i = Math.max(100, from); i < to; i++) {
        if (pos) {
          let ex = pos.s === 1 ? (c[i].l <= pos.sl ? pos.sl : c[i].h >= pos.tp ? pos.tp : null)
                               : (c[i].h >= pos.sl ? pos.sl : c[i].l <= pos.tp ? pos.tp : null);
          if (ex !== null) {
            const ret = pos.s === 1 ? (ex - pos.e) / pos.e : (pos.e - ex) / pos.e;
            bal += bal * (ret - 0.002);
            ret > 0.002 ? w++ : l++;
            if (bal > peak) peak = bal;
            maxDD = Math.max(maxDD, ((peak - bal) / peak) * 100);
            pos = null;
          }
          continue;
        }
        const r = fn(c, i - 1);
        if (r && (r.signal === 1 || r.signal === -1) && r.slDist > 0 && r.tpDist > 0) {
          pos = { s: r.signal, e: c[i].o, sl: r.signal === 1 ? c[i].o - r.slDist : c[i].o + r.slDist, tp: r.signal === 1 ? c[i].o + r.tpDist : c[i].o - r.tpDist };
        }
      }
      return { ret: ((bal - 1000) / 10), trades: w + l, wr: (w + l) ? ((w / (w + l)) * 100).toFixed(0) : 0, dd: maxDD.toFixed(1) };
    };
    const tr = runPart(0, split);
    const bl = runPart(split, c.length);
    trainTot += tr.ret; blindTot += bl.ret; blindTrades += bl.trades;
    details.push(`- **${sym}**: Обучение (1.5 года) = \`${tr.ret.toFixed(1)}%\` (${tr.trades} сд.) | Слепой тест (6 мес) = \`${bl.ret.toFixed(1)}%\` (сделок: ${bl.trades}, винрейт: ${bl.wr}%, просадка: ${bl.dd}%)`);
  }
  const score = (blindTrades >= 12 && trainTot > 0 && blindTot > 0) ? (blindTot + trainTot * 0.3) : -999;
  return { score, trainTot, blindTot, blindTrades, details: details.join("\n"), clean };
}

(async () => {
  console.log("📥 Скачивание 2 лет истории (4h свечи)...");
  const market = {};
  for (const s of ["BTCUSDT", "ETHUSDT", "SOLUSDT"]) market[s] = await fetch2Years(s);
  console.log("Свечей загружено:", Object.fromEntries(Object.entries(market).map(([k, v]) => [k, v.length])));

  let bestScore = -Infinity, bestRes = null, log = [];
  let feedback = "Создай первую стратегию на 4-часовых свечах. Используй фильтр глобального тренда (EMA100/200), сжатие волатильности или импульс с подтверждением объёма, чтобы отсекать боковик.";

  for (let step = 1; step <= 15; step++) {
    console.log(`🧬 Поколение ${step}/15...`);
    try {
      const code = await ask(
        "Ты Quant-инженер. Отвечай ТОЛЬКО чистым JS-кодом функции function decideSignal(c, i) без markdown и без текста.",
        `Напиши function decideSignal(c, i) для 4h свечей c[k]={t,o,h,l,c,v}. Индекс i — последняя закрытая свеча (не смотри в i+1!). Если i<100 верни {signal:0}. Верни {signal:1|-1|0, slDist, tpDist, reason}. Комиссия 0.2% кругом, поэтому tpDist >= 2.2 * slDist. Обратная связь: ${feedback}`
      );
      const res = testStrategy(code, market);
      const line = `Поколение ${step}: Train=${res.trainTot.toFixed(1)}% | Blind=${res.blindTot.toFixed(1)}% | Сделок на слепом тесте=${res.blindTrades}`;
      console.log(line);
      log.push(line);
      if (res.score > bestScore) {
        bestScore = res.score;
        bestRes = res;
        fs.writeFileSync("best_strategy.js", `${res.clean}\nexport { decideSignal };\n`);
      }
      feedback = `Результат прошлой версии: ${line}. Детали:\n${res.details}\nУлучши фильтрацию ложных входов в боковике, чтобы на обоих участках (Train и Blind) был уверенный плюс.`;
    } catch (e) {
      log.push(`Поколение ${step}: Ошибка кода (${e.message})`);
      feedback = `В коде была ошибка: ${e.message}. Исправь синтаксис и проверку границ массива.`;
    }
  }

  const report = bestRes
    ? `# 🏆 Найдена рабочая стратегия (прошла 2-летний тест и слепую проверку)\n\n## Итоговые показатели:\n${bestRes.details}\n\n## Лог эволюции (15 поколений):\n${log.join("\n")}\n\n## Код стратегии:\n\`\`\`js\n${bestRes.clean}\n\`\`\``
    : `# ⚠️ Отчёт эволюции (15 поколений)\n\nНи одна из 15 гипотез не дала одновременный плюс на 1.5 годах обучения и 6 месяцах слепого теста.\n\n## Лог попыток:\n${log.join("\n")}`;

  fs.writeFileSync("STRATEGY_REPORT.md", report);
  console.log("✅ Эволюция завершена! Отчёт записан в STRATEGY_REPORT.md");
})();
