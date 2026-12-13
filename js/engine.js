// Chess rules + computer opponent. Exposes the global `Chess`.
const Chess = (() => {
  'use strict';
  // Board: 64-array, 0 = a8 ... 63 = h1. Pieces are "wP", "bK", etc.
  const KN=[[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
  const DI=[[1,1],[1,-1],[-1,1],[-1,-1]], OR=[[1,0],[-1,0],[0,1],[0,-1]], KG=DI.concat(OR);
  const VAL={P:1,N:3,B:3.2,R:5,Q:9,K:0};
  const rc=i=>[i>>3,i&7], idx=(r,c)=>r*8+c, on=(r,c)=>r>=0&&r<8&&c>=0&&c<8, opp=c=>c==='w'?'b':'w';
  const sqName=i=>'abcdefgh'[i&7]+(8-(i>>3));

  const startPos=()=>{
    const b=Array(64).fill(null),back='RNBQKBNR';
    for(let c=0;c<8;c++){b[c]='b'+back[c];b[8+c]='bP';b[48+c]='wP';b[56+c]='w'+back[c];}
    return {board:b,turn:'w',castle:{wK:1,wQ:1,bK:1,bQ:1},ep:-1};
  };

  function attacked(b,sq,by){
    const [r,c]=rc(sq),pd=by==='w'?1:-1;
    const hit=(dirs,types,once)=>dirs.some(([dr,dc])=>{
      let rr=r+dr,cc=c+dc;
      while(on(rr,cc)){const q=b[idx(rr,cc)];if(q)return q[0]===by&&types.includes(q[1]);if(once)return false;rr+=dr;cc+=dc;}
      return false;});
    return [-1,1].some(dc=>on(r+pd,c+dc)&&b[idx(r+pd,c+dc)]===by+'P')||hit(KN,'N',1)||hit(KG,'K',1)||hit(OR,'RQ')||hit(DI,'BQ');
  }

  function pseudo(s,sq){
    const b=s.board,p=b[sq],out=[];if(!p)return out;
    const col=p[0],t=p[1],[r,c]=rc(sq),add=(to,x={})=>out.push({from:sq,to,...x});
    const slide=(dirs,once)=>{for(const[dr,dc]of dirs){let rr=r+dr,cc=c+dc;
      while(on(rr,cc)){const q=b[idx(rr,cc)];if(q&&q[0]===col)break;add(idx(rr,cc));if(q||once)break;rr+=dr;cc+=dc;}}};
    if(t==='P'){
      const d=col==='w'?-1:1,home=col==='w'?6:1,last=col==='w'?0:7;
      const push=to=>rc(to)[0]===last?['Q','R','B','N'].forEach(q=>add(to,{promo:q})):add(to);
      if(on(r+d,c)&&!b[idx(r+d,c)]){push(idx(r+d,c));if(r===home&&!b[idx(r+2*d,c)])add(idx(r+2*d,c),{double:1});}
      for(const dc of[-1,1]){if(!on(r+d,c+dc))continue;const to=idx(r+d,c+dc);
        if(b[to]&&b[to][0]!==col)push(to);else if(to===s.ep)add(to,{ep:1});}
    }else if(t==='N')slide(KN,1);
    else if(t==='B')slide(DI);else if(t==='R')slide(OR);else if(t==='Q')slide(KG);
    else{
      slide(KG,1);
      const h=col==='w'?7:0,o=opp(col),free=cs=>cs.every(x=>!b[idx(h,x)]),safe=cs=>cs.every(x=>!attacked(b,idx(h,x),o));
      if(sq===idx(h,4)&&!attacked(b,sq,o)){
        if(s.castle[col+'K']&&free([5,6])&&safe([5,6]))add(idx(h,6),{castle:'K'});
        if(s.castle[col+'Q']&&free([1,2,3])&&safe([2,3]))add(idx(h,2),{castle:'Q'});
      }
    }
    return out;
  }

  function make(s,m){
    const b=s.board.slice(),p=b[m.from],col=p[0],castle={...s.castle};
    b[m.to]=m.promo?col+m.promo:p;b[m.from]=null;
    if(m.ep)b[m.to+(col==='w'?8:-8)]=null;
    if(m.castle){const r=m.from>>3,[a,z]=m.castle==='K'?[7,5]:[0,3];b[idx(r,z)]=b[idx(r,a)];b[idx(r,a)]=null;}
    if(p[1]==='K')castle[col+'K']=castle[col+'Q']=0;
    for(const[q,k]of[[63,'wK'],[56,'wQ'],[7,'bK'],[0,'bQ']])if(m.from===q||m.to===q)castle[k]=0;
    return {board:b,turn:opp(col),castle,ep:m.double?(m.from+m.to)/2:-1};
  }

  const inCheck=(b,col)=>attacked(b,b.indexOf(col+'K'),opp(col));
  const legal=(s,sq)=>pseudo(s,sq).filter(m=>!inCheck(make(s,m).board,s.turn));
  const allLegal=s=>{let ms=[];for(let i=0;i<64;i++)if(s.board[i]&&s.board[i][0]===s.turn)ms=ms.concat(legal(s,i));return ms;};
  const status=s=>{const n=allLegal(s).length,check=inCheck(s.board,s.turn);return{check,mate:check&&!n,stale:!check&&!n,over:!n};};

  // Evaluation from the side-to-move's view: material plus a small centre bonus.
  function evaluate(b,col){let sc=0;
    for(let i=0;i<64;i++){const p=b[i];if(!p)continue;
      const cen=p[1]==='K'?0:(7-Math.abs(7-2*(i&7))-Math.abs(7-2*(i>>3)))*0.015;
      sc+=(p[0]===col?1:-1)*(VAL[p[1]]*10+cen*10)/10;}
    return sc;}
  const order=(s,ms)=>ms.map(m=>({m,k:(s.board[m.to]?VAL[s.board[m.to][1]]*10-VAL[s.board[m.from][1]]:0)+(m.promo==='Q'?8:0)}))
    .sort((a,b)=>b.k-a.k).map(x=>x.m);
  function search(s,depth,alpha,beta){
    if(!depth)return evaluate(s.board,s.turn);
    const ms=allLegal(s);
    if(!ms.length)return inCheck(s.board,s.turn)?-1e5-depth:0;
    for(const m of order(s,ms)){
      const v=-search(make(s,m),depth-1,-beta,-alpha);
      if(v>alpha)alpha=v;if(alpha>=beta)break;
    }
    return alpha;
  }
  const LEVELS={1:[1,1.5],2:[2,0.1],3:[3,0.03]}; // [search depth, randomness]
  function bestMove(s,level){
    const [d,noise]=LEVELS[level];let pick=null,top=-Infinity;
    for(const m of order(s,allLegal(s))){
      const v=-search(make(s,m),d-1,-Infinity,Infinity)+Math.random()*noise;
      if(v>top){top=v;pick=m;}
    }
    return pick;
  }

  return { startPos, legal, allLegal, make, status, bestMove, sqName, VAL };
})();
