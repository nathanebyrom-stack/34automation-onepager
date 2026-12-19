// Models and more (Nathan, 24 Nov 2026): /models/, four of 34's own 3D models for a visitor to turn and measure. Plan of record: docs/models-plan.md.
// Each card is its own small scene. The parts are the 34A-0100 valve's, built the way js/motion.js builds them (the same profiles, in mm), so the two stay alike:
//   valve    the whole valve, assembled
//   bonnet   its bonnet assembly: bonnet, stem, gland packing, gland nut, lever and the bonnet bolts
//   ball     its ball, SØ76 with the L-port
//   flange   the end of one branch: the flange that turns on the home page's drawing sheet (js/sheet.js)
// A model turns by itself (not for reduced motion) until it is first taken hold of; then drag or the arrow keys turn it. Its Dimensions button draws each figure from points
// on the part, as 05 In motion does, so the figures follow the part round. Three.js is the site's tree-shaken copy: a class this file names must be in it (scripts/vendor-three.mjs scans this file too).
import * as THREE from './vendor/three-r186/three.min.js?h=f99759f476';

(function(){
const PI=Math.PI,H=PI/2,clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),V3=(x,y,z)=>new THREE.Vector3(x,y,z),UP=V3(0,1,0);
const still=matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- materials and geometry helpers, as in js/motion.js ---------- */
const mk=o=>new THREE.MeshStandardMaterial(Object.assign({color:0xd8dce1,metalness:1,roughness:.36},o));
const steel=mk({side:THREE.DoubleSide}),holeMat=new THREE.MeshStandardMaterial({color:0x0b0c0e,metalness:.2,roughness:.8});
const edgeMat=new THREE.LineBasicMaterial({color:0xE4E7EB,transparent:true,opacity:.85,toneMapped:false});
// a profile (r, a) in mm turned once about the local Y axis
function revolve(prof,segs){
  let A=0;for(let j=0;j<prof.length;j++){const p=prof[j],q=prof[(j+1)%prof.length];A+=p[0]*q[1]-q[0]*p[1];}
  const P=A<0?prof.slice().reverse():prof,n=P.length,pos=[],nor=[],idx=[];
  for(let j=0;j<n;j++){const a=P[j],b=P[(j+1)%n],dr=b[0]-a[0],da=b[1]-a[1],L=Math.hypot(dr,da)||1,nr=da/L,na=-dr/L;
    for(let i=0;i<=segs;i++){const f=2*PI*i/segs,s=Math.sin(f),c=Math.cos(f);pos.push(a[0]*s,a[1],a[0]*c,b[0]*s,b[1],b[0]*c);nor.push(nr*s,na,nr*c,nr*s,na,nr*c);}}
  const v=(j,i,k)=>(j*(segs+1)+i)*2+k;
  for(let i=0;i<segs;i++)for(let j=0;j<n;j++){const a=v(j,i,0),b=v(j,i,1),c=v(j,i+1,0),d=v(j,i+1,1);idx.push(a,c,b,b,c,d);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));g.setIndex(idx);return g;}
function turned(prof,mat,segs=72){return new THREE.Mesh(revolve(prof,segs),mat);}
function arcLine(r,a,segs){const p=[];for(let i=0;i<=segs;i++){const f=2*PI*i/segs;p.push(r*Math.sin(f),a,r*Math.cos(f));}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));return g;}
// pencil circles at the profile's sharp corners
function edges(prof,skip,par,segs=96){const n=prof.length;for(let j=0;j<n;j++){if(skip&&skip.includes(j))continue;const a=prof[(j+n-1)%n],b=prof[j],c=prof[(j+1)%n];
  const u=[b[0]-a[0],b[1]-a[1]],w=[c[0]-b[0],c[1]-b[1]],t=Math.abs(Math.atan2(u[0]*w[1]-u[1]*w[0],u[0]*w[0]+u[1]*w[1]));if(t>.4&&b[0]>.5)par.add(new THREE.Line(arcLine(b[0],b[1],segs),edgeMat));}}
