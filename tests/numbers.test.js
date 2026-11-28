// Uitvoeren met: node tests/numbers.test.js
const assert = require('assert');
const { lastNumber } = require('../numbers.js');

const cases = [
  ['12', 12],
  ['12.', 12],
  ['twaalf', 12],
  ['Twaalf', 12],
  ['één', 1],
  ['een', 1],
  ['nul', 0],
  ['tien', 10],
  ['vierentwintig', 24],
  ['tweeëntwintig', 22],
  ['drieëndertig', 33],
  ['vier en twintig', 24],
  ['zesendertig', 36],
  ['achtenveertig', 48],
  ['negenentachtig', 89],
  ['honderd', 100],
  ['100', 100],
  ['drie keer vier is twaalf', 12],
  ['3 keer 4 is 12', 12],
  ['het is vijftien', 15],
  ['twaalf nee dertien', 13],
  ['euh', null],
  ['', null],
];

let failed = 0;
for (const [input, expected] of cases) {
  try {
    assert.strictEqual(lastNumber(input), expected);
  } catch (e) {
    failed++;
    console.error(`FOUT: "${input}" -> ${lastNumber(input)} (verwacht ${expected})`);
  }
}
console.log(`${cases.length - failed}/${cases.length} geslaagd`);
process.exit(failed ? 1 : 0);
