// ===== Hydraulik-Simulation EFH (Gruppe 1 FBH, Gruppe 2 HK) =====
// Einheiten: Q in l/h, Druck in Pa, Förderhöhe in m
const SIM=(()=>{
const RHO=990,G=9.81,NU=0.6e-6;
const lerp=(t,x)=>{if(x<=t[0][0])return t[0][1];for(let i=1;i<t.length;i++)if(x<=t[i][0]){const [a,ka]=t[i-1],[b,kb]=t[i];return ka+(kb-ka)*(x-a)/(b-a);}return t[t.length-1][1];};
function pipeDp(Q,d,L,z,nu=NU){if(Q<=0)return 0;const v=Q/3.6e6/(Math.PI*d*d/4),Re=v*d/nu;const lam=Re<2300?64/Re:0.3164/Math.pow(Re,.25);return (lam*L/d+z)*RHO*v*v/2;}
function kvDp(Q,kv){if(Q<=0)return 0;if(kv<=1e-6)return 1e12;const r=Q/1000/kv;return 1e5*r*r;}
// Datenblätter (kv in m3/h)
const RAN15=[[1,.04],[2,.09],[3,.16],[4,.25],[5,.36],[6,.43],[7,.52],[8,.73]]; // 8 = N
const RAN10=[[1,.04],[2,.08],[3,.12],[4,.19],[5,.25],[6,.33],[7,.38],[8,.56]];
const RLV15=[[0,0],[.25,.2],[.5,.4],[.75,.5],[1,.65],[1.5,1.0],[2,1.3],[2.5,1.7],[3,1.9],[3.5,2.1],[4,2.3],[4.5,2.5]];
const STAD20=[[0,0],[.5,.533],[1,.781],[1.5,1.22],[2,1.95],[2.5,2.71],[3,3.71],[3.5,4.51],[4,5.39]];
const tmKv=s=>s>0?0.02+1.18*s*s:0; // TopMeter (angenommen), s 0..1
// Pumpen ALPHA2 (Kennlinien aus Datenblatt-Diagramm angenähert)
const PUMPS={'ALPHA2 25-60':{H:Q=>Math.max(0,6.0-0.35*Q-0.55*Q*Q),CP:[1.5,3.0,4.5],PP:[[1.0,.5],[1.75,.875],[2.5,1.25]]},
             'ALPHA2 25-40':{H:Q=>Math.max(0,4.0-0.30*Q-0.60*Q*Q),CP:[1.0,2.0,3.0],PP:[[0.7,.4],[1.2,.6],[1.75,.9]]}};
const SPEED={I:.55,II:.78,III:1};
const MODES=['I','II','III','PP1','PP2','PP3','CP1','CP2','CP3'];
function pumpH(p,mode,Qm3,train,Qd){const P=PUMPS[p];const Hmax=P.H(Qm3);
 if(SPEED[mode]){const n=SPEED[mode];return n*n*P.H(Qm3/n);}
 const k=+mode[2]-1;
 if(mode[0]==='C')return Math.min(P.CP[k],Hmax);
 if(train){const Hs=P.CP[k];return Math.min(Hs*(0.5+0.5*Qm3/Qd),Hmax);}   // Schulungsmodus: PP-Linie durch Auslegungspunkt
 const [a,b]=P.PP[k];return Math.min(a+b*Qm3,Hmax);}
// ----- Anlagedaten -----
const FBH=[['K1','Wohnen West (Nass)',9.65,6.8],['K2','Wohnen Ost (Trocken)',9.65,4.2],['K3','Küche',12.5,7.8],['K4','Eingang / Küche Ost',9.3,5.1],
 ['K5','Essen / Anbau',13.0,11.25],['K6','Gang / Reduit',5.0,5.0],['K7','WC',2.6,3.5]].map(([id,name,A,dist])=>{const W=30*A;let lh=W/(1.163*7);const min=lh<30;if(min)lh=30;
 return {id,name,A,W,lh,min,L:A/0.15+2*dist};});
const HK=[['HK1','Zimmer Süd (Nische)',262,22.5],['HK2','Zimmer Ost',392,13.7],['HK3','Nebenraum Ost',130,4.3],['HK4','Schlafzimmer Ost',290,3.4],
 ['HK5','Schlafzimmer West',290,13.0],['HK6','Gang West',135,14.2],['HK7','Bad',168,5.9]].map(([id,name,W,L])=>({id,name,W,lh:W/(1.163*10),L,valve:'RA-N 15'}));
const groups={
 fbh:{name:'Gruppe 1 · Fussbodenheizung',pump:'ALPHA2 25-40',mix:true,Qd:FBH.reduce((s,f)=>s+f.lh,0)},
 hk:{name:'Gruppe 2 · Heizkörper',pump:'ALPHA2 25-60',mix:false,Qd:HK.reduce((s,h)=>s+h.lh,0)}};
// ----- Zustand -----
let S;
function reset(){S={train:true,
 fbh:{mode:'III',stad:4.0,tm:Object.fromEntries(FBH.map(f=>[f.id,1.0])),hand:Object.fromEntries(FBH.map(f=>[f.id,true]))},
 hk:{mode:'III',stad:4.0,ran:Object.fromEntries(HK.map(h=>[h.id,8])),rlv:Object.fromEntries(HK.map(h=>[h.id,4.5])),thermo:Object.fromEntries(HK.map(h=>[h.id,true]))}};}
reset();
const ranKv=(h,s)=>lerp(h.valve==='RA-N 10'?RAN10:RAN15,s);
function hkBranch(h,st){if(!st.thermo[h.id])return null;const kr=ranKv(h,st.ran[h.id]),kl=lerp(RLV15,st.rlv[h.id]);if(kl<=0)return null;
 return Q=>pipeDp(Q,.012,h.L,4)+kvDp(Q,kr)+kvDp(Q,kl)+kvDp(Q,2.5);}
function fbhBranch(f,st){if(!st.hand[f.id]||st.tm[f.id]<=0)return null;const k=tmKv(st.tm[f.id]);return Q=>FBHPIPE(Q,f)+kvDp(Q,k)+kvDp(Q,1.5);}
const FBHPIPE=(Q,f)=>pipeDp(Q,.012,f.L,8+0.6*f.L/2.5,0.8e-6);
function common(Q,mix){let d=pipeDp(Q,.020,18,10)+3*kvDp(Q,6.0);if(mix)d+=kvDp(Q,4.0);return d;}
function invert(fn,dp){let lo=0,hi=3000;if(fn(hi)<dp)return hi;for(let i=0;i<50;i++){const m=(lo+hi)/2;if(fn(m)<dp)lo=m;else hi=m;}return lo;}
function solveGroup(key){const g=groups[key],st=S[key];
 const br=key==='hk'?HK.map(h=>hkBranch(h,st)):FBH.map(f=>fbhBranch(f,st));
 const kS=lerp(STAD20,st.stad);
 const res=Qt=>{const H=pumpH(g.pump,st.mode,Qt/1000,S.train,g.Qd/1000)*RHO*G;const node=H-common(Qt,g.mix)-kvDp(Qt,kS);
  const qs=br.map(b=>b&&node>0?invert(b,node):0);return {sum:qs.reduce((a,b)=>a+b,0),node,qs,H};};
 let lo=0,hi=3000;for(let i=0;i<60;i++){const m=(lo+hi)/2;if(res(m).sum>m)lo=m;else hi=m;}
 const r=res(lo);const Q=lo;
 const out={Q,H:r.H,Hm:r.H/(RHO*G),node:r.node,stadDp:kvDp(Q,kS),stadKv:kS,items:[]};
 if(key==='hk')HK.forEach((h,i)=>{const q=r.qs[i];const dpRan=st.thermo[h.id]?kvDp(q,ranKv(h,st.ran[h.id])):0;
  out.items.push({id:h.id,name:h.name,soll:h.lh,ist:q,dev:q/h.lh-1,dpRan,noise:dpRan>20000,open:!!st.thermo[h.id]});});
 else FBH.forEach((f,i)=>{const q=r.qs[i];out.items.push({id:f.id,name:f.name,soll:f.lh,ist:q,dev:q/f.lh-1,lmin:q/60,open:!!st.hand[f.id]});});
 return out;}
function curve(key,mode,n=60){const g=groups[key];const pts=[];for(let i=0;i<=n;i++){const Q=i/n*1.2;pts.push([Q,pumpH(g.pump,mode,Q,S.train,g.Qd/1000)]);}return pts;}
function solveAll(){return {fbh:solveGroup('fbh'),hk:solveGroup('hk')};}
return {FBHPIPE,pipeDp,S:()=>S,set:(fn)=>{fn(S);},reset,solveAll,curve,groups,FBH,HK,MODES,PUMPS,lerp,STAD20,RAN15,RAN10,RLV15,ranKv};
})();
if(typeof module!=='undefined')module.exports=SIM;
