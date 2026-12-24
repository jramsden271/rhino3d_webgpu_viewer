// Made-up sites for training the Wind at a point estimate: boxes on level ground, in metres. The same
// number always gives the same site. { kind, size: [x, y], boxes: [{ x, y (middle), w, l, z0, z1,
// a (degrees) }], from (the wind, compass degrees) }
function site(i){let s=(i*7919+12345)>>>0;const r=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};for(let k=0;k<5;k++)r();
 const u=(a,b)=>a+(b-a)*r(),B=[],b=(x,y,w,l,h,a=0)=>B.push({x,y,w,l,z0:0,z1:+h.toFixed(1),a});
 const kind=['few','grid','court','slabs','tower','mixed','lshape','rows'][i%8],hm=u(5,24);let size=[u(150,230),u(140,200)];const ht=()=>Math.max(3.5,hm*u(.6,1.5));
 if(kind==='few'){size=[u(90,150),u(80,130)];const n=1+Math.floor(r()*4);for(let k=0;k<n;k++)b(u(-.3,.3)*size[0],u(-.3,.3)*size[1],u(8,45),u(8,22),ht(),u(0,180));}
 if(kind==='grid'){const bw=u(16,45),bl=u(14,35),sx=u(8,26),sy=u(8,26);for(let x=-size[0]/2+bw/2+3;x<size[0]/2-bw/2;x+=bw+sx)for(let y=-size[1]/2+bl/2+3;y<size[1]/2-bl/2;y+=bl+sy)if(r()>.1)b(x,y,bw*u(.8,1),bl*u(.8,1),ht());}
 if(kind==='court'){const W=u(50,85),L=u(45,75),d=u(9,13),g=u(12,24);for(const cx of [-1,1])for(const cy of [-1,1]){const x=cx*(W+g)/2,y=cy*(L+g)/2,o=r()*12;b(x,y-L/2+d/2,W-o,d,ht());b(x,y+L/2-d/2,W,d,ht());b(x-W/2+d/2,y,d,L-2*d-(r()<.4?8:0),ht());if(r()>.25)b(x+W/2-d/2,y,d,L-2*d,ht());}}
 if(kind==='slabs'||kind==='rows'){const L=kind==='rows'?u(18,40):u(45,90),d=u(9,14),g=u(10,32),gx=u(8,20);for(let y=-size[1]/2+d;y<size[1]/2-d;y+=d+g)for(let x=-size[0]/2+L/2+3+r()*8;x<size[0]/2-L/2;x+=L+gx)b(x,y+u(-2,2),L,d,ht(),kind==='rows'?u(-8,8):0);}
 if(kind==='tower'){const H=u(35,62);b(0,0,u(18,30),u(18,30),H,u(0,45));if(r()<.6)b(u(-8,8),u(-6,6),u(38,56),u(30,42),u(5,10));for(let k=0;k<11;k++){const a=k/11*6.283,R=u(52,85);b(R*Math.cos(a),R*Math.sin(a)*.85,u(14,32),u(10,22),u(5,18),u(0,90));}}
 if(kind==='mixed'||kind==='lshape'){const nx=3+Math.floor(r()*3),ny=3+Math.floor(r()*2),px=size[0]/nx,py=size[1]/ny;for(let a=0;a<nx;a++)for(let c=0;c<ny;c++){if(r()<.2)continue;const x=-size[0]/2+(a+.5)*px+u(-4,4),y=-size[1]/2+(c+.5)*py+u(-4,4),w=u(.35,.65)*px,l=u(.35,.65)*py,h=ht()*(r()<.15?1.8:1),t=u(-25,25);b(x,y,w,l,h,t);if(kind==='lshape'&&r()<.6)b(x+w*.35,y+l*.35,w*.6,l*.6,h*u(.6,1.2),t);}}
 // Ground a little beyond the buildings.
 const R=B.map(o=>Math.hypot(o.w,o.l)/2),X=Math.max(...B.map((o,k)=>Math.abs(o.x)+R[k]*.8)),Y=Math.max(...B.map((o,k)=>Math.abs(o.y)+R[k]*.8));return{kind,size:[2*Math.max(X+12,size[0]/2),2*Math.max(Y+12,size[1]/2)],boxes:B,from:Math.floor(u(0,360))};}

// A box as a mesh facing outwards, as windVoxels takes it.
function boxMesh(o) {
  const a = (o.a * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), pos = [], idx = [];
  for (const z of [o.z0, o.z1]) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const x = (i * o.w) / 2, y = (j * o.l) / 2;
    pos.push(o.x + c * x - s * y, o.y + s * x + c * y, z);
  }
  for (const f of [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) idx.push(f[0], f[1], f[2], f[0], f[2], f[3]);
  return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx), xf: null };
}

module.exports = { site, boxMesh };
