export function ballFactoryActive(b,year){
 return (b.id==="ball-bros"||b.id==="ball-bros-gridley")&&year>=1880&&year<1940;
}
export function factoryBayKind(year,bay){
 return bay%2===0?"wagon":year<1890?"high-wheel":"bicycle";
}
