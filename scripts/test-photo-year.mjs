// Year parse, newest-first order, scrapbook pages, "Year unknown" last.
import { parsePhotoYear, sortPhotosNewestFirst, scrapbookPages } from "../src/photo-year.js";

let pass = 0, fail = 0;
const ok = (cond, msg) => { cond ? pass++ : fail++; console.log(cond ? "PASS" : "FAIL", msg); };

ok(parsePhotoYear("").label === "Year unknown" && parsePhotoYear("").sort == null, "empty year is Year unknown");
ok(parsePhotoYear("about 1910").sort === 1910 && parsePhotoYear("about 1910").label === "about 1910", "keeps the contributor's 'about' wording");
ok(parsePhotoYear("1920s").sort === 1920 && parsePhotoYear("1920s").label === "1920s", "decade keeps the wording");
ok(parsePhotoYear("circa 1885").sort === 1885 && parsePhotoYear("circa 1885").label === "circa 1885", "circa year keeps the wording");
ok(parsePhotoYear("sometime").sort == null && parsePhotoYear("sometime").label === "sometime", "unparseable text is kept and sorts with unknowns");

const ordered = sortPhotosNewestFirst([
  { id: "u", year: "" },
  { id: "a", year: "about 1910" },
  { id: "d", year: "1920s" },
  { id: "b", year: "1950" },
  { id: "c", year: "1910" },
]);
ok(ordered.map((p) => p.id).join(",") === "b,d,a,c,u", "newest first, unknowns last, same year keeps a stable id order: " + ordered.map((p) => p.id).join(","));

const pages = scrapbookPages([
  { id: "1", year: "1950", note: "a" },
  { id: "2", year: "1950", note: "b" },
  { id: "3", year: "1950", note: "c" },
  { id: "4", year: "about 1920" },
  { id: "5", year: "" },
  { id: "6", year: "" },
]);
ok(pages[0].yearLabel === "1950" && pages[0].photos.length === 2, "first page is the newest year, up to two photos");
ok(pages[1].yearLabel === "1950" && pages[1].photos.map((p) => p.id).join(",") === "3", "a third photo of the same year is on the next page");
ok(pages[2].yearLabel === "about 1920", "the next year keeps 'about'");
ok(pages[3].yearLabel === "Year unknown" && pages[3].photos.length === 2, "Year unknown is the last page");
ok(pages.length === 4, "page count");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
