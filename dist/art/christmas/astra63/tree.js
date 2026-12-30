'use strict';
const music = document.querySelector('#music');
const play = document.querySelector('#play');
const seek = document.querySelector('#seek');
const volume = document.querySelector('#volume');
const elapsed = document.querySelector('#elapsed');
const scene = document.querySelector('#scene');
const paper = document.querySelector('#paper');
const player = document.querySelector('#player');

// A local copy of cue-sheet.json keeps the card usable from file:// too.
const score = {"duration":19,
  "beats":[0.4,1.06,1.72,2.38,3.04,3.7,4.36,5.02,5.68,6.34,7,7.66,8.4,8.88,9.36,9.84,10.32,10.8,11.28,11.76,12.24,12.72,13.2,13.68,14.16,14.64,15.12,15.6,16.08,16.56],
  "accents":[0.4,3.04,5.68,8.4,10.32,12.24,14.16,16.08],
  "bells":[1.39,2.71,4.03,5.35,6.67,7.99,9.12,10.08,11.04,12,12.96,13.92,14.88,15.84,16.8],
  "sections":{"opening":0,
  "faster":8.4,
  "ending":17.35}};
const {faster, ending} = score.sections;
const {sin, cos, PI, pow, min, max, abs, sqrt} = Math;
const TAU = 2*PI;
const clamp = x => min(1,max(0,x));
function smooth(x) { x = clamp(x); return x*x*(3-2*x); }
let seed;
function random() {
  seed = (Math.imul(1664525,seed) + 1013904223) >>> 0;
  return seed/4294967296;
}
const range = (lo,hi) => lo+(hi-lo)*random();
const pick = a => a[Math.floor(random()*a.length)];

let W,H,R,U,X,Y,ground,narrow,margin,back,front,words;
let c = scene.getContext('2d',{alpha:false});
function layer(w,h,scale,draw,x=0,y=0) {
  const prev=c, el=document.createElement('canvas');
  el.width=Math.ceil(w*scale);
  el.height=Math.ceil(h*scale);
  c=el.getContext('2d');
  c.scale(scale,scale);
  c.translate(-x,-y);
  c.lineCap=c.lineJoin='round';
  draw();
  c=prev;
  return () => c.drawImage(el,x,y,el.width/scale,el.height/scale);
}
function grad(g,colors) {
  colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
  return g;
}
const linear=(x,y,u,v,...cols)=>grad(c.createLinearGradient(x,y,u,v),cols);
const radial=(x,y,r,...cols)=>grad(c.createRadialGradient(x,y,0,x,y,r),cols);
function paint(p,fill,stroke,width) {
  if(fill) { c.fillStyle=fill; c.fill(p); }
  if(stroke) { c.lineWidth=width; c.strokeStyle=stroke; c.stroke(p); }
}
function path(d,...args) { paint(new Path2D(d),...args); }
function line(x,y,u,v,color,width=1) {
  c.beginPath(); c.moveTo(x,y); c.lineTo(u,v);
  c.strokeStyle=color; c.lineWidth=width; c.stroke();
}
function oval(x,y,w,h,col,angle=0) {
  c.beginPath(); c.ellipse(x,y,w,h,angle,0,TAU); c.fillStyle=col; c.fill();
}
function dot(x,y,r,col) { oval(x,y,r,r,col); }
function rect(x,y,w,h,col) { c.fillStyle=col; c.fillRect(x,y,w,h); }
function glow(x,y,r,rgb,opacity) {
  if(opacity<=0) return;
  c.save();
  c.globalAlpha*=min(1,opacity);
  const g=c.createRadialGradient(x,y,0,x,y,r);
  for(const [k,a] of [[0,1],[.23,.6],[.58,.18],[1,0]]) g.addColorStop(k,'rgba('+rgb+','+a+')');
  rect(x-r,y-r,2*r,2*r,g);
  c.restore();
}
const gold='255,176,43', cream='#fff4c8';
function sparkle(x,y,s,color,angle=0,ratio=1) {
  c.save(); c.translate(x,y); c.rotate(angle); c.scale(s*ratio,s);
  path('M0 -1 Q.055 -.07 .76 0 Q.055 .07 0 1 Q-.055 .07 -.76 0 Q-.055 -.07 0 -1',color);
  c.restore();
}
function crystal(x,y,s,col,rot=0) {
  c.save(); c.translate(x,y); c.rotate(rot); c.scale(s/20,s/20);
  for(let i=0;i<6;i++) {
    c.rotate(PI/3);
    path('M0 0V-20 M-5 -16L0 -11L5 -16 M-4 -10L0 -6L4 -10',null,col,1.45);
    dot(0,-19,1.55,col);
  }
  c.restore();
}