function cutSphere(R,ws,hs,holes){ // a sphere with round holes cut where its surface lies within an angle of the given directions
  const g=new THREE.SphereGeometry(R,ws,hs).toNonIndexed(),p=g.attributes.position.array,keepU=[],keepL=[];
  for(let t=0;t<p.length;t+=9){const cx=(p[t]+p[t+3]+p[t+6])/3,cy=(p[t+1]+p[t+4]+p[t+7])/3,cz=(p[t+2]+p[t+5]+p[t+8])/3,L=Math.hypot(cx,cy,cz);let cut=false;
    for(const h of holes){if((cx*h[0]+cy*h[1]+cz*h[2])/L>Math.cos(h[3])){cut=true;break;}}
    if(!cut)(cy>=0?keepU:keepL).push(t);}
  const build=keep=>{const q=new Float32Array(keep.length*9);keep.forEach((t,i)=>q.set(p.subarray(t,t+9),i*9));const b=new THREE.BufferGeometry();b.setAttribute('position',new THREE.BufferAttribute(q,3));
    const nn=new Float32Array(q.length);for(let i=0;i<q.length;i+=3){const L=Math.hypot(q[i],q[i+1],q[i+2]);nn[i]=q[i]/L;nn[i+1]=q[i+1]/L;nn[i+2]=q[i+2]/L;}b.setAttribute('normal',new THREE.BufferAttribute(nn,3));return b;};
  return {upper:build(keepU),lower:build(keepL)};}
function alongAxis(obj,dir){obj.quaternion.setFromUnitVectors(UP,dir.clone().normalize());}
const BOLT_TH=[45,135,225,315].map(a=>a*PI/180),DIRS=[V3(1,0,0),V3(-1,0,0),V3(0,0,1),V3(0,0,-1)];
// four dark discs on a flange's pitch circle, PCD 125: the bolt holes, as the valve draws them. flip: a face that looks down the axis
function holes(par,r,y,flip){BOLT_TH.forEach(t=>{const h=new THREE.Mesh(new THREE.CircleGeometry(r,32),holeMat);h.rotation.x=flip?H:-H;h.position.set(62.5*Math.cos(t),y,62.5*Math.sin(t));par.add(h);});}
const cyl=(r,y0,y1,m,n=32)=>{const c=new THREE.Mesh(new THREE.CylinderGeometry(r,r,y1-y0,n),m);c.position.y=(y0+y1)/2;return c;};
function bonnetBolt(){const b=new THREE.Group(),m=mk({roughness:.4});b.add(cyl(7.5,0,5.3,m,6),cyl(4,-30,0,m,16));return b;} // M8 x 30, head on the bonnet
// the ball's drive slot, across its top along Z: the sphere is cut on the slot's own edges, so they come out straight
function slotted(geo,w,fl){const p=geo.attributes.position.array,q=[],put=P=>{for(let i=1;i+1<P.length;i++)q.push(...P[0],...P[i],...P[i+1]);};
  const cut=(P,k,s,v)=>{const o=[];P.forEach((a,i)=>{const b=P[(i+1)%P.length],da=s*(a[k]-v),db=s*(b[k]-v);if(da>=0)o.push(a);if((da>=0)!==(db>=0)){const t=da/(da-db);o.push(a.map((x,j)=>x+(b[j]-x)*t));}});return o;};
  for(let t=0;t<p.length;t+=9){const T=[0,3,6].map(k=>[p[t+k],p[t+k+1],p[t+k+2]]);
    if(T.every(v=>v[1]<=fl)||T.every(v=>v[0]>=w)||T.every(v=>v[0]<=-w)){put(T);continue;}
    put(cut(T,0,1,w));put(cut(T,0,-1,-w));put(cut(cut(cut(T,0,1,-w),0,-1,w),1,-1,fl));}
  const n=new Float32Array(q.length);for(let i=0;i<q.length;i+=3){const L=Math.hypot(q[i],q[i+1],q[i+2]);n[i]=q[i]/L;n[i+1]=q[i+1]/L;n[i+2]=q[i+2]/L;}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(q,3));g.setAttribute('normal',new THREE.BufferAttribute(n,3));return g;}
function slotFaces(R,w,fl,mat,par){const hl=Math.sqrt(R*R-fl*fl-w*w),f=new THREE.Mesh(new THREE.PlaneGeometry(2*w,2*hl),mat);f.rotation.x=-H;f.position.y=fl;par.add(f);
  const s=new THREE.Shape();s.moveTo(-hl,fl);for(let i=0;i<=24;i++){const z=-hl+2*hl*i/24;s.lineTo(z,Math.sqrt(R*R-w*w-z*z));}s.lineTo(hl,fl);s.closePath();
  [-w,w].forEach(x=>{const m=new THREE.Mesh(new THREE.ShapeGeometry(s),mat);m.rotation.y=H;m.position.x=x;par.add(m);});}
