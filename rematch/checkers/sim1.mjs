// The spec's physics, rules 2 to 13, and a pilot that flies set scenarios. Exports recorded key presses with the exact path they must give.
const G=[[0,560],[150,600],[300,480],[450,640],[600,520],[750,620],[850,620],[950,620],[1050,540],[1200,600]], dt=1/60;
export const start=()=>({x:200,y:80,vx:60,vy:0,angle:0,fuel:100,status:'flying',score:0});
const gy=x=>{for(let i=1;i<G.length;i++)if(x<=G[i][0]){const[a,b]=G[i-1],[c,d]=G[i];return b+(d-b)*(x-a)/(c-a)}return 600};
export function step(s,i){if(s.status!=='flying')return s;if(i.left)s.angle-=120*dt;if(i.right)s.angle+=120*dt;const a=s.angle*Math.PI/180;s.vy+=40*dt;
 if(i.up&&s.fuel>0){s.vx+=100*Math.sin(a)*dt;s.vy-=100*Math.cos(a)*dt;s.fuel=Math.max(0,s.fuel-12*dt)}s.x+=s.vx*dt;s.y+=s.vy*dt;
 const C=[[-12,-14],[12,-14],[12,14],[-12,14]].map(([p,q])=>[s.x+p*Math.cos(a)-q*Math.sin(a),s.y+p*Math.sin(a)+q*Math.cos(a)]);let hit=C.some(([x,y])=>y>=gy(x));
 for(const[x,y]of G)if(!hit){const p=(x-s.x)*Math.cos(a)+(y-s.y)*Math.sin(a),q=-(x-s.x)*Math.sin(a)+(y-s.y)*Math.cos(a);if(Math.abs(p)<=12&&Math.abs(q)<=14)hit=true}
 if(hit){const xs=C.map(c=>c[0]);const ok=Math.min(...xs)>=850&&Math.max(...xs)<=950&&s.vy<=40&&Math.abs(s.vx)<=20&&Math.abs(((s.angle+540)%360)-180)<=10;s.status=ok?'landed':'crashed';s.score=ok?1000+Math.floor(10*s.fuel):0}
 else if(s.x<0||s.x>1200||s.y<0)s.status='crashed';return s}
// target: where to come down and how
export function fly(t){const s=start(),rec=[];for(let n=0;n<3000&&s.status==='flying';n++){const dx=t.x-s.x,low=606-s.y;let wx=Math.max(-90,Math.min(90,dx*.7)),wy=Math.abs(dx)>60?Math.max(-30,Math.min(60,(380-s.y)*.6)):Math.max(t.vy||18,Math.min(75,low*.45));
  if(low<90&&Math.abs(dx)<60){if(t.vx)wx=t.vx;if(t.vy)wy=t.vy}
  const ax=(wx-s.vx)*2.2,ay=(wy-s.vy)*3-40,m=Math.hypot(ax,ay);let ang=Math.atan2(ax,Math.max(5,-ay))*180/Math.PI;ang=Math.max(-65,Math.min(65,ang));if(low<(t.lvl||26))ang=t.tilt||0;
  const e=ang-s.angle,i={left:e<-1.01,right:e>1.01,up:Math.abs(e)<14&&ay<-20&&(n*37%100)<m};if(t.vy>40&&low<200&&Math.abs(dx)<60)i.up=i.up&&s.vy>t.vy;rec.push([i.left,i.right,i.up]);step(s,i)}return{rec,end:s}}
const script=(...p)=>{const rec=p.flatMap(([n,k])=>Array(n).fill([k.includes('l'),k.includes('r'),k.includes('u')])),s=start();let i=0;for(;i<rec.length&&s.status==='flying';i++)step(s,{left:rec[i][0],right:rec[i][1],up:rec[i][2]});return{rec:rec.slice(0,i),end:s}};
const find=(name,f)=>{for(const x of[900,890,910,880,920,870,930,940,945,950,955,860,850])for(const vy of[0,30,50,62,75])for(const vx of[0,30,-30,45,-45,60])for(const tilt of[0,6,18,-18])for(const lvl of[26,45]){const r=fly({x,vy,vx,tilt,lvl});if(r.end.y>590&&f(r.end))return r}throw Error('no flight for '+name)};
const on=s=>s.x>872&&s.x<928,V=s=>s.vy<33,H=s=>Math.abs(s.vx)<14,T=s=>Math.abs(s.angle)<8;
export const cases={'soft landing':['landed',find('soft',s=>on(s)&&V(s)&&H(s)&&s.angle===0)],'landing tilted a little':['landed',find('tilt ok',s=>on(s)&&V(s)&&H(s)&&T(s)&&Math.abs(s.angle)>3)],
 'only fault: too tilted':['crashed',find('tilt',s=>on(s)&&V(s)&&H(s)&&Math.abs(s.angle)>13)],'only fault: too fast down':['crashed',find('down',s=>on(s)&&s.vy>47&&H(s)&&T(s))],'only fault: too fast sideways':['crashed',find('side',s=>on(s)&&V(s)&&Math.abs(s.vx)>25&&T(s))],
 'only fault: half off the pad':['crashed',find('edge',s=>((s.x>941&&s.x<949)||(s.x>851&&s.x<859))&&V(s)&&H(s)&&T(s))],
 'no keys, hits the ground':['crashed',script([900,''])],'off the top':['crashed',script([400,'u'])],'off the left':['crashed',script([45,'l'],[250,'u'],[700,''])],'off the right':['crashed',script([33,'r'],[200,'u'],[900,''])]};
if(process.argv[1].endsWith('sim1.mjs'))for(const[k,[w,r]]of Object.entries(cases))console.log(k.padEnd(28),w,r.end.status===w?'ok':'WRONG',r.rec.length,JSON.stringify(r.end,(a,b)=>typeof b==='number'?+b.toFixed(1):b));
