// 三麻 ノーマル華4ルール：対局エンジン（サーバー・ブラウザ共通）
"use strict";
function createGame(hooks){
  let G, H, R, handSeq=0, dead=false;
  // 和了できるのに和了もキャンセルも押さないときは、この時間で自動で和了する
  const WIN_WAIT = hooks.winWait!=null ? hooks.winWait : 20000;
  const NAMES = hooks.names;
  // ルールの選択：shuba（シュバリーあり）、wareme（割れ目あり）
  const RULES = Object.assign({ hana:4, shuba:false, wareme:false }, hooks.rules||{});
  // 華：4＝普通、8＝華8（各2枚）、7＝セブンスター、78＝華8セブンスター（華牌8枚＋華の7・虹の7。同じ華の効果は2枚分まで）
  const SEVEN = RULES.hana===7||RULES.hana===78, HANA8 = RULES.hana===8||RULES.hana===78;
  // スーパーボナンザ（hana:50）：華4がベース。3萬を足し（1萬→3萬→9萬）、特殊牌（サファ5p・ボナ牌・グミ3m・ボナポッチ）を使う。シュバ・割れ目なし
  const BON = RULES.hana===50;
  if(BON){ RULES.shuba=false; RULES.wareme=false; }
  const isNukiK = k => k===30 || (BON && k===2); // 抜き牌：北（ボナンザは3萬も。河に切れない・ポンできない・和了形に使えない）
  const isCPU = s => hooks.isCPU(s);
  const SE = hooks.SE;
  const render = () => hooks.update && hooks.update();
  const showResult = () => hooks.result && hooks.result();
  const showFinal = order => hooks.final && hooks.final(order);
  const _st = (typeof globalThis!=="undefined"?globalThis:window).setTimeout;
  const _ct = (typeof globalThis!=="undefined"?globalThis:window).clearTimeout;
  const setTimeout = (fn,ms) => { const hid=H&&H.id; return _st(()=>{ if(dead||!H||H.id!==hid) return; fn(); }, ms*(hooks.speed??1)); };
  const clearTimeout = t => _ct(t);

const NUMS = "一二三四五六七八九";
const HON = ["東","南","西","北","白","發","中","春","夏","秋","冬"];
const ALLK = BON?[0,2,8]:[0,8]; for(let i=9;i<=33;i++) ALLK.push(i);
const YAO = [0,8,9,17,18,26,27,28,29,30,31,32,33];
const isYao = k => k>=27 || k%9===0 || k%9===8;
const isHonor = k => k>=27;
const suitOf = k => k<9?0:k<18?1:k<27?2:3;
function nextKind(k){
  if(k===0) return BON?2:8; if(k===2) return 8; if(k===8) return 0; // ボナンザは 1萬→3萬→9萬
  if(k<27){ const b=Math.floor(k/9)*9; return b+((k-b+1)%9); }
  if(k<=30) return 27+((k-27+1)%4);
  return 31+((k-31+1)%3);
}
function kName(k){
  if(k<9) return NUMS[k]+"萬"; if(k<18) return NUMS[k-9]+"筒"; if(k<27) return NUMS[k-18]+"索";
  return HON[k-27];
}
function tName(t){ return (t.bona?"ボナ":"")+(t.sapphire?"サファ":t.gummy?"グミ":"")+(t.red?"赤":t.gold?"金":t.pocchi?"ポッチ":t.rainbow?"虹":t.fk?HON[t.fk-27]+"の":"")+kName(t.k); }
function buildTiles(){
  let id=0; const a=[]; const add=(k,o={})=>a.push(Object.assign({id:id++,k},o));
  for(const k of ALLK){
    if(BON&&k===2){ add(k,{gummy:"y"}); add(k,{gummy:"g"}); add(k,{gummy:"p"}); add(k,{bona:true}); } // 3萬：グミ（黄・緑・紫）3枚＋ボナ1枚
    else if(BON&&k===13){ add(k); add(k); add(k,{sapphire:true}); add(k,{bona:true}); } // 5筒：黒2・サファ1・ボナ1
    else if(BON&&k===22){ add(k); add(k); add(k,{gold:true}); add(k,{bona:true}); } // 5索：黒2・金1・ボナ1
    else if(BON&&k===31){ add(k); add(k); add(k,{pocchi:true}); add(k,{pocchi:true,bona:true}); } // 白：普通2・ポッチ1・ボナポッチ1
    else if(k===13||k===22){ add(k,{red:true}); add(k,{gold:true}); add(k); add(k); }
    else if(k===31){ add(k,{pocchi:true}); add(k); add(k); add(k); }
    else if(SEVEN&&(k===15||k===24)){ add(k); add(k); add(k); add(k,{rainbow:true}); add(k,{fk:k===15?34:35}); add(k,{fk:k===15?37:36}); } // セブンスター：7p・7sは黒3・虹1・華2（7p＝春・冬、7s＝夏・秋）
    else for(let j=0;j<4;j++) add(k);
  }
  for(let n=0;n<(HANA8?2:1);n++) for(let f=34;f<=37;f++) add(f);
  return a;
}
function shuffle(a){ for(let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }
const sortHand = h => h.sort((a,b)=>a.k-b.k || (b.red?2:b.gold?1:0)-(a.red?2:a.gold?1:0));
const counts = tiles => { const c=new Array(38).fill(0); for(const t of tiles) c[t.k]++; return c; };
const ceil1000 = x => Math.ceil(x/1000)*1000;
const rollDice = () => { const rolls=[]; let total=0; while(true){ const a=1+Math.floor(Math.random()*6), b=1+Math.floor(Math.random()*6); rolls.push([a,b]); total+=a===1&&b===1?20:a+b; if(a!==b) break; /* ピンゾロ（1・1）は20として数えて、振り直し */ } return {rolls,total}; };

// ===== 向聴数 =====
function shantenNormal(c0, m){
  const c=c0.slice(0,34); c[30]=0; if(BON) c[2]=0; let best=8;
  function rec(i,me,ta,pr){
    while(i<34 && c[i]===0) i++;
    if(i>=34){ const t=Math.min(ta,m-me); const s=2*(m-me)-t-pr; if(s<best) best=s; return; }
    if(c[i]>=3 && me<m){ c[i]-=3; rec(i,me+1,ta,pr); c[i]+=3; }
    if(i<27 && i%9<=6 && c[i+1] && c[i+2] && me<m){ c[i]--;c[i+1]--;c[i+2]--; rec(i,me+1,ta,pr); c[i]++;c[i+1]++;c[i+2]++; }
    if(c[i]>=2){ if(!pr){ c[i]-=2; rec(i,me,ta,1); c[i]+=2; } if(me+ta<m){ c[i]-=2; rec(i,me,ta+1,pr); c[i]+=2; } }
    if(i>=9 && i<27 && me+ta<m){ // 萬子（1萬・3萬・9萬）は順子にならないので搭子にしない
      if(i%9<=7 && c[i+1]){ c[i]--;c[i+1]--; rec(i,me,ta+1,pr); c[i]++;c[i+1]++; }
      if(i%9<=6 && c[i+2]){ c[i]--;c[i+2]--; rec(i,me,ta+1,pr); c[i]++;c[i+2]++; }
    }
    c[i]--; rec(i,me,ta,pr); c[i]++;
  }
  rec(0,0,0,0); return best;
}
function shanten(tiles, calls){
  const c=counts(tiles); let s=shantenNormal(c,4-calls);
  if(calls===0){
    let pairs=0; for(let k=0;k<34;k++) if(!isNukiK(k)) pairs+=Math.floor(c[k]/2);
    s=Math.min(s, 6-Math.min(pairs,7));
    let d=0,p=0; for(const k of YAO){ if(c[k]) d++; if(c[k]>=2) p=1; }
    s=Math.min(s, 13-d-p);
  }
  return s;
}

// ===== 和了判定 =====
function decomps(c, need){
  const res=[];
  function dfs(i,sets,pair){
    while(i<34 && c[i]===0) i++;
    if(i>=34){ if(sets.length===need) res.push({pair,sets:sets.slice()}); return; }
    if(sets.length>=need) return;
    if(c[i]>=3){ c[i]-=3; sets.push({t:"pon",k:i}); dfs(i,sets,pair); sets.pop(); c[i]+=3; }
    if(i<27 && i%9<=6 && c[i+1] && c[i+2]){ c[i]--;c[i+1]--;c[i+2]--; sets.push({t:"chi",k:i}); dfs(i,sets,pair); sets.pop(); c[i]++;c[i+1]++;c[i+2]++; }
  }
  for(let p=0;p<34;p++) if(c[p]>=2){ c[p]-=2; dfs(0,[],p); c[p]+=2; }
  return res;
}
function basePts(han,fu){
  if(han>=13) return 8000; if(han>=11) return 6000; if(han>=8) return 4000; if(han>=6) return 3000; if(han>=5) return 2000;
  return Math.min(fu*Math.pow(2,han+2), 2000);
}
const RANK = {2000:"満貫",3000:"跳満",4000:"倍満",6000:"三倍満",8000:"数え役満",10000:"5倍満",12000:"6倍満"};
const roundWind = () => G.phase%2===0?27:28;
const seatWind = s => 27+((s-G.dealer+3)%3);

// conc: 和了形の手牌（14-3×鳴き枚数）, winK: 和了牌の種類
function evaluate(seat, conc, winK, ctx, shapeOnly){
  const P=H.p[seat], called=P.melds, closed=called.every(m=>m.t==="ankan");
  const c=counts(conc); const rw=roundWind(), sw=seatWind(seat);
  if(BON && c[2]) return shapeOnly?false:null; // ボナンザ：3萬は抜き牌なので和了形に使えない
  // セブンスター：7p・7sは6枚あるが、1人が使えるのは鳴きも含めて4枚まで（45677777 のような和了はできない）
  if(SEVEN) for(const k of [15,24]){ if(c[k]+called.reduce((n,m)=>n+m.tiles.filter(t=>t.k===k).length,0)>4) return shapeOnly?false:null; }
  const sit={yaku:[],ym:[]};
  if(ctx.tenhou) sit.ym.push(["天和",1]);
  if(ctx.chihou) sit.ym.push(["地和",1]);
  if(ctx.riichi){ sit.yaku.push(ctx.dbl?["ダブル立直",2]:["立直",1]); if(ctx.open) sit.yaku.push(["オープンリーチ",1]); if(ctx.ippatsu) sit.yaku.push(["一発",1]); }
  if(closed && ctx.tsumo) sit.yaku.push(["門前清自摸和",1]);
  if(ctx.haitei) sit.yaku.push(["海底摸月",1]);
  if(ctx.rinshan) sit.yaku.push(["嶺上開花",1]);
  if(ctx.houtei) sit.yaku.push(["河底撈魚",1]);
  const cands=[];
  const add=(yk,ym,fu,kind)=>cands.push({yaku:sit.yaku.concat(yk),ym:sit.ym.concat(ym),fu,kind});
  // 国士無双
  if(closed && YAO.every(k=>c[k]>=1) && YAO.reduce((s,k)=>s+c[k],0)===14){ if(shapeOnly) return true; add([],[["国士無双",1]],30,"kokushi"); }
  // 七対子
  if(closed && conc.length===14 && c.slice(0,34).every(x=>x%2===0) && c[30]===0){
    if(shapeOnly) return true;
    const ks=[]; for(let k=0;k<34;k++) if(c[k]) ks.push(k);
    const quads=ks.filter(k=>c[k]===4).length;
    const allH=ks.every(isHonor), suits=new Set(ks.filter(k=>k<27).map(suitOf)), hasH=ks.some(isHonor);
    const chin=suits.size===1&&!hasH, hon=suits.size===1&&hasH, honro=ks.every(isYao);
    const yk=[], ym=[];
    if(chin) ym.push(["大車輪",1]);
    const manHon=hon&&[...suits][0]===0; // 萬子の混一色は役満
    if(manHon) ym.push(["萬子混一色",1]);
    if(quads>=3) ym.push(["4枚使い七対子（3組）",1]);
    if(allH) ym.push(["字一色",1]);
    if(ks.every(k=>!isYao(k))) yk.push(["断么九",1]);
    if(manHon){} else if(hon) yk.push(["小車輪",6]); else if(honro) yk.push(["混老頭七対子",6]); else if(!chin) yk.push(["七対子",2]);
    if(hon&&honro) yk.push(["混老頭",2]);
    if(quads>0 && quads<3) yk.push([`4枚使い×${quads}`,4*quads]);
    add(yk,ym,ctx.tsumo?25:30,"chiitoi"); // 七対子：ロンは30符、ツモは25符
  }
  // 通常形
  const need=4-called.length;
  for(const d of decomps(c.slice(0,34),need)){
    const places=[]; if(d.pair===winK) places.push(-1);
    d.sets.forEach((s,i)=>{ if((s.t==="pon"&&s.k===winK)||(s.t==="chi"&&winK>=s.k&&winK<=s.k+2)) places.push(i); });
    for(const pl of places){
      const sets=d.sets.map((s,i)=>({t:s.t,k:s.k,open:false,ronOpen:!ctx.tsumo&&i===pl&&s.t==="pon"}));
      const all=sets.concat(called.map(m=>({t:"pon",k:m.k,open:m.t!=="ankan",kan:m.t!=="pon"})));
      const pons=all.filter(s=>s.t==="pon"), chis=all.filter(s=>s.t==="chi");
      const windPons=pons.filter(s=>s.k>=27&&s.k<=30).length, windPair=d.pair>=27&&d.pair<=30;
      const dai4=windPons===4, sho4=windPons===3&&windPair;
      const uses30=d.pair===30||pons.some(s=>s.k===30);
      if(uses30 && !(dai4||sho4)) continue;
      if(shapeOnly) return true;
      let wait="ryanmen";
      if(pl===-1) wait="tanki"; else if(sets[pl].t==="pon") wait="shanpon";
      else { const w=winK-sets[pl].k; if(w===1) wait="kanchan"; else if((w===0&&sets[pl].k%9===6)||(w===2&&sets[pl].k%9===0)) wait="penchan"; }
      const ks=[d.pair,d.pair]; for(const s of all){ if(s.t==="pon") ks.push(s.k,s.k,s.k); else ks.push(s.k,s.k+1,s.k+2); }
      const yk=[], ym=[];
      const hasH=ks.some(isHonor), allH=ks.every(isHonor), suits=new Set(ks.filter(k=>k<27).map(suitOf));
      if(ks.every(k=>!isYao(k))) yk.push(["断么九",1]);
      for(const s of pons){
        if(s.k===31) yk.push(["役牌 白",1]); if(s.k===32) yk.push(["役牌 發",1]); if(s.k===33) yk.push(["役牌 中",1]);
        if(s.k===rw) yk.push(["場風 "+HON[rw-27],1]); if(s.k===sw) yk.push(["自風 "+HON[sw-27],1]);
      }
      const yakuPair=d.pair>=31||d.pair===rw||d.pair===sw;
      const pinfu=closed&&chis.length===4&&!yakuPair&&wait==="ryanmen";
      if(pinfu) yk.push(["平和",1]);
      if(closed){ const m={}; chis.forEach(s=>m[s.k]=(m[s.k]||0)+1); const n=Object.values(m).reduce((a,v)=>a+Math.floor(v/2),0);
        if(n===2) yk.push(["二盃口",3]); else if(n===1) yk.push(["一盃口",1]); }
      for(const b of [9,18]) if([b,b+3,b+6].every(x=>chis.some(s=>s.k===x))) yk.push(["一気通貫",closed?2:1]);
      for(const n of [0,2,8]) if([n,9+n,18+n].every(x=>pons.some(s=>s.k===x))) yk.push(["三色同刻",2]);
      if(pons.length===4) yk.push(["対々和",2]);
      // 三連刻（同じ色の数牌で3つ続いた刻子）2翻、四連刻（4つ続く）役満。鳴いても食い下がりなし
      { const pk=new Set(pons.filter(s=>s.k<27).map(s=>s.k)); let run=0;
        for(const k of pk){ if(pk.has(k-1)&&suitOf(k-1)===suitOf(k)) continue; let n=1; while(pk.has(k+n)&&suitOf(k+n)===suitOf(k)) n++; run=Math.max(run,n); }
        if(run>=4) ym.push(["四連刻",1]); else if(run===3) yk.push(["三連刻",2]); }
      // 三風刻（風牌の刻子3つ）2翻。鳴いても食い下がりなし（小四喜・大四喜のときは付けない）
      if(windPons>=3 && !(dai4||sho4)) yk.push(["三風刻",2]);
      const ank=sets.filter(s=>s.t==="pon"&&!s.ronOpen).length+called.filter(m=>m.t==="ankan").length;
      const kans=called.filter(m=>m.t!=="pon").length; if(kans===4) ym.push(["四槓子",1]); else if(kans===3) yk.push(["三槓子",2]);
      if(ank===4) ym.push(["四暗刻",1]); else if(ank===3) yk.push(["三暗刻",2]);
      const dp=pons.filter(s=>s.k>=31).length;
      if(dp===3) ym.push(["大三元",1]); else if(dp===2&&d.pair>=31) yk.push(["小三元",2]);
      if(dai4) ym.push(["大四喜",1]); else if(sho4) ym.push(["小四喜",1]);
      if(allH) ym.push(["字一色",1]);
      const chinro=ks.every(k=>k<27&&isYao(k)); if(chinro) ym.push(["清老頭",1]);
      if(ks.every(k=>[19,20,21,23,25,32].includes(k))) ym.push(["緑一色",1]);
      if(closed && suits.size===1 && !hasH){ const b=[...suits][0]*9; let ok=c[b]>=3&&c[b+8]>=3; for(let j=1;j<=7;j++) if(c[b+j]<1) ok=false; if(ok) ym.push(["九蓮宝燈",1]); }
      if(ks.every(isYao) && chis.length===0 && !allH && !chinro) yk.push(["混老頭",2]);
      const chantaOK=chis.length>0 && isYao(d.pair) && all.every(s=>s.t==="pon"?isYao(s.k):(s.k%9===0||s.k%9===6));
      if(chantaOK) yk.push(hasH?["チャンタ",closed?4:2]:["純チャン",closed?6:4]);
      if(suits.size===1){ if(hasH && [...suits][0]===0) ym.push(["萬子混一色",1]); // 萬子（1萬・9萬）と字牌だけの混一色は役満（鳴いても）
        else if(hasH) yk.push(["混一色",closed?3:2]); else yk.push(["清一色",closed?6:5]); }
      let fu;
      if(pinfu) fu=ctx.tsumo?20:30;
      else {
        fu=20; if(closed&&!ctx.tsumo) fu+=10; if(ctx.tsumo) fu+=2;
        if(["tanki","kanchan","penchan"].includes(wait)) fu+=2;
        if(d.pair>=31) fu+=2; if(d.pair===rw) fu+=2; if(d.pair===sw) fu+=2;
        for(const s of pons){ let f=isYao(s.k)?4:2; if(!s.open&&!s.ronOpen) f*=2; if(s.kan) f*=4; fu+=f; }
        if(!closed && fu===20) fu=30;
        fu=Math.ceil(fu/10)*10;
      }
      add(yk,ym,fu,"normal");
    }
  }
  if(shapeOnly) return false;
  let best=null;
  for(const r of cands){
    r.han=r.yaku.reduce((s,y)=>s+y[1],0);
    r.ymN=r.ym.reduce((s,y)=>s+y[1],0);
    if(r.ymN===0 && r.han===0) continue;
    r.key=r.ymN>0?1e7*r.ymN:basePts(r.han+(ctx.dora||0),r.fu)*100+r.han;
    if(!best||r.key>best.key) best=r;
  }
  return best;
}
const isAgariShape = (seat, conc, k) => evaluate(seat, conc, k, {tsumo:true}, true);
function waits(seat, conc){
  const w=[]; for(const k of ALLK){ if(isAgariShape(seat, conc.concat([{k,id:-1}]), k)) w.push(k); } return w;
}

const isClosed = P => P.melds.every(m=>m.t==="ankan");
// ===== ゲーム状態 =====
function newGame(){
  G={scores:[35000,35000,35000],chips:[0,0,0],dealer:0,phase:0,honba:0,kyotaku:0,over:false,log:[],hist:[],shubaUsed:[false,false,false],shubaOn:!!RULES.shuba};
  startHand();
}
function log(s){ G.log.unshift(s); if(G.log.length>60) G.log.pop(); }
var startHand=function(){
  const all=shuffle(buildTiles());
  const dead={kan:all.splice(-4),kita:all.splice(BON?-8:-4),hana:all.splice(-(RULES.hana===4||BON?4:RULES.hana===78?12:8)),dora:all.splice(-2),ura:all.splice(-2)};
  H={id:++handSeq,live:all,dead,p:[0,1,2].map(()=>({hand:[],melds:[],river:[],kita:[],hana:[],riichi:false,shuba:false,dbl:false,ippatsu:false,tempF:false,riichiF:false,calledFrom:false})),
     turn:G.dealer,noCalls:true,noNaki:[false,false,false],kanDora:[],kanUra:[],state:"idle",drawn:null,tobiPaid:[0,0,0],sel:null,prompt:null};
  H.startScores=G.scores.slice(); H.startChips=G.chips.slice(); H.label=roundLabel();
  // 割れ目：局の始めにランダムで1人（サイコロは使わない）
  H.wareme=RULES.wareme?Math.floor(Math.random()*3):null;
  for(let r=0;r<13;r++) for(let i=0;i<3;i++) H.p[(G.dealer+i)%3].hand.push(H.live.shift());
  for(const p of H.p) sortHand(p.hand);
  log(`── ${roundLabel()} 開始`); if(H.wareme!=null) log(`割れ目：${NAMES[H.wareme]}`); SE.shuffle();
  // 配牌の華牌・北は、各自の最初の手番で抜く（ツモ順を守る）
  for(let i=0;i<3;i++){ sortHand(H.p[(G.dealer+i)%3].hand); }
  drawFor(G.dealer);
}
function roundLabel(){
  const w=["東","南","返り東","南（2周目）"][Math.min(G.phase,3)];
  return `${w}${G.dealer+1}局 ${G.honba}本場`;
}
function doraKinds(list){ return list.filter(t=>t.k<34).map(t=>nextKind(t.k)); }

// ===== 華牌・北 =====
// 祝儀の倍率：シュバリーした人がもらう分×2、割れ目の人が払う・もらう分×2（重なれば×4）。ウマ・8万点超えは普通通り
const CHIP_PLAIN=["ウマ","8万点超え"];
function chipMult(from,to,why){
  if(!H||CHIP_PLAIN.includes(why)) return 1;
  let m=1;
  if(RULES.shuba && H.p[to] && H.p[to].shuba) m*=2;
  if(RULES.wareme && H.wareme!=null && (from===H.wareme||to===H.wareme)) m*=2;
  return m;
}
function payChips(from,to,n,why){ if(n<=0||from===to) return; n*=chipMult(from,to,why); G.chips[from]-=n; G.chips[to]+=n; if(R) R.chips.push({from,to,n,why}); else log(`${NAMES[from]} → ${NAMES[to]} 祝儀${n}枚（${why}）`); }
// 華の効果の種類（34春・35夏・36秋・37冬）。華牌はそのまま、セブンスターの特別な7は fk
const fkOf = t => t.k>=34 ? t.k : (t.fk||null);
// 特別な7を抜けるか：自分の番。リーチ中はいま引いた牌だけ
function starOptions(s){
  const P=H.p[s]; if(H.state!=="play"&&H.state!=="cpu"||H.turn!==s||H.afterCall===s) return [];
  return P.hand.filter(t=>t.fk && (!P.riichi || t===H.drawn)).map(t=>t.id);
}
function nukiHana(s, id){
  if(H.afterCall===s) return false; // ポンの直後は1枚切るだけ（手の華牌は次の自分の番に抜く）
  const P=H.p[s]; const t=id!=null ? P.hand.find(x=>x.id===id&&x.fk) : P.hand.find(x=>x.k>=34); if(!t) return false;
  if(id!=null && !starOptions(s).includes(id)) return false;
  P.hand.splice(P.hand.indexOf(t),1);
  if(t.fk){
    // 華の7は、その7で和了できる人がロンできる（抜いた効果より先に確かめる）
    const order=[(s+1)%3,(s+2)%3];
    const rons=[]; for(const o of order){ const r=ronResult(o,t,s); if(r) rons.push({o,...r,robbed:t}); }
    if(rons.length){
      const cpuR=rons.filter(x=>isCPU(x.o)), pend={};
      for(const x of rons) if(!isCPU(x.o)) pend[x.o]={ron:x,pon:false,kan:false,answer:null};
      H.limbo=t; // ロンを確かめている間の華の7（ロンされたら和了した人の手に入る）
      H.prompt={s,t,cpuR,pend,rob:true}; H.state="prompt"; render();
      if(!Object.keys(pend).length){ setTimeout(()=>resolvePrompt(),300); return "prompt"; }
      armAutoRon();
      H.promptTimer=setTimeout(()=>{ if(H.prompt) { for(const p of Object.values(H.prompt.pend)) if(!p.answer) p.answer="pass"; resolvePrompt(); } },30000);
      return "prompt";
    }
  }
  return finishNuki(s,t);
}
// 抜いた華（華牌・華の7）の効果と補充
function finishNuki(s,t){
  const P=H.p[s];
  P.hana.push(t);
  const fk=fkOf(t), nm=HON[fk-27]+(t.fk?"の7":"");
  log(`${NAMES[s]}：${nm}を抜いた`);
  const KN=["","一","二","三","四","五","六","七","八"];
  const nSpring=P.hana.filter(x=>fkOf(x)===34).length;
  const hasSpring=P.hana.some(x=>fkOf(x)===34), secondSpring=fk===34&&nSpring>=2; // 3枚目の春は、効果は2枚分までなので、ほかの華と同じ「追加一枚」
  if(secondSpring&&nSpring>=3) SE.say("春で、追加一枚です",s);
  else if(secondSpring) SE.say("春、二枚目です",s);
  else if(fk===34){ const n=P.hana.length; SE.say(n===1?"春の、一枚です":`春で、${KN[n]}枚です`,s); }
  else SE.say(hasSpring?`${HON[fk-27]}で、追加一枚です`:HON[fk-27],s);
  // 春を持っていれば、華牌を抜くたびに1枚（2枚目の春も、1枚目の春の効果で1枚。2枚目の春そのものの効果は和了時）
  if(hasSpring){ const n=fk===34&&!secondSpring?P.hana.length:1; for(const o of [0,1,2]) if(o!==s) payChips(o,s,n,"春"); }
  const r=H.dead.hana.pop(); if(r){ P.hand.push(r); H.drawn=r; H.rinshan=false; }
  return true;
}
function autoHana(s){ if(!isCPU(s)) return; while(nukiHana(s)); }
function nukiKita(s,k=30){ // 北（ボナンザは3萬も）を抜いて補充。抜いても一発は消えない。ポンの直後は抜けない
  if(!isNukiK(k)) return false;
  const P=H.p[s]; const t=P.hand.find(x=>x.k===k); if(!t||H.afterCall===s) return false;
  P.hand.splice(P.hand.indexOf(t),1); P.kita.push(t); log(`${NAMES[s]}：${tName(t)}を抜いた`); SE.say(k===30?"ぺー":"さんまん",s);
  const r=H.dead.kita.pop(); if(r){ P.hand.push(r); H.drawn=r; H.rinshan=false; autoHana(s); }
  return true;
}
function autoKita(s){ for(;;){ const t=H.p[s].hand.find(x=>isNukiK(x.k)); if(!t||!nukiKita(s,t.k)) break; } }

// ===== ツモ =====
function drawFor(s){
  H.turn=s; H.rinshan=false;
  if(H.live.length===0){ return exhaustive(); }
  const t=H.live.shift(); const P=H.p[s]; P.hand.push(t); H.drawn=t; SE.draw(s);
  H.haitei=H.live.length===0;
  autoHana(s);
  if(isCPU(s)){ H.state="cpu"; render(); setTimeout(()=>cpuTurn(s),420); }
  else { H.state="play"; autoTsumo(s); render(); setTimeout(()=>{ if(!autoTsumo(s)&&P.riichi) riichiAuto(s); },380); } // ツモれるなら最初から「ツモ（15）」と「キャンセル」を出す
}
function winCtx(s, tsumo){
  const P=H.p[s];
  return {tsumo, riichi:P.riichi, open:!!P.open, dbl:P.dbl, ippatsu:P.ippatsu,
    haitei:tsumo&&H.live.length===0&&!H.rinshan, houtei:!tsumo&&H.live.length===0, rinshan:tsumo&&!!H.rinshan,
    tenhou:tsumo&&s===G.dealer&&H.noCalls&&P.river.length===0,
    chihou:tsumo&&s!==G.dealer&&H.noCalls&&P.river.length===0};
}
function tryTsumo(s){
  const P=H.p[s];
  if(P.hand.some(x=>x.k>=34)) return null;
  // 白ポッチ（リーチ中のみ万能）
  if(P.riichi && H.drawn && H.drawn.pocchi){
    const rest=P.hand.filter(x=>x!==H.drawn); let best=null;
    for(const k of ALLK){ const v={k,id:-2,virtual:true}; const conc=rest.concat([v]); const ctx=winCtx(s,true); ctx.dora=doraInfo(s,conc).total;
      const r=evaluate(s,conc,k,ctx); if(r&&(!best||r.key>best.r.key)) best={r,conc,k}; }
    if(best) return {res:best.r,conc:best.conc,winK:best.k,pocchi:true};
  }
  if(!H.drawn||!P.hand.includes(H.drawn)) return null;
  const ctx=winCtx(s,true); ctx.dora=doraInfo(s,P.hand).total;
  const r=evaluate(s,P.hand,H.drawn.k,ctx);
  return r?{res:r,conc:P.hand.slice(),winK:H.drawn.k}:null;
}
// シュバリーできるか：ルールであり、この半荘でまだシュバ棒を出していない人間
function canShuba(s){ return !!(RULES.shuba && G.shubaUsed && !G.shubaUsed[s] && !isCPU(s)); }
function riichiOptions(s,open){
  const P=H.p[s];
  if(P.riichi||!isClosed(P)||G.scores[s]<(open?2000:1000)||H.live.length<3||P.hand.some(x=>x.k>=34)) return [];
  if(open && [0,1,2].filter(o=>o!==s).every(o=>H.p[o].riichi)) return []; // 3人目の追っかけリーチ（ほかの2人がもうリーチ）はオープンにできない
  const ids=[];
  const ok=discardable(s);
  for(const t of P.hand){ if(isNukiK(t.k)||t.k>=34||!ok.includes(t.id)) continue; const rest=P.hand.filter(x=>x!==t); if(shanten(rest,P.melds.length)===0 && waits(s,rest).length) ids.push(t.id); }
  return ids;
}
// ===== 白ポッチ（リーチ中は万能）：どの牌として使うか =====
// 当てはめられる牌ごとに、見えている情報（裏ドラは入れる。アリス・チューリップ・サイコロは入れない）で打点と祝儀を出す
function pocchiCands(s){
  const P=H.p[s]; if(!(P.riichi && H.drawn && H.drawn.pocchi)) return [];
  const rest=P.hand.filter(x=>x!==H.drawn), out=[], dealerWin=s===G.dealer;
  for(const k of ALLK){
    const v={k,id:-2,virtual:true}; const conc=rest.concat([v]); const ctx=winCtx(s,true); ctx.dora=doraInfo(s,conc).total;
    const r=evaluate(s,conc,k,ctx); if(!r) continue;
    const w={res:r,conc,winK:k,pocchi:true}, fp=finalPoints(s,w);
    const pay=[0,1,2].map(o=>{ if(o===s) return 0; let n=ceil1000(fp.base*((dealerWin||o===G.dealer)?2:1))+1000;
      if(RULES.wareme && H.wareme!=null && (o===H.wareme||s===H.wareme)) n*=2; return n+1000*G.honba; });
    const pts=pay.reduce((a,b)=>a+b,0);
    let chips=winChips(s,w,fp,true,null,true).got; const bm=bonaMult(s,w);
    const after=G.scores.map((v,o)=>o===s?v+pts+1000*G.kyotaku:v-pay[o]);
    for(const o of [0,1,2]) if(o!==s){ const due=tier(after[o])-H.tobiPaid[o]; if(due>0) chips+=due*bm*chipMult(o,s,"トビ賞"); } // トビ賞（ボナの倍率も）
    out.push({k,w,fp,pts,chips,after,pay});
  }
  return out;
}
// 終局したときに、その人がもらうウマ・8万点超えの祝儀（子のオーラスの時間切れで使う）
function umaIf(s,after,childWon){
  const max=Math.max(...after);
  const ends=after.some(x=>x<=0) || (max>40000 && (G.phase>=1 || (childWon && G.dealer===2)));
  if(!ends) return 0;
  const order=[0,1,2].sort((a,b)=>after[b]-after[a] || a-b), [a,b,c]=order; let n=0;
  if(BON){ if(after[b]>40000){ if(s===a) n+=25; if(s===c) n-=25; } else { if(s===a) n+=30; if(s===b) n-=5; if(s===c) n-=25; } }
  else { if(s===a) n+=15; if(after[b]>40000){ if(s===b) n+=5; if(s===c) n-=20; } else if(s===c) n-=15; }
  for(const o of [0,1,2]) if(after[o]>80000){ const m=3+Math.floor((after[o]-80001)/10000); n+= o===s ? 2*m : -m; }
  return n;
}
// 選び方：打点も祝儀もいちばんの牌が1つなら自動。分かれたら選択肢（打点優先・祝儀優先）を返す
function pocchiPlan(s){
  const cs=pocchiCands(s); if(!cs.length) return null;
  const by=(a,b,...f)=>{ for(const g of f){ const d=g(b)-g(a); if(d) return d; } return 0; };
  const bestP=cs.slice().sort((a,b)=>by(a,b,x=>x.pts,x=>x.chips))[0];
  const bestC=cs.slice().sort((a,b)=>by(a,b,x=>x.chips,x=>x.pts))[0];
  // 時間切れ・CPU：祝儀優先。子は終局するならウマも含めた祝儀で比べる
  const childWon=s!==G.dealer;
  const timeout=childWon ? cs.slice().sort((a,b)=>by(a,b,x=>x.chips+umaIf(s,x.after,true),x=>x.pts))[0] : bestC;
  return {cs,bestP,bestC,timeout,choice:bestP!==bestC};
}
// ツモ（白ポッチは使い方を決めてから）。人間で打点と祝儀が分かれるときは60秒の選択
const PCHOICE_MS = hooks.pchoiceWait!=null ? hooks.pchoiceWait : 60000;
function doTsumo(s){
  if((H.state!=="play"&&H.state!=="cpu")||H.turn!==s||H.pchoice) return false;
  const w=tryTsumo(s); if(!w) return false;
  if(!w.pocchi){ settleTsumo(s,w); return true; }
  const plan=pocchiPlan(s); if(!plan){ settleTsumo(s,w); return true; }
  if(!plan.choice||isCPU(s)){ settleTsumo(s,(plan.choice?plan.timeout:plan.bestP).w); return true; }
  const opts=[plan.bestP,plan.bestC];
  H.winAt=null;
  H.pchoice={s,opts,timeout:opts.indexOf(plan.timeout)>=0?opts.indexOf(plan.timeout):1,until:Date.now()+PCHOICE_MS};
  const pc=H.pchoice, hid=H.id;
  setTimeout(()=>{ if(dead||!H||H.id!==hid||H.pchoice!==pc) return; choosePocchi(s,pc.timeout,true); }, PCHOICE_MS);
  render(); return true;
}
function choosePocchi(s,i,byTimeout){
  const pc=H.pchoice; if(!pc||pc.s!==s||!pc.opts[i]) return false;
  let o=pc.opts[i];
  if(byTimeout && pc.opts.indexOf(o)!==pc.timeout) o=pc.opts[pc.timeout];
  H.pchoice=null; settleTsumo(s,o.w); return true;
}
// 自動和了：ツモれるのにツモもキャンセルも押さなければ、WIN_WAIT 後に自動でツモ（人間の手番のとき）
const winKeyOf = s => `${H.id}:${s}:${H.p[s].river.length}:${H.p[s].melds.length}:${H.drawn?H.drawn.id:""}`;
function autoTsumo(s){
  if(isCPU(s)||H.state!=="play"||H.turn!==s) return false;
  if(!tryTsumo(s)){ H.winAt=null; return false; }
  const key=winKeyOf(s); if(H.winSkip===key) return false;
  if(H.winKey===key) return true;
  H.winKey=key; H.winAt=Date.now()+WIN_WAIT; const hid=H.id;
  setTimeout(()=>{ if(dead||!H||H.id!==hid||H.state!=="play"||H.turn!==s||isCPU(s)||winKeyOf(s)!==key||H.winSkip===key) return;
    doTsumo(s); }, WIN_WAIT);
  render(); return true;
}
// ツモのキャンセル（リーチ中ならそのままツモ切り。リーチ中の見逃しはフリテン）
function cancelWin(s){
  if(H.state!=="play"||H.turn!==s||!tryTsumo(s)) return false;
  H.winSkip=winKeyOf(s); H.winAt=null;
  const P=H.p[s]; if(P.riichi){ P.riichiF=true; riichiAuto(s); }
  render(); return true;
}
// ロンできる人がロンもスキップも押さなければ、WIN_WAIT 後に自動でロン
function armAutoRon(){
  const pr=H.prompt; if(!pr) return;
  const ronO=Object.keys(pr.pend).map(Number).filter(o=>pr.pend[o].ron);
  if(!ronO.length) return;
  pr.winAt=Date.now()+WIN_WAIT; const hid=H.id;
  setTimeout(()=>{ if(dead||!H||H.id!==hid||H.prompt!==pr) return; for(const o of ronO) if(pr.pend[o]&&!pr.pend[o].answer&&H.prompt===pr) promptAnswer(o,"ron"); }, WIN_WAIT);
}
function riichiAuto(s){
  if(H.state!=="play"||H.turn!==s||!H.drawn) return; const P=H.p[s];
  if(!P.riichi) return;
  if(tryTsumo(s) && H.winSkip!==winKeyOf(s)) return; // ボタンで選ぶ（キャンセルしたらツモ切り）
  if(P.hand.some(x=>x.k>=34)) return; // 華は抜いてから
  if(isNukiK(H.drawn.k)) return; // 引いた北（ボナンザは3萬も）は抜くか持つか選ぶ（切れない）
  if(H.drawn.fk) return; // 引いた特別な7は、抜くか切るかを選ぶ
  if(kanOptions(s).length) return; // カンするか選べる
  discard(s,H.drawn.id,false);
}

// ===== 打牌 =====
function discard(s, id, riichi, open, shuba){
  if((H.state!=="play"&&H.state!=="cpu")||H.turn!==s) return; // 自分の番の「切る前」だけ（切ったあと次のツモまでの間は受け付けない）
  const P=H.p[s]; const t=P.hand.find(x=>x.id===id); if(!t||isNukiK(t.k)||t.k>=34) return;
  if(!P.riichi && !discardable(s).includes(id)) return;
  P.hand.splice(P.hand.indexOf(t),1); sortHand(P.hand);
  if(P.ippatsu && !riichi) P.ippatsu=false;
  const doShuba=!!(riichi && shuba && canShuba(s));
  if(doShuba){ P.shuba=true; G.shubaUsed[s]=true; log(`${NAMES[s]}：シュバ棒を出した（このあともらう祝儀が2倍）`); }
  if(riichi){ SE.say(doShuba?(open?"シュバオープン":"シュバリー"):open?"オープンリーチ":"リーチ",s); P.riichi=true; P.open=!!open; P.dbl=P.river.length===0&&H.noCalls; P.ippatsu=true; G.scores[s]-=open?2000:1000; G.kyotaku+=open?2:1; log(`${NAMES[s]}：${open?"オープンリーチ":"リーチ"}`); }
  if(!P.riichi) P.tempF=false;
  P.river.push({t,riichi,tg:t===H.drawn}); H.drawn=null; H.winAt=null; H.afterCall=null; // tg：ツモ切り（引いた牌をそのまま切った） H.rinshan=false; H.last={s,t}; SE.clack();
  log(`${NAMES[s]}：${tName(t)}を切った`);
  H.state="wait"; // 切った瞬間に「次の人を待つ」にする（次のツモまでの間に2枚目を切れないように。北・華・ツモも受け付けない）
  afterDiscard(s,t);
}
function furiten(o){
  const P=H.p[o]; if(P.tempF||P.riichiF) return true;
  const w=waits(o,P.hand); return P.river.some(r=>w.includes(r.t.k)) || P.hana.some(t=>t.fk&&w.includes(t.k)) || (P.kita.some(t=>t.k===30)&&w.includes(30)); // 自分で抜いた華の7・北も、その牌が待ちなら切ったのと同じくフリテン
}
function ronResult(o,t,d){
  const P=H.p[o]; if(furiten(o)) return null;
  const conc=P.hand.concat([t]); const ctx=winCtx(o,false); ctx.dora=doraInfo(o,conc).total;
  let r=evaluate(o,conc,t.k,ctx);
  // オープンリーチに、リーチしていない人が放銃したら役満
  if(r && P.open && d!=null && !H.p[d].riichi && r.ymN<1) r=Object.assign({},r,{ym:[["オープンリーチ放銃",1]],ymN:1,key:1e7});
  return r?{res:r,conc,winK:t.k}:null;
}
// 包：大三元の3つ目の三元牌を鳴かせた人
function checkPao(o,from,k){
  const P=H.p[o];
  if(k>=31&&k<=33 && P.melds.filter(m=>m.k>=31&&m.k<=33).length===3 && !P.pao){ P.pao={by:from,ym:"大三元"}; log(`${NAMES[from]}：大三元の包`); }
}
function paoOf(s,w){ const P=H.p[s]; return P.pao && P.pao.by!==s && w.res.ym.some(y=>y[0]===P.pao.ym) ? P.pao.by : null; }
function canPonOf(o,t){ const P=H.p[o]; return !P.riichi && !isNukiK(t.k) && H.live.length>0 && P.hand.filter(x=>x.k===t.k).length>=2; }
function canKanOf(o,t){ const P=H.p[o]; return !P.riichi && !isNukiK(t.k) && H.live.length>0 && H.dead.kan.length>0 && P.hand.filter(x=>x.k===t.k).length>=3; }
function afterDiscard(s,t){
  const order=[(s+1)%3,(s+2)%3];
  const rons=[]; for(const o of order){ const r=ronResult(o,t,s); if(r) rons.push({o,...r}); }
  const cpuR=rons.filter(x=>isCPU(x.o));
  const pend={};
  for(const o of order){ if(isCPU(o)) continue;
    const hr=rons.find(x=>x.o===o)||null; const pon=!H.noNaki[o]&&canPonOf(o,t), kan=!H.noNaki[o]&&canKanOf(o,t);
    if(hr||((pon||kan)&&!cpuR.length)) pend[o]={ron:hr,pon,kan,answer:null}; }
  if(Object.keys(pend).length){
    H.state="prompt"; H.prompt={s,t,cpuR,pend}; render();
    armAutoRon();
    H.promptTimer=setTimeout(()=>{ if(H.prompt) { for(const p of Object.values(H.prompt.pend)) if(!p.answer) p.answer="pass"; resolvePrompt(); } },30000);
    return;
  }
  if(cpuR.length) return settleRon(s,t,cpuR);
  for(const o of order){ if(isCPU(o) && canPonOf(o,t) && cpuWantsPon(o,t.k)) return doPon(o,s,t); }
  setTimeout(()=>drawFor((s+1)%3), 260);
}
function promptAnswer(o,a){
  const pr=H.prompt; if(!pr||!pr.pend[o]||pr.pend[o].answer) return false;
  const p=pr.pend[o];
  if((a==="ron"&&!p.ron)||(a==="pon"&&!p.pon)||(a==="kan"&&!p.kan)) return false;
  p.answer=a;
  const pend=Object.values(pr.pend);
  // ロンが出ていて、ロンできる人の返事が全部そろったら、ポン・カンの返事は待たずに成立
  const ronWaiting=pend.some(x=>x.ron&&!x.answer);
  const anyRon=pr.cpuR.length>0||pend.some(x=>x.answer==="ron");
  if(anyRon && !ronWaiting) resolvePrompt();
  else if(pend.every(x=>x.answer)) resolvePrompt(); else render();
  return true;
}
function resolvePrompt(){
  const pr=H.prompt; if(!pr) return; clearTimeout(H.promptTimer); H.prompt=null;
  const order=[(pr.s+1)%3,(pr.s+2)%3];
  const ronList=pr.cpuR.slice();
  for(const o of order){ const p=pr.pend[o]; if(!p) continue;
    if(p.answer==="ron") ronList.push(p.ron);
    else if(p.ron){ const P=H.p[o]; if(P.riichi) P.riichiF=true; else P.tempF=true; } }
  if(ronList.length) return settleRon(pr.s,pr.t,ronList.sort((x,y)=>((x.o-pr.s+3)%3)-((y.o-pr.s+3)%3)));
  if(pr.rob){ // 華の7を抜いたのをだれもロンしなかった：抜くのを続けて、その人の番を続ける
    const s=pr.s; H.limbo=null; finishNuki(s,pr.t);
    if(isCPU(s)){ autoHana(s); H.state="cpu"; render(); setTimeout(()=>cpuTurn(s),300); }
    else { H.state="play"; H.turn=s; autoTsumo(s); render(); setTimeout(()=>{ if(!autoTsumo(s)&&H.p[s].riichi) riichiAuto(s); },380); }
    return;
  }
  for(const o of order){ const p=pr.pend[o]; if(p&&p.answer==="kan") return doKan(o,"minkan",pr.t.k,pr.s,pr.t); if(p&&p.answer==="pon") return doPon(o,pr.s,pr.t); }
  for(const o of order){ if(isCPU(o) && canPonOf(o,pr.t) && cpuWantsPon(o,pr.t.k)) return doPon(o,pr.s,pr.t); }
  drawFor((pr.s+1)%3);
}
function cpuWantsPon(o,k){ return [31,32,33,roundWind(),seatWind(o)].includes(k); }
function doPon(o,from,t){
  const P=H.p[o]; const two=P.hand.filter(x=>x.k===t.k).slice(0,2);
  P.hand=P.hand.filter(x=>!two.includes(x));
  P.melds.push({t:"pon",k:t.k,tiles:[...two,t],from}); checkPao(o,from,t.k);
  const rv=H.p[from].river; rv[rv.length-1].called=true; H.p[from].calledFrom=true;
  H.noCalls=false; for(const p of H.p) p.ippatsu=false;
  log(`${NAMES[o]}：ポン（${kName(t.k)}）`); SE.say("ポン",o);
  H.turn=o; H.drawn=null; H.afterCall=o; // ポンのあとは1枚切るだけ（北・華の7は抜けない）
  if(isCPU(o)){ H.state="cpu"; render(); setTimeout(()=>cpuDiscard(o),420); }
  else { H.state="play"; render(); }
}

// ===== カン =====
// 暗槓に使う4枚（セブンスターの7は5枚以上持てるので、普通の7→虹→華の7の順に選び、華の7は手に残す）
const kanFour=(P,k)=>P.hand.filter(x=>x.k===k).sort((a,b)=>(a.fk?2:a.rainbow?1:0)-(b.fk?2:b.rainbow?1:0)).slice(0,4);
function riichiKanOK(s,k){
  const P=H.p[s]; if(!H.drawn||H.drawn.k!==k) return false;
  const w1=waits(s,P.hand.filter(t=>t!==H.drawn));
  const four=kanFour(P,k); P.melds.push({t:"ankan",k,tiles:four}); const w2=waits(s,P.hand.filter(t=>!four.includes(t))); P.melds.pop();
  return w1.length>0 && w1.join()===w2.join();
}
function kanOptions(s){
  const P=H.p[s]; if(!H.dead.kan.length||H.live.length===0) return [];
  const c=counts(P.hand), res=[];
  for(let k=0;k<34;k++) if(!isNukiK(k) && c[k]>=4 && (!P.riichi||riichiKanOK(s,k))) res.push({type:"ankan",k});
  if(!P.riichi) for(const m of P.melds) if(m.t==="pon" && c[m.k]>=1) res.push({type:"kakan",k:m.k});
  return res;
}
function doKan(s,type,k,from,t){
  H.winAt=null;
  const P=H.p[s];
  if(type==="ankan"){ const four=kanFour(P,k); P.hand=P.hand.filter(x=>!four.includes(x)); P.melds.push({t:"ankan",k,tiles:four}); }
  else if(type==="kakan"){ const x=P.hand.find(y=>y.k===k); P.hand.splice(P.hand.indexOf(x),1); const m=P.melds.find(m=>m.t==="pon"&&m.k===k); m.t="kakan"; m.tiles.push(x); }
  else { const three=P.hand.filter(x=>x.k===k).slice(0,3); P.hand=P.hand.filter(x=>!three.includes(x)); P.melds.push({t:"minkan",k,tiles:[...three,t],from}); checkPao(s,from,k); const rv=H.p[from].river; rv[rv.length-1].called=true; H.p[from].calledFrom=true; }
  H.noCalls=false; for(const p of H.p) p.ippatsu=false;
  log(`${NAMES[s]}：カン（${kName(k)}）`); SE.say("カン",s);
  sortHand(P.hand);
  if(H.live.length>=2){ H.kanDora.push(H.live.pop()); H.kanUra.push(H.live.pop()); }
  const r=H.dead.kan.pop(); P.hand.push(r); H.drawn=r; H.rinshan=true; H.turn=s;
  autoHana(s);
  if(isCPU(s)){ autoKita(s); H.state="cpu"; render(); setTimeout(()=>cpuTurn(s),420); }
  else { H.state="play"; autoTsumo(s); render(); setTimeout(()=>{ if(!autoTsumo(s)&&P.riichi) riichiAuto(s); },380); } // ツモれるなら最初から「ツモ（15）」と「キャンセル」を出す
}

// ===== CPU =====
function cpuTurn(s){
  const P=H.p[s];
  autoKita(s);
  if(doTsumo(s)) return;
  const ko=kanOptions(s); if(ko.length) return doKan(s,ko[0].type,ko[0].k);
  if(P.riichi){ if(H.drawn&&H.drawn.fk){ const r=nukiHana(s,H.drawn.id); if(r==="prompt") return; if(r){ autoHana(s); return setTimeout(()=>cpuTurn(s),300); } } return discard(s,H.drawn?H.drawn.id:P.hand[P.hand.length-1].id,false); }
  cpuDiscard(s);
}
// 切れる牌：北・華は不可。リーチしていない人は、オープンリーチの当たり牌は不可（全部当たりなら全部可）
function discardable(s){
  const P=H.p[s]; const cand=P.hand.filter(t=>!isNukiK(t.k)&&t.k<34);
  const danger=openDanger(s); if(!danger.length) return cand.map(t=>t.id);
  const safe=cand.filter(t=>!danger.includes(t.k));
  return (safe.length?safe:cand).map(t=>t.id);
}
function openDanger(s){
  const P=H.p[s]; if(P.riichi) return [];
  const d=new Set(); for(const o of [0,1,2]) if(o!==s && H.p[o].open) for(const k of waits(o,H.p[o].hand)) d.add(k);
  return [...d];
}
function cpuDiscard(s){
  const P=H.p[s]; const calls=P.melds.length;
  let best=null; const danger=openDanger(s);
  const c=counts(P.hand);
  for(const t of P.hand){
    if(isNukiK(t.k)||t.k>=34) continue;
    const rest=P.hand.filter(x=>x!==t); const sh=shanten(rest,calls);
    let v=0; const k=t.k;
    if(k<27){ for(const d of [-2,-1,1,2]){ const n=k+d; if(n>=0&&n<27&&suitOf(n)===suitOf(k)) v+=c[n]; } }
    v+=(c[k]-1)*2; if(cpuWantsPon(s,k)) v+=1; if(t.red||t.gold) v+=3; if(k===30) v-=5;
    const score=sh*100+v+(danger.includes(k)?100000:0);
    if(!best||score<best.score) best={t,score,sh};
  }
  if(best.t.fk){ const r=nukiHana(s,best.t.id); if(r==="prompt") return; if(r){ autoHana(s); return setTimeout(()=>cpuTurn(s),300); } } // 華の7は切らずに抜く
  const canR=!P.riichi&&isClosed(P)&&G.scores[s]>=1000&&H.live.length>=3&&best.sh===0&&waits(s,P.hand.filter(x=>x!==best.t)).length>0;
  discard(s,best.t.id,canR);
}

// ===== ドラ =====
function doraInfo(s, conc){
  const P=H.p[s];
  const tiles=conc.concat(...P.melds.map(m=>m.tiles));
  const dk=doraKinds(H.dead.dora.concat(H.kanDora)), uk=P.riichi?doraKinds(H.dead.ura.concat(H.kanUra)):[];
  const fl=flowersFor(s,conc);
  const akiN=fl.all.filter(k=>k===36).length, aki=akiN>0;
  let dora=0; for(const t of tiles) for(const k of dk) if(t.k===k&&!t.virtualSkip) dora++;
  dora+=P.kita.filter(t=>t.k===2).length*dk.filter(k=>k===2).length; // 抜いた3萬も、3萬がドラならドラ
  const aka=tiles.filter(t=>t.red).length, gold=tiles.filter(t=>t.gold).length, rainbow=tiles.filter(t=>t.rainbow).length;
  const sap=tiles.filter(t=>t.sapphire).length, bon5=tiles.filter(t=>t.bona&&(t.k===13||t.k===22)).length; // ボナンザ：サファ5p・ボナ5p・ボナ5sも赤5と同じくドラ1つ（グミ3m・ボナ3mはドラではない）
  const akaDora=(aka+gold+rainbow+sap+bon5)*(aki?2:1); // 虹の7も赤5と同じくドラ1つ（秋で2倍）
  const kn=P.kita.filter(t=>t.k===30).length, m3=P.kita.filter(t=>t.k===2).length; // 抜き北・抜き3萬
  const aki2=akiN>=2; // 秋秋
  const kitaDora=kn+(kn===4?4:0)+kn*dk.filter(k=>k===30).length; // 北1枚1つ、4枚そろえば＋4
  const akiF=aki2?fl.all.length:0; // 秋秋：華牌の数（抜いた華牌・華の7、手牌の華の7、ドラ表示・裏ドラ表示の華牌）がドラ
  let ura=0; for(const t of tiles) for(const k of uk) if(t.k===k) ura++;
  if(kn<4) ura+=kn*uk.filter(k=>k===30).length;
  ura+=m3*uk.filter(k=>k===2).length;
  return {dora,aka,gold,rainbow,sap,bon5,akaDora,kitaDora,kn,ura,total:dora+akaDora+kitaDora+ura+akiF,aki,aki2,akiF};
}
function flowersFor(s,conc){
  const P=H.p[s];
  const own=P.hana.map(fkOf);
  const hand=(conc||P.hand).concat(...P.melds.map(m=>m.tiles)).filter(t=>t.fk).map(t=>t.fk); // 手に持ったままの特別な7
  const ind=H.dead.dora.concat(H.kanDora).filter(t=>fkOf(t)).map(fkOf); // ドラ表示（カンドラも）の華牌・華の7（華の7は普通の7としてもドラを決める）
  const ura=P.riichi?H.dead.ura.concat(H.kanUra).filter(t=>fkOf(t)).map(fkOf):[];
  return {own,ind,ura,hand,all:own.concat(ind,ura,hand)};
}

// ===== 精算 =====
function tier(sc){ return sc<=0?3+Math.floor(-sc/10000):0; }
// 割れ目の人が払う・もらう和了の点数は2倍（hb＝本場の分は倍にしない。ノーテン罰符も普通通り）
const PTS_WAREME=["ツモ","ロン","包（全額）","包（折半）","流し役満"];
function payPts(from,to,n,why,noTobi,hb=0){
  if(RULES.wareme && H && H.wareme!=null && (from===H.wareme||to===H.wareme) && PTS_WAREME.includes(why)) n*=2;
  n+=hb;
  if(n<=0) return; G.scores[from]-=n; G.scores[to]+=n; R.pts.push({from,to,n,why});
  if(!noTobi){ const due=tier(G.scores[from])-H.tobiPaid[from]; if(due>0){ H.tobiPaid[from]+=due; payChips(from,to,due*bmOf(to),"トビ賞"); } }
}
function finalPoints(s, w){
  const r=w.res; const di=doraInfo(s,w.conc); const fl=flowersFor(s,w.conc);
  let base, han=r.han+di.total, label;
  const summer=Math.min(2,fl.all.filter(k=>k===35).length); // 夏1枚につきワンランクアップ（3枚あっても2つまで）
  let kazoe=false;
  if(r.ymN>0){
    base=8000*r.ymN; label=r.ymN>1?`${r.ymN}倍役満`:"役満"; han=null;
    if(summer){ const m=4*r.ymN+summer; base=2000*m; label=`${m}倍満`; } // 夏：役満→5倍満（夏2枚なら6倍満）、ダブル役満→9倍満…（祝儀は役満のまま）
  } else {
    base=basePts(han,r.fu);
    for(let i=0;i<summer;i++){
      if(base<2000){ han+=1; base=basePts(han,r.fu); }
      else base={2000:3000,3000:4000,4000:6000,6000:8000,8000:10000,10000:12000}[base]||base;
    }
    kazoe=base>=8000;
    label=RANK[base]||`${r.fu}符${han}翻`;
  }
  return {base,han,label,di,fl,kazoe};
}
function newR(){ R={pts:[],chips:[],dice:[],alice:[],wins:[],draw:null,handDealer:G.dealer,handPhase:G.phase,handHonba:G.honba,wareme:H?H.wareme:null,shuba:H?H.p.map(p=>!!p.shuba):[false,false,false]}; }
function settleTsumo(s,w){
  SE.say("ツモ",s); SE.win();
  newR(); const P=H.p[s]; const fp=finalPoints(s,w); const dealerWin=s===G.dealer;
  H.bm={[s]:bonaMult(s,w)};
  const pao=paoOf(s,w);
  if(pao!=null){
    // 包の役満（大三元）1つ分は包の人が全額、残り（複合分・夏の上乗せ）は普通のツモ
    payPts(pao,s,ceil1000(8000*(dealerWin?6:4)),"包（全額）",false,2000*G.honba);
    const rest=fp.base-8000;
    if(rest>0) for(const o of [0,1,2]) if(o!==s){ const mult=(dealerWin||o===G.dealer)?2:1; payPts(o,s,ceil1000(rest*mult)+1000,"ツモ"); }
  }
  else for(const o of [0,1,2]) if(o!==s){
    const mult=(dealerWin||o===G.dealer)?2:1;
    payPts(o,s,ceil1000(fp.base*mult)+1000,"ツモ",false,1000*G.honba);
  }
  if(G.kyotaku){ G.scores[s]+=1000*G.kyotaku; R.pts.push({from:-1,to:s,n:1000*G.kyotaku,why:"供託"}); G.kyotaku=0; }
  const chips=winChips(s,w,fp,true,null);
  R.wins.push({s,w,fp,tsumo:true,chips,pao,alice:R.lastAlice});
  finishHand([s]);
}
function settleRon(d,t,list){
  list.forEach(x=>SE.say("ロン",x.o)); SE.win();
  // リーチ（シュバリー）の宣言牌でロンされたら不成立：リーチ棒は払わない扱いで戻し、シュバ棒も使っていない扱いにする
  { const D=H.p[d], last=D.river[D.river.length-1];
    if(D.riichi && last && last.riichi && last.t===t){
      const amt=D.open?2000:1000; G.scores[d]+=amt; G.kyotaku=Math.max(0,G.kyotaku-amt/1000);
      D.riichi=false; D.open=false; D.ippatsu=false; D.dbl=false;
      if(D.shuba){ D.shuba=false; G.shubaUsed[d]=false; }
      log(`${NAMES[d]}：宣言牌でロンされたのでリーチは不成立`);
    } }
  newR();
  H.bm={}; for(const w of list) H.bm[w.o]=bonaMult(w.o,w);
  list.forEach((w,i)=>{
    const s=w.o; const fp=finalPoints(s,w); const mult=s===G.dealer?6:4;
    const pao=paoOf(s,w), amt=ceil1000(fp.base*mult), hb=(i===0?2000*G.honba:0);
    if(pao!=null && pao!==d){ const pa=ceil1000(8000*mult); payPts(d,s,pa/2+(amt-pa),"ロン",false,hb); payPts(pao,s,pa/2,"包（折半）"); }
    else payPts(d,s,amt,"ロン",false,hb);
    if(i===0&&G.kyotaku){ G.scores[s]+=1000*G.kyotaku; R.pts.push({from:-1,to:s,n:1000*G.kyotaku,why:"供託"}); G.kyotaku=0; }
    const chips=winChips(s,w,fp,false,d);
    R.wins.push({s,w,fp,tsumo:false,from:d,chips,pao,alice:R.lastAlice});
  });
  finishHand(list.map(x=>x.o));
}
// dry：精算せずに、見えている分（サイコロ・アリス・チューリップを除く）の祝儀だけを数えて返す（白ポッチの選択用）
// ボナンザの倍率：和了形のボナ牌（ポッチとしてツモったボナポッチも）＋抜いたボナ3萬＋ドラ表示・カンドラ表示（リーチ和了なら裏ドラ表示も）のボナ牌の数。1枚なら等倍、2枚で2倍…
function bonaMult(s,w){
  if(!BON) return 1; const P=H.p[s], pTile=w.pocchi?H.drawn:null;
  const n=w.conc.concat(...P.melds.map(m=>m.tiles),P.kita).filter(t=>t.bona).length+(pTile&&pTile.bona?1:0)
    +H.dead.dora.concat(H.kanDora).filter(t=>t.bona).length+(P.riichi?H.dead.ura.concat(H.kanUra).filter(t=>t.bona).length:0);
  return Math.max(1,n);
}
const bmOf = s => (H && H.bm && H.bm[s]) || 1; // 和了した人のボナ倍率（トビ賞にもかける）
function winChips(s,w,fp,tsumo,d,dry){
  const P=H.p[s], r=w.res, di=fp.di, closed=isClosed(P); const others=[0,1,2].filter(o=>o!==s);
  const lines=[]; let got=0;
  // ボナンザの倍率：和了形のボナ牌（ポッチとして使ったボナポッチも）＋ドラ表示（カンドラ・リーチなら裏ドラも）のボナ牌の数。1枚なら等倍、2枚で2倍…（和了のときの祝儀だけ）
  const pTile=w.pocchi?H.drawn:null;
  const BM=bonaMult(s,w); if(BM>1) lines.push([`ボナンザ ×${BM}`,0,"倍率"]);
  const give=(o,n,why)=>{ n*=BM; if(dry){ if(n>0&&o!==s) got+=n*chipMult(o,s,why); } else payChips(o,s,n,why); };
  const pay=(n,why,both)=>{ if(n<=0) return; lines.push([why,n,both||tsumo?"2人から":"放銃者から"]); if(both||tsumo) others.forEach(o=>give(o,n,why)); else give(d,n,why); };
  const dice=(why)=>{ if(dry){ lines.push([why+"（サイコロ）",0,"2人から"]); return; } const x=rollDice(); R.dice.push({s,why,...x}); lines.push([why+"（サイコロ）",x.total,"2人から"]); others.forEach(o=>payChips(o,s,x.total*BM,why+" サイコロ")); };
  const pocchiIppatsu=w.pocchi&&tsumo&&P.ippatsu;
  pay(di.aka,"赤5"); pay(di.gold*2,"金5");
  if(BON){ const ts=w.conc.concat(...P.melds.map(m=>m.tiles),P.kita), n=f=>ts.filter(f).length; // 抜いた3萬も数える
    pay(n(t=>t.sapphire)*3,"サファ5p"); pay(n(t=>t.bona&&t.k===13)*3,"ボナ5p"); pay(n(t=>t.bona&&t.k===22)*3,"ボナ5s");
    pay(n(t=>t.gummy)*1,"グミ3m"); pay(n(t=>t.bona&&t.k===2)*3,"ボナ3m"); pay(n(t=>t.bona&&t.pocchi)*3,"ボナポッチ"); } // 手牌で使ったボナポッチ
  pay((di.rainbow||0)*3,"虹7"); pay(di.kn,"抜き北"); pay(di.ura,"裏ドラ");
  if(P.ippatsu&&P.riichi&&!pocchiIppatsu) pay(1,"一発");
  if(r.ymN>0){ const pao=paoOf(s,w);
    if(pao!=null){ lines.push(["役満（包）",10,"包から"]); give(pao,10,"役満（包）"); if(r.ymN>1) pay(tsumo?5*(r.ymN-1):10*(r.ymN-1),"役満"); }
    else pay(tsumo?5*r.ymN:10*r.ymN,"役満");
    for(let i=0;i<r.ymN;i++) dice("役満"); }
  else if(fp.kazoe){ pay(tsumo?5:10,"数え役満"); }
  else if(fp.base===6000){ pay(3,"三倍満",true); }
  const tiles=w.conc.concat(...P.melds.map(m=>m.tiles));
  if(closed && tiles.some(t=>t.red&&t.k===13)&&tiles.some(t=>t.gold&&t.k===13)&&tiles.some(t=>t.red&&t.k===22)&&tiles.some(t=>t.gold&&t.k===22)) dice("赤金4枚");
  if(BON && closed && tiles.some(t=>t.sapphire)&&tiles.some(t=>t.bona&&t.k===13)&&tiles.some(t=>t.gold&&t.k===22)&&tiles.some(t=>t.bona&&t.k===22)) dice("面前オールスター"); // ボナンザ：サファ5p・ボナ5p・金5s・ボナ5sを4枚とも使った門前の和了
  if(P.kita.filter(t=>t.k===30).length===4) dice("北4枚");
  if(SEVEN && tiles.filter(t=>t.fk||t.rainbow).length>=4) dice("セブンスター"); // 華の7・虹の7（6枚）のうち4枚以上を手牌で使って和了
  const mine=P.hana.map(fkOf).concat(tiles.filter(t=>t.fk).map(t=>t.fk)); // 抜いた華＋和了形（手牌・鳴き）で使った華の7（相手が抜いた華の7をロンしたら、その牌も和了形に入る）
  const sets=Math.min(...[34,35,36,37].map(k=>mine.filter(f=>f===k).length));
  for(let i=0;i<sets;i++) dice(RULES.hana===4||BON?"華牌4枚":"春夏秋冬");
  // 春（和了時）：1枚目の春は表示牌の華牌×1枚を追加、2枚目の春（自分の2枚目か表示牌の春）は全部の華牌×1枚（華4・華8共通）
  {
    const atWin=fp.fl.ind.concat(fp.fl.ura,fp.fl.hand), indF=atWin.length, ownS=P.hana.filter(t=>fkOf(t)===34).length;
    const springs=ownS+atWin.filter(k=>k===34).length, allF=P.hana.length+indF;
    // 名前は、華牌がどこから来たか（ドラ・裏ドラ表示か、手牌の華の7か）に合わせる
    const nInd=fp.fl.ind.length+fp.fl.ura.length, nHand=fp.fl.hand.length;
    const where=nInd&&nHand?"表示牌・手牌":nHand?"手牌":"表示牌";
    if(ownS>=1 && indF) pay(indF,`春（${where}の華牌）`,true);
    if(ownS===0 && springs>=1){ // 1枚目の春が、表示牌か手牌の華の7のとき
      const sInd=fp.fl.ind.concat(fp.fl.ura).includes(34), sHand=fp.fl.hand.includes(34);
      pay(allF,sHand&&!sInd?"手牌の春":sHand&&sInd?"表示牌・手牌の春":"表示牌の春",true); }
    if(springs>=2) pay(allF,"2枚目の春",true);
  }
  if(w.pocchi){ if(pTile&&pTile.bona) pay(3,"ボナポッチ",true); if(pocchiIppatsu){ pay(4,"白ポッチ一発",true); dice("白ポッチ一発"); } else if(!(pTile&&pTile.bona)) pay(1,"白ポッチ",true); }
  if(dry) return {lines,got};
  R.lastAlice=null; // アリス・チューリップは和了した人ごとに持つ（ダブロンで混ざらないように）
  if(fp.fl.all.includes(37)){ // 冬：アリス（冬2枚ならチューリップ）
    // ドラ表示牌の隣（残りの山の最後）から順にめくる。嶺上牌はさわらない
    const tulip=fp.fl.all.filter(k=>k===37).length>=2; const AL={list:[],out:true,tulip}; R.lastAlice=AL;
    const src=H.live.slice().reverse(); const mult=closed?2:1; let total=0;
    // チューリップ：めくった牌と前後1つ（9→1・白發中・東南西北はつながる）が当たり。抜き北も持っている北として数える
    const own=tiles.concat(P.kita); // 抜き北も持っている北として数える（アリス・チューリップとも）
    for(const t of src){
      if(t.k>=34){ const n=fp.fl.all.length*mult; AL.list.push({t,hit:true,n}); total+=n; continue; } // 抜いた華牌＋ドラ表示・裏ドラ表示の華牌
      const kc=(tulip?tulipKinds(t.k).reduce((a,k)=>a+own.filter(x=>x.k===k).length,0):own.filter(x=>x.k===t.k).length)+(t.fk?fp.fl.all.length:0); // 華の7は華牌としても当たり
      if(kc>0){ AL.list.push({t,hit:true,n:kc*mult}); total+=kc*mult; } else { AL.list.push({t,hit:false}); AL.out=false; break; }
    }
    pay(total,tulip?"チューリップ":"アリス");
  }
  return lines;
}
// チューリップで当たりになる牌の種類：同じ牌と前後1つ（数牌は9の次が1、三元牌は白發中、風牌は東南西北でつながる）
function tulipKinds(k){
  if(k<27){ const b=k-k%9, n=k%9; return [b+(n+8)%9, k, b+(n+1)%9]; }
  if(k<31){ const n=k-27; return [27+(n+3)%4, k, 27+(n+1)%4]; }
  const n=k-31; return [31+(n+2)%3, k, 31+(n+1)%3];
}
function exhaustive(){
  newR(); H.state="result";
  const ten=[0,1,2].map(s=>shanten(H.p[s].hand,H.p[s].melds.length)===0 && waits(s,H.p[s].hand).length>0);
  const naga=[0,1,2].filter(s=>!H.p[s].calledFrom && H.p[s].river.length>0 && H.p[s].river.every(r=>isYao(r.t.k)) && !H.p[s].river.some(r=>r.called));
  R.draw={ten,naga};
  if(naga.length){
    const s=naga[0]; const others=[0,1,2].filter(o=>o!==s);
    for(const o of others){ const mult=(s===G.dealer||o===G.dealer)?2:1; payPts(o,s,ceil1000(8000*mult)+1000,"流し役満"); }
    others.forEach(o=>payChips(o,s,5,"流し役満"));
    const x=rollDice(); R.dice.push({s,why:"流し役満",...x}); others.forEach(o=>payChips(o,s,x.total,"流し役満 サイコロ"));
    R.wins.push({s,nagashi:true});
    return finishHand([s]);
  }
  const tn=[0,1,2].filter(s=>ten[s]), nt=[0,1,2].filter(s=>!ten[s]);
  if(tn.length===1){ for(const o of nt) payPts(o,tn[0],2000,"ノーテン罰符",true); }
  else if(tn.length===2){ for(const t of tn) payPts(nt[0],t,2000,"ノーテン罰符",true); }
  for(const o of nt){ const due=tier(G.scores[o])-H.tobiPaid[o]; if(due>0 && tn.length){ H.tobiPaid[o]+=due; tn.forEach(t=>payChips(o,t,due,"トビ賞")); } }
  finishHand([]);
}
function finishHand(winners){
  // リーチ棒で0点になった人など、未精算のトビ
  for(const s of [0,1,2]){
    const due=tier(G.scores[s])-H.tobiPaid[s]; if(due<=0) continue; H.tobiPaid[s]+=due;
    let to=winners.filter(w=>w!==s);
    if(!winners.length) to=[0,1,2].filter(o=>o!==s && R.draw && R.draw.ten[o]);
    if(!to.length) to=[0,1,2].filter(o=>o!==s);
    if(winners.length) to=[to[0]];
    to.forEach(o=>payChips(s,o,due*bmOf(o),"トビ賞"));
  }
  // 履歴
  let desc;
  if(R.wins.length) desc=R.wins.map(x=>x.nagashi?`${NAMES[x.s]} 流し役満`:`${NAMES[x.s]} ${x.tsumo?"ツモ":"ロン"} ${x.fp.label}`).join(" / ");
  else desc="流局";
  G.hist.push({label:H.label,desc,dp:G.scores.map((v,i)=>v-H.startScores[i]),dc:G.chips.map((v,i)=>v-H.startChips[i]),sc:G.scores.slice(),ch:G.chips.slice()});
  const bust=G.scores.some(x=>x<=0);
  const childWon=winners.some(w=>w!==G.dealer);
  let over=bust, msg="";
  if(childWon){
    G.honba=0; G.dealer=(G.dealer+1)%3;
    if(G.dealer===0){
      if(G.phase===0){ if(Math.max(...G.scores)>40000) over=true; else { G.phase=1; msg="誰も40000点を超えていないので南入"; } }
      else { G.phase++; if(!over) msg="返り東"; }
    }
  } else G.honba++;
  if(G.phase>=1 && Math.max(...G.scores)>40000) over=true;
  // オーラス（親が流れたら終わる局）で親が和了したら、親がやめるか続けるかを選ぶ（流局・流し満貫は続行）
  const dealerWon=!childWon && R.wins.some(x=>x.s===G.dealer && !x.nagashi);
  const lastHand=G.dealer===2 && (G.phase>=1 || Math.max(...G.scores)>40000);
  if(!over && dealerWon && lastHand){ R.yame={s:G.dealer,choice:null}; msg=`オーラスの親の和了：${NAMES[G.dealer]}がやめるか続けるかを選びます`; }
  G.over=over; H.state="result"; R.msg=msg;
  showResult();
}
// オーラスの親の和了やめ（stop=true で終局、false で続行）
function decideYame(stop){
  if(!R.yame || R.yame.choice!=null) return;
  R.yame.choice=!!stop;
  if(stop){ G.over=true; R.msg=`${NAMES[R.yame.s]}の和了やめで終局`; }
  else R.msg=`${NAMES[R.yame.s]}が続行（${G.honba}本場）`;
}
function endGame(){
  const s0=G.scores.slice(), c0=G.chips.slice();
  newR();
  const order=[0,1,2].sort((a,b)=>G.scores[b]-G.scores[a] || a-b);
  if(G.kyotaku){ G.scores[order[0]]+=1000*G.kyotaku; R.pts.push({from:-1,to:order[0],n:1000*G.kyotaku,why:"供託"}); G.kyotaku=0; }
  const [a,b,c]=order;
  if(BON){ payChips(c,a,25,"ウマ"); if(!(G.scores[b]>40000)) payChips(b,a,5,"ウマ"); } // ボナンザ：首なし +30/-5/-25、首あり（2着が4万点超え）+25/0/-25
  else if(G.scores[b]>40000){ payChips(c,a,15,"ウマ"); payChips(c,b,5,"ウマ"); }
  else payChips(c,a,15,"ウマ");
  for(const s of [0,1,2]) if(G.scores[s]>80000){ const n=3+Math.floor((G.scores[s]-80001)/10000); for(const o of [0,1,2]) if(o!==s) payChips(o,s,n,"8万点超え"); }
  G.hist.push({label:"終局",desc:"ウマ・ボーナス・供託",dp:G.scores.map((v,i)=>v-s0[i]),dc:G.chips.map((v,i)=>v-c0[i]),sc:G.scores.slice(),ch:G.chips.slice(),final:true});
  showFinal(order);
}


  const _startHand = startHand;
  startHand = function(){ _startHand(); };
  return {
    get G(){return G;}, get H(){return H;}, get R(){return R;},
    newGame, startHand, endGame, decideYame, canShuba, rules: RULES, starOptions, autoTsumo, cancelWin, doTsumo, choosePocchi, pocchiPlan, discard, tryTsumo, settleTsumo, riichiOptions, kanOptions, doKan,
    nukiKita, nukiHana, promptAnswer, riichiAuto, waits, shanten, seatWind, roundLabel, isClosed, openDanger, discardable,
    destroy(){ dead=true; }
  };
}
if(typeof module!=="undefined") module.exports={createGame};
