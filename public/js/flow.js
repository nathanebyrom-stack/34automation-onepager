// Gold flow lines (20 Dec 2026): ribbons and thin wavy lines that start deep in the picture and rush out past the front of the screen.
// Each place that has them is one 2D canvas behind the words. Every strand is a curve in a tunnel: x and y wander with depth, the picture
// is x/z and y/z from a vanishing point, and the whole pattern slides towards the viewer, so what is small and slow in the distance is
// wide and fast by the time it leaves the frame.
//   hero (#flow in the stage):      every strand shares one point of light, over the workpiece. Phones only (up to 820px wide); off on desktop.
//   reviews (#flowRev in section 06): every ribbon and line has its own point, scattered over the section, so nothing reads as one source.
//                                    Each one fades out after 7 to 12 seconds and starts again from a new random spot.
// Gold only: --gold #C9A24C, --gold-hi #F2D58A and a deep gold mixed from the two brand tones; in Day the darker day golds, drawn as ink.
// Light on purpose: no libraries, about 40 filled paths a frame, fewer on phones, stopped when the canvas is off screen or the tab is hidden.
// Reduced motion, data saver and 2g get one still frame.
(function(){
  var c=navigator.connection||{};
  var still=matchMedia('(prefers-reduced-motion: reduce)').matches||!!c.saveData||/(^|-)2g$/.test(c.effectiveType||'');
  var ZN=.11,ZF=10,SPEED=1.15;

  function flow(host,cv,o){
    if(!host||!cv||!cv.getContext)return;
    var ctx=cv.getContext('2d');if(!ctx)return;
    var GOLD,HI,DEEP,ink=false,gain=1;
    var W=0,H=0,dpr=1,phone=false,N=0,zs=[],strands=[],bands=[],comets=[],vps=[],grads={},F=0;

    // a small seeded generator, so the pattern is the same on every visit and in every still
    var seed=o.seed;function rnd(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;}
    function span(a,b){return a+(b-a)*rnd();}

    // the golds for the mood the page is in. Night adds light; Day lays the darker golds down as ink, a little quieter
    function palette(){
      var g=(getComputedStyle(host).getPropertyValue('--gold-rgb')||'201,162,76').split(',').map(Number);
      ink=g[0]<170;
      if(ink){GOLD=[125,92,20];HI=[184,145,60];DEEP=[96,70,14];gain=.62*o.gain;}
      else{GOLD=[201,162,76];HI=[242,213,138];DEEP=[150,112,40];gain=o.gain;}
      grads={};
    }
    function tone(n){return n===2?HI:(n===1?GOLD:DEEP);}

    function build(){
      seed=o.seed;strands=[];bands=[];comets=[];vps=[];
      var ribbons=phone?o.ribbons[1]:o.ribbons[0],lines=phone?o.lines[1]:o.lines[0],i,j,vp;
      // where each ribbon sits in the tunnel
      var seats=phone?o.seatsPhone:o.seats;
      for(i=0;i<ribbons;i++){
        vp=point(i,ribbons,true);
        var base=path(seats[i][0],seats[i][1],.8);vp.paths=[base];vp.ribbon=true;
        var fib=phone?6:8,half=span(.26,.36),tw0=span(0,6.28),twk=span(.42,.62)*(i%2?1:-1);
        for(j=0;j<fib;j++){
          var e=j/(fib-1)*2-1; // -1..1 across the ribbon
          strands.push({p:base,vp:vp,off:e*half,tw0:tw0,twk:twk,w:.007+.008*Math.abs(e),col:Math.abs(e)>.9?2:1,a:.22+.5*Math.abs(e)});
          // the body of the ribbon: a fill between each pair of fibres, deep gold on one edge to bright on the other, so it reads as a lit band that turns over
          if(j){var m=(j-1)/(fib-2);bands.push({a:strands[strands.length-2],b:strands[strands.length-1],vp:vp,col:m<.34?0:(m<.72?1:2),al:.16+.4*m});}
        }
      }
      // single wavy lines, wider swing, each on its own way out
      for(i=0;i<lines;i++){
        vp=point(i,lines,false);
        var ang=span(0,6.28),rad=span(o.scatter?.75:.35,1.5); // scattered sets sit further off their axis, so every strand clears the frame before it ends
        var ox=Math.cos(ang)*rad*1.25,oy=Math.sin(ang)*rad*.7;
        if(!o.scatter&&!phone&&ox<-.2&&oy>.1){ox=-ox;} // hero: keep the bottom-left, where the headline sits, quieter
        var lp=path(ox,oy,1.25);vp.paths=[lp];
        var s={p:lp,vp:vp,off:0,tw0:0,twk:0,w:span(.007,.013),col:i%3===0?2:1,a:span(.5,.8)};
        strands.push(s);
        comets.push({s:s,at:span(0,1),v:span(.07,.12),len:span(.9,1.6)});
      }
    }
    // the point a strand comes from, as a share of the canvas. One shared point for the hero; for a scattered set, one each, spread on a loose
    // grid so they never bunch (ribbons and lines get their own grids)
    function point(i,n,ribbon){
      var v;
      if(!o.scatter){if(!vps.length){v={fx:phone?o.at[2]:o.at[0],fy:phone?o.at[3]:o.at[1]};vps.push(v);}return vps[0];}
      var cols=phone?(ribbon?1:2):(ribbon?n:Math.ceil(n/2)),rows=Math.ceil(n/cols),cx=i%cols,cy=Math.floor(i/cols);
      v={fx:(cx+span(.2,.8))/cols,fy:(cy+span(.15,.85))/rows};
      if(ribbon&&!phone)v.fy=span(.2,.8);
      // each has a life: fades in, flows, fades out, then starts again somewhere else. Staggered, so they never all go at once
      v.life=span(7,12);v.born=7.3-span(0,1)*v.life;v.al=1;
      vps.push(v);return v;
    }
    // a strand's life is over: move its point to a fresh spot anywhere in the section and give it a new way out
    function respawn(v,t){
      var ang=span(0,6.28),rad=span(.75,1.4),q=path(Math.cos(ang)*rad*(v.ribbon?.9:1.25),Math.sin(ang)*rad*.7,v.ribbon?.8:1.25),k;
      for(k in q)v.paths[0][k]=q[k];
      v.fx=span(.06,.94);v.fy=span(.06,.94);v.life=span(7,12);v.born=t;place(v);
      for(k in grads)if(k.indexOf(v.id+'|')===0)delete grads[k];
    }
    function place(v){v.x=W*v.fx;v.y=H*v.fy;v.r=Math.max(Math.hypot(v.x,v.y),Math.hypot(W-v.x,v.y),Math.hypot(v.x,H-v.y),Math.hypot(W-v.x,H-v.y));}
    // how strong a scattered strand is at time t: 1.4s in, 2s out
    function lives(t){
      for(var i=0;i<vps.length;i++){
        var v=vps[i],age=t-v.born;
        if(age>=v.life){respawn(v,t);age=0;}
        v.al=Math.max(0,Math.min(1,age/1.4,(v.life-age)/2));
      }
    }
    function path(ox,oy,amp){
      var q={ox:ox,oy:oy,
        a1:span(.45,.85)*amp,k1:span(.34,.6),p1:span(0,6.28),
        a2:span(.12,.3)*amp,k2:span(.9,1.5),p2:span(0,6.28),
        b1:span(.35,.7)*amp,k3:span(.3,.55),p3:span(0,6.28),
        b2:span(.1,.26)*amp,k4:span(.8,1.4),p4:span(0,6.28),c:0};
      // curl: a short, quick wave that holds its size on screen right up to the glass, so nothing leaves as a straight streak
      if(o.curl){q.c=span(.6,1)*o.curl;q.k5=span(1.5,2.6);q.p5=span(0,6.28);q.k6=span(1.3,2.3);q.p6=span(0,6.28);}
      return q;
    }
    // a strand's place in the tunnel at depth z, time t
    var px=0,py=0;
    function at(s,z,t){
      var p=s.p,u=z+t*SPEED,near=Math.min(1,z/2.2),lo=o.scatter?.12:.35; // the swing eases as a strand reaches the glass, so it leaves cleanly
      px=p.ox+(p.a1*Math.sin(p.k1*u+p.p1)+p.a2*Math.sin(p.k2*u+p.p2))*(lo+(1-lo)*near);
      py=p.oy+(p.b1*Math.sin(p.k3*u+p.p3)+p.b2*Math.cos(p.k4*u+p.p4))*(lo+(1-lo)*near);
      if(p.c){var cz=p.c*Math.min(1,z/1.4);px+=cz*Math.sin(p.k5*u+p.p5);py+=cz*Math.cos(p.k6*u+p.p6);}
      if(s.off){var tw=s.tw0+s.twk*u,q=s.off*(.4+.6*Math.min(1,z/1.6));px+=Math.cos(tw)*q;py+=Math.sin(tw)*q*.8;} // a ribbon narrows a little as it reaches the glass, so it stays a ribbon on its way out
    }

    function size(){
      // phone only (the hero, 20 Dec): on wider screens the canvas is cleared and nothing runs
      off=!!o.phoneOnly&&host.clientWidth>820;
      if(off){W=0;cv.width=cv.height=1;set();return;}
      W=host.clientWidth;H=host.clientHeight;if(!W||!H)return;
      var was=phone;phone=W<=820;
      dpr=Math.min(devicePixelRatio||1,phone?1.25:1.5);
      if(W*H*dpr*dpr>3.2e6)dpr=Math.max(1,Math.sqrt(3.2e6/(W*H))); // a tall section never asks for a huge canvas
      cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);
      zs=[];for(var z=ZN;z<ZF;z+=Math.min(z*.085,.28))zs.push(z); // even steps on screen near the glass, even steps in depth far off, so the curves stay smooth
      zs.push(ZF);N=zs.length-1;
      var vh=Math.min(H,innerHeight||H);
      F=(phone?vh*.36:Math.max(W,vh*1.3)*.42)*(o.zoom||1); // zoom under 1 keeps more of the wavy middle distance in frame
      if(!strands.length||was!==phone)build();
      for(var i=0;i<vps.length;i++){vps[i].id=i;place(vps[i]);}
      grads={};
      set();if(still||!running)frame(last);
    }
    // brightness by distance from a strand's own point: nothing at the point itself, full a little way out, a touch softer as it leaves
    function grad(v,n,a){
      a*=gain;var key=v.id+'|'+n+'|'+a.toFixed(2);if(grads[key])return grads[key];
      var col=tone(n),r=o.scatter?Math.min(v.r,F*3):v.r; // scattered: each strand is at full strength a short way from its own point
      var g=ctx.createRadialGradient(v.x,v.y,0,v.x,v.y,r),rgb='rgba('+col[0]+','+col[1]+','+col[2]+',';
      g.addColorStop(0,rgb+'0)');g.addColorStop(.03,rgb+'0)');g.addColorStop(.13,rgb+(a*.55).toFixed(3)+')');
      g.addColorStop(.36,rgb+a.toFixed(3)+')');g.addColorStop(.7,rgb+(a*.9).toFixed(3)+')');g.addColorStop(1,rgb+(a*.6).toFixed(3)+')');
      return grads[key]=g;
    }
    var ax=new Float32Array(200),ay=new Float32Array(200),bx=new Float32Array(200),by=new Float32Array(200);
    // one strand as a single tapered shape: up one edge, back down the other. i0..i1 are indexes into zs.
    function shape(s,t,i0,i1,wide,taper){
      var n=0,i,z,sx,sy,qx=0,qy=0,first=true,hw,dx,dy,l,vx=s.vp.x,vy=s.vp.y,zn;
      for(i=i0;i<=i1;i++){
        z=zs[i];at(s,z,t);sx=vx+F*px/z;sy=vy+F*py/z;
        if(first){zn=zs[Math.min(i+1,N)];at(s,zn,t);dx=sx-(vx+F*px/zn);dy=sy-(vy+F*py/zn);first=false;}
        else{dx=qx-sx;dy=qy-sy;}
        l=Math.hypot(dx,dy)||1;hw=Math.max(.35,F*s.w*wide/z*.5);
        if(taper)hw*=Math.sin(Math.PI*(i-i0)/(i1-i0)); // a running light comes to a point at both ends
        ax[n]=sx-dy/l*hw;ay[n]=sy+dx/l*hw;bx[n]=sx+dy/l*hw;by[n]=sy-dx/l*hw;n++;
        qx=sx;qy=sy;
      }
      ctx.beginPath();ctx.moveTo(ax[0],ay[0]);
      for(i=1;i<n;i++)ctx.lineTo(ax[i],ay[i]);
      for(i=n-1;i>=0;i--)ctx.lineTo(bx[i],by[i]);
      ctx.closePath();
    }
    // a strip of ribbon body: up the centre of one fibre, back down its neighbour
    function band(k,t){
      var i,z,vx=k.vp.x,vy=k.vp.y;ctx.beginPath();
      for(i=0;i<=N;i++){z=zs[i];at(k.a,z,t);if(i)ctx.lineTo(vx+F*px/z,vy+F*py/z);else ctx.moveTo(vx+F*px/z,vy+F*py/z);}
      for(i=N;i>=0;i--){z=zs[i];at(k.b,z,t);ctx.lineTo(vx+F*px/z,vy+F*py/z);}
      ctx.closePath();
    }
    function frame(t){
      if(!W)return;
      ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
      ctx.globalCompositeOperation=ink?'source-over':'lighter';
      var i,s;
      if(o.scatter&&!still)lives(t);
      if(!o.scatter){ // the hero's source: a small warm point deep in the picture
        var v=vps[0],r0=Math.min(W,H)*.16,g=ctx.createRadialGradient(v.x,v.y,0,v.x,v.y,r0);
        g.addColorStop(0,'rgba(242,213,138,.5)');g.addColorStop(.18,'rgba(201,162,76,.2)');g.addColorStop(1,'rgba(201,162,76,0)');
        ctx.fillStyle=g;ctx.fillRect(v.x-r0,v.y-r0,r0*2,r0*2);
      }
      for(i=0;i<bands.length;i++){if(o.scatter){if(!bands[i].vp.al)continue;ctx.globalAlpha=bands[i].vp.al;}ctx.fillStyle=grad(bands[i].vp,bands[i].col,bands[i].al);band(bands[i],t);ctx.fill();}
      for(i=0;i<strands.length;i++){s=strands[i];if(o.scatter){if(!s.vp.al)continue;ctx.globalAlpha=s.vp.al;}ctx.fillStyle=grad(s.vp,s.col,s.a);shape(s,t,0,N,1);ctx.fill();}
      // lights running down the single lines, faster than the lines themselves
      for(i=0;i<comets.length;i++){
        var k=comets[i],f=(k.at+t*k.v)%1,zc=ZF*Math.pow(ZN/ZF,f),i1=0;
        while(i1<N&&zs[i1]<zc*k.len)i1++;
        var i0=i1;while(i0>0&&zs[i0]>zc/k.len)i0--;
        if(i1-i0<3)continue;
        if(o.scatter){if(!k.s.vp.al)continue;ctx.globalAlpha=k.s.vp.al;}
        ctx.fillStyle=grad(k.s.vp,2,.95);shape(k.s,t,i0,i1,1.7,true);ctx.fill();
      }
      ctx.globalAlpha=1;
    }

    var running=false,off=false,seen=!o.lazy,last=7.3,t0=0,prev=0,rafId=0; // starts mid-flow, so the first frame is already full
    function loop(now){
      rafId=0;if(!running)return;
      if(phone&&now-prev<30){rafId=requestAnimationFrame(loop);return;} // phones: about 30 frames a second is plenty
      prev=now;last=(now-t0)/1000;frame(last);
      rafId=requestAnimationFrame(loop);
    }
    function set(){
      var want=!still&&!off&&seen&&!document.hidden;
      if(want===running)return;running=want;
      if(running){t0=performance.now()-last*1000;if(!rafId)rafId=requestAnimationFrame(loop);}
    }
    palette();size();cv.classList.add('on');
    addEventListener('resize',size);
    if('ResizeObserver' in window)new ResizeObserver(function(){if(host.clientWidth!==W||host.clientHeight!==H)size();}).observe(host); // the reviews section grows when the form opens out
    new MutationObserver(function(){palette();if(!running)frame(last);}).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','class']});
    if(still)return;
    if('IntersectionObserver' in window)new IntersectionObserver(function(es){seen=es[es.length-1].isIntersecting;set();},{rootMargin:'120px'}).observe(host);
    else seen=true;
    document.addEventListener('visibilitychange',set);
    set();
  }

  flow(document.getElementById('stage'),document.getElementById('flow'),{seed:34,scatter:false,gain:1,phoneOnly:true,at:[.63,.4,.56,.34],
    ribbons:[3,2],lines:[9,5],seats:[[-.55,-.62],[1.05,-.2],[.75,.72]],seatsPhone:[[.5,-.55],[-.6,-.32]]});
  flow(document.getElementById('reviews'),document.getElementById('flowRev'),{seed:3406,scatter:true,gain:.55,zoom:.5,curl:.42,lazy:true,
    ribbons:[3,2],lines:[8,6],seats:[[-.75,.5],[.65,-.6],[.8,.6]],seatsPhone:[[.6,-.5],[-.6,.55]]});
})();