// The hills and the silhouettes are painted once, behind the falling snow.
function pine(x,y,h,tint,frost) {
  c.save(); c.translate(x,y); c.scale(h/100,h/100);
  rect(-2,-21,4,22,tint);
  for(let k=0;k<6;k++) {
    const a=26-3.3*k, b=-6-k*13;
    for(const sign of [-1,1]) {
      c.save(); c.scale(sign,1);
      path(`M-1 ${b-29} Q${a*.5} ${b-6} ${a} ${b} Q${a*.72} ${b} -1 ${b-3}Z`,tint);
      if(frost) {
        path(`M0 ${b-27} Q${a*.58} ${b-8} ${a+1} ${b-3} q-4 3 -8 0 Q${a*.32} ${b} 0 ${b-11}`,frost);
      }
      c.restore();
    }
  }
  c.restore();
}
function cottage(x,y,s,side) {
  c.save(); c.translate(x,y); c.scale(s*side,s);
  const wall=pick(['#973144','#b44144','#86213b','#c45b50']);
  rect(-33,-39,40,41,'#6c2137');
  rect(-14,-72,8,23,'#8c3140');
  rect(-16,-74,12,4,'#ffdfc7');
  path('M-39 -39L-18 -66H18L-4 -39Z','#af6670');
  path('M-2 2V-40L17 -66L36 -40V2Z',wall);
  path('M-39 -38L-18 -66H18L-3 -38Q-10 -36 -16 -38Q-26 -35 -39 -38','#ffdccc');
  path('M-4 -38L17 -66L39 -38',null,'#fff3de',5);
  rect(13,-20,9,21,'#5b1930');
  for(const [u,v] of [[-25,-30],[-12,-30],[14,-44],[3,-24],[26,-24]]) {
    glow(u+3,v+4,16,gold,.53); rect(u,v,6,9,'#ffda7d');
    line(u+3,v,u+3,v+9,'#d47036',.7);
    line(u,v+4,u+6,v+4,'#d47036',.7);
    rect(u-1,v+9,8,1.4,'#ffd4bb');
  }
  c.restore();
}
function tower(x,y,s) {
  c.save(); c.translate(x,y); c.scale(s,s);
  rect(-19,-86,38,108,'#822436');
  rect(-19,-86,10,108,'#5b1f36');
  path('M-23 -85L0 -151L23 -85Z','#602137');
  path('M-23 -85L0 -151L23 -85',null,'#ffe2c7',4);
  rect(-21,-86,42,5,'#ffe1c8');
  line(0,-150,0,-164,'#ffc261',2);
  sparkle(0,-164,9,cream);
  glow(0,-63,32,gold,.54);
  dot(0,-63,12,'#ffe5a2');
  path('M0 -72V-63L6 -60',null,'#852632',1.8);
  for(const u of [-8,0,8]) {
    dot(u,-35,2.5,'#ffc469');
    rect(u-2.5,-35,5,13,'#ffc469');
  }
  c.restore();
}
function landscape() {
  rect(0,0,W,H,linear(0,0,0,ground,'#45091b','#730d25','#a6122b','#d43d42','#ffab78'));
  glow(X,Y+282*U,max(W*.52,U*590),'251,57,35',.56);
  const v=c.createRadialGradient(X,H*.5,0,X,H*.5,Math.hypot(X,H*.5));
  v.addColorStop(0,'#42001b00'); v.addColorStop(.66,'#42001b18'); v.addColorStop(1,'#28001899');
  rect(0,0,W,H,v);
  // Stippled light around the horizon.
  for(let i=0;i<165;i++) {
    const x=random()*W,y=range(.45,.97)*ground;
    glow(x,y,range(4,24)*U,'255,185,109',range(.04,.24));
  }
  function hill(y,h,a,color) {
    const curve=x=>y+h*sin(x/W*7+a)+h*.38*sin(x/W*12-a);
    c.beginPath();c.moveTo(0,H);
    for(let x=0;x<W+15;x+=14)c.lineTo(x,curve(x));
    c.lineTo(W,H);c.closePath();c.fillStyle=color;c.fill();
    return curve;
  }
  const ridge=hill(ground-77*U,19*U,4,'#ad3845');
  for(let x=-25*U; x<W+30*U; x+=range(7,20)*U) pine(x,ridge(x)+4*U,range(20,85)*U,'#ad3845');
  const bank=hill(ground-53*U,13*U,3,'#e8998c');
  for(let x=0;x<W+10;x+=range(15,45)*U) pine(x,bank(x)+10*U,range(55,145)*U,'#892a3c','#cb6160');
  for(const sign of [-1,1]) {
    const edge=sign<0?W:0;
    const s=narrow?.72:1;
    let d=72;
    if(!narrow && sign===-1) tower(W*.81,ground-53*U,U*1.14);
    while(d*U<X-110*U) {
      const x=edge+d*U*sign;
      if(random()<.23) {
        pine(x,ground-13*U,range(94,162)*U,'#742236','#ffcfb6');
      } else {
        cottage(x,ground-15*U,range(.84,1.46)*s*U,pick([-1,1]));
      }
      d+=range(75,115)*s;
    }
  }
  const snow=hill(ground-28*U,14*U,1,linear(0,ground-42*U,0,ground+32*U,'#ffedd3','#f2a798'));
  for(const side of [-1,1]) {
    const edge=side<0?W:0;
    for(const [d,h] of [[177,112],[123,90],[47,156],[9,215]]) {
      const x=edge+side*d*U;
      pine(x,snow(x)+U*19,h*U*(narrow?.72:1),'#531b32','#ffd4bd');
    }
  }
  hill(ground-8*U,17*U,4,linear(0,ground-28*U,0,H,'#fff4d9','#ffdcc3','#ec9987'));
  hill(ground+52*U,24*U,4.5,linear(0,ground+22*U,0,H,'#fff3d9','#ffd5b9'));
  for(let i=0;i<260;i++) {
    const x=random()*W,y=range(ground,H);
    oval(x,y,range(1,8)*U,range(.5,1.5)*U,pick(['#ffffffa1','#e88b7f44']));
  }
}
function star(x,y,r,angle=0) {
  c.save(); c.translate(x,y); c.rotate(angle); c.scale(r/50,r/50);
  const p=new Path2D();
  for(let i=0;i<10;i++) {
    const a=PI*i/5, b=a+PI/5, ra=i%2?22:50, rb=72-ra;
    const u=sin(a)*ra,v=-cos(a)*ra;
    if(!i) p.moveTo(u,v); else p.lineTo(u,v);
    path(`M0 0L${u} ${v}L${sin(b)*rb} ${-cos(b)*rb}Z`,i%2?
      linear(0,0,u,v,'#fff6bb','#ffc344'):linear(0,0,u,v,'#ffbe37','#cf5915'));
  }
  p.closePath(); paint(p,null,'#fff1a6',1.8);
  for(let i=0;i<5;i++) {
    line(0,0,0,-48,'#fff8c4',1.3); c.rotate(TAU/5);
  }
  glow(-5,-7,32,'255,248,156',.8);
  c.restore();
}


