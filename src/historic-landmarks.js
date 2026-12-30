import {ballFactoryActive} from "./factory-profile.js";
// Historical corrections, with approximate parcels and dates explicitly recorded.
// Sources: Bushnell, Illinois, Centennial 1854–1954, PDF pp.16–17,24,26,43,55,57,121,136;
// Rand McNally Bankers Directory, 1936; F&M's public address, 484 East Main;
// 1939 post-office artwork listing. Geometry is interpretive, not a survey.
export function correctLandmarks(data, year) {
  const find=id=>data.buildings.find(b=>b.id===id);
  const remove=id=>{data.buildings=data.buildings.filter(b=>b.id!==id)};
  const put=b=>{remove(b.id);data.buildings.push(b)};
  const sign=(text,y,width,height=1.8,reach=.45)=>({text,face:"front",y,width,height,reach,style:"wallDark"});
  const point=(id,name,x,z,look,blurb)=>data.places.push({id,name,x,z,look,blurb});
  // Local historical correction supplied by Mark: Ball Brothers made
  // wagons and bicycles through the 1930s. Window inventory is interpretive.
  for(const b of data.buildings.filter(b=>b.id==="ball-bros"||b.id==="ball-bros-gridley")){
    if(ballFactoryActive(b,year)){
      b.use="wagon and bicycle factory";
      b.notes=(b.notes||"")+" Local historical correction (Mark Rauschert): wagon and bicycle factory through the 1930s. Window equipment and layout are illustrative.";
      if(b.id==="ball-bros"){
        const a=({"+z":0,"-z":Math.PI,"+x":Math.PI/2,"-x":-Math.PI/2})[b.facing]||0,sx=Math.cos(a),sz=-Math.sin(a),fx=Math.sin(a),fz=Math.cos(a);
        const offset=b.width*(b.facade?.ballCream ? .32 : .333);
        for(const [id,label,side] of [["ball-bros-wagons","Ball Brothers · wagon works",1],["ball-bros-bicycles","Ball Brothers · bicycle works",-1]]){
          const x=b.x+side*offset*sx,z=b.z+side*offset*sz,d=b.depth/2;
          point(id,label,x+fx*(d+11),z+fz*(d+11),[x+fx*d,z+fz*d],"Illustrative factory equipment, not a documented interior photograph.");
        }
      }
    }else if(year>=1940&&/wagon|carriage|bicycle/i.test(b.use||"")){b.use="former wagon and bicycle factory; later occupancy unverified";}
  }
  // The 1869 church originally faced Dean; the centennial records its turn
  // toward Hurst on the corner lot in May 1903. Mark confirms the later
  // church belongs at the corner, not behind a dwelling. Retain the dwelling
  // from the 1893 Sanborn in the earlier view; its removal date is unknown.
  // Coordinates below are in the unmirrored historic plat, not GPS.
  const presby=find("presbyterian-church-1917")||find("presbyterian-church");
  if(presby&&year>=1903){
    const dx=-490-presby.x,dz=506-presby.z;
    Object.assign(presby,{x:-490,z:506,facing:"+x"});
    presby.notes=(presby.notes||"")+" Location correction (Mark Rauschert, December 2026): the church occupies the Hurst and Dean corner, farther north-northwest than the earlier model. Corner footprint is estimated; the adjacent dwelling shown on the 1893 Sanborn is not carried forward after the documented 1903 turn. Its actual removal date is unknown.";
    remove("block71-dean-1893-2");
    // Clear only trees that would now intersect the church footprint.
    data.trees=(data.trees||[]).filter(t=>Math.abs(t.x-presby.x)>=presby.depth/2||Math.abs(t.z-presby.z)>=presby.width/2);
    if(presby.facadeSpec?.camera){
      // This photo-study camera uses the mirrored plat, not raw town coordinates.
      const camera=presby.facadeSpec.camera;
      Object.assign(camera,{x:camera.x+dx,z:camera.z-dz,lx:camera.lx+dx,lz:camera.lz-dz});
    }
    point("presbyterian-corner","First Presbyterian Church · Hurst & Dean",-405,550,[presby.x,presby.z],"Corner placement corrected from local knowledge; exact footprint and earlier dwelling removal date are estimated.");
  }
  const opera=find("hardware-3");
  if(opera&&year>=1882&&year<1950){
    opera.name="Sperling’s Drug Store & Opera House";
    opera.use="Drugstore and upstairs auditorium";
    opera.sign="SPERLING’S DRUG STORE";
    opera.confidence="inferred";
    opera.facade={...opera.facade,bays:4,upperBays:4,arches:"round",cornice:"corbel",floorH:14,upperY:.69,upperH:7,storefront:"iron",door:"right",signs:[sign("OPERA HOUSE",25.2,29,2.4,.52),sign("SPERLING’S DRUG STORE",10.5,29,1.45,.56)]};
    delete opera.facade.upperSign;delete opera.facade.upperSignAbove;
    opera.notes="Centennial pp.16–17,55: Randall and others built the Opera House in 1882, upstairs over Sperling’s. The hall seated about 610. The precise extent of the auditorium, footprint, and facade lettering are unverified. The name is placed on a dedicated masonry band clear of windows. The hall was still used in 1917; closure date unknown.";
    point("opera-house","Opera House · East Main",-282,-157,[-282,-226],"1882 auditorium above Sperling’s; facade and exact bay are estimates.");
  }
  const dry=find("dry-goods-30"),corner=find("meat-market-31");
  if(dry&&dry.name==="The Democrat"){dry.name="Dry Goods";dry.sign="";dry.notes="Inferred storefront; the Democrat’s documented Chain building dates to 1902.";}
  if(year>=1902&&dry&&corner){
    // At the Hail corner, not the interior bay. The two modeled shops are replaced
    // by one structure, per the centennial account of the prior two frame shops.
    remove(dry.id);remove(corner.id);
    put({...dry,id:"democrat-chain-1902",name:year<=1954?"The McDonough Democrat":"Former Democrat / Chain building",use:year<=1954?"Newspaper office":"Commercial building",x:-59,z:224,width:58,depth:66,stories:2,material:"brick",kind:"brick-store",sign:year<=1954?"THE DEMOCRAT":"",confidence:"inferred",party:["right"],year:"1902",facadeSpec:null,
      facade:{bays:6,upperBays:6,arches:"segmental",cornice:"bracket",floorH:14,upperY:.69,upperH:6.8,storefront:"iron",door:"center",sideBays:5,sideRows:1,signs:year<=1954?[sign("THE DEMOCRAT",25,35,2.5,.55),{text:"THE DEMOCRAT",face:"side",side:-1,y:25,along:10,width:24,height:2.1,reach:.55,style:"wallDark"}]:[]},
      notes:"Centennial pp.24,57: Chain building built 1902 at the corner on West Main; two frame storefronts preceded it. The exact width/appearance is approximate. The book places the Democrat here in 1954. Mark Rauschert recalls the newspaper in the 300 block of East Main in the 1970s; a later newspaper directory lists 358 E Main. Exact move date unknown."});
    point("democrat-chain",year<=1954?"Democrat / Chain building · West Main":"Former Democrat / Chain building · West Main",-58,151,[-59,224],"1902 corner building; footprint estimated.");
  }
  // Mark Rauschert (Dec 2026) remembers the Democrat on the 300 block
  // of East Main in the 1970s. Later newspaper directories list 358 East Main.
  // Keep the existing lot/building massing until a dated photo or survey
  // establishes the actual structure and exact relocation year.
  if(year>=1970){
    const east=find("block72-1893-bakery");
    if(east){
      Object.assign(east,{name:"The McDonough Democrat",use:"Newspaper office",sign:"THE DEMOCRAT",confidence:"inferred",facadeSpec:null,facade:{...east.facade,bays:2,arches:"flat",door:"right",floorH:12,signs:[sign("THE DEMOCRAT",10.8,15.5,1.7,.62)]},notes:"Mark Rauschert places the Democrat in the 300 block of East Main in the 1970s. Newspaper directories list 358 East Main. The exact move date, lot-to-address registration, facade and dimensions are unverified; 1970 is a provisional display year, not a verified relocation date and the modeled storefront is a placeholder."});
      point("democrat-east","The Democrat · 358 East Main",east.x,-156,[east.x,east.z],"300 block location in the 1970s per local recollection; move date and storefront estimated.");
    }
  }
  const hail=find("post-office"),cole=find("cole-building-10");
  if(hail&&year<1939){hail.name="Hail Street storefront";hail.use="Commercial";hail.sign="";hail.confidence="inferred";hail.notes="The early post office was in a room of the Cole block, then on East Hurst; this separate Hail storefront’s occupant is unknown.";}
  if(cole&&year>=1870&&year<1881){
    cole.name="Cole Building (including early post office)";
    cole.notes+=" Centennial p.121 records a post office room in the Cole building on Hail before the relocation to East Hurst.";
  }
  if(year>=1881&&year<1939){
    const h=find("hurst-east-buff");
    const office={...(h||{}),id:"hurst-east-buff",name:"Post Office · East Hurst",use:"Post office",kind:"brick-store",material:"brick",brick:"soft",paint:"cream",x:-367,z:-289,width:44,depth:46,facing:"-x",rotation:0,stories:2,party:["left"],porch:false,sign:"POST OFFICE",confidence:"inferred",year:"By 1904",facadeSpec:null,facade:{arches:"segmental",bays:4,upperBays:4,cornice:"corbel",storefront:"iron",door:"center",signs:[sign("POST OFFICE",10.8,23,2.0,.65)]},notes:"Centennial pp.26,121: by 1904 the post office was on East Hurst, later in the Roark building on the same street. An earlier local account dates an East Hurst office to about 1881. The exact door and date of the move to Roark remain uncertain. Approximate north-side placement and facade."};
    put(office);
    point("post-office-hurst","Post Office · East Hurst",-419,-289,[-367,-289],"Historic location from about 1881 to the new federal building; exact door estimated.");
  }
  if(year>=1939&&hail){
    put({...hail,id:"post-office-1939",name:"United States Post Office",use:"Post office",kind:"brick-store",material:"brick",brick:"red",stories:1,width:40,depth:62,sign:"U.S. POST OFFICE",confidence:"inferred",year:"1939",facadeSpec:null,facade:{bays:3,arches:"flat",cornice:"corbel",floorH:16,door:"center",storefront:"iron",signs:[sign("U.S. POST OFFICE",13.5,30,2.1,.5)]},notes:"Modern address: 223 E Hail. The 1939 post-office artwork provides the approximate federal building era. Exact footprint and architectural details are provisional."});
    remove(hail.id);
    point("post-office-hail","Post Office · East Hail",4,-330,[61,-330],"Federal post office, 223 E Hail; building shape estimated.");
  }
  const farmers=find("farmers-national-bank-11");
  if(farmers&&year>=1885){farmers.name="Former Farmers National Bank building";farmers.sign="";farmers.use="Commercial building";farmers.notes="Farmers National Bank failed in 1885; subsequent occupant of this modeled building is uncertain. Not the same bank as Farmers & Merchants State Bank.";}
  if(cole&&year>=1933){
    cole.name="Former First National Bank / Cole Block";cole.sign="";
    if(cole.facade)cole.facade={...cole.facade,signs:[]};
    cole.notes+=" First National sold to Farmers & Merchants in December 1932 (Rand McNally 1936). The later use of the old block is uncertain.";
  }
  if(year>=1960&&!cole){
    put({id:"farmers-merchants-rebuild",name:"Farmers & Merchants State Bank",use:"Bank",kind:"brick-store",material:"brick",brick:"soft",paint:"cream",x:-67,z:-215,width:74,depth:48,facing:"+z",rotation:0,stories:1,party:[],porch:false,sign:"FARMERS & MERCHANTS STATE BANK",confidence:"inferred",year:"By the 1960 model stop (estimated)",facade:{bays:5,arches:"flat",floorH:16,cornice:"corbel",door:"center",storefront:"iron",signs:[sign("FARMERS & MERCHANTS STATE BANK",13.4,61,2.2,.55)]},notes:"Centennial p.57: Cole Block demolished by 1954. First National sold to Farmers & Merchants in 1932. Current F&M address is 484 East Main. Replacement on the Cole corner follows Mark’s recollection; rebuilding date, facade and dimensions have not been verified. The 1960 stop is a provisional display date."});
    point("farmers-merchants","Farmers & Merchants · East Main",-67,-156,[-67,-215],"Replacement on the former Cole corner; placement and year provisional.");
  }
}