// a wave spring: four wavy flat turns, crest to trough, from y 0 to its working height
function waveSpring(r0,r1,len){const pos=[],idx=[],N=4,S=96,th=.7,pit=len/N,amp=(pit-th)/2;
  for(let k=0;k<N;k++){const b=pos.length/3;for(let i=0;i<=S;i++){const f=2*PI*i/S,y=pit*(k+.5)+amp*Math.sin(3*f+(k%2?PI:0));[[r0,-th/2],[r1,-th/2],[r1,th/2],[r0,th/2]].forEach(([r,o])=>pos.push(r*Math.sin(f),y+o,r*Math.cos(f)));}
    for(let i=0;i<S;i++)for(let e=0;e<4;e++){const a=b+i*4+e,c=b+i*4+(e+1)%4;idx.push(a,a+4,c,c,a+4,c+4);}}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();return g;}
// a block or a nut with a hole right through it, from y0 to y1: O is its outline and I the hole's, each a ring() of the same number of points. open: the outside is drawn by something else. M: the hole's outline at its two mouths, where its edges are broken by c
const ring=(n,R,N,t0=0)=>Array.from({length:N},(_,i)=>{const t=2*PI*i/N,w=2*PI/n,r=R*Math.cos(w/2)/Math.cos(w/2-t%w);return [r*Math.sin(t+t0),r*Math.cos(t+t0)];}); // N points round an n-sided outline whose corners are R out
function bored(O,I,y0,y1,mat,open,M=I,c=0){const p=[],q=(a,ya,b,yb,c,yc,d,yd)=>p.push(a[0],ya,a[1],b[0],yb,b[1],c[0],yc,c[1],a[0],ya,a[1],c[0],yc,c[1],d[0],yd,d[1]);
  O.forEach((o,i)=>{const k=(i+1)%O.length,o2=O[k],h=I[i],h2=I[k],e=M[i],e2=M[k];if(!open)q(o,y0,o2,y0,o2,y1,o,y1);q(h2,y0+c,h,y0+c,h,y1-c,h2,y1-c);q(o,y1,o2,y1,e2,y1,e,y1);q(o2,y0,o,y0,e,y0,e2,y0);
    if(c){q(e,y1,e2,y1,h2,y1-c,h,y1-c);q(e2,y0,e,y0,h,y0+c,h2,y0+c);}});
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.computeVertexNormals();return new THREE.Mesh(g,mat);}
// the stem's square end, 12 A/F from 156 to 170, its top edge broken by .5. With the hub's hole broken to match, the fit shows as one steady line; a bare 0.2 gap is finer than a pixel and crawls as it turns
function stemSquare(mat){const g=new THREE.Group(),b=new THREE.Mesh(new THREE.BoxGeometry(12,13.5,12),mat),c=new THREE.CylinderGeometry(5.5*Math.SQRT2,6*Math.SQRT2,.5,4).toNonIndexed();c.computeVertexNormals();
  const t=new THREE.Mesh(c,mat);b.position.y=162.75;t.position.y=169.75;t.rotation.y=PI/4;g.add(b,t);return g;}

/* ---------- the parts, as js/motion.js builds them. Sizes are the drawing's, 34A-0100 rev A (mm): face to face 230, flange Ø165 x 18 with its Ø102 x 2 raised face,
   4x Ø18 on PCD 125, bore Ø50, neck Ø80, hub Ø102.5 with a 45° taper, seat pocket Ø62 to 64 from the centre, ball SØ76, stem Ø18 x 137, 170 from the port axis to the top ---------- */