// Hand-lettering: each cubic ends with the new pen width.
// A narrow upstroke and a shaded downstroke keep the lettering independent of fonts.
function pen(x,y,w,...curves) {
  const ink='#ffedbd';
  for(const [x1,y1,x2,y2,x3,y3,w3] of curves) {
    const n=42; let u=x,v=y;
    for(let i=1;i<=n;i++) {
      const t=i/n,q=1-t,A=q*q*q,B=3*q*q*t,C=3*q*t*t,D=t*t*t;
      const a=A*x+B*x1+C*x2+D*x3,b=A*y+B*y1+C*y2+D*y3;
      line(u,v,a,b,ink,w+(w3-w)*smooth(t));
      u=a; v=b;
    }
    x=x3;y=y3;w=w3;
  }
}
function letterR(x) {
  c.save(); c.translate(x,0);
  pen(-4,-16,2,[3,-25,6,-34,5,-44,4],[3,-52,-5,-44,2,-41,2],
    [7,-38,14,-43,20,-43,3],[19,-37,11,-29,10,-14,10],
    [9,4,18,6,31,-16,2]);
  c.restore();
}
function letterS(x,last) {
  c.save(); c.translate(x,0);
  pen(-5,-16,2,[2,-26,10,-37,11,-46,3],[11,-50,5,-44,9,-34,5],
    [12,-27,23,-21,21,-12,10],[19,-1,5,4,-2,-3,3],
    [-9,-12,1,-18,4,-11,5]);
  if(!last) pen(13,-2,2,[21,-4,27,-9,32,-16,2]);
  else pen(14,-2,2,[38,-8,52,-29,76,-27,3],[105,-25,90,0,74,-6,2],
    [68,-8,70,-15,74,-15,4]);
  c.restore();
}
function merry() {
  pen(-40,-59,5,[-65,-54,-53,-93,-19,-94,2],[-4,-95,4,-92,9,-89,3]);
  pen(-26,-28,6,[-45,-27,-48,3,-27,3,3],[-3,3,1,-52,8,-89,2.5]);
  pen(9,-89,3,[12,-74,17,-51,20,-36,12],[23,-22,25,-10,27,-1,3]);
  pen(27,-1,3,[36,-22,52,-65,70,-92,2]);
  pen(70,-92,3,[67,-78,61,-45,60,-27,13],[58,10,74,5,85,-16,2]);
  // e
  pen(85,-16,2,[110,-24,119,-45,105,-44,3],[94,-43,86,-28,86,-15,10],
    [86,4,106,7,121,-16,2]);
  letterR(125); letterR(160);
  pen(191,-16,2,[196,-27,196,-41,201,-42,4],[199,-32,197,-25,197,-13,10],
    [197,8,213,1,221,-15,2],[225,-22,225,-31,227,-42,3]);
  pen(228,-42,6,[227,-26,226,-4,224,13,10],[222,40,206,58,190,48,2],
    [173,37,204,19,224,9,2],[246,-2,251,-14,254,-24,2]);
  pen(203,50,1.6,[149,77,73,19,43,32,4],[23,42,44,56,64,47,2],
    [98,31,109,14,147,23,1.2]);
}
function christmas() {
  pen(39,-58,5,[32,-74,73,-89,70,-68,3],[68,-51,55,-50,57,-58,5]);
  pen(65,-76,2,[62,-107,15,-89,2,-47,13],[-10,-5,25,17,53,-10,3],
    [60,-17,59,-31,50,-24,6]);
  pen(40,-2,2,[66,-11,103,-87,89,-91,2],[78,-94,74,-52,72,-28,10],
    [71,-17,71,-9,70,-2,7]);
  pen(71,-8,2,[76,-25,89,-48,97,-43,4],[104,-40,95,-25,95,-12,10],
    [95,2,105,5,117,-16,2]);
  letterR(121);
  pen(152,-16,2,[156,-24,157,-39,161,-43,4],[157,-29,156,-24,156,-13,10],
    [156,3,166,5,178,-16,2]);
  dot(163,-60,5.6,'#ffedbd');
  letterS(183,false);
  pen(215,-16,2,[223,-34,228,-60,231,-70,5],[227,-54,221,-30,221,-14,10],
    [221,4,233,5,246,-16,2]);
  pen(206,-43,1,[216,-47,240,-47,247,-49,2]);
  // m
  pen(246,-16,2,[250,-26,250,-38,252,-42,4],[252,-35,250,-11,249,-3,9]);
  for(const x of [250,274]) {
    pen(x,-7,2,[x+6,-31,x+16,-47,x+22,-42,4],[x+27,-38,x+22,-19,x+23,-9,10]);
  }
  pen(273,-10,9,[273,-8,273,-5,273,-3,8]);
  pen(297,-9,10,[298,5,307,1,318,-16,2]);
  pen(344,-31,2,[346,-52,320,-46,317,-18,10],[314,7,334,4,343,-17,2]);
  pen(346,-42,6,[345,-34,343,-23,343,-12,10],[343,2,351,6,365,-16,2]);
  letterS(370,true);
  pen(400,17,1.3,[336,39,256,9,192,28,4],[152,40,171,61,196,49,2],
    [221,37,177,18,110,31,1]);
}
function greeting() {
  function word(x,y,size,offset,draw) {
    c.save(); c.translate(x,y); c.rotate(-.085); c.scale(size,size);
    c.transform(1,0,-.24,1,0,0);
    c.translate(-offset,20);
    draw(); c.restore();
  }
  if(narrow) {
    const z=min((W-2*margin)*.90/833,H*.00095);
    word(X-256*z,H*.142+10*z,z,100,merry);
    word(X+163*z,H*.142-10*z,z,225,christmas);
  } else {
    const available=X-188*U-margin;
    const h=Y+211*U;
    const z=min(available*.92/460,U*1.09);
    const dx=margin+available*.52;
    word(dx,h,min(available*.87/315,z*1.33),101,merry);
    word(W-dx,h,z,225,christmas);
  }
}


