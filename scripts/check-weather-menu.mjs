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
      document.body.dataset.mode = "walk";
      document.body.classList.add("menu-open");
      document.querySelector("#places").add(new Option("Long historically accurate building name — East Main Street", "long"));
      document.querySelector("#stats-content").innerHTML = "<p>Town figures</p>".repeat(40);
      document.querySelector("#timeline-host").innerHTML = '<div class="year-head"><p class="eyebrow">Year &amp; Population</p><p class="year-readout">1900<span class="year-pop"> - 2,490 people</span></p><div class="year-row"><button class="year-step">−</button><input type="range" aria-label="Year"><button class="year-step">+</button></div><div class="year-scale"><span>1854</span><span>2020</span></div></div>';
    });
    // Public controls are in the header; graphic/weather settings are in the drawer.
    for (const [id,container] of [["places","topbar"],["immersive","topbar"],["mode","topbar"],["menu-btn","topbar"],["quality","drawer"],["daylight","drawer"],["weather","drawer"],["fullscreen","drawer"],["controls-help","drawer"]]) {
      const result = await page.$eval("#"+id, (e,container) => {
        e.scrollIntoView({block:"center",inline:"nearest"});
        const r=e.getBoundingClientRect(), d=document.getElementById(container).getBoundingClientRect();
        const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        return {inside:r.left>=d.left-1&&r.right<=d.right+1&&r.left>=0&&r.right<=innerWidth+1,clickable:hit===e||e.contains(hit)};
      },container);
      assert(result.inside && result.clickable, JSON.stringify({width,height,id,result}));
    }
    const layout = await page.evaluate(() => {
      const t=document.querySelector("#tools"),h=document.querySelector("#topbar"),d=document.querySelector("#drawer");
      return {drawerOverflow:d.scrollWidth-d.clientWidth, toolsOverflow:t.scrollWidth-t.clientWidth, headerOverflow:h.scrollWidth-h.clientWidth};
    });
    assert(layout.drawerOverflow<=1 && layout.toolsOverflow<=1 && layout.headerOverflow<=1,JSON.stringify({width,height,layout}));
    await page.evaluate(() => {
      document.body.classList.remove("menu-open");
      document.querySelector("#where").textContent = "East Main Street, looking south";
      document.querySelector("#card-title").textContent = "Boston Store";
      document.querySelector("#card-tag").textContent = "Historical record";
      document.querySelector("#card-use").textContent = "Retail store · Brick · 2 stories";
      document.querySelector("#card-notes").textContent = ("The 1907 East Main photograph reads BOSTON STORE on a near storefront. The exact bay is an estimate. ").repeat(8);
      document.querySelector("#card").hidden = false;
      document.querySelector("#walk-hint").hidden = false;
      document.querySelector("#status").hidden = false;
      document.querySelector("#status").textContent = "Building 1910… Please wait.";
    });
    if (!hasTouch) {
      assert(await page.$eval("#scene-info",e=>getComputedStyle(e).display==="contents"),"Desktop overlays must keep their positioning");
    }
    if (hasTouch) {
      for (const expanded of [false,true]) {
        await page.$eval("#card",(e,expanded)=>e.classList.toggle("expanded",expanded),expanded);
        const cardLayout=await page.evaluate(() => {
          const rect=id=>document.getElementById(id).getBoundingClientRect();
          const c=rect("card"),w=rect("where"),h=rect("topbar"),s=rect("status"),t=rect("touch"),stop=rect("stop"),time=rect("timebar"),title=rect("card-title");
          const overlaps=(a,b)=>a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
          return {belowHeader:c.top>=h.bottom&&w.top>=h.bottom,sized:c.height>0,titleVisible:title.top>=c.top&&title.bottom<=c.bottom+1,
            clearCard:![w,s,t,stop,time].some(r=>overlaps(c,r)),clearStatus:![w,t,stop,time].some(r=>overlaps(s,r)),within:c.bottom<=innerHeight};
        });
        // Check rendered geometry rather than relying on computed inset serialization.
        assert(cardLayout.sized && cardLayout.belowHeader && cardLayout.titleVisible && cardLayout.clearCard && cardLayout.clearStatus && cardLayout.within,JSON.stringify({width,height,expanded,cardLayout}));
        if (!expanded) assert(await page.$eval("#card",e=>e.getBoundingClientRect().height<125),`Collapsed card too tall at ${width}x${height}`);
      }
      await page.$eval("#stats",e=>e.classList.add("open"));
      assert(await page.$eval("#card",e=>e.getBoundingClientRect().height===0),"Town figures should not cover the card");
      await page.$eval("#stats",e=>e.classList.remove("open"));
      assert(await page.$eval("#card",e=>e.getBoundingClientRect().height>0&&e.classList.contains("expanded")),"Card expansion should survive Town figures");
    }
    await page.close();
    console.log("PASS header, weather settings, and phone card/status layout",width,height,hasTouch?"touch":"desktop");
  }
} finally { await browser.close(); }
