/* Standalone browser regression: CHROME_PATH=/path/to/chrome node scripts/check-weather-menu.mjs */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import puppeteer from "puppeteer-core";
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8")
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "");
const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/chromium",
  headless: true, args: ["--no-sandbox"]
});
try {
  for (const [width,height,hasTouch] of [[1440,900,false],[1024,768,false],[800,600,false],[701,500,false],[390,844,true],[320,568,true],[844,390,true]]) {
    const page = await browser.newPage();
    await page.setViewport({width,height,hasTouch,isMobile:hasTouch});
    await page.setContent(html);
    await page.addStyleTag({content:css});
    await page.evaluate(() => {
      document.querySelector("#help").hidden = true;
      document.body.classList.add("menu-open");
      const places = document.querySelector("#places");
      places.add(new Option("Long historically accurate building name — East Main Street", "long"));
      document.querySelector("#stats-content").innerHTML = "<p>Town figures</p>".repeat(40);
    });
    for (const id of ["places","quality","daylight","weather","immersive","mode"]) {
      const result = await page.$eval("#"+id, e => {
        e.scrollIntoView({block:"center",inline:"nearest"});
        const r=e.getBoundingClientRect(), d=document.querySelector("#drawer").getBoundingClientRect();
        const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        return {inside:r.left>=d.left-1&&r.right<=d.right+1,clickable:hit===e||e.contains(hit)};
      });
      assert(result.inside && result.clickable, JSON.stringify({width,height,id,result}));
    }
    const layout = await page.evaluate(() => {
      const t=document.querySelector("#tools"),s=document.querySelector("#stats"),d=document.querySelector("#drawer");
      const a=t.getBoundingClientRect(), b=s.getBoundingClientRect();
      return {overlap:a.top<b.bottom&&a.bottom>b.top, drawerOverflow:d.scrollWidth-d.clientWidth, toolsOverflow:t.scrollWidth-t.clientWidth};
    });
    assert(!layout.overlap && layout.drawerOverflow<=1 && layout.toolsOverflow<=1,JSON.stringify({width,height,layout}));
    await page.close();
    console.log("PASS weather controls and figures",width,height,hasTouch?"touch":"desktop");
  }
} finally { await browser.close(); }