const ruby=['#ffab83','#fb4439','#be0722','#680a21','#ee4534'];
const honey=['#fffcdc','#ffdf75','#f69a24','#bb4f0b','#ffcb52'];
const ice=['#faffff','#fff4d8','#ffc895','#de7955','#ffe9af'];
function ball(x,y,r,palette=ruby,design=0) {
  c.save(); c.translate(x,y); c.scale(r/20,r/20);
  c.beginPath();c.arc(0,-25,3,0,TAU);c.strokeStyle='#ffe696';c.lineWidth=1.2;c.stroke();
  rect(-5,-24,10,6,linear(-5,0,5,0,'#ae4e14','#fffdbf','#d57e15'));
  dot(0,0,20,radial(-7,-10,33,...palette));
  c.save(); c.beginPath();c.arc(0,0,19.8,0,TAU);c.clip();
  if(design===1) {
    crystal(0,0,13,'#ffebaa',.15);
    for(let i=0;i<14;i++) dot(sin(i*TAU/14)*16,cos(i*TAU/14)*16,.82,cream);
  } else if(design===2) {
    c.rotate(-.42);
    path('M-22 -5Q0 1 22 -5',null,cream,5);
    path('M-22 2Q0 8 22 2 M-22 6Q0 12 22 6',null,cream,1.3);
  } else if(design===3) {
    for(let i=0;i<5;i++)path(`M0 -20Q${(i-2)*18} 0 0 20`,null,'#fffaafad',1);
    path('M-20 -3L-10 4L0 -3L10 4L20 -3',null,'#ffed96',2);
  }
  c.restore();
  oval(-8,-11,5.3,2.6,'#ffffeddf',-.59);
  dot(-13,-5,1.5,'#fff7de');
  path('M-10 14Q0 21 11 12',null,'#fff1c188',1.2);
  c.restore();
}
function bow(x,y,size,color) {
  const red=color==='red';
  c.save(); c.translate(x,y); c.scale(size,size);
  for(const side of [-1,1]) {
    c.save(); c.scale(side,1);
    const shade=red?'#780721':'#ae490f',bright=red?'#ff6647':'#ffef86',base=red?'#cf0923':'#ee9224';
    path('M0 0Q9 5 21 24L12 21L9 29Q7 15 -3 3',linear(3,10,13,2,shade,base,bright));
    path('M0 2 C9 -15 28 -24 28 -12Q29 -7 28 2 C27 10 8 3 0 2',linear(0,-15,4,5,bright,base,shade),bright,.7);
    path('M6 1Q26 -8 26 1Q25 6 6 1',shade);
    path('M5 0Q16 -11 22 -10',null,bright,1.3);
    c.restore();
  }
  dot(0,0,6,radial(-2,-3,10,red?'#ff9f68':'#fffec4',red?'#e30a1a':'#f8bc3e',red?'#8c081d':'#ae5011'));
  c.restore();
}
function bell() {
  dot(0,28,4,'#ed9020');
  path('M-17 24C-8 15 -16 1 0 1C16 1 8 15 17 24Z',
    linear(-15,0,15,0,'#ac440f','#ffc448','#fff793','#ef8920','#c45715','#ffd533'),'#ffda79',1.2);
  path('M-12 17Q0 14 12 17',null,'#c3640d',1.8);
  path('M-15 22Q0 19 15 22',null,'#fffcb0',2);
  oval(0,25,17,3,'#8d3210');
  oval(0,24,17,2.3,'#ffda63');
  dot(0,13,2,'#fffdd3');
  bow(0,-1,.75,'red');
}
function cane(x,y,a) {
  c.save();c.translate(x,y);c.rotate(a);
  const stick=new Path2D('M0 22V-14C0 -32 25 -32 25 -14');
  paint(stick,null,'#891223',12);
  paint(stick,null,'#fff6d9',10);
  c.setLineDash([6,6]);c.lineCap='butt';
  paint(stick,null,'#e5232c',10);
  c.setLineDash([]);c.lineCap='round';
  path('M-3 19V-12Q-2 -27 10 -27',null,'#fffdf47a',2);
  c.restore();
}

function pendants() {
  const m=margin, size=min(U*1.12,W/1100);
  for(const side of [-1,1]) {
    const list=narrow?[[.054,.221,2],[.125,.055,0],[.32,.045,1]]:
      [[.057,.249,0],[.119,.133,2],[.193,.205,1],[.267,.083,3],[.335,.146,2],[.405,.068,1]];
    for(const [fraction,depth,id] of list) {
      const x=side>0?fraction*W:W*(1-fraction);
      const h=H*depth*(side===-1?1:.93);
      const k=narrow?min(W/590,U*.78):size;
      const r=[26,22,15,15][id]*k;
      const y=max(h,m+r*1.85);
      line(x,m,x,y,'#f6ba699c',max(.8,k));
      for(let j=1;j<5;j++) {
        const v=m+(y-m)*j/5;
        if(v<y-r*1.35)dot(x,v,k*(j%2?1.55:2.65),'#ffdc91');
      }
      glow(x,y,r*2.7,gold,.18);
      if(!id) ball(x,y,r,ruby,1);
      if(id===1)star(x,y,r);
      if(id===2)crystal(x,y,r*1.24,'#ffe596');
      if(id===3)ball(x,y,r,honey,3);
    }
  }
}
function frame() {
  const m=margin;
  c.save();
  c.strokeStyle='#fbc875bc'; c.lineWidth=1.2;
  c.strokeRect(m,m,W-2*m,H-2*m);
  for (const i of [-1,1]) for(const j of [-1,1]) {
    c.save();c.translate(i>0?m:W-m,j>0?m:H-m);c.scale(i,j);
    const k=narrow?.62:min(1,U*1.2);
    c.scale(k,k);
    const ink=j===1?'#ffd88c':'#bc6947';
    path('M0 62Q0 0 62 0 M6 80V46Q6 10 33 10C53 10 39 27 33 18 M80 6H46Q10 6 10 33C10 53 27 39 18 33',null,ink,1.35);
    sparkle(0,0,8,ink);
    sparkle(25,25,8,ink,.78,1.2);
    dot(6,83,2,ink);dot(83,6,2,ink);
    c.restore();
  }
  c.restore();
}