const fil=[];for(let i=0;i<=5;i++){const t=i/5*H;fil.push([42.5-2.5*Math.sin(t),94.5+2.5*Math.cos(t)]);} // R2.5, flange to neck
const FACE=[[25,115],[51,115],[51,113],[82.5,113],[82.5,97],...fil];
const BR=[[25,64],...FACE,[40,86.25],[51.25,75],[31,31],[31,64]]; // the last two close the section inside the housing, along the seat pocket
function body(m){ // 01 the body: four branches, the housing and the bonnet boss. Its flanges' bolts belong to the pipe joint, so they are not part of the valve
  DIRS.forEach(d=>{const g=new THREE.Group();alongAxis(g,d);g.add(turned(BR,steel,96));edges(BR,[BR.length-2],g);holes(g,9,113.05);holes(g,9,96.95,true);m.add(g);});
  const RH=Math.hypot(75,51.25),asinA=r=>Math.asin(r/RH),s=cutSphere(RH,96,64,[[0,1,0,asinA(40)],[1,0,0,asinA(25)],[-1,0,0,asinA(25)],[0,0,1,asinA(25)],[0,0,-1,asinA(25)]]);
  m.add(new THREE.Mesh(s.upper,steel),new THREE.Mesh(s.lower,steel));
  const boss=new THREE.Group(),BP=[[40,0],[40,40],[60,40],[60,0]];boss.position.y=60;m.add(boss);boss.add(turned(BP,steel,96));edges(BP,[0,3],boss);
  // 03 seat rings: an SR38 band on the ball from Ø46 to Ø52, a 45° chamfer out to Ø62, the back face 48 from the centre. 08 a wave spring behind each, 48 to 64
  const SEAT=[];for(let r=23;r<=26;r+=.5)SEAT.push([r,Math.sqrt(38*38-r*r)]);SEAT.push([31,32.71],[31,48],[23,48]);
  DIRS.forEach(d=>{const r=turned(SEAT,mk({color:0xebe8e1,metalness:0,roughness:.55}),64),w=new THREE.Mesh(waveSpring(24,31,16),mk({color:0xc9ced4,metalness:.5,roughness:.45}));alongAxis(r,d);alongAxis(w,d);w.position.copy(d).multiplyScalar(48);m.add(r,w);});}
function ball(m){ // 02 the ball, L-port facing +X and +Z. In the valve it is turned to ports 1 and 4 (-X and +Z), the pair the lever points into, as the drawing has it
  const g=new THREE.Group(),R=38,a=Math.asin(25/R),rim=Math.sqrt(R*R-625),s=cutSphere(R,144,96,[[1,0,0,a],[0,0,1,a]]);g.add(new THREE.Mesh(slotted(s.upper,3.5,32),steel),new THREE.Mesh(s.lower,steel));
  const pm=mk({color:0x8d939b,roughness:.45,side:THREE.DoubleSide}),tube=new THREE.CylinderGeometry(25,25,rim,48,1,true);
  const tx=new THREE.Mesh(tube,pm);tx.rotation.z=H;tx.position.x=rim/2;const tz=new THREE.Mesh(tube,pm);tz.rotation.x=H;tz.position.z=rim/2;g.add(tx,tz);
  [V3(1,0,0),V3(0,0,1)].forEach(d=>{const lip=turned([[23.8,rim-1.6],[26.5,rim-1.6],[26.5,rim+.5],[23.8,rim+.5]],steel,64);alongAxis(lip,d);g.add(lip);});
  slotFaces(R,3.5,32,pm,g);m.add(g);return g;} // 7 wide, its floor 32 up
const LEVER_YAW=-135*PI/180; // the lever lies along the diagonal between ports 1 and 4, the pair the ball opens, and the stem's 12 square is square to it
function stemParts(m){ // 04 stem, 09 bonnet, 10 bonnet bolts, 05 packing, 06 gland nut, 07 lever, each at its assembled place
  const stem=new THREE.Group(),sm=mk({color:0xbfc4ca,roughness:.34});m.add(stem);
  const sq=stemSquare(sm);sq.rotation.y=LEVER_YAW;const tang=new THREE.Mesh(new THREE.BoxGeometry(24,10,6),sm);tang.position.y=38;stem.add(cyl(9,43,156,sm,40),sq,tang);
  const bonnet=new THREE.Group(),BN=[[9.5,88],[39.97,88],[39.97,100],[60,100],[60,114],[22,114],[22,140],[16,140],[16,130],[14,130],[14,112],[9.5,112]];m.add(bonnet);bonnet.add(turned(BN,steel,96));edges(BN,null,bonnet);
  let bb=null;BOLT_TH.forEach(t=>{const b=bonnetBolt();b.position.set(50*Math.cos(t),114,50*Math.sin(t));m.add(b);bb=bb||b;});
  [0,1,2].forEach(k=>{const p=turned([[9,0],[14,0],[14,4],[9,4]],mk({color:0xebe8e1,metalness:0,roughness:.6}),48);p.position.y=112+k*4;m.add(p);});
  const nut=new THREE.Group(),R=36/Math.sqrt(3),n=new THREE.Mesh(new THREE.CylinderGeometry(R,R,12,6,1,true),steel);n.position.y=146;nut.add(n,bored(ring(6,R,48),ring(48,9.6,48),140,152,steel,true),turned([[9.6,124],[13.75,124],[13.75,130],[16,130],[16,140],[9.6,140]],steel,48));m.add(nut); // hex 36 A/F, M32 spigot, plain nose on the packing, bored Ø19.2 right through
  const L=new THREE.Group();L.rotation.y=LEVER_YAW;m.add(L);
  const hub=bored(ring(4,15*Math.SQRT2,4,PI/4),ring(4,6.2*Math.SQRT2,4,PI/4),156,170,steel,false,ring(4,6.7*Math.SQRT2,4,PI/4),.5); // 30 x 30 x 14, with a 12.4 square hole right through for the stem
  const bar=new THREE.Mesh(new THREE.BoxGeometry(97,6,22),steel);bar.position.set(62.5,160,0);
  const grip=new THREE.Mesh(new THREE.CylinderGeometry(10,10,52,24),mk({color:0x1a1b1e,metalness:0,roughness:.62}));grip.rotation.z=H;grip.position.set(137,160,0);L.add(hub,bar,grip); // the bar's last 52, 16 wide, is inside the grip
  return {stem,bonnet,bb,nut,L};}

