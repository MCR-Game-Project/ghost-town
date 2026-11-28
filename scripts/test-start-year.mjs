// node scripts/test-start-year.mjs   (also: npm run test:start-year)
import { readFileSync } from "node:fs";
import { resolveStartYear } from "../src/start-year.js";

let fail = 0;
const eq = (got, want, msg) => {
  const ok = got === want;
  if (!ok) fail += 1;
  console.log(ok ? "PASS" : "FAIL", `${msg} -> ${got}${ok ? "" : ` (wanted ${want})`}`);
};
const real = JSON.parse(readFileSync(new URL("../public/data/bushnell-years.json", import.meta.url), "utf8"));
const years = (list) => ({ years: list.map((year) => ({ year })) });

eq(real.startYear, 1854, "Bushnell setup data has startYear 1854");
eq(resolveStartYear(null, real), 1854, "no ?year= opens at startYear (never 0)");
eq(resolveStartYear("", real), 1854, "empty ?year= opens at startYear");
eq(resolveStartYear("abc", real), 1854, "junk ?year= opens at startYear");
eq(resolveStartYear("0", real), 1854, "?year=0 is not valid");
eq(resolveStartYear("1500", real), 1854, "?year= before the data is not valid");
eq(resolveStartYear("2999", real), 1854, "?year= after the data is not valid");
eq(resolveStartYear("1910", real), 1910, "valid ?year=1910 wins");
eq(resolveStartYear("1945", real), 1945, "year between stops is kept");
eq(resolveStartYear("1880.5", real), 1854, "non-integer year is not valid");

const missing = { ...real };
delete missing.startYear;
eq(resolveStartYear(null, missing), 1854, "startYear missing falls back to the earliest year in the data");
const other = { ...years([1861, 1870, 1900]) };
eq(resolveStartYear(null, other), 1861, "missing startYear uses the earliest year of another town");
eq(resolveStartYear(null, { ...other, startYear: 1870 }), 1870, "town startYear 1870 is used");
eq(resolveStartYear(null, { ...other, startYear: 0 }), 1861, "startYear 0 falls back to earliest");
eq(resolveStartYear(null, { ...other, startYear: 1700 }), 1861, "startYear outside the data falls back to earliest");
eq(resolveStartYear(null, { ...other, startYear: "1900" }), 1900, "startYear written as text is accepted");
eq(resolveStartYear(null, { ...other, startYear: null }), 1861, "startYear null falls back to earliest");
eq(resolveStartYear(null, null), 1854, "no data at all still never gives 0");
eq(resolveStartYear("1900", other), 1900, "?year= beats startYear");
process.exit(fail ? 1 : 0);