function gift(x,y,w,h,style,angle) {
  const paperColors=[
    ['#fb4d38','#c50b24','#790d22'],['#ffe9af','#ffc55d','#c87932'],
    ['#4bb19a','#106862','#0b333a'],['#fff3d1','#ffdab0','#e58c74']
  ];
  c.save(); c.translate(x,y);c.rotate(angle);
  const [a,b,d]=paperColors[style],red=style%2;
  const band=linear(-.11*w,0,.1*w,0,...(red?ruby:honey));
  const l=-w*.5;
  rect(l,-h,w,h,linear(l,0,-l,h*.3,a,b,d));
  for(let i=0;i<6;i++)for(let j=0;j<4;j++) {
    const u=l+w*(i+.5)/6,v=-h+h*(j+.5)/4;
    if(style===3||style===0) sparkle(u,v,3,red?'#ca353d':'#ffda83');
    else dot(u,v,1.65,'#ffeaa7bb');
  }
  rect(l,-h*.85,w,h*.11,'#570b292e');
  rect(l-3,-h-3,w+6,h*.19+3,linear(l,0,-l,0,a,b));
  rect(l-3,-h-3,w+6,2,'#ffefac9c');
  rect(-w*.1,-h-3,w*.2,h+3,band);
  bow(0,-h-4,w*.015,red?'red':'gold');
  c.restore();
}
function presents() {
  c.save();c.translate(X,ground);c.scale(U,U);
  oval(0,0,255,27,'#ae46543d');
  oval(0,3,190,19,'#8b354446');
  gift(-166,4,92,64,0,-.08);
  gift(-93,17,64,43,1,.07);
  gift(-210,16,63,40,2,.04);
  gift(143,4,84,70,2,.08);
  gift(204,12,72,49,3,.085);
  gift(83,21,77,49,0,-.06);
  gift(152,23,51,32,1,.04);
  for(const x of [-230,-130,-40,48,121,225]) {
    oval(x,23,20,3,'#fff7de');
    oval(x+7,21,8,4,'#fff7de');
  }
  c.restore();
}


// One skirt of the spruce is a fan of sweeping, feathered branches.
// The skirts, with their strings of lights, move on separate pivots.
const tiers=[
  {y:151,w:84,h:148,n:3,balls:[[-43,-36,13,0],[35,-63,13,1],[54,-8,16,0,2]],bell:[-3,-32]},
  {y:246,w:130,h:179,n:4,balls:[[-65,-57,18,0,1],[-28,-4,14,1],[8,-58,12,2],[97,-24,14,0]],bell:[52,-36],cane:[-111,-18,-.54]},
  {y:344,w:174,h:192,n:5,balls:[[-132,-27,14,1],[-101,-62,12,0],[-4,-47,20,0,1],[26,-6,13,2],[113,-59,16,1],[133,-18,15,0]],bell:[-61,-30],cane:[63,-35,.39]},
  {y:445,w:213,h:210,n:6,balls:[[-176,-21,16,0,2],[-149,-57,15,2],[-68,-10,20,0],[-26,-59,13,1],[25,-6,15,0,1],[96,-55,17,0],[168,-31,18,1,3]],bell:[44,-53],cane:[-115,-22,-.47]},
  {y:545,w:249,h:221,n:7,balls:[[-196,-46,17,1,3],[-146,-25,20,0,1],[-64,-58,16,2],[-23,-4,17,1],[26,-52,21,0,2],[85,-18,15,1],[139,-57,15,0],[220,-24,16,0]],bell:[-89,-17],cane:[166,-39,.38]}
];
function branch(x,y,h,width,snow) {
  // The tangents bend outwards and sweep up at the tips.
  function pt(t,offset=0) {
    const a=x*(.25*t+.75*t*t);
    const b=-h+(y+h)*t+abs(x)*.27*sin(t*PI);
    const tilt=Math.atan2(x*(.25+1.5*t),h+y+abs(x)*.27*PI*cos(t*PI));
    return [a+offset*cos(tilt),b-offset*sin(tilt)];
  }
  const shade=linear(0,-h,0,y,'#051c29','#073334','#0a5649','#128061');
  const p=new Path2D();
  p.moveTo(0,-h);
  for(const side of [-1,1]) {
    for(let i=0;i<=22;i++) {
      const t=side===-1?i/22:1-i/22;
      p.lineTo(...pt(t,side*width*pow(max(0,sin(t*PI)),.68)));
    }
  }
  paint(p,shade,'#052f32',2);
  for(let i=0;i<16;i++) {
    const t=.19+i*.046;
    for(const sign of [-1,1]) {
      const length=width*sign*(.48+.79*sin(t*PI))*range(.75,1.18);
      const [x0,y0]=pt(t-.09),[x1,y1]=pt(t+.018,length),[x2,y2]=pt(t+.105,length*.87);
      const green=t<.54?pick(['#063c38','#124943','#07413a']):
        pick(['#126652','#0c5049','#19785b','#09554a','#0e6851']);
      const tip=new Path2D();
      tip.moveTo(x0,y0);tip.quadraticCurveTo(x1,y1,x2,y2);
      tip.quadraticCurveTo(...pt(t+.05,length*.2),...pt(t+.04));
      paint(tip,green);
      if(t>.42) {
        const v=new Path2D();
        v.moveTo(...pt(t-.05,length*.14));
        v.quadraticCurveTo(...pt(t,length*.64),x2,y2);
        paint(v,null,pick(['#55c28288','#a8d68177','#52b18988','#09855e']),range(.9,2.2));
      }
    }
  }
  for(let j=-2;j<=2;j++) {
    const t=range(.66,.82);
    const u=new Path2D();
    u.moveTo(...pt(t,j*2));
    u.quadraticCurveTo(...pt(.9,j*6),...pt(1-abs(j)*.024,j*6));
    paint(u,null,j===0?'#5db87b':'#2e9667',j===0?2:3.2);
  }
  if(snow) {
    const [u,v]=pt(.95);
    c.save(); c.translate(u,v); c.rotate(-x*.002);
    c.scale(range(.68,1.16),range(.62,1));
    path('M-21 -4 Q-19 -11 -11 -10Q-4 -18 6 -10Q16 -12 21 -4Q19 3 12 1Q8 8 3 5Q-2 8 -9 1Q-18 3 -21 -4',
      linear(0,-10,0,6,'#fffde0','#ffeace','#94c4b0'));
    dot(12,7,2,'#e7f3d8');
    c.restore();
  }
}
function foliage(tier,k) {
  const {w,h,n}=tier;
  // Deep shaded silhouette under the individual boughs.
  path(`M0 ${-h} Q${w*.37} -56 ${w} -28 Q0 49 ${-w} -28Q${-w*.37} -56 0 ${-h}`,
    linear(0,-h,0,14,'#061d2c','#063431','#04242b'),'#09282c',4);
  for(const sign of [-1,1]) {
    for(let j=1;j<=3;j++) {
      const f=j*.21;
      branch(w*f*sign,-h*(1-f)*.79,h,22,j===3||j===1);
    }
  }
  for(let i=n;i>=0;i--) {
    for(const side of (i?[1,-1]:[1])) {
      const f=(i+range(-.08,.08))/n;
      branch(side*w*f,14-f*f*45+range(-5,6),h,range(24,32),i===n||(i+k+(side===1?1:0))%3===0);
    }
  }
  for(let j=0;j<115;j++) {
    const x=range(-w,w),y=range(-h,8);
    if(abs(x)<w*(1+y/h)*.87)dot(x,y,range(.7,2.4),pick(['#dfeba9a1','#fff6ddcd','#ffb921cc']));
  }
  const chain= (q,delta=0) => -19-35*q*q+(k%2?1:-1)*q*10+delta*(1-q*q);
  const cord=new Path2D();
  const span=w*.81;
  for(let j=0;j<2;j++)for(let i=0;i<=64;i++) {
    const q=i/32-1,y=chain(q,j*12);
    if(i===0)cord.moveTo(q*span,y);else cord.lineTo(q*span,y);
  }
  paint(cord,null,'#66391d',3);
  paint(cord,null,'#ecaf43',1.6);
  const m=Math.round(span/4.4);
  for(let i=0;i<=m;i++) {
    const q=i*2/m-1;
    dot(q*span,chain(q,12),2.55, i%3?'#ffc654':'#fff1a5');
  }
  const count=Math.ceil(span/14);
  tier.lamps=[];
  for(let i=0;i<=count;i++) {
    const q=i*2/count-1;
    tier.lamps.push([q*span,chain(q)]);
  }
  if(tier.cane)cane(...tier.cane);
  for(const [x,y,r,color,design] of tier.balls) {
    line(x,y-r,x,y-r-18,'#b68b3b',1);
    dot(x+2,y+4,r+2,'#031e2e73');
    ball(x,y,r,[ruby,honey,ice][color],design);
  }
}


