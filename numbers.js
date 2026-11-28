// Haalt getallen uit wat de spraakherkenning hoorde, bv. "12", "twaalf",
// "vierentwintig", "vier en twintig", "drie keer vier is twaalf" -> 12.
(function (root) {
  'use strict';

  var UNITS = { nul: 0, een: 1, twee: 2, drie: 3, vier: 4, vijf: 5, zes: 6, zeven: 7, acht: 8, negen: 9 };
  var TEENS = {
    tien: 10, elf: 11, twaalf: 12, dertien: 13, veertien: 14, vijftien: 15,
    zestien: 16, zeventien: 17, achttien: 18, negentien: 19
  };
  var TENS = {
    twintig: 20, dertig: 30, veertig: 40, vijftig: 50,
    zestig: 60, zeventig: 70, tachtig: 80, negentig: 90
  };
  var COMPOUND = /^(een|twee|drie|vier|vijf|zes|zeven|acht|negen)en(twintig|dertig|veertig|vijftig|zestig|zeventig|tachtig|negentig)$/;

  function normalize(text) {
    return String(text || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, ''); // één -> een, tweeëntwintig -> tweeentwintig
  }

  function wordValue(word) {
    if (Object.prototype.hasOwnProperty.call(UNITS, word)) return UNITS[word];
    if (Object.prototype.hasOwnProperty.call(TEENS, word)) return TEENS[word];
    if (Object.prototype.hasOwnProperty.call(TENS, word)) return TENS[word];
    if (word === 'honderd') return 100;
    var m = word.match(COMPOUND);
    if (m) return UNITS[m[1]] + TENS[m[2]];
    return null;
  }

  function extractNumbers(text) {
    var tokens = normalize(text).split(/[^a-z0-9]+/).filter(Boolean);
    var out = [];
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (/^\d+$/.test(t)) {
        out.push(parseInt(t, 10));
        continue;
      }
      var v = wordValue(t);
      if (v === null) continue;
      // "vier en twintig" als losse woorden
      if (v >= 1 && v <= 9 && tokens[i + 1] === 'en' &&
          Object.prototype.hasOwnProperty.call(TENS, tokens[i + 2])) {
        out.push(v + TENS[tokens[i + 2]]);
        i += 2;
        continue;
      }
      out.push(v);
    }
    return out;
  }

  // Het laatst uitgesproken getal telt als antwoord.
  function lastNumber(text) {
    var nums = extractNumbers(text);
    return nums.length ? nums[nums.length - 1] : null;
  }

  var api = { extractNumbers: extractNumbers, lastNumber: lastNumber };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Numbers = api;
})(this);