/* ---------- the four models: what to build, where its centre is and how big it is (mm, for the camera), and its dimensions in the form js/motion.js uses:
   t the figure; obj the part; a, b two points on it (local), or c and r for one across the view; o/ov/od how far the line stands off and which way; s the side the figure prefers;
   n the way its port faces: the same figure is true of the port opposite, so it is drawn on whichever of the two faces the reader; end: the figure sits past the line's end;
   off: left out while the side facing that way has its back to the reader ---------- */
const MODELS={
  valve:{c:45,R:190,build(m){body(m);ball(m).rotation.y=-H;const s=stemParts(m);return [
    {t:'163',obj:s.L,a:V3(0,170,0),b:V3(163,170,0),o:'w',ov:V3(0,1,0),od:22,s:1},
    {t:'A/F 36',obj:s.nut,c:V3(0,146,0),r:18,od:0,s:1},
    {t:'Ø120 × 52',obj:s.bonnet,c:V3(0,100,0),r:60,o:'w',ov:V3(0,-1,0),od:13,s:1},
    {t:'Ø165',obj:m,a:V3(0,82.5,113),b:V3(0,-82.5,113),o:'l',ov:V3(-1,0,0),od:90,s:-1,n:V3(0,0,1)},
    {t:'Ø50 H7',obj:m,a:V3(-115,25,0),b:V3(-115,-25,0),od:0,s:1,n:V3(-1,0,0)},
    {t:'230',obj:m,a:V3(-115,-51,0),b:V3(115,-51,0),o:'l',ov:V3(0,-1,0),od:46,s:1}];}},
  bonnet:{c:132,R:128,build(m){const s=stemParts(m);return [
    {t:'163',obj:s.L,a:V3(0,170,0),b:V3(163,170,0),o:'w',ov:V3(0,1,0),od:22,s:1},
    {t:'A/F 36',obj:s.nut,c:V3(0,146,0),r:18,od:0,s:1},
    {t:'Ø120 × 52',obj:s.bonnet,c:V3(0,100,0),r:60,o:'w',ov:V3(0,-1,0),od:13,s:1},
    {t:'Ø18 × 137',obj:s.stem,a:V3(0,33,0),b:V3(0,170,0),o:'r',od:-24,s:-1},
    {t:'M8 × 30',obj:s.bb,a:V3(0,-30,0),b:V3(0,0,0),o:'r',od:-13,s:-1}];}},
  ball:{c:2,R:50,build(m){const g=ball(m);return [
    {t:'SØ76',obj:g,c:V3(0,0,0),r:38,od:0,s:1},
    {t:'Ø50',obj:g,a:V3(28.6,25,0),b:V3(28.6,-25,0),od:0,s:1}];}},
  flange:{c:0,R:100,build(m){ // the drawing's flange detail, cut across the neck: axis along X so a turn shows face, edge and back; centred on its own middle
    const g=new THREE.Group(),Z=86.25,FL=[[25,0],...FACE.map(([r,a])=>[r,a-Z]),[40,0]];alongAxis(g,V3(1,0,0));g.position.x=-14.4;m.add(g);
    g.add(turned(FL,steel,128));edges(FL,null,g,128);holes(g,9,113.08-Z);holes(g,9,96.92-Z,true);return [
    {t:'Ø165',obj:g,a:V3(-82.5,97-Z,0),b:V3(82.5,97-Z,0),o:'l',ov:V3(0,1,0),od:40,s:1},
    {t:'18',obj:g,a:V3(82.5,97-Z,0),b:V3(82.5,115-Z,0),o:'l',ov:V3(1,0,0),od:16,s:1},
    {t:'Ø50',obj:g,a:V3(-25,115-Z,0),b:V3(25,115-Z,0),od:0,s:1},
    {t:'Ø80',obj:g,a:V3(-40,0,0),b:V3(40,0,0),o:'l',ov:V3(0,-1,0),od:14,s:1,off:V3(0,-1,0)},
    {t:'4× Ø18 · PCD 125',obj:g,a:V3(-44.19,115-Z,-44.19),b:V3(44.19,115-Z,44.19),od:0,s:1,end:1}];}}};