// All movement is a pure function of position in the recording. Each note has
// an attack, a spring back and a tail, so seeks need no animation history.
const gaussian=x=>Math.exp(-x*x);
const bellOrder=[3,1,4,2,0,3,2,1,4,3,0,2,1,4,0];
function choreography(t) {
  const fast=smooth((t-faster)/.32)*(1-smooth((t-ending)/.38));
  const finish=smooth((t-ending)/.42);
  const finale=gaussian((t-ending-.17)/.23);
  let kick=0, lean=0, squash=0, hop=0, accent=0, spin=0;
  const chimes=[0,0,0,0,0], phase=[0,0,0,0,0], beats=[];
  score.beats.forEach((when,i)=>{
    const dt=t-when, loud=score.accents.includes(when);
    const quick=when>=faster;
    const d=dt/(quick?.48:.66);
    if(loud)spin+=smooth((d+.01)/.78)*TAU/5;
    if(d<-.95||d>1.65) return;
    const strength=(loud?1.35:.81)*(quick?1.16:.79+.21*when/faster);
    const strike=gaussian((dt-.032)/.078);
    const spring=gaussian((d-.35)/.175);
    kick+=strike*strength;
    squash+=strength*(strike-.64*spring+.19*gaussian((d-.63)/.12));
    hop+=strength*spring;
    lean+=(i%2?-1:1)*strength*(gaussian((d-.2)/.45)-.12*gaussian((d-.78)/.22));
    if(loud)accent+=gaussian((dt-.06)/.17);
    beats.push({dt,i,loud,d});
  });
  score.bells.forEach((when,i)=>{
    const age=t-when, k=bellOrder[i];
    if(age<-.0001||age>.91)return;
    phase[k]=age;
    chimes[k]=(1-smooth(age/.68))*(.72+.28*cos(age*15));
  });
  return {t,kick,squash,hop,lean,accent,spin,chimes,phase,beats,fast,finish,finale};
}
function pose(y,m) {
  const p=1-y/615;
  const bend=m.lean*(43+12*m.fast);
  const breathe=m.squash*.055-.04*m.finale;
  return {
    x:bend*p*(.55+.45*p),
    y:y+615*breathe*p-9*m.hop-7*m.finale,
    a:bend*(.52+.75*p)/615,
    wide:1+breathe*1.17+.048*m.accent+.024*m.finish,
    tall:1-breathe
  };
}
function lampRow(tier,k,m) {
  const {lamps,bell:[bx,by]}=tier;
  for(let i=0;i<lamps.length;i++) {
    const [x,y]=lamps[i];
    if(tier.balls.some(([a,b,r])=>Math.hypot(x-a,y-b)<r+2)||Math.hypot(x-bx,y-by)<18)continue;
    let wave=0;
    for(const {d,loud,i:beat} of m.beats) {
      const progress=(beat%2?i:lamps.length-1-i)/lamps.length;
      wave+=gaussian((d-.12-progress*.61-k*.028)/.15)*(loud?1.14:.8);
    }
    const value=.68+.22*sin(m.t*5+i*21+k)+.32*m.kick+.6*m.finish+wave+.84*m.chimes[k]+m.finale;
    const tint=(i+k)%3;
    const color=m.fast>.25?[gold,'83,255,241','255,55,67'][tint]:gold;
    const r=3.1+1.55*value;
    glow(x,y,r*6.6,color,.76*value);
    dot(x,y,r,m.fast>.25?['#ffdc65','#64ffe7','#ff424a'][tint]:'#ffcc47');
    dot(x,y,r*.7,'#fffcd1');
    if(value>1.15)sparkle(x,y,(value-1)*16,'#fffcd4',.15);
  }
}
function chimeAt(tier,k,m) {
  const [x,y]=tier.bell, energy=m.chimes[k], dt=m.phase[k];
  c.save(); c.translate(x,y);
  glow(0,7,46+energy*68,gold,.25+energy*.8);
  c.save();
  c.rotate(-.12*m.lean+energy*.69*cos(27*dt));
  const size=1.03+energy*.66+.08*m.kick;
  c.scale(size,size);
  bell();
  c.restore();
  if(energy>0) {
    c.save();
    c.globalAlpha=min(1,energy*1.45);
    c.beginPath(); c.arc(0,7,30+dt*128,0,TAU);
    c.lineWidth=1.9;c.strokeStyle='#fff5a4';c.stroke();
    for(let j=0;j<9;j++) {
      const a=j*TAU/9+dt*.54,d=34+dt*(115+j%3*76);
      sparkle(sin(a)*d,7+cos(a)*d,7+energy*10,cream,dt+j);
    }
    c.restore();
    sparkle(-9,11,energy*52,'#ffffea',-.2);
    glow(-9,11,36,'255,245,143',energy);
  }
  c.restore();
}
function treetop(m) {
  const {x,y,a}=pose(0,m);
  c.save();c.translate(x,y);
  const s=1+.14*m.kick+.12*m.accent+.31*m.finale+.08*m.finish;
  c.scale(s,s);
  glow(0,0,147+70*m.finish,gold,.7+m.accent);
  for(let i=0;i<16;i++) {
    const a=i*TAU/16+m.t*.17;
    const len=56+14*sin(i*11)+26*m.accent+16*m.fast+50*m.finale+17*m.finish;
    const u=len*sin(a),v=len*cos(a);
    line(.55*u,.55*v,u,v,'#ffdd86ab',1.5);
    dot(u*1.14,v*1.14,1.55,'#ffe6a0');
  }
  star(0,0,54,a+m.spin);
  sparkle(-12,-10,20+10*m.kick,'#fffef5',m.t*.4);
  c.restore();
}
function spruce(m) {
  c.save(); c.translate(X,Y); c.scale(U,U);
  rect(-24,515,48,102,linear(-24,0,24,0,'#4c1922','#983e23','#511420'));
  for(let k=4;k>=0;k--) {
    const tier=tiers[k],p=pose(tier.y,m);
    c.save(); c.translate(p.x,p.y); c.rotate(p.a); c.scale(p.wide,p.tall);
    tier.paint();
    lampRow(tier,k,m);
    // A reflected glint runs up the ornaments with each beat.
    for(const {i,d,loud} of m.beats) {
      const flash=gaussian((d-.078*(4-k))/.115);
      if(flash<.04)continue;
      const [x,y,r]=tier.balls[(i+k)%tier.balls.length];
      glow(x,y,r*2.8,gold,flash*.52);
      sparkle(x-.4*r,y-.54*r,(loud?32:22)*flash,'#fffbe1',d);
    }
    chimeAt(tier,k,m);
    c.restore();
  }
  treetop(m);
  c.restore();
}

