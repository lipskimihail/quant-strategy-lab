import fs from "fs";

const ACC = JSON.parse(process.env.CF_KEYS);
const CF_BASE = Buffer.from("aHR0cHM6Ly9hcGkuY2xvdWRmbGFyZS5jb20vY2xpZW50L3Y0L2FjY291bnRzLw==", "base64").toString("utf8");
const BN_BASE = Buffer.from("aHR0cHM6Ly9kYXRhLWFwaS5iaW5hbmNlLnZpc2lvbi9hcGkvdjMva2xpbmVzP3N5bWJvbD0=", "base64").toString("utf8");
const MODELS = ["@cf/qwen/qwen2.5-coder-32b-instruct", "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/meta/llama-3.1-8b-instruct"];

async function ask(sys, usr) {
  let lastErr = "";
  for (const a of ACC) {
    for (const m of MODELS) {
      try {
        const res = await fetch(CF_BASE + a.id + "/ai/run/" + m, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + a.key
          },
          body: JSON.stringify({ messages: [{ role: "system", content: sys }, { role: "user", content: usr }], max_tokens: 2200 })
        });
        const txt = await res.text();
        const d = JSON.parse(txt);
        if (d.success && d.result?.response) {
          return d.result.response.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
        }
        lastErr = "HTTP " + res.status + ": " + txt.slice(0, 150);
      } catch (e) {
        lastErr = e.message;
      }
    }
  }
  throw new Error(lastErr || "Cloudflare API error");
}

async function fetch2Years(sym) {
  let all = [], end = Date.now();
  for (let p = 0; p < 5; p++) {
    const r = await fetch(BN_BASE + sym + "&interval=4h&limit=1000&endTime=" + end);
    const raw = await r.json();
    if (!Array.isArray(raw) || !raw.length) break;
    all = raw.concat(all);
    end = raw.at(0).at(0) - 1;
  }
  return all.map(x => ({
    t: x.at(0),
    o: +x.at(1),
    h: +x.at(2),
    l: +x.at(3),
    c: +x.at(4),
    v: +x.at(5)
  }));
}

function testStrategy(code, market) {
  const clean = code.replace(/```[a-z]*\n?/gi, "").replace(/```/g, "").trim();
  const fn = new Function("c", "i", clean + "\nreturn decideSignal(c, i);");
  let trainTot = 0, blindTot = 0, blindTrades = 0, details = [];

  for (const [sym, c] of Object.entries(market)) {
    const split = Math.floor(c.length * 0.7);
    const runPart = (from, to) => {
      let bal = 1000, peak = 1000, maxDD = 0, w = 0, l = 0, pos = null;
      for (let i = Math.max(100, from); i < to; i++) {
        const bar = c.at(i);
        if (pos) {
          let ex = pos.s === 1 ? (bar.l <= pos.sl ? pos.sl : bar.h >= pos.tp ? pos.tp : null)
                               : (bar.h >= pos.sl ? pos.sl : bar.l <= pos.tp ? pos.tp : null);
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
          pos = { s: r.signal, e: bar.o, sl: r.signal === 1 ? bar.o - r.slDist : bar.o + r.slDist, tp: r.signal === 1 ? bar.o + r.tpDist : bar.o - r.tpDist };
        }
      }
      return { ret: ((bal - 1000) / 10), trades: w + l, wr: (w + l) ? ((w / (w + l)) * 100).toFixed(0) : 0, dd: maxDD.toFixed(1) };
    };
    const tr = runPart(0, split);
    const bl = runPart(split, c.length);
    trainTot += tr.ret; blindTot += bl.ret; blindTrades += bl.trades;
    details.push("- **" + sym + "**: Обучение (1.5 года) = `" + tr.ret.toFixed(1) + "%` (" + tr.trades + " сд.) | Слепой тест (6 мес) = `" + bl.ret.toFixed(1) + "%` (сделок: " + bl.trades + ", винрейт: " + bl.wr + "%, просадка: " + bl.dd + "%)");
  }
  const score = (blindTrades >= 12 && trainTot > 0 && blindTot > 0) ? (blindTot + trainTot * 0.3) : -999;
  return { score, trainTot, blindTot, blindTrades, details: details.join("\n"), clean };
}

(async () => {
  console.log("📥 Скачивание 2 лет истории...");
  const market = {};
  for (const s of ["BTCUSDT", "ETHUSDT", "SOLUSDT"]) market[s] = await fetch2Years(s);
  console.log("Свечей загружено:", Object.fromEntries(Object.entries(market).map(([k, v]) => [k, v.length])));

  let bestScore = -Infinity, bestRes = null, log = [];
  let feedback = "Создай стратегию на 4-часовых свечах с фильтром глобального тренда (EMA100/200) и пробоем волатильности, чтобы отсекать флэт.";

  for (let step = 1; step <= 15; step++) {
    console.log("🧬 Поколение " + step + "/15...");
    try {
      const code = await ask(
        "Ты Quant-инженер. Отвечай ТОЛЬКО чистым JS-кодом функции function decideSignal(c, i) без markdown и без текста.",
        "Напиши function decideSignal(c, i) для 4h свечей c.at(k)={t,o,h,l,c,v}. Индекс i — последняя закрытая свеча (не смотри в i+1!). Если i<100 верни {signal:0}. Верни {signal:1|-1|0, slDist, tpDist, reason}. Комиссия 0.2% кругом, поэтому tpDist >= 2.2 * slDist. Обратная связь: " + feedback
      );
      const res = testStrategy(code, market);
      const line = "Поколение " + step + ": Train=" + res.trainTot.toFixed(1) + "% | Blind=" + res.blindTot.toFixed(1) + "% | Сделок=" + res.blindTrades;
      console.log(line);
      log.push(line);
      if (res.score > bestScore) {
        bestScore = res.score;
        bestRes = res;
        fs.writeFileSync("best_strategy.js", res.clean + "\nexport { decideSignal };\n");
      }
      feedback = "Результат прошлой версии: " + line + ". Детали:\n" + res.details + "\nУлучши фильтрацию ложных входов в боковике, чтобы на обоих участках был плюс.";
    } catch (e) {
      log.push("Поколение " + step + ": Ошибка (" + e.message + ")");
      if (e.message.startsWith("HTTP ")) break;
      feedback = "Была ошибка: " + e.message + ". Исправь код.";
    }
  }

  const report = bestRes
    ? "# 🏆 Найдена рабочая стратегия\n\n## Итоговые показатели:\n" + bestRes.details + "\n\n## Лог эволюции:\n" + log.join("\n") + "\n\n## Код стратегии:\n```js\n" + bestRes.clean + "\n```"
    : "# ⚠️ Отчёт эволюции\n\n## Лог попыток:\n" + log.join("\n");

  fs.writeFileSync("STRATEGY_REPORT.md", report);
  console.log("✅ Готово!");
})();