/* ---------- one card ---------- */
const viewers=[],NS='http://www.w3.org/2000/svg';
function viewer(card){
  const def=MODELS[card.dataset.model],cv=card.querySelector('canvas'),lead=card.querySelector('.m-lead'),bal=card.querySelector('.m-bal'),grab=card.querySelector('.m-grab'),btn=card.querySelector('.m-dim'),tag=card.querySelector('.m-tag'),box=cv.parentNode;
  const renderer=new THREE.WebGLRenderer({canvas:cv,antialias:true,alpha:true,powerPreference:'high-performance'});
  renderer.setClearColor(0x000000,0);renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;renderer.outputColorSpace=THREE.SRGBColorSpace;
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(28,1,10,9000);
  // what the steel reflects, as in js/motion.js: a dim room, big soft cards, one gold work light on the left, a cool rim behind right
  function makeEnv(){const env=new THREE.Scene(),pm=new THREE.PMREMGenerator(renderer),old=scene.environment;
    env.add(new THREE.Mesh(new THREE.BoxGeometry(3000,3000,3000),new THREE.MeshBasicMaterial({color:new THREE.Color(.03,.033,.04),side:THREE.BackSide})));
    function panel(w,h,c,k,pos,look){const q=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(k),side:THREE.DoubleSide,toneMapped:false}));q.position.copy(pos);q.lookAt(look);env.add(q);}
    panel(1800,1200,0xffffff,2.2,V3(0,1400,200),V3(0,0,0));panel(1500,1100,0xF4F6F8,.42,V3(500,350,1400),V3(0,0,0));panel(620,1200,0xC9A24C,3.4,V3(-1400,260,420),V3(0,0,0));
    panel(700,1100,0xBFD2EA,1.8,V3(1150,300,-1050),V3(0,0,0));panel(2000,500,0xffffff,.18,V3(0,-900,700),V3(0,0,0));panel(2800,1300,0xE9EDF2,.5,V3(-500,520,-1400),V3(0,120,0));panel(1100,1300,0xE9EDF2,.3,V3(1400,420,300),V3(0,100,0));
    scene.environment=pm.fromScene(env,.02,1,6000).texture;pm.dispose();if(old)old.dispose();env.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose();});}
  makeEnv();
  const key=new THREE.DirectionalLight(0xFFE7B8,1.5);key.position.set(-500,700,400);const rim=new THREE.DirectionalLight(0xBFD2EA,.9);rim.position.set(600,300,-700);scene.add(key,rim,new THREE.HemisphereLight(0xffffff,0x1b1d22,.3));
  const model=new THREE.Group();scene.add(model);const DIMS=def.build(model);
  const mkS=(n,cls,par)=>{const e=document.createElementNS(NS,n);if(cls)e.setAttribute('class',cls);par.appendChild(e);return e;};
  DIMS.forEach(d=>{d.el=document.createElement('span');d.el.className='m-d';d.el.textContent=d.t;bal.appendChild(d.el);
    d.g=mkS('g','',lead);d.e1=mkS('line','e',d.g);d.e2=mkS('line','e',d.g);d.m=mkS('line','m',d.g);d.h1=mkS('polygon','',d.g);d.h2=mkS('polygon','',d.g);});
  const v={vis:false,dirty:true,gone:false,auto:!still,yaw:.6,elU:0,dimOn:false,draw};viewers.push(v);
  let W=1,Hh=1,dist=100;const tanV=Math.tan(28*PI/360);
  function size(){W=box.clientWidth;Hh=box.clientHeight;if(!(W>0&&Hh>0))return;renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));renderer.setSize(W,Hh,false);camera.aspect=W/Hh;camera.updateProjectionMatrix();
    lead.setAttribute('viewBox','0 0 '+W+' '+Hh);dist=def.R/tanV/Math.min(1,W/Hh)*1.04;v.dirty=true;kick();}
  const right=V3(0,0,0),dA=V3(0,0,0),dB=V3(0,0,0),dO=V3(0,0,0),dP=V3(0,0,0);
  function draw(){model.rotation.y=v.yaw;const el=.38+v.elU;camera.position.set(0,def.c+dist*Math.sin(el),dist*Math.cos(el));camera.lookAt(0,def.c,0);
    renderer.render(scene,camera);camera.updateMatrixWorld();model.updateMatrixWorld(true);right.setFromMatrixColumn(camera.matrixWorld,0);dims();}
  // js/motion.js's dims(), with the one-size figure (11px mono) and this box's edges
  function dims(){
    const scr=p=>{dP.copy(p).project(camera);return [(dP.x+1)/2*W,(1-dP.y)/2*Hh];},f=x=>x.toFixed(1);
    const set=(l,p,q)=>{l.setAttribute('x1',f(p[0]));l.setAttribute('y1',f(p[1]));l.setAttribute('x2',f(q[0]));l.setAttribute('y2',f(q[1]));};
    const cw=6.8,lh=20,tw=tag?tag.offsetWidth:0,put=tw?[[tag.offsetLeft+tw/2,tag.offsetTop+tag.offsetHeight/2,tw]]:[]; // no figure lands on the card's own label
    DIMS.forEach(d=>{
      const off=()=>{d.el.classList.remove('on');d.g.classList.remove('on');};
      if(!v.dimOn)return off();
      if(d.off&&dO.copy(d.off).transformDirection(d.obj.matrixWorld).dot(dP.copy(camera.position).normalize())<-.5)return off();
      if(d.r){dO.copy(d.c);d.obj.localToWorld(dO);dA.copy(dO).addScaledVector(right,-d.r);dB.copy(dO).addScaledVector(right,d.r);}
      else{let k=1;if(d.n){dO.copy(d.n).transformDirection(d.obj.matrixWorld);k=dO.x*camera.position.x+dO.z*camera.position.z<0?-1:1;}
        dA.copy(d.a);dB.copy(d.b);if(k<0){dA.x*=-1;dA.z*=-1;dB.x*=-1;dB.z*=-1;}d.obj.localToWorld(dA);d.obj.localToWorld(dB);d.k=k;}
      let a0=scr(dA),b0=scr(dB);
      if(d.od){if(d.o==='r')dO.copy(right);else if(d.o==='w')dO.copy(d.ov);else dO.copy(d.ov).multiplyScalar(d.k||1).transformDirection(d.obj.matrixWorld);dA.addScaledVector(dO,d.od);dB.addScaledVector(dO,d.od);}
      let a=scr(dA),b=scr(dB);
      if(d.s<0&&d.r){let t=a;a=b;b=t;t=a0;a0=b0;b0=t;}
      const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
      if(len<9)return off(); // seen end on
      const tx=dx/len,ty=dy/len,w=d.t.length*cw+14,along=Math.abs(tx)*w+Math.abs(ty)*lh;
      let lx,ly;const out=len<30;
      const beside=!d.end&&!(d.r&&!d.od)&&(Math.abs(ty)>.6||len>=along+22);
      if(beside){let nx=-ty,ny=tx;const px=d.od?a[0]-a0[0]:d.s,py=d.od?a[1]-a0[1]:-.2;if(nx*px+ny*py<0){nx=-nx;ny=-ny;}
        const k=(Math.abs(nx)*w+Math.abs(ny)*lh)/2+5;lx=(a[0]+b[0])/2+nx*k;ly=(a[1]+b[1])/2+ny*k;}
      else{const k=along/2+(out?15:7);lx=b[0]+tx*k;ly=b[1]+ty*k;}
      lx=Math.min(Math.max(lx,w/2+4),W-w/2-4);
      put.forEach(q=>{if(Math.abs(q[0]-lx)<(q[2]+w)/2+2&&Math.abs(q[1]-ly)<lh)ly=q[1]+lh;});put.push([lx,ly,w]);
      if(ly<14||ly>Hh-14)return off();
      if(d.od){set(d.e1,a0,[a[0]+(a[0]-a0[0])*.12,a[1]+(a[1]-a0[1])*.12]);set(d.e2,b0,[b[0]+(b[0]-b0[0])*.12,b[1]+(b[1]-b0[1])*.12]);}
      else{set(d.e1,a,a);set(d.e2,b,b);}
      const e=out?10:0;set(d.m,[a[0]-tx*e,a[1]-ty*e],[b[0]+tx*e+(beside?0:tx*5),b[1]+ty*e+(beside?0:ty*5)]);
      const tri=(p,ux,uy)=>f(p[0])+','+f(p[1])+' '+f(p[0]-ux*7-uy*2.4)+','+f(p[1]-uy*7+ux*2.4)+' '+f(p[0]-ux*7+uy*2.4)+','+f(p[1]-uy*7-ux*2.4);
      const sg=out?1:-1;d.h1.setAttribute('points',tri(a,tx*sg,ty*sg));d.h2.setAttribute('points',tri(b,-tx*sg,-ty*sg));
      d.el.style.transform='translate('+f(lx)+'px,'+f(ly)+'px) translate(-50%,-50%)';d.el.classList.add('on');d.g.classList.add('on');});}
  // the Dimensions button: the figures arrive one after another
  let dimT=0;btn.addEventListener('click',()=>{v.dimOn=!v.dimOn;btn.setAttribute('aria-pressed',String(v.dimOn));
    DIMS.forEach((d,i)=>{d.el.style.transitionDelay=d.g.style.transitionDelay=v.dimOn?(i*45)+'ms':'0ms';});
    clearTimeout(dimT);if(v.dimOn)dimT=setTimeout(()=>DIMS.forEach(d=>{d.el.style.transitionDelay=d.g.style.transitionDelay='0ms';}),1200);v.dirty=true;kick();});
  // turning it by hand: drag, or the left and right arrow keys. The first touch ends the slow turn
  let dg=null;
  function aria(){const d=Math.round(((v.yaw*180/PI)%360+360)%360);grab.setAttribute('aria-valuenow',String(d));grab.setAttribute('aria-valuetext',d+' degrees');}
  grab.addEventListener('pointerdown',e=>{if(e.button)return;v.auto=false;dg={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:v.yaw,el:v.elU};grab.classList.add('on');try{grab.setPointerCapture(e.pointerId);}catch(_){}});
  grab.addEventListener('pointermove',e=>{if(!dg||e.pointerId!==dg.id)return;v.yaw=dg.yaw+(e.clientX-dg.x)*.009;v.elU=clamp(dg.el+(e.clientY-dg.y)*.004,-.28,.5);v.dirty=true;kick();});
  const drop=e=>{if(!dg||(e&&e.pointerId!==dg.id))return;dg=null;grab.classList.remove('on');aria();};
  grab.addEventListener('pointerup',drop);grab.addEventListener('pointercancel',drop);grab.addEventListener('lostpointercapture',drop);
  grab.addEventListener('keydown',e=>{const k=e.key;if(k!=='ArrowLeft'&&k!=='ArrowRight')return;e.preventDefault();v.auto=false;v.yaw+=(k==='ArrowLeft'?-1:1)*PI/12;aria();v.dirty=true;kick();});
  // the WebGL context can be taken away (a phone switching apps); Three.js rebuilds what it drew when it is back, the reflections are redrawn here
  cv.addEventListener('webglcontextlost',e=>{e.preventDefault();v.gone=true;});
  cv.addEventListener('webglcontextrestored',()=>{makeEnv();v.gone=false;v.dirty=true;kick();});
  if('ResizeObserver' in window)new ResizeObserver(size).observe(box);else{size();addEventListener('resize',size);}
  if('IntersectionObserver' in window)new IntersectionObserver(e=>{v.vis=e[e.length-1].isIntersecting;if(v.vis)kick();},{rootMargin:'120px 0px'}).observe(box);else v.vis=true;
  size();card.classList.add('on');}

/* ---------- one frame for every card that is on screen, and only while one is turning or has changed ---------- */
let raf=0,last=0;
function kick(){if(!raf)raf=requestAnimationFrame(tick);}
function tick(t){raf=0;const dt=Math.min((t-(last||t))/1000,.05);last=t;let more=false;
  viewers.forEach(v=>{if(!v.vis||v.gone)return;if(v.auto){v.yaw+=dt*2*PI/24;v.dirty=true;more=true;}if(v.dirty){v.draw();v.dirty=false;}});
  if(more)kick();else last=0;}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)kick();});

document.querySelectorAll('.m-card[data-model]').forEach(card=>{try{viewer(card);}catch(e){card.classList.add('off');console.warn('models: '+(card.dataset.model)+' could not start',e);}});
})();