// Gold dust follows the accents. In the fast passage it opens out to
// alternating starbursts on the two sides and a final trailing cascade.
function burst(x,y,age,duration,count,size,key) {
  if(age<0||age>=duration)return;
  seed=9571+key;
  const f=age/duration,spread=1-(1-f)**3;
  c.save(); c.translate(x,y);
  c.globalAlpha=1-smooth(f);
  glow(0,0,size*.78,'255,188,83',.4*(1-f));
  for(let j=0;j<count;j++) {
    const a=range(0,TAU),rad=size*range(.46,1.1);
    const u=rad*cos(a),v=rad*sin(a);
    const px=u*spread,py=v*spread+size*.38*f*f;
    const tail=.21*(1-f);
    line(px-u*tail,py-v*tail,px,py,'#ffcc6596',1.65);
    if(j%4)dot(px,py,range(1.4,3.2),j%2?cream:'#ffc447');
    else sparkle(px,py,range(6,14),cream,a+3*f);
  }
  c.restore();
}
function comet(m) {
  // Last downbeat -> end of the fast phrase: trace a spiral up to the star.
  const start=score.accents[score.accents.length-1];
  const progress=(m.t-start)/(ending-start);
  if(progress<=0||progress>1.58)return;
  c.save();
  seed=504;
  for(let j=120;j>=0;j--) {
    const f=progress-j/210;
    if(f<0||f>1)continue;
    const y=(1-f)*533, p=pose(y,m);
    const x=p.x+(1-f)*324*sin(4.7*PI*f-1.9);
    const energy=1-j/121;
    c.globalAlpha=energy;
    dot(x,p.y,1+energy*2,cream);
    dot(x+range(-28,28),p.y+range(-16,16),range(.8,3),j%2?cream:'#ffc948');
    if(j%5===0)glow(x,p.y,24,gold,.47);
    if(j%23===0)sparkle(x,p.y,10*energy,'#fff8c2',j);
    if(!j) {
      glow(x,p.y,68,gold,.96);
      sparkle(x,p.y,40,'#fffde8',f*5);
    }
  }
  c.restore();
}
function magic(m) {
  c.save(); c.translate(X,Y);c.scale(U,U);
  for(const {i,loud,dt} of m.beats) {
    if(!loud||dt<0)continue;
    for(const sign of [-1,1]) {
      burst(sign*183,250+sign*(i%8?85:-85),dt,.82,27,120,i+sign);
    }
  }
  comet(m);
  if(m.t>=ending) {
    burst(0,35,m.t-ending,1.68,108,274,424);
    for(const sign of [-1,1])burst(sign*202,335,m.t-ending-.15,1.44,54,195,102+sign);
  }
  c.restore();
}


