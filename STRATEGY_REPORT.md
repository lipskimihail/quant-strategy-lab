# 🏆 Найдена рабочая стратегия

## Итоговые показатели:
- **BTCUSDT**: Обучение (1.5 года) = `-0.5%` (11 сд.) | Слепой тест (6 мес) = `-6.7%` (сделок: 6, винрейт: 17%, просадка: 7.8%)
- **ETHUSDT**: Обучение (1.5 года) = `4.2%` (12 сд.) | Слепой тест (6 мес) = `22.2%` (сделок: 5, винрейт: 80%, просадка: 3.0%)
- **SOLUSDT**: Обучение (1.5 года) = `10.9%` (7 сд.) | Слепой тест (6 мес) = `1.9%` (сделок: 2, винрейт: 50%, просадка: 3.3%)

## Лог эволюции:
Поколение 1: Train=99.6% | Blind=-43.3% | Сделок=222
Поколение 2: Train=14.5% | Blind=17.4% | Сделок=13
Поколение 3: Train=-75.6% | Blind=-81.0% | Сделок=130
Поколение 4: Train=2.2% | Blind=-56.1% | Сделок=72
Поколение 5: Train=-99.6% | Blind=-48.5% | Сделок=264
Поколение 6: Train=-51.6% | Blind=-81.6% | Сделок=117
Поколение 7: Train=-55.1% | Blind=-12.6% | Сделок=65
Поколение 8: Train=55.1% | Blind=-32.3% | Сделок=162
Поколение 9: Train=-29.4% | Blind=-63.7% | Сделок=92
Поколение 10: Train=-33.2% | Blind=-17.1% | Сделок=43
Поколение 11: Train=-80.5% | Blind=-25.0% | Сделок=86
Поколение 12: Train=-80.5% | Blind=-25.0% | Сделок=86
Поколение 13: Train=-85.4% | Blind=62.2% | Сделок=302
Поколение 14: Train=-86.0% | Blind=-68.4% | Сделок=181
Поколение 15: Train=0.0% | Blind=0.0% | Сделок=0

## Код стратегии:
```js
function decideSignal(c, i) {
    if (i < 100) return { signal: 0 };

    const atrPeriod = 14;
    const atrValues = [];
    let sumTR = 0;

    for (let j = i - atrPeriod + 1; j <= i; j++) {
        const highLow = c.at(j).h - c.at(j).l;
        const highClose = Math.abs(c.at(j).h - c.at(j - 1).c);
        const lowClose = Math.abs(c.at(j).l - c.at(j - 1).c);
        const tr = Math.max(highLow, highClose, lowClose);
        sumTR += tr;
    }

    const atr = sumTR / atrPeriod;
    const slDist = atr * 2;
    const tpDist = atr * 4.4;

    const shortMA = (c.at(i).c + c.at(i - 1).c + c.at(i - 2).c) / 3;
    const longMA = (c.at(i - 5).c + c.at(i - 6).c + c.at(i - 7).c + c.at(i - 8).c + c.at(i - 9).c + c.at(i - 10).c + c.at(i - 11).c + c.at(i - 12).c + c.at(i - 13).c + c.at(i - 14).c) / 10;

    const isBullish = shortMA > longMA && c.at(i).c > c.at(i - 1).c;
    const isBearish = shortMA < longMA && c.at(i).c < c.at(i - 1).c;

    let signal = 0;
    let reason = '';

    if (isBullish) {
        const upperBB = shortMA + 2 * atr;
        if (c.at(i).c > upperBB) {
            signal = 1;
            reason = 'Bullish Breakout';
        }
    } else if (isBearish) {
        const lowerBB = shortMA - 2 * atr;
        if (c.at(i).c < lowerBB) {
            signal = -1;
            reason = 'Bearish Breakout';
        }
    }

    return { signal, slDist, tpDist, reason };
}
```