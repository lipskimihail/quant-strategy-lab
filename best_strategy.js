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
export { decideSignal };