function sky(m) {
  const {t,fast,finish,accent}=m;
  if(fast||finish||accent) {
    glow(X,Y+300*U,U*660,'255,106,33',.18*fast+.16*accent+.23*finish);
    c.save();c.translate(X,Y+278*U);
    c.rotate(.09*t);
    const ray=radial(0,0,560*U,'#ffdb82','#ffda8288','#ffd06900');
    c.globalAlpha=fast*.285+finish*.15;
    const shape=new Path2D(`M0 0L${560*U} ${-31*U}L${560*U} ${31*U}Z`);
    for(let j=0;j<24;j++) {
      c.rotate(TAU/24);
      paint(shape,ray);
    }
    c.restore();
  }
  if(t>=faster) {
    for(let i=0;i<score.accents.length;i++) {
      const dt=t-score.accents[i];
      if(score.accents[i]<faster||dt<0||dt>1.7)continue;
      const dir=i%2?-1:1;
      burst(X+dir*W*.32,H*.61,dt,1.45,65,156*U,i+12);
      burst(X-dir*W*.23,H*.21,dt-.19,1.22,50,123*U,i+120);
    }
  }
  seed=171;
  for(let i=0;i<W*H/5500;i++) {
    const x=range(0,W),y=range(0,ground);
    const intensity=.5+.5*cos(t*range(1,4)+i);
    const r=range(3,11)*U*(.52+.6*intensity+.28*m.kick);
    if(i%4===0)glow(x,y,r*2,gold,.27);
    sparkle(x,y,r,'#ffe49a',i*.8);
  }
}
function snow(m,near) {
  seed=near?321:741;
  const t=m.t;
  const wind=t+max(0,min(t,ending)-faster)*.85;
  const area=W*H/(U*U);
  const n=min(600,area/(near?26000:3400));
  c.save();
  for(let j=0;j<n;j++) {
    const size=near?range(2.1,4.3):range(.7,2.55);
    const x=range(-24,W+24)+sin(wind*.87+j)*U*25;
    const y=(random()*(ground+40)+wind*U*(size*12+range(4,22)))%(ground+40)-20;
    c.globalAlpha=range(.38,.92)*(1-smooth((y-ground+44)/64));
    if(!near&&j%31===0)crystal(x,y,range(5,12)*U,'#fff2cf',t*.37+j);
    else dot(x,y,size*U,'#fff4d9');
  }
  c.restore();
}
function render(time) {
  const m=choreography(time);
  back();
  sky(m);
  snow(m,false);
  words();
  c.save();
  c.translate(X,0);
  c.scale(min(1,W/(605*U)),1);
  c.translate(-X,0);
  spruce(m);
  magic(m);
  c.restore();
  snow(m,true);
  front();
}
function layout() {
  W=scene.clientWidth; H=scene.clientHeight;
  if(!W||!H)return;
  R=min(window.devicePixelRatio||1,2.5,Math.sqrt(5500000/(W*H)));
  X=W/2; narrow=W/H<1.09;
  margin=max(7,min(W*.025,H*.023,21));
  ground=player.offsetTop-min(46,H*.052);
  U=max(.05,min((ground-(narrow?.205*H:8))/734,W/516));
  Y=ground-615*U;
  scene.width=Math.round(W*R); scene.height=Math.round(H*R);
  c.setTransform(R,0,0,R,0,0);c.lineCap=c.lineJoin='round';

  // Grain printed on top of sky, snow, lettering and branches.
  seed=213;
  paper.width=W;paper.height=H;
  const g=paper.getContext('2d');
  const pixels=g.createImageData(W,H);
  for(let j=0;j<pixels.data.length;j+=4) {
    pixels.data[j]=pixels.data[j+1]=pixels.data[j+2]=random()*255;
    pixels.data[j+3]=133;
  }
  g.putImageData(pixels,0,0);
  seed=871;
  back=layer(W,H,R,()=>{landscape();pendants()});
  words=layer(W,H,R,greeting);
  front=layer(W,H,R,()=>{presents();frame()});
  tiers.forEach((tier,i)=>{
    const {w,h}=tier;
    seed=i+493;
    tier.paint=layer(2*w+86,h+90,max(1.5,U*R*1.17),()=>foliage(tier,i),-w-43,-h-26);
  });
  display(music.currentTime);
}

let animation=0;
function display(t) {
  t=min(score.duration,max(t,0));
  if(back)render(t);
  seek.value=t;
  seek.style.setProperty('--progress',t/score.duration*100+'%');
  seek.setAttribute('aria-valuetext',t.toFixed(2)+' 秒');
  const stamp='0:'+String(Math.floor(t)).padStart(2,'0');
  if(elapsed.textContent!==stamp)elapsed.textContent=stamp;
}
function refresh() {
  cancelAnimationFrame(animation);
  display(music.currentTime);
  if(!music.paused&&!music.ended)animation=requestAnimationFrame(refresh);
}
function state() {
  const end=music.ended||music.currentTime>=score.duration;
  play.className=end?'ended':music.paused?'':'playing';
  play.title=end?'重播':music.paused?'播放':'暂停';
  play.setAttribute('aria-label',play.title);
}
play.addEventListener('click',async()=>{
  if(!music.paused&&!music.ended) {
    music.pause();
  } else {
    if(music.ended||music.currentTime>=score.duration) {
      music.currentTime=0;
      display(0);
    }
    try { await music.play(); }
    catch { state(); }
  }
});
seek.addEventListener('input',()=>{
  const t=seek.valueAsNumber;
  music.currentTime=t;
  display(t);
  state();
});
volume.addEventListener('click',()=>{ music.muted=!music.muted; });
music.addEventListener('volumechange',()=>{
  volume.classList.toggle('muted',music.muted);
  volume.title=music.muted?'取消静音':'静音';
  volume.setAttribute('aria-label',volume.title);
});
for(const event of ['play','pause','ended','seeking','seeked','loadedmetadata']) {
  music.addEventListener(event,()=>{ state(); refresh(); });
}
window.addEventListener('resize',layout);
layout();
