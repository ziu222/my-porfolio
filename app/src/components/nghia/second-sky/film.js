/**
 * "The second sky": two worlds meet over a still lake, break, and are put back together as one.
 * One WebGL2 canvas for the worlds, one 2D canvas for light and grit, and a little DOM for words,
 * all inside a shadow root so nothing leaks into the page. Lengths are in planet radii.
 */
import markup from "./film.html?raw";
import styles from "./film.css?raw";
import { asset as versioned } from "../../../lib/asset";

// a real problem on the left, what was made of it on the right
const PAIRS = [
  ["Food going to waste", "Dishcover"],
  ["Bots nobody trusts", "Atlas"],
  ["No one to sign with", "SignBridge"],
  ["Hospital queues", "MedBook"],
  ["No one to play chess", "DeepChessRL"],
  ["Dull typing drills", "TypeTrace"],
  ["Links everywhere", "OptiLink"],
];
const PMAX = 0.5,
  LEAD = 8,
  REVEAL = 3.6,
  LENGTH = 56;
const asset = (f) => versioned("film", f);
// the heavy steps of getting ready are taken one at a time, so the page can draw in between
const pause = (ms = 24) => new Promise((r) => setTimeout(r, ms));

export async function mountFilm(host, { reduce, onProgress, onFinish, onSound }) {
  const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>${styles.replace("/assets/film/cameo.png", asset("cameo.png"))}</style><div class="stage" id="stage">${markup}</div>`;
  const $ = (i) => root.getElementById(i),
    life = new AbortController();
  // Pictures are decoded off the page's thread, then handed to the GPU one by one, between scrolls.
  let hung = Promise.resolve(),
    moved = 0;
  window.addEventListener("scroll", () => (moved = performance.now()), {
    passive: true,
    signal: life.signal,
  });
  const fetched = async (src, premultiply) => {
    const res = await fetch(src);
    if (!res.ok) throw new Error(`${src}: ${res.status}`);
    return createImageBitmap(await res.blob(), {
      premultiplyAlpha: premultiply ? "premultiply" : "none",
    });
  };
  const hang = (src, premultiply, put) => {
    const got = fetched(src, premultiply).catch(() => null);
    hung = hung.then(async () => {
      const m = await got;
      for (let i = 0; i < 12 && performance.now() - moved < 140; i++) await pause();
      await pause();
      if (m && !life.signal.aborted) put(m);
      m?.close();
    });
  };
  document.fonts?.ready.then(() => {
    $("pairs").w = 0;
  });
  $("pairs").innerHTML = PAIRS.map((p) => `<li><span>${p[0]}</span><span>${p[1]}</span></li>`).join(
    "",
  );
  const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)),
    mix = (a, b, t) => a + (b - a) * t,
    ss = (a, b, v) => {
      v = cl((v - a) / (b - a));
      return v * v * (3 - 2 * v);
    },
    rnd = (a = 1, b = 0) => b + (a - b) * Math.random();
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  /* ================= shaders =================
   Lengths are in planet radii, y up, camera looking down -z (orthographic). */
  const VS = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0,1);}`;
  const FS = `#version 300 es
precision highp float;out vec4 O;
uniform vec2 res,C;uniform vec3 ax,sun;uniform float Rp,D,r,k,T,red,stress,heat,cool,flash,wob,seam,dim,dpx;
uniform vec3 rn;uniform float rg;uniform vec4 im[12];uniform float ims[12];uniform sampler2D day,night,mapA,mapB,cloud,dis;uniform float tide,spin;uniform vec3 axM;
uniform float brk,cld,age;mat3 B=mat3(1.),Bc=mat3(1.);float cA=-14.,hz=.4;

// world to surface: each body turns about its own tilted axis
mat3 body(vec3 Y){vec3 X=normalize(cross(Y,vec3(0,0,1))),Z=cross(X,Y);float c=cos(spin),s=sin(spin);return transpose(mat3(X*c-Z*s,Y,Z*c+X*s));}
float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float h1(vec2 p){uvec2 q=uvec2(ivec2(p))*uvec2(1597334673u,3812015801u);uint n=(q.x^q.y)*1597334673u;n^=n>>15;n*=2246822519u;n^=n>>13;return float(n)/4294967295.;}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){return n3(p)*.5+n3(p*2.1+3.)*.27+n3(p*4.3+7.)*.15+n3(p*8.7)*.08;}
float vor(vec3 p){vec3 i=floor(p),f=p-i;float a=9.,b=9.;for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){vec3 g=vec3(x,y,z);vec3 d=g+vec3(h3(i+g+11.3),h3(i+g+47.7),h3(i+g+83.1))-f;float l=dot(d,d);if(l<a){b=a;a=l;}else if(l<b)b=l;}return sqrt(b)-sqrt(a);}
float smin(float a,float b,float q){float h=max(q-abs(a-b),0.)/q;return min(a,b)-h*h*q*.25;}
float map(vec3 p){p-=ax*dot(p,ax)*wob;vec3 a=p+ax*D,b=p-ax*D;a-=ax*dot(a,ax)*tide;b-=ax*dot(b,ax)*tide;return smin(length(a)-r,length(b)-r,k);}
// black-body glow; t = 1 is about 2300 K, what a planet radiates after a giant impact
vec3 bb(float t){float k=.55+.5*min(t,1.2);return vec3(1.2,.45,.09)*exp(vec3(5.1,5.7,6.7)*(1.-1./k))*smoothstep(0.,.18,t);}
vec2 uvOf(vec3 n,float lon){n=B*n;return vec2(atan(n.x,n.z)/6.28318+lon/360.+.5,.5-asin(clamp(n.y,-1.,1.))/3.14159);}
float gz=1.;vec3 tx(sampler2D s,vec2 u){float l=log2(2048./(6.283*Rp))-.15-log2(max(gz,.08))*.8;return textureLod(s,u,max(l,0.)).rgb;}
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
// clouds ride the wind: two copies of the sky, traced back along the flow and cross-faded so neither ever smears
vec2 sky2(vec3 n,vec3 L){float lon=cA;if(cld<.01)return vec2(0);mat3 keep=B;B=Bc;vec2 u=uvOf(n,lon),v=uvOf(normalize(n+L*.014),lon)-u;v.x-=floor(v.x+.5);vec4 d=(textureLod(dis,u,0.)-.5)*.5;
 float ph=fract(T/16.+.3*sin(u.x*12.566)*cos(u.y*7.)),w=abs(2.*ph-1.);float k=inversesqrt(w*w+(1.-w)*(1.-w));
 vec2 a=vec2(tx(cloud,u+d.xy).r,tx(cloud,u+d.xy+v).r),b=vec2(tx(cloud,u+d.zw).r,tx(cloud,u+d.zw+v).r);vec2 c=mix(a,b,w);c=mix(c,(c-.28)*k+.28,.6);
 vec3 q=B*n;B=keep;float g=n3(q*3.2+vec3(0,T*.05,lon))*.65+n3(q*8.+vec3(T*.07,3,lon))*.35;return clamp(c*mix(.45,1.3,smoothstep(.3,.62,g)),0.,1.)*cld;}
// surface slope from the height map, so mountains catch the low sun
vec3 bump(sampler2D s,vec3 n,float lon,float k){vec2 u=uvOf(n,lon);float e=max(1./1100.,.7/(6.283*Rp));vec3 E=normalize(vec3(n.z,0.,-n.x)+1e-5),N=cross(n,E);n=B*n;E=normalize(vec3(n.z,0.,-n.x)+1e-5);N=cross(n,E);float h=tx(s,u).g;
 float cx=max(sqrt(1.-n.y*n.y),.25);return normalize(n-k*((tx(s,u+vec2(e/cx,0)).g-h)*E+(tx(s,u-vec2(0,e*2.)).g-h)*N))*B;}
vec3 lights(vec3 n,float lon){vec2 u=uvOf(n,lon);float l=tx(mapB,u).r;float tw=.85+.3*n3(n*60.+T*.7);return (vec3(1.,.56,.22)*l*l*1.5+vec3(1.,.8,.55)*pow(l,5.)*1.6)*tw;}
// Frontend: a living ocean world
vec3 dayE(vec3 n,float lon,vec3 L,float fire){vec2 u=uvOf(n,lon);vec3 a=lin(tx(day,u));vec3 A=tx(mapA,u);float land=A.b;vec3 m=normalize(mix(n,bump(mapA,n,lon,7.),land));
 float mu=dot(n,L),df=max(dot(m,L),0.)*smoothstep(-.08,.1,mu);vec2 cs=sky2(n,L);float c=cs.x,sh=cs.y;vec3 H=normalize(L+vec3(0,0,1));
 vec3 sunc=mix(vec3(1.,.5,.25),vec3(1.,.97,.92),smoothstep(0.,.32,mu));float s0=pow(max(dot(n,H),0.),38.)*.07+pow(max(dot(n,H),0.),240.)*.6;
 vec3 o=a*df*sunc*1.75*(1.-sh*.6);o+=(1.-land)*(1.-c)*s0*sunc*smoothstep(0.,.2,mu);
 float cd=max(dot(normalize(n-.02*vec3(c-sh)),L),0.);o=mix(o,sunc*vec3(.96,.97,1.)*(cd*1.25-(sh-c)*.1),clamp(c*.96,0.,1.)*step(0.,mu));o+=a*vec3(.004,.006,.012);
 return o+(a*1.1+c*.3)*vec3(1.,.27,.07)*fire;}
// Backend: basalt and frost, seen mostly from its night side
vec3 nightE(vec3 n,float lon,vec3 L,float fire){vec2 u=uvOf(n,lon);vec3 a=lin(tx(night,u));float water=tx(mapB,u).b;vec3 m=normalize(mix(bump(mapB,n,lon,6.),n,water));float mu=dot(n,L),df=max(dot(m,L),0.)*smoothstep(-.06,.1,mu);
 vec3 sunc=mix(vec3(1.,.5,.25),vec3(1.,.97,.92),smoothstep(0.,.32,mu));float haze=sky2(n,L).x*hz;vec3 H=normalize(L+vec3(0,0,1));
 vec3 o=a*df*sunc*2.6;o+=water*pow(max(dot(n,H),0.),50.)*.25*sunc*smoothstep(0.,.2,mu);o=mix(o,sunc*max(mu,0.)*.8,haze);
 o+=a*vec3(.055,.075,.12)*(.35+.65*max(m.z,0.)+.8*max(dot(m,normalize(vec3(-.5,.6,.5))),0.));o+=lights(n,lon)*(1.-smoothstep(-.12,.08,mu))*(1.-haze*.8);
 return o+(a*2.+.02)*vec3(1.,.27,.07)*fire;}
vec3 sky(vec2 u){vec2 w=u*Rp/res.y;float n=fb(vec3(w*2.1,4.)),b=exp(-pow((w.y*.86+w.x*.5-.12+(n-.5)*.35)/.22,2.)),m=fb(vec3(w*6.+n*3.,8.));
 vec3 c=vec3(.0009,.001,.0022)+vec3(.011,.0085,.013)*b*smoothstep(.32,.75,m);
 float g=exp(-length(vec2(dot(u,normalize(ax.xy+1e-4))*1.25,dot(u,normalize(vec2(-ax.y,ax.x)+1e-4))*.5))*1.5);c+=red*vec3(.105,.0085,.005)*(g*(.35+m*1.1)+.035);
 for(int k=0;k<2;k++){float z=k==0?1.5:2.6;vec2 s=floor(gl_FragCoord.xy/(z*dpx));float q=h1(s+float(k)*517.);float th=k==0?.9972-b*.0035:.9994;c+=step(th,q)*pow(fract(q*7919.),3.)*(k==0?.35:.9)*mix(vec3(1.,.8,.62),vec3(.75,.85,1.),fract(q*3571.));}
 return c;}
vec4 ringC(vec2 u,out float z){z=-(rn.x*u.x+rn.y*u.y)/rn.z;vec3 w=vec3(u,z);float l=length(w);float band=smoothstep(1.6,1.72,l)*smoothstep(2.82,2.68,l)*(1.-.85*smoothstep(2.13,2.17,l)*smoothstep(2.31,2.27,l));if(band<=0.)return vec4(0);
 float g=n3(vec3(l*34.,3.,1.))*.6+n3(vec3(l*90.,7.,2.))*.4;float an=atan(dot(w,normalize(cross(rn,vec3(0,1,.2)))),dot(w,normalize(cross(rn,cross(rn,vec3(0,1,.2))))));float gr=.75+.5*n3(vec3(an*30.-T*2.,l*40.,5.));
 float off=length(w-sun*dot(w,sun)),shd=dot(w,sun)<0.?mix(.18,1.,smoothstep(1.12,1.32,off)):1.;return vec4(mix(vec3(.42,.33,.25),vec3(.3,.29,.28),g)*shd,clamp(band*(.05+.42*g*g)*rg*gr,0.,.8));}
vec3 tone(vec3 c){c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(.4545));}
void main(){vec2 u=(gl_FragCoord.xy-vec2(C.x,res.y-C.y))/Rp;
 if(brk>1.5){float z;vec4 q=vec4(0);if(length(u)<1.45){q=ringC(u,z);if(z<0.)q.a=0.;}O=vec4(tone(q.rgb)*q.a,q.a);return;}
 vec3 p=vec3(u,3.3);float d=0.,dm=9.;bool hit=false;vec3 pm=p;
 float ex=length(u)-(D+r+.5)+brk*99.;if(ex<0.)for(int i=0;i<44;i++){d=map(p);if(d<dm){dm=d;pm=p;}if(d<.0015){hit=true;break;}p.z-=max(d*.95,.0012);if(p.z<-3.2)break;}
 vec3 c=sky(u);float px=1.2/Rp;if(!hit&&dm<px)hit=true,p=pm;
 if(brk>.5&&cool>.001){dm=length(u)-1.27;pm=vec3(u,.0);}
 // atmosphere outside the limb, lit from the sun side
 vec3 toB=normalize(pm-ax*D),toA=normalize(pm+ax*D);float nearA=smoothstep(-.12,.12,length(pm-ax*D)-length(pm+ax*D));
 vec3 dir=mix(normalize(mix(toB,toA,nearA)+1e-4),normalize(pm),step(.001,cool));float mu=dot(dir,sun);float hot=0.;
 vec3 ray=mix(vec3(1.,.36,.13),vec3(.25,.5,1.),smoothstep(-.08,.3,mu))*smoothstep(-.24,.22,mu)*mix(.5,1.,max(nearA,step(.001,cool)));
 vec3 glow=ray*(cool>.001?smoothstep(0.,.7,cool):1.)+vec3(1.,.3,.07)*hot*.55;if(ex<0.||brk>.5)c+=glow*smoothstep(-.09,-.02,dm)*(exp(-max(dm,0.)/.013)*.5+exp(-max(dm,0.)/.045)*.09);
 vec3 bg=c;if(hit){vec2 e=vec2(.0015,0);vec3 n=normalize(vec3(map(p+e.xyy)-map(p-e.xyy),map(p+e.yxy)-map(p-e.yxy),map(p+e.yyx)-map(p-e.yyx)));
  gz=n.z;float a=length(p+ax*D),b=length(p-ax*D);bool A=a<b;vec3 q=A?normalize(p+ax*D):normalize(p-ax*D);vec3 f=A?ax:-ax;float face=dot(q,f);
  vec3 g=normalize(p);
  B=Bc=body(A?normalize(vec3(-.33,.92,.21)):normalize(vec3(.22,.96,.17)));cA=A?-14.:60.;
  float fire=stress*pow(max(face,0.),4.)*.12;
  vec3 s=A?dayE(q,-14.,sun,fire):nightE(q,-10.,sun,fire);
  float fr=pow(1.-max(n.z,0.),2.4);s=mix(s,glow*.55,fr*.75*smoothstep(-.2,.15,mu+hot));
  // strikes: flash, travelling shock, glowing crater, scorch
  for(int i=0;i<12;i++){if(ims[i]<=0.||(i<6)!=A||heat>.9)continue;float t=im[i].w,z=ims[i],l=length(q-im[i].xyz);if(l>.9)continue;
   float ang=n3(q*9.+float(i)*5.)*.5+.75;l/=ang;float cr=exp(-l*l/(z*z*1.1));s=mix(s,s*.15,min(1.,exp(-l*l/(z*z*4.))*.85));
   s+=bb(1.1*pow(1.+t*.8,-.45)*cr);s+=vec3(1.,.62,.3)*exp(-t*5.)*exp(-l*l/(z*z*3.))*2.;s+=vec3(1.,.5,.22)*exp(-pow((l-t*.3*(.6+z*4.))/.012,2.))*exp(-t*3.)*.22;}
  // crust failure and melt, spreading from the contact point
  float reach=stress*.5*smoothstep(.72,1.,face);float front=heat*2.5-1.05;float melt=heat>0.?smoothstep(front+.35,front-.25,-face):0.;
  float h=max(reach,melt);
  if(h>.015){vec3 m=B*(cool>.001?g:q);vec3 w=m+(vec3(n3(m*7.),n3(m*7.+5.),n3(m*7.+9.))-.5)*.16;float v=vor(w*4.6),v2=vor(w*11.);float fl=fb(m*3.4+vec3(0,T*.05,0));
   float wd=max(.008+.06*h*h,4.5/Rp);float ck=smoothstep(wd,wd*.1,v)+.65*smoothstep(wd*.8,0.,v2)*smoothstep(.25,.8,h);
   vec3 cs=mix(s,s*.25,smoothstep(.1,.7,h))+bb(ck*(.5+h*.35))+bb(exp(-v*14.)*h*.34);
   float tp=(smoothstep(.25,.75,fl)*.62+.12)*(1.-cool*.95)+.42*exp(-v*11.)*(1.-cool*.75);vec3 lv=bb(tp*1.05)*(.75+.45*max(dot(n,vec3(0,0,1)),0.))+vec3(.02,.012,.012);
   float mm=smoothstep(.45,.95,melt);cs=mix(cs,lv,mm);
   if(cool>.001){float open=smoothstep(cool*1.35-.22,cool*1.35+.02,1.-fl*1.15+.12);vec3 warm=s+bb(smoothstep(.045,0.,v)*(1.-cool)*.8);cs=mix(warm,cs,open*(1.-smoothstep(.9,1.,cool)));}
   s=cs;}
  float sm=abs(a-b);s+=seam*(vec3(1.,.62,.28)*exp(-sm*26.)*1.5+vec3(1.,.24,.05)*exp(-sm*7.)*.3);
  s*=1.-dim;c=mix(bg,s,clamp(n.z*n.z*.5*Rp*.8,0.,1.));}
 float al=dot(u,normalize(ax.xy+1e-4)),pe=dot(u,normalize(vec2(-ax.y,ax.x)+1e-4));
 c+=stress*vec3(1.,.2,.04)*exp(-length(vec2(al*3.2,pe*1.1))*3.)*.045*step(cool,.001);
 if(rg>.001){float z;vec4 q=ringC(u,z);c=mix(c,q.rgb,q.a);}
 // blast front: a thin shell of vapour racing outward
 if(brk>.5&&age<3.){float l=length(vec2(al*1.25,pe)),R=age*4.6;c+=vec3(1.,.55,.25)*exp(-pow((l-R)/(.03+age*.09),2.))*exp(-age*1.9)*.5+vec3(1.,.4,.14)*exp(-l*1.1)*exp(-age*2.4)*.55;}
 c+=flash*(vec3(1.,.5,.2)*exp(-length(u)*2.)*1.5+vec3(1.,.6,.3)*exp(-abs(al)*14.)*exp(-abs(pe)*1.1)*.7);
 c*=1.-.42*pow(length(gl_FragCoord.xy/res-.5)*1.25,2.2);
 c=tone(c);O=vec4(c+(h1(gl_FragCoord.xy)-.5)/160.,1.);}`;
  const PERSP = `float persp(float z){return 1./max(.28,1.-z*pz);}`;
  // debris: every point is a lit, tumbling rock with its own temperature
  const PV = `#version 300 es
in vec4 a;in vec4 b;uniform vec2 res,C;uniform vec3 ax;uniform float Rp,D,r,pz;out vec4 v;out float pxs;${PERSP}
void main(){vec3 p=a.xyz;v=b;bool hid=a.w<=0.;for(int i=0;i<2;i++){vec3 c=ax*(i==0?-D:D);float l=length(p.xy-c.xy);if(l<r&&p.z<c.z+sqrt(r*r-l*l)*.98)hid=true;}
 float pe=persp(p.z),s=a.w*Rp*2.*pe;pxs=s;vec2 q=vec2(C.x,res.y-C.y)+p.xy*Rp*pe;gl_Position=hid?vec4(9.):vec4(q/res*2.-1.,clamp(-p.z/14.,-.99,.99),1);gl_PointSize=max(s*(1.+b.x*1.6),1.6)*1.25;}`;
  const PF = `#version 300 es
precision highp float;in vec4 v;in float pxs;out vec4 O;uniform vec3 sun;uniform float red;
vec3 bb(float t){float k=.55+.5*min(t,1.2);return vec3(1.2,.45,.09)*exp(vec3(5.1,5.7,6.7)*(1.-1./k))*smoothstep(0.,.18,t);}
void main(){vec2 q=(gl_PointCoord*2.-1.)*1.25;q.y=-q.y;float gs=1.+v.x*1.6;vec2 e=q*gs;float ca=cos(v.z),sa=sin(v.z);vec2 w=vec2(ca*e.x-sa*e.y,sa*e.x+ca*e.y);float an=atan(w.y,w.x),l=length(e);
 float ed=.8+.07*sin(an*2.+v.y*20.)+.045*sin(an*3.+v.y*50.)+.035*sin(an*7.+v.y*90.)+.02*sin(an*13.+v.y*60.);float m=pxs<4.?exp(-l*l*1.2):smoothstep(ed,ed-.16,l);
 vec3 n=normalize(vec3(e/ed,sqrt(max(.05,1.-l*l/(ed*ed)))));n=normalize(n+.3*vec3(sin(w.x*6.+w.y*4.+v.y*30.),sin(w.y*7.-w.x*3.+v.y*17.),0.)*step(4.,pxs));
 float df=max(dot(n,sun),0.);vec3 c=mix(vec3(.13,.095,.07),vec3(.055,.055,.06),fract(v.y*7.))*(df*1.7+.02)+vec3(.05,.007,.003)*red*max(n.z,0.);c+=bb(v.x*(pxs<5.?.8:.42+.38*smoothstep(.35,.95,abs(sin(w.x*4.3+sin(w.y*5.+v.y*40.)*1.3+v.y*17.)))+.3*pow(1.-n.z,1.5)));
 vec3 g=bb(min(v.x,1.))*exp(-l*l*1.3)*.16*v.x;float al=m*v.w;c=c*al+g*v.w;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);O=vec4(pow(clamp(c,0.,1.),vec3(.4545)),al);}`;

  // a mild perspective opens up while the pieces are loose, so some hurtle past the camera
  // shards: solid pieces cut from the sphere, planet on the outside, strata and hot mantle within
  const MV = `#version 300 es
in vec3 a;uniform vec2 res,C;uniform float Rp,scl,pz;uniform vec3 pos,cen;uniform mat3 Or;out vec3 rs,wp;${PERSP}
void main(){rs=a;wp=pos+Or*(a-cen)*scl;vec2 q=vec2(C.x,res.y-C.y)+wp.xy*Rp*persp(wp.z);gl_Position=vec4(q/res*2.-1.,-wp.z/14.,1.);}`;
  const MF =
    FS.slice(0, FS.indexOf("vec3 sky(vec2 u)")) +
    `in vec3 rs,wp;uniform mat3 Or,Tx;uniform float side,lk,set,seed,mg;uniform vec4 sd[92];uniform int me;uniform float lava;
float rdg(vec3 p){float a=.5,v=0.;for(int i=0;i<5;i++){v+=a*(1.-abs(2.*n3(p)-1.));p=p.yzx*2.07+vec3(1.3,4.1,2.7);a*=.5;}return v;}
vec3 glo(float t){t=max(t,0.);return vec3(1.,.17,.022)*t*t*1.15+vec3(1.,.50,.12)*pow(t,4.)*1.25+vec3(1.,.85,.6)*pow(t,9.)*.7;}
// lands torn from other worlds: 2 ice, 3 ember, 4 moss, 5 dune, 6 crystal
vec3 realm(vec3 w,vec3 L){vec3 b=B*w;vec2 u=uvOf(w,seed*360.);vec3 M=tx(mapB,u);vec3 m=bump(mapB,w,seed*360.,side==2.?3.5:side==4.?7.:5.);float g=fb(b*6.+seed*20.),f=fb(b*19.+seed*9.),mu=dot(w,L);vec3 a,em=vec3(0);float sp=0.;
 if(side<2.5){float v=vor(b*7.+g*.8);a=mix(vec3(.62,.72,.78),vec3(.82,.86,.88),smoothstep(.3,.7,g));a=mix(a,vec3(.09,.27,.36),smoothstep(.07,.0,v)*.75);sp=.25;}
 else if(side<3.5){float v=vor(b*5.+f*.5),r=smoothstep(.1,.01,v)*smoothstep(.35,.6,g);a=mix(vec3(.022,.02,.021),vec3(.075,.06,.055),f);em=bb(r*(.68+.34*sin(T*.9+g*20.)))*.95+bb(exp(-v*16.)*.3*smoothstep(.35,.6,g))*.5;}
 else if(side<4.5){a=mix(vec3(.035,.07,.04),vec3(.12,.15,.075),smoothstep(.3,.7,f));a=mix(a,vec3(.2,.17,.12),smoothstep(.55,.8,M.g));float rv=smoothstep(.05,.0,abs(g-.5));a=mix(a,vec3(.03,.12,.15),rv*.9);}
 else if(side<5.5){float du=sin((b.x*60.+b.y*46.)+g*11.);m=normalize(m+.16*vec3(cos((b.x*60.+b.y*46.)+g*11.),.4*du,0.));a=mix(vec3(.4,.23,.115),vec3(.56,.37,.2),.5+.1*du+1.2*(f-.5));}
 else{float v=vor(b*9.),v2=vor(b*21.+3.);vec3 k=vec3(n3(b*17.),n3(b*17.+5.),n3(b*17.+9.))-.5;m=normalize(m+k*1.5);a=mix(vec3(.16,.13,.25),vec3(.38,.33,.5),f);a*=.6+.7*smoothstep(0.,.25,v);a+=smoothstep(.05,0.,v2)*.05;sp=.5;em=vec3(.16,.1,.3)*smoothstep(.06,0.,v)*(.3+1.5*pow(.5+.5*sin(T*.8-b.y*7.),6.));}
 vec3 sc=mix(vec3(1.,.5,.25),vec3(1.,.97,.92),smoothstep(0.,.32,mu));float df=max(dot(m,L),0.)*smoothstep(-.08,.1,mu);vec3 o=a*df*sc*1.6+a*vec3(.03,.04,.065);o+=sp*sc*pow(max(dot(m,normalize(L+vec3(0,0,1))),0.),40.)*smoothstep(0.,.2,mu);
 vec2 c=side>2.5&&side<3.5||side>4.5?vec2(0):sky2(w,L)*.6;o=mix(o,sc*max(mu,0.)*1.1,c.x*.8);return o+em;}
void main(){float l=length(rs);vec3 d=rs/l,n=normalize(cross(dFdx(wp),dFdy(wp)));if(n.z<0.)n=-n;gz=max(n.z,.15);float outer=mix(smoothstep(.965,.98,l),smoothstep(.9,.925,l),set);
 vec3 w=Or*d;float top=smoothstep(.45,.72,dot(n,w));outer*=mix(1.,top,set);B=Bc=Tx*transpose(Or);cA=side<.5?-14.:side<1.5?60.:seed*360.;vec3 boom=-wp/max(length(wp),.05);float bl=exp(-age*1.1)*1.6/(.35+dot(wp,wp));
 float e=9.;if(lk+set>.01){vec3 a=sd[me].xyz,x=rs+(n3(rs*22.)-.5)*.012*d;float dm=sd[me].w;for(int i=0;i<92;i++){if(sd[i].w==dm)continue;vec3 k=sd[i].xyz-a;e=min(e,dot(k,(a+sd[i].xyz)*.5-x)/length(k));}}
 vec3 s=vec3(0);if(outer>0.){s=side<.5?dayE(w,-14.,sun,0.):side<1.5?nightE(w,-10.,sun,0.):realm(w,sun);
  s*=mix(1.,smoothstep(-.004,.05,e)*.55+.45,set);}
 if(outer<1.){float dp=1.-l,g=fb(rs*5.)*.6+fb(rs*17.)*.4;vec3 nn=normalize(n+(vec3(n3(rs*26.),n3(rs*26.+7.),n3(rs*26.+13.))-.5)*.8);
  float st=.5+.5*sin(dp*62.+g*5.);vec3 rk=mix(vec3(.17,.12,.085),vec3(.07,.058,.055),smoothstep(.02,.22,dp))*(.65+.35*st*smoothstep(.34,.05,dp)+.4*g);
  float tp=smoothstep(.05,.62,dp)*pow(1.+age*.5,-.42)*(.62+.6*smoothstep(.25,.75,g));
  vec3 i=rk*(max(dot(nn,sun),0.)*1.5+.035)+rk*vec3(1.,.42,.14)*bl*max(dot(nn,boom),0.)*2.4+bb(tp)*(.35+.4*n.z)*(1.-set*.6);
  i*=mix(1.,.06+.94*smoothstep(-.12,.38,dot(w,sun)),set);if(me>=80)i+=bb(.30+.75*smoothstep(.3,.75,g))*(.35+.65*n.z);s=mix(i,s,outer);}
 s+=outer*(vec3(1.,.27,.05)*lk*exp(-max(e,0.)*38.)*.9+vec3(1.,.40,.11)*set*exp(-max(e,0.)*170.)*.22*(1.-.7*cool));
 if(mg>.01){float vn=rdg(rs*3.4+vec3(0.,T*.35,0.)),rm=pow(1.-clamp(n.z,0.,1.),1.6);s+=mg*(vec3(.03,.34,.14)*rm*.42+vec3(.08,.60,.26)*smoothstep(.80,.93,vn)*.55);}
 // melt wells up through every join, floods the globe, then drains back into the joins it came from
 if(lava>.001){vec3 q=d*2.6,wq=vec3(fb(q),fb(q+5.2),fb(q+9.7));float cr=rdg(q*1.15+wq*2.4),fl=fb(q*2.+wq*3.),ee=clamp(e,0.,.7),near=exp(-ee*7.);
  float lvl=lava*1.5-ee*1.25-(fl-.5)*.7-.12,cov=smoothstep(0.,.10,lvl)*mix(.0,1.,smoothstep(0.,.2,lava));
  float hot=smoothstep(.66,.88,cr)*(.40+.80*near)*(.55+fl)*1.12+near*.34*(.4+fl);
  float mu0=dot(w,sun);vec3 sc=mix(vec3(1.,.42,.2),vec3(1.,.95,.88),smoothstep(-.02,.36,mu0));vec3 crust=mix(vec3(.020,.017,.018),vec3(.085,.062,.052),fb(d*8.))*max(mu0,0.)*sc*1.9;
  float st=smoothstep(.47,.72,fb(d*3.4+vec3(wq.xy*1.6,T*.03)))*.8;crust=mix(crust,vec3(.42,.36,.36)*max(mu0,0.)*sc*1.1+.004,st);
  vec3 m=crust+glo(hot*mix(.75,1.,lava))*(.55+.55*max(w.z,0.));s=mix(s,m,cov);
  s+=glo(.62)*exp(-abs(lvl)*16.)*smoothstep(.02,.25,lava)*.9;s+=vec3(1.,.30,.07)*pow(1.-max(w.z,0.),3.)*lava*.5;}
 // air closes over the mended world
 vec3 v=normalize(wp);float mu=dot(v,sun),fr=pow(1.-max(v.z,0.),2.6);vec3 ray=mix(vec3(1.,.36,.13),vec3(.25,.5,1.),smoothstep(-.08,.3,mu))*smoothstep(-.24,.22,mu);s=mix(s,ray*.5,fr*.7*smoothstep(-.2,.15,mu)*smoothstep(0.,.7,cool));
 {float ha=cool*(.09+.30*fr);s=mix(s,mix(vec3(.50,.22,.13),vec3(.34,.46,.66),smoothstep(0.,.4,mu))*smoothstep(-.15,.7,mu)*.62,ha);s=mix(vec3(dot(s,vec3(.3,.55,.15))),s,1.-.16*cool);}
 s*=1.-dim;s=(s*(2.51*s+.03))/(s*(2.43*s+.59)+.14);O=vec4(pow(clamp(s,0.,1.),vec3(.4545)),1.);}`;
  // chips: hundreds of small tumbling rocks, instanced
  const CV = `#version 300 es
in vec3 a;in vec4 i0;in vec4 i1;in vec2 i2;uniform vec2 res,C;uniform float Rp,pz;out vec3 wp,lp;flat out vec2 id;${PERSP}
vec3 rot(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
void main(){float s=i2.x*6.283*7.;vec3 p=a*(.78+.2*sin(a.x*3.1+s)+.17*sin(a.y*4.3+s*1.7)+.14*sin(a.z*5.1+s*2.3))*vec3(1.25,.72+.4*fract(i2.x*13.),.95);lp=a;id=i2;wp=i0.xyz+rot(i1,p)*i0.w;vec2 q=vec2(C.x,res.y-C.y)+wp.xy*Rp*persp(wp.z);gl_Position=vec4(q/res*2.-1.,-wp.z/14.,1.);}`;
  const CF = `#version 300 es
precision highp float;in vec3 wp,lp;flat in vec2 id;out vec4 O;uniform vec3 sun;uniform float age;
vec3 bb(float t){float k=.55+.5*min(t,1.2);return vec3(1.2,.45,.09)*exp(vec3(5.1,5.7,6.7)*(1.-1./k))*smoothstep(0.,.18,t);}
void main(){vec3 n=normalize(cross(dFdx(wp),dFdy(wp)));if(n.z<0.)n=-n;float r=fract(id.x*31.7);vec3 top=r<.3?vec3(.02,.075,.12):r<.55?vec3(.36,.24,.15):r<.65?vec3(.6,.62,.64):vec3(.06,.065,.075);
 float crust=smoothstep(.25,.4,lp.y);vec3 a=mix(vec3(.12,.09,.07),top,crust);vec3 b=-normalize(wp+1e-4);float bl=exp(-age*1.1)*1.5/(.3+dot(wp,wp));vec3 s=a*(max(dot(n,sun),0.)*1.7+.03)+a*vec3(1.,.42,.14)*bl*max(dot(n,b),0.)*3.+bb(id.y*(1.-crust*.8))*.6;
 s=(s*(2.51*s+.03))/(s*(2.43*s+.59)+.14);O=vec4(pow(clamp(s,0.,1.),vec3(.4545)),1.);}`;

  const SKY = `#version 300 es
precision highp float;out vec4 O;uniform vec2 res;uniform float s,hz,Tm,tr,mend;uniform sampler2D earth,cloud,topo,wld;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float hu(vec2 p){uvec2 q=uvec2(ivec2(p))*uvec2(1597334673u,3812015801u);uint n=(q.x^q.y)*1597334673u;n^=n>>15;n*=2246822519u;n^=n>>13;return float(n)/4294967295.;}
float n(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float a=.5,v=0.;mat2 m=mat2(.8,.6,-.6,.8);for(int i=0;i<6;i++){v+=a*n(p);p=m*p*2.03+7.;a*=.5;}return v;}
uniform vec3 rn;float bl=0.;vec4 blr(vec2 u,float e,float l){vec4 a=textureLod(wld,u,l)*.2;for(int i=0;i<8;i++){float t=float(i)*.7854;a+=textureLod(wld,u+vec2(cos(t),sin(t))*e*(i%2==0?1.:1.7),l)*.1;}return a;}
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
uniform float qk;uniform vec2 shk;uniform vec4 sl[8],sr[8],sc[8]; // slab: x,y,size,waterline | roll,pitch,age of impact,heat | scar x,y,size,open
vec3 vo(vec2 x){vec2 i=floor(x),f=x-i;float a=9.,b=9.;vec2 id=vec2(0);for(int u=-1;u<=1;u++)for(int v=-1;v<=1;v++){vec2 g=vec2(u,v),o=vec2(h(i+g+3.1),h(i+g+17.7)),r=g+o-f;float l=dot(r,r);if(l<a){b=a;a=l;id=o;}else if(l<b)b=l;}return vec3(sqrt(b)-sqrt(a),id);}
// one torn block, solved exactly: the ray meets eleven planes
void slab(int i,vec2 p,float rf,inout vec3 c){vec4 S=sl[i],Q=sr[i];if(S.z<=0.)return;float f=float(i),sz=S.z;vec2 d=(p-S.xy)/sz;if(dot(d,d)>3.)return;d+=(vec2(n(d*4.5+f*7.),n(d*4.5+f*7.+9.))-.5)*.07+(vec2(n(d*17.+f),n(d*17.+f+9.))-.5)*.028;
 mat3 M=mat3(cos(Q.x),sin(Q.x),0,-sin(Q.x),cos(Q.x),0,0,0,1)*mat3(1,0,0,0,cos(Q.y),sin(Q.y),0,-sin(Q.y),cos(Q.y));float zi=9.,zo=-9.;vec3 N=vec3(0,0,1);int fc=-1;
 for(int j=0;j<11;j++){vec3 m;float q0;if(j==0){m=vec3(0,1,0);q0=.40;}else if(j==1){m=normalize(vec3(.5*(h(vec2(f,2.))-.5),-1,.4));q0=.78;}else{float an=float(j-2)*.698+(h(vec2(f,float(j)))-.5)*.6;m=normalize(vec3(cos(an),-.75+.85*h(vec2(float(j),f+4.)),sin(an)));q0=.66+.42*h(vec2(f+7.,float(j)));}
  vec3 w=M*m;float nd=q0-dot(w.xy,d);if(abs(w.z)<1e-4){if(nd<0.)return;continue;}float zz=nd/w.z;if(w.z>0.){if(zz<zi){zi=zz;N=w;fc=j;}}else zo=max(zo,zz);}
 if(zi<zo)return;vec3 P=transpose(M)*vec3(d,zi);float edge=smoothstep(0.,2.6/(sz*res.y),zi-zo);vec2 fp=fc==0?P.xz:vec2(P.x+P.z*.8,P.y);
 float g=fb(fp*3.3+f*4.),g2=fb(fp*11.+g*2.+f),bed=n(vec2(P.y*13.+g*2.4+f*3.,f));vec3 v1=vo(fp*2.1+(g-.5)*1.3+f),v2=vo(fp*6.+g2);float open=Q.z>0.?.10:.055,k=smoothstep(open,open*.25,v1.x),k2=smoothstep(.07,.0,v2.x);
 N=normalize(N+(vec3(n(d*7.+f)-n(d*7.+f+vec2(.6,0)),n(d*7.+f)-n(d*7.+f+vec2(0,.6)),0.))*.55+(vec3(g2,fb(fp*11.+7.),.5)-.5)*.85+vec3(v1.yz-.5,0.)*.38);
 vec3 rk=fc==0?mix(vec3(.034,.037,.030),vec3(.078,.064,.054),smoothstep(.35,.65,g)):mix(vec3(.125,.108,.104),vec3(.034,.030,.035),smoothstep(.30,.70,bed*.6+g2*.42));rk*=(.55+.85*g2)*(1.-.88*k)*(1.-.45*k2);
 float lt=max(dot(N,normalize(vec3(-.82,.10,.42))),0.),dn=max(-N.y,0.),rim=pow(1.-clamp(N.z,0.,1.),2.5)*max(-N.x,0.);
 vec3 col=rk*(lt*2.3*vec3(1.,.80,.66)+dn*vec3(.30,.16,.12)+vec3(.050,.048,.075))+vec3(.45,.22,.13)*rim*.35;
 col+=vec3(1.,.24,.04)*smoothstep(.5,1.,k)*(.06+.40*Q.w)*exp(-max(Q.z,0.)*.8)+vec3(1.,.30,.07)*pow(dn,3.)*pow(1.-clamp(N.z,0.,1.),1.5)*Q.w*.22*(.4+g2);
 float wet=Q.z>0.?smoothstep(sz*.30*(.6+.8*g),0.,p.y-S.w):0.;col*=1.-.6*wet;c=mix(c,col*rf,edge*(rf<1.?.62:1.));}
const vec3 L=normalize(vec3(-.90,-.10,.30));
// everything above the horizon; p.y = 0 at the horizon, unit = screen height
vec3 sky(vec2 p){float y=max(p.y,0.);
 vec3 c=mix(vec3(.155,.070,.050),vec3(.046,.030,.044),smoothstep(0.,.12,y));c=mix(c,vec3(.0105,.0115,.024),smoothstep(.05,.34,y));c=mix(c,vec3(.0028,.0030,.0075),smoothstep(.3,.85,y));
 c*=1.+.75*exp(-length(vec2(p.x+res.x/res.y*.42,y*2.4))*2.2);
 // the other world. Air lies in front of it, so its night side takes the colour of our sky
 float asp=res.x/res.y,R=mix(.16,1.16,s)*mix(.72,1.,smoothstep(.5,1.5,asp));vec2 q=(p-vec2(mix(.18,.14,s)*asp*.5,mix(.52,-.035,s)+R))/R;if(mend>.5){R=mix(.150,.235,smoothstep(.5,1.5,asp));q=(p-vec2(.13*asp*smoothstep(.6,1.4,asp),.435))/R;}float r=length(q),px=1.5/(res.y*R);
 float air=mix(.34,1.,smoothstep(.0,.40,y));
 if(mend>.5){if(max(abs(q.x),abs(q.y))<2.3){
   // seen through a whole sky of air: soft edges, no true blacks, the night side simply becomes sky
   vec3 N=vec3(q,sqrt(max(0.,1.-r*r)));float lit=smoothstep(-.22,.62,dot(N,normalize(vec3(-.72,.22,.56)))),body=smoothstep(1.004,.986,r),zr=-dot(rn.xy,q)/rn.z,l=length(vec3(q,zr))*1.27;
   float band=(smoothstep(1.55,1.85,l)*smoothstep(2.95,2.35,l))*(1.-.6*exp(-pow((l-2.22)/.07,2.)))*(.55+.45*n(vec2(l*26.,3.)))*(1.-smoothstep(1.03,.97,r)*step(zr,0.));
   vec4 w=blr(q/4.6+.5,mix(.0030,.0008,smoothstep(1.08,.98,r))*(1.+3.*bl),mix(1.8,.35,smoothstep(1.08,.98,r))+bl*1.4);vec3 k=pow(w.rgb/max(w.a,.02),vec3(2.2));k=mix(vec3(dot(k,vec3(.3,.55,.15))),k,.74);
   vec3 hz0=mix(vec3(.050,.040,.066),vec3(.11,.062,.066),smoothstep(.45,.1,y));vec3 g=mix(k*.80,hz0*1.5+vec3(.015,.03,.06)*lit,.20+.16*smoothstep(.5,.15,y));
   c=mix(c,g,body*w.a*mix(.10,.97,lit));
   float dust=clamp(band*.26+smoothstep(1.03,1.11,r)*w.a*.62+body*step(0.,zr)*band*.10,0.,.75);c=mix(c,vec3(.23,.165,.145)*mix(.35,1.,smoothstep(1.6,-1.2,q.x))+hz0*.4,dust*.62);}}
 else if(r<1.+px){
  // the pull wins: plates slip against each other and the crust opens from the near limb outward
  float op=0.,qe=9.,qe2=9.,ql=0.;if(qk>0.){float dd=length((q-vec2(-.03,-.97))*vec2(.66,1.));op=smoothstep(0.,.42,qk*1.12-dd+(fb(q*4.)-.5)*.42);if(op>0.){vec2 w=q*5.2+(vec2(fb(q*8.),fb(q*8.+5.))-.5)*1.5;vec3 v1=vo(w);float e2=vo(w-L.xy*.10).x;vec3 v2=vo(w*2.7+3.);qe=v1.x;qe2=v2.x;ql=clamp((e2-v1.x)*6.,-1.,1.);q+=(v1.yz-.5)*.036*op;}}
  vec3 N=vec3(q,sqrt(max(0.,1.-r*r)));float t=.36;vec3 W=N;W.xy=mat2(cos(t),sin(t),-sin(t),cos(t))*W.xy;float a=-.25;W.yz=mat2(cos(a),sin(a),-sin(a),cos(a))*W.yz;
  vec2 uv=vec2(atan(W.x,W.z)/6.28318+.545-Tm*.0009,.5-asin(clamp(W.y,-1.,1.))/3.14159);float lod=log2(4096./(6.283*R*res.y))-log2(max(N.z,.12))*.8;lod=max(lod,0.);
  vec3 al=lin(textureLod(earth,uv,lod).rgb);vec2 e=vec2(1./2048.,0);float hx=textureLod(topo,uv+e,lod).g-textureLod(topo,uv-e,lod).g,hy=textureLod(topo,uv+e.yx,lod).g-textureLod(topo,uv-e.yx,lod).g;
  vec3 E=normalize(vec3(N.z,0,-N.x)+1e-4),T=cross(N,E);vec3 M=normalize(N-2.2*(hx*E-hy*T));float mu=dot(N,L);
  vec2 fq=uv*vec2(13.,9.),cw=uv+vec2(.02+Tm*.0017,0)+(vec2(n(fq+Tm*.045),n(fq+9.-Tm*.038))-.5)*vec2(.013,.018);float cl=textureLod(cloud,cw,lod).r,sh=textureLod(cloud,cw-L.xy*vec2(.0035,-.007),lod).r;vec2 cu=uv*vec2(2.,1.)*38.;float d1=fb(cu+vec2(Tm*.05,0)+fb(cu*.6-Tm*.03)*1.8),d2=fb(cu*3.7+d1*2.+Tm*.04),dt=(d1-.5)*.85+(d2-.5)*.5;
  cl=smoothstep(.15,.95,cl+dt*(.25+.75*smoothstep(0.,.5,cl)));sh=smoothstep(.16,.78,sh+dt*(.25+.75*smoothstep(0.,.5,sh)));cl*=.70+.55*d2;cl+=(1.-cl)*.30*smoothstep(.50,.78,fb(uv*vec2(17.,30.)+vec2(Tm*.028,d1*1.6)));cl=clamp(cl,0.,1.);
  float sea=smoothstep(.02,.10,al.b-al.r*1.05);vec3 sun=mix(vec3(1.,.42,.2),vec3(1.,.95,.88),smoothstep(-.02,.34,mu));
  al=mix(vec3(dot(al,vec3(.3,.5,.2))),al,.66);vec3 o=al*max(dot(M,L),0.)*(1.-sh*.6)*1.35;o=mix(o,vec3(.90,.92,.96)*max(mu,0.)*(.74+.5*(cl-sh)),cl);
  o+=sea*(1.-cl)*pow(max(dot(reflect(-L,N),vec3(0,0,1)),0.),26.)*.28;o*=sun*smoothstep(-.06,.12,mu);
  float f=pow(1.-N.z,3.2);o+=mix(vec3(.5,.17,.085),vec3(.20,.38,.72),smoothstep(-.05,.35,mu))*f*smoothstep(-.18,.25,mu)*.75;
  if(op>0.){op*=mix(.10,1.,smoothstep(-.30,.16,mu));float w1=.200*op*smoothstep(.22,.72,fb(q*4.3+2.))+.012*op,k=smoothstep(w1,w1*.72,qe),kf=smoothstep(.055*op,.0,qe2)*smoothstep(.25,.8,op);
   o*=1.+ql*1.1*smoothstep(w1*2.4+.03,w1,qe)*op;o=mix(o,vec3(.004,.0035,.005),max(k*.96,kf*.62));
   float deep=smoothstep(.03,.12,w1)*(.35+.65*smoothstep(.3,.65,fb(q*6.+9.)));float fl=.62+.38*n(q*7.+Tm*.9);o+=deep*(vec3(1.,.20,.03)*exp(-qe*qe/(w1*w1*.16+1e-6))*.85+vec3(1.,.62,.26)*exp(-qe*qe/(w1*w1*.020+1e-6))*.75*op)*op*fl+vec3(1.,.25,.05)*exp(-qe*9.)*.030*op*deep;}
  // where a slab used to be
  for(int i=0;i<8;i++){vec4 z=sc[i];if(z.w<=0.)continue;vec2 e=(p-z.xy)/z.z;float le=length(e);if(le>1.6)continue;float an=.80+.42*(n(normalize(e+1e-4)*2.3+float(i)*5.)-.2)+.10*n(normalize(e+1e-4)*8.),m=smoothstep(an,an-.10,le)*z.w,dp=clamp((an-le)/an,0.,1.),b=fb(e*3.+float(i)*3.);
   vec3 pit=mix(vec3(.060,.040,.034),vec3(.010,.007,.008),smoothstep(0.,.5,dp))*(.5+b)+vec3(1.,.25,.04)*smoothstep(.55,1.05,dp+b*.6-.1)*.13*(.7+.3*n(e*3.+Tm))+vec3(1.,.36,.10)*exp(-pow((le-an+.03)/.05,2.))*.035;o=mix(o,pit,m);}
  c+=o*air*smoothstep(1.+px,1.-px,r)*.92;}
 float mu=dot(q/max(r,.001),normalize(L.xy))*.86;float out1=max(r-1.,0.);c+=step(1.,r)*mix(vec3(.9,.34,.2),vec3(.28,.45,.85),smoothstep(0.,.6,mu))*smoothstep(-.1,.7,mu)*(exp(-out1*150./max(.4,R))*.34+exp(-out1*16.)*.055)*air;
 // stars only where nothing stands in front of them
 vec2 g=floor(gl_FragCoord.xy/(res.y/900.*1.15));float st=step(.9990,hu(g))*pow(hu(g+771.),3.);c+=st*.55*smoothstep(.3,.75,y)*step(1.01,r);
 // once in a while something small burns up, a long way off
 if(mend<.5&&qk<=0.){float T=Tm/13.,k0=floor(T),t=fract(T)*13./2.6;if(t<1.){float a=h(vec2(k0,1.3)),b=h(vec2(k0,6.1));vec2 v=normalize(vec2(-1.,-.30-.18*b)),o=vec2(mix(-.05,.48,a)*asp,.62+.26*b)+v*t*.34,d=p-o;float al=dot(d,-v),pe=abs(dot(d,vec2(-v.y,v.x)));
   c+=vec3(1.,.86,.72)*step(0.,al)*exp(-al*15.)*exp(-pe*res.y*.85)*sin(t*3.1416)*.30*step(1.01,r);}}
 // high thin cloud, lying flat overhead, so it narrows toward the horizon
 vec2 w=vec2(p.x,1.)/(y+.10);float k=fb(w*vec2(.42,1.15)+vec2(3.+Tm*.020,1.24)),k2=fb(w*vec2(1.6,5.)+k*2.+vec2(Tm*.012,0.));float ci=smoothstep(.46,.86,k*.62+k2*.42)*smoothstep(.015,.10,y)*smoothstep(.62,.16,y);
 c=mix(c,mix(vec3(.20,.092,.068),vec3(.030,.026,.040),smoothstep(.02,.26,y))*(.65+.8*k2),ci*.62);
 return c;}
float ridge(float x,float sd,float f,float a){return a*(fb(vec2(x*f+sd,sd))-.28+.28*(1.-abs(2.*n(vec2(x*f*1.9+sd,sd*3.))-1.)));}
uniform sampler2D emp;uniform float em;vec3 scene(vec2 p){vec3 c=sky(p);float A=res.x/res.y;float side=smoothstep(.0,.62,abs(p.x-.03*A)/A*1.6);
 float r1=ridge(p.x,3.,2.2,.075)*(.45+side),r2=ridge(p.x,11.,3.1,.085)*(.12+1.15*side)-.010;float e=.8/res.y;
 c=mix(c,mix(vec3(.034,.021,.028),vec3(.080,.040,.035),smoothstep(.05,.0,p.y)),smoothstep(e,-e,p.y-r1));c=mix(c,mix(vec3(.0065,.005,.009),vec3(.026,.0145,.0165),smoothstep(.03,.0,p.y)),smoothstep(e,-e,p.y-r2));
 // mist lying on the far water, moving the way mist does
 if(p.y<.085){float m1=fb(vec2(p.x*2.1-Tm*.020,p.y*21.+3.)),m2=fb(vec2(p.x*4.4+Tm*.013,p.y*34.+m1*2.));c=mix(c,vec3(.155,.082,.064),smoothstep(.34,.80,m1*.62+m2*.45)*smoothstep(.085,.010,p.y)*.60);}
 if(em>0.){float x0=.335*A,sd=smoothstep(.0,.62,abs(x0-.03*A)/A*1.6),f=max(max(ridge(x0,3.,2.2,.075)*(.45+sd),ridge(x0,11.,3.1,.085)*(.12+1.15*sd)-.010),0.)-.0015,H=.044;vec2 u=(p-vec2(x0,f))/vec2(H*.9,H);u.x+=.5+.03*sin(Tm*1.7+u.y*5.)*(1.-u.y)*step(u.x,0.);if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.){vec4 t=texture(emp,vec2(u.x,1.-u.y));vec3 w=pow(t.rgb/max(t.a,.01),vec3(2.2));float rm=t.a*(1.-texture(emp,vec2(u.x-.035,1.-u.y-.018)).a),ey=(1.-smoothstep(.012,.026,min(abs(u.x-.441),abs(u.x-.524))))*(1.-smoothstep(.004,.015,abs(u.y-.842)));c=mix(c,w*vec3(.085,.062,.085)+vec3(.008,.006,.010),t.a*em);c+=em*(vec3(.12,.135,.19)*rm+vec3(.70,.48,.24)*ey*(.62+.3*sin(Tm*1.3)));}}return c;}
void main(){vec2 p=vec2((gl_FragCoord.x-.5*res.x)/res.y,gl_FragCoord.y/res.y-hz)+shk;vec3 c;
 if(p.y>0.)c=scene(p);else{float d=-p.y,z=.05/(d+.0025);vec2 g=vec2(p.x*z*9.,z*22.+Tm*.35);
  // still water: a mirror broken by long low ripples, darker the more steeply we look into it
  float rp=(fb(g*vec2(.55,1.7))-.5)*(.032+.085*tr)*smoothstep(0.,.14,d)+(n(g*vec2(2.2,9.))-.5)*(.006+.022*tr)*smoothstep(0.,.05,d);float wv=0.;if(qk>0.)for(int i=0;i<8;i++){float a=sr[i].z;if(a<=0.)continue;float rr=length((p-vec2(sl[i].x,sl[i].w))*vec2(1.,5.5)),am=min(1.,sl[i].z*10.);for(int j=0;j<2;j++){float fr=(a-float(j)*.28)*.62;if(fr>0.)wv+=sin((rr-fr)*62.)*exp(-pow((rr-fr)/.085,2.))*exp(-a*.75)*am;}}rp+=wv*.030;vec2 m=vec2(p.x+rp*.35,d*(1.05+2.2*d)+rp);
  bl=1.;vec3 a=scene(max(m,vec2(-9.,.0005)));c=a*mix(.80,.30,smoothstep(0.,hz,d))+vec3(.002,.002,.005);
  float sheen=smoothstep(.62,.8,fb(vec2(p.x*2.3,z*3.1)+5.))*smoothstep(.02,.1,d)*smoothstep(.0,.01,d);c*=1.-sheen*.30;c*=1.+wv*.55;c+=vec3(.20,.12,.095)*max(wv,0.)*.16;
  // one low stone, and the ripples around it
  float A=res.x/res.y;vec2 k=vec2(p.x+(A>1.?.30:.0),hz*.36-d);float w=.046+.004*n(vec2(p.x*90.,1.)),up=.0085*sqrt(max(0.,1.-k.x*k.x/(w*w)))*(.75+.5*fb(vec2(p.x*42.,4.))),dn=up*.75+rp*.5;float ed=1.2/res.y;
  float in1=smoothstep(ed,-ed,abs(k.x)-w)*(k.y>0.?smoothstep(ed,-ed,k.y-up):smoothstep(ed*2.,-ed*2.,-k.y-dn)*.82);c=mix(c,vec3(.0022,.0018,.0032)+vec3(.05,.026,.021)*smoothstep(.0045,0.,up-k.y)*step(0.,k.y),in1);
  float rr=length(k*vec2(1.,6.5));c*=1.+.10*sin(rr*230.-Tm*3.)*exp(-rr*mix(20.,7.,tr))*(1.+2.*tr)*step(w,rr);}
 // everything the lake receives
 if(qk>0.){for(int i=0;i<8;i++){vec4 S=sl[i],Q=sr[i],Z=sc[i];if(S.z<=0.)continue;float a=Q.z,f=float(i);
   // smoke and grit left hanging along the way down
   {vec2 A=S.xy,V=Z.xy-A;float l2=max(length(V),.001);vec2 u=V/l2,r=p-A;float al=dot(r,u),pe=dot(r,vec2(-u.y,u.x)),t=clamp(al/l2,0.,1.),w=mix(S.z*.55,Z.z*.95,t)*(1.+max(a,0.)*.35);if(al>-S.z*.2&&al<l2+Z.z&&abs(pe)<w*2.5&&p.y>S.w){float q=fb(vec2(pe/w*1.5+f*5.,al/w*.55+Tm*.35)),m=exp(-pe*pe/(w*w)*1.5)*smoothstep(-S.z*.2,S.z*.8,al)*smoothstep(l2+Z.z,l2*.55,al)*smoothstep(.26,.72,q)*exp(-max(a,0.)*.75);
     c=mix(c,mix(vec3(.050,.036,.040),vec3(.17,.110,.095),smoothstep(.35,.8,q-pe/w*.18)),m*.62);c+=vec3(1.,.30,.06)*m*exp(-al/(S.z*1.3))*Q.w*.10;}}}
  for(int i=7;i>=0;i--){vec4 S=sl[i],Q=sr[i];if(S.z<=0.)continue;float a=Q.z,f=float(i),sz=S.z;
   if(p.y<S.w){float d=S.w-p.y;vec2 m=vec2(p.x+(n(vec2(p.x*30.,p.y*210.-Tm*2.))-.5)*(.010+d*.16),S.w+d*1.04+(n(vec2(p.x*22.,p.y*150.+Tm*2.))-.5)*d*.30);slab(i,m,.42,c);}else slab(i,p,1.,c);
   if(a>0.){vec2 e=(p-vec2(S.x,S.w))/sz;float gw=1.-exp(-a*3.4),ht=(i==2?2.5:i<3?3.4:2.4)*gw*exp(-a*.45),w=.70+.75*gw+.25*a;
    // the column it throws up, then the skirt of spray rolling outward
    if(e.y>-.1&&e.y<ht*1.5&&abs(e.x)<w*2.4){float q=fb(e*vec2(2.1,1.25)+vec2(f*3.,-a*2.2)),q2=fb(e*5.3+vec2(q*2.,-a*3.)),y=e.y/max(ht,.01),sh=w*(.55+.75*y*y),m=smoothstep(sh*1.25,sh*.25,abs(e.x+(q-.5)*.9))*smoothstep(1.25,.25,y+(q2-.5)*1.1)*smoothstep(-.1,.12,e.y)*smoothstep(.22,.62,q*.6+q2*.5)*exp(-a*.62)*min(1.,a*16.);c=mix(c,mix(vec3(.085,.062,.070),vec3(.42,.300,.27),smoothstep(.3,.8,q2-e.x*.16)),m*.88);}
    {vec2 g=e*vec2(1.,3.6);float R=(i<3?3.4:2.)*(1.-exp(-a*1.5)),q=fb(vec2(atan(g.y,g.x)*3.+f,length(g)*1.6-a*1.6)),q2=fb(e*vec2(3.,5.)-vec2(0,a*.8)),l=length(vec2(g.x,g.y-(.35+.5*q)*smoothstep(0.,.4,a)*1.1));float m=exp(-pow((l-R)/(.42+.3*a),2.))*smoothstep(.25,.7,q*.5+q2*.55)*exp(-a*1.15)*min(1.,a*9.);c=mix(c,vec3(.36,.235,.20)*(.5+q2),m*.62);}
    if(i<3)c+=vec3(1.,.50,.22)*exp(-a*7.)*exp(-length(e*vec2(.7,1.2))*1.5)*.55;}}}
 c+=vec3(.075,.034,.025)*exp(-abs(p.y)*40.)*.6;
 vec2 v=gl_FragCoord.xy/res-.5;c*=1.-.55*pow(length(v*vec2(1.,.9))*1.25,2.6);
 c*=1.25;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);c=pow(clamp(c,0.,1.),vec3(.4545));c+=(h(gl_FragCoord.xy*.731)-.5)*.014;O=vec4(c,1);}`;
  const glc = $("gl"),
    gl = glc.getContext("webgl2", { antialias: true, alpha: false });
  /* ================= fracture =================
   Both planets crack along the same Voronoi pattern, so a shard from one fits the hole left in the other.
   The mended world takes each slot from one side or the other. */
  const NS = 92,
    SD = (() => {
      let k = 11;
      const r = () => {
          k = (k * 16807) % 2147483647;
          return k / 2147483647;
        },
        o = [];
      while (o.length < NS) {
        const inner = o.length >= 80;
        let best = null,
          bd = -1;
        for (let i = 0; i < 40; i++) {
          let v;
          do v = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1];
          while (Math.hypot(...v) > 1 || Math.hypot(...v) < 0.05);
          const l = Math.hypot(...v),
            R = inner ? 0.2 + 0.28 * r() : 0.8 + 0.1 * r();
          v = v.map((q) => (q / l) * R);
          const w = 0.7 + 0.3 * (1 - v[0]),
            d =
              (Math.min(
                9,
                ...o.map((c) => Math.hypot(c.p[0] - v[0], c.p[1] - v[1], c.p[2] - v[2])),
              ) /
                w) *
              (0.6 + 0.8 * r());
          if (d > bd) {
            bd = d;
            best = v;
          }
        }
        o.push({ p: best, side: -1, h: inner ? 0 : r(), seed: r() });
      }
      // like countries on a map: cells gather into lands of uneven size, and neighbouring lands come from different worlds.
      // 0 and 1 are the pair that collided; 2 ice, 3 ember, 4 moss, 5 dune, 6 crystal drift in from elsewhere
      const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
        kinds = [0, 1, 4, 0, 5, 1, 2, 0, 3, 1, 6, 0, 2, 1, 5, 4, 0, 1, 3],
        lands = [];
      for (let i = 0; i < kinds.length; i++) {
        let best = null,
          bd = -1;
        for (let n = 0; n < 14; n++) {
          const c = o[(r() * 80) | 0].p,
            d = Math.min(9, ...lands.map((l) => len(l.p, c)));
          if (d > bd) {
            bd = d;
            best = c;
          }
        }
        lands.push({ p: best, w: 0.8 + r() * 0.42, h: r(), seed: r(), side: 0 });
      }
      const count = {};
      lands.forEach((l, i) => {
        const n = lands
          .slice(0, i)
          .sort((a, b) => len(a.p, l.p) - len(b.p, l.p))
          .slice(0, 4);
        let b = 0,
          bs = 1e9;
        kinds.forEach((k, j) => {
          if (count[j]) return;
          const sc = n.reduce((a, q, m) => a + (q.side == k ? 4 - m : 0), 0) + j * 0.01;
          if (sc < bs) {
            bs = sc;
            b = j;
          }
        });
        count[b] = 1;
        l.side = kinds[b];
      });
      o.forEach((c, i) => {
        if (i >= 80) {
          c.side = i % 2;
          c.land = 100 + i;
          return;
        }
        let b = 0,
          bd = 9;
        lands.forEach((l, j) => {
          const d = len(l.p, c.p) / l.w + r() * 0.09;
          if (d < bd) {
            bd = d;
            b = j;
          }
        });
        c.land = b;
        c.side = lands[b].side;
        c.h = lands[b].h;
        c.seed = lands[b].seed;
      });
      return o;
    })();
  const chips = [];
  function buildCells() {
    // each cell: rays from its seed out to the nearest wall or the surface
    const t = (1 + Math.sqrt(5)) / 2;
    let v = [
        [-1, t, 0],
        [1, t, 0],
        [-1, -t, 0],
        [1, -t, 0],
        [0, -1, t],
        [0, 1, t],
        [0, -1, -t],
        [0, 1, -t],
        [t, 0, -1],
        [t, 0, 1],
        [-t, 0, -1],
        [-t, 0, 1],
      ].map((a) => {
        const l = Math.hypot(...a);
        return a.map((k) => k / l);
      }),
      f = [
        [0, 11, 5],
        [0, 5, 1],
        [0, 1, 7],
        [0, 7, 10],
        [0, 10, 11],
        [1, 5, 9],
        [5, 11, 4],
        [11, 10, 2],
        [10, 7, 6],
        [7, 1, 8],
        [3, 9, 4],
        [3, 4, 2],
        [3, 2, 6],
        [3, 6, 8],
        [3, 8, 9],
        [4, 9, 5],
        [2, 4, 11],
        [6, 2, 10],
        [8, 6, 7],
        [9, 8, 1],
      ];
    let chipV, chipF;
    for (let s = 0; s < 3; s++) {
      if (s == 1) {
        chipV = v.slice();
        chipF = f;
      }
      const m = {},
        mid = (a, b) => {
          const k = a < b ? a + "_" + b : b + "_" + a;
          if (k in m) return m[k];
          const q = v[a].map((c, i) => c + v[b][i]),
            l = Math.hypot(...q);
          v.push(q.map((c) => c / l));
          return (m[k] = v.length - 1);
        };
      f = f.flatMap(([a, b, c]) => {
        const x = mid(a, b),
          y = mid(b, c),
          z = mid(c, a);
        return [
          [a, x, z],
          [b, y, x],
          [c, z, y],
          [x, y, z],
        ];
      });
    }
    const V = [],
      I = [];
    SD.forEach((c, i) => {
      const a = c.p,
        aa = dot(a, a),
        base = V.length / 3,
        m = [0, 0, 0],
        walls = SD.flatMap((o) => {
          if (o === c) return [];
          const e = o.p.map((q, j) => q - a[j]);
          return [...e, dot(e, e) / 2];
        });
      for (const d of v) {
        const ad = dot(a, d);
        let t = -ad + Math.sqrt(ad * ad + 1 - aa);
        for (let j = 0; j < walls.length; j += 4) {
          const k = d[0] * walls[j] + d[1] * walls[j + 1] + d[2] * walls[j + 2];
          if (k > 1e-6) t = Math.min(t, walls[j + 3] / k);
        }
        for (let j = 0; j < 3; j++) {
          const q = a[j] + d[j] * t;
          V.push(q);
          m[j] += q / v.length;
        }
      }
      c.c = m;
      c.rad = 0.0;
      for (let j = base * 3; j < V.length; j += 3)
        c.rad += Math.hypot(V[j] - m[0], V[j + 1] - m[1], V[j + 2] - m[2]) / v.length;
      for (const q of f) I.push(q[0] + base, q[1] + base, q[2] + base);
      c.off = i * f.length * 3 * 4;
      c.n = f.length * 3;
    });
    vao4 = gl.createVertexArray();
    gl.bindVertexArray(vao4);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(I), gl.STATIC_DRAW);
    const l = gl.getAttribLocation(msh, "a");
    gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0);
    vao5 = gl.createVertexArray();
    gl.bindVertexArray(vao5);
    const at = (n, z, st, o, dv) => {
      const l = gl.getAttribLocation(chp, n);
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, z, gl.FLOAT, false, st, o);
      gl.vertexAttribDivisor(l, dv);
    };
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(chipV.flat()), gl.STATIC_DRAW);
    at("a", 3, 0, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(chipF.flat()), gl.STATIC_DRAW);
    chipN = chipF.length * 3;
    cbuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cbuf);
    gl.bufferData(gl.ARRAY_BUFFER, CB.byteLength, gl.DYNAMIC_DRAW);
    at("i0", 4, 40, 0, 1);
    at("i1", 4, 40, 16, 1);
    at("i2", 2, 40, 32, 1);
    gl.bindVertexArray(null);
  }
  // quaternions [x,y,z,w] and row-major 3x3 matrices
  const qa = (a, t) => {
      const s = Math.sin(t / 2);
      return [a[0] * s, a[1] * s, a[2] * s, Math.cos(t / 2)];
    },
    qm = (a, b) => [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ];
  const qM = ([x, y, z, w]) => [
    1 - 2 * (y * y + z * z),
    2 * (x * y - z * w),
    2 * (x * z + y * w),
    2 * (x * y + z * w),
    1 - 2 * (x * x + z * z),
    2 * (y * z - x * w),
    2 * (x * z - y * w),
    2 * (y * z + x * w),
    1 - 2 * (x * x + y * y),
  ];
  const Mq = (m) => {
    const t = m[0] + m[4] + m[8];
    let q;
    if (t > 0) {
      const s = 2 * Math.sqrt(t + 1);
      q = [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4];
    } else if (m[0] > m[4] && m[0] > m[8]) {
      const s = 2 * Math.sqrt(1 + m[0] - m[4] - m[8]);
      q = [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s];
    } else if (m[4] > m[8]) {
      const s = 2 * Math.sqrt(1 + m[4] - m[0] - m[8]);
      q = [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s];
    } else {
      const s = 2 * Math.sqrt(1 + m[8] - m[0] - m[4]);
      q = [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s];
    }
    return q;
  };
  const slerp = (a, b, t) => {
    let d = a.reduce((s, k, i) => s + k * b[i], 0),
      g = d < 0 ? -1 : 1;
    const q = a.map((k, i) => k * (1 - t) + b[i] * g * t),
      l = Math.hypot(...q);
    return q.map((k) => k / l);
  };
  const mv = (m, v) => [
      m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
      m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
      m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
    ],
    mm = (a, b) =>
      [0, 1, 2].flatMap((i) =>
        [0, 1, 2].map((j) => a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]),
      ),
    mt = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
  const cr = (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ],
    nz = (v) => {
      const l = Math.hypot(...v) || 1;
      return v.map((k) => k / l);
    };
  const bodyM = (Y, t) => {
    const X = nz(cr(Y, [0, 0, 1])),
      Z = cr(X, Y),
      c = Math.cos(t),
      s = Math.sin(t);
    return [...X.map((k, i) => k * c - Z[i] * s), ...Y, ...Z.map((k, i) => k * c + X[i] * s)];
  };
  const N = 3200,
    PB = new Float32Array(N * 8);
  const WS = 1280;
  let skp,
    U6,
    wTex,
    wFb,
    msh,
    U4,
    vao4,
    chp,
    U5,
    vao5,
    cbuf,
    chipN = 0;
  const CB = new Float32Array(1200 * 10);
  let sph, wnd, U3, dTex, dFb, pts, pbuf, U1, U2, vao1, vao2;
  if (gl) {
    const WIND = `#version 300 es
precision highp float;uniform sampler2D wind;uniform float T;out vec4 O;
vec2 vel(vec2 u){vec2 v=(texture(wind,u).rg*255.-128.)/127.*.05;return vec2(v.x/6.28318/max(sin(u.y*3.14159),.15),-v.y/3.14159);}
vec2 back(vec2 u,float t){vec2 p=u;float h=t/8.;for(int i=0;i<8;i++){vec2 k=vel(p);p-=h*vel(p-k*h*.5);}return p-u;}
void main(){vec2 u=gl_FragCoord.xy/vec2(512.,256.);float ph=T/16.+.3*sin(u.x*12.566)*cos(u.y*7.);O=vec4(back(u,(fract(ph)-.5)*16.),back(u,(fract(ph+.5)-.5)*16.))*2.+.5;}`;
    // The driver builds all six programs side by side. Asking about one too early freezes the page until it is done.
    const built = new Map(
      [
        [VS, FS],
        [VS, WIND],
        [PV, PF],
        [VS, SKY],
        [MV, MF],
        [CV, CF],
      ].map(([v, f]) => {
        const P = gl.createProgram(),
          parts = [
            [gl.VERTEX_SHADER, v],
            [gl.FRAGMENT_SHADER, f],
          ].map(([t, src]) => {
            const o = gl.createShader(t);
            gl.shaderSource(o, src);
            gl.compileShader(o);
            gl.attachShader(P, o);
            return o;
          });
        gl.linkProgram(P);
        return [f, { P, parts }];
      }),
    );
    const side = gl.getExtension("KHR_parallel_shader_compile");
    const until = performance.now() + 20000;
    do await pause();
    while (
      side &&
      performance.now() < until &&
      [...built.values()].some((b) => !gl.getProgramParameter(b.P, side.COMPLETION_STATUS_KHR))
    );
    const mk = (v, f) => {
      const { P, parts } = built.get(f);
      if (!gl.getProgramParameter(P, gl.LINK_STATUS))
        console.error(gl.getProgramInfoLog(P), ...parts.map((o) => gl.getShaderInfoLog(o)));
      const u = {},
        n = gl.getProgramParameter(P, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) {
        const m = gl.getActiveUniform(P, i).name;
        u[m.replace("[0]", "")] = gl.getUniformLocation(P, m);
      }
      return [P, u];
    };
    [sph, U1] = mk(VS, FS);
    [wnd, U3] = mk(VS, WIND);
    {
      const f =
        gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float");
      dTex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D, dTex);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        f ? gl.RGBA16F : gl.RGBA8,
        512,
        256,
        0,
        gl.RGBA,
        f ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
        null,
      );
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      dFb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, dFb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dTex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    [pts, U2] = mk(PV, PF);
    vao1 = gl.createVertexArray();
    gl.bindVertexArray(vao1);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    let l = gl.getAttribLocation(sph, "p");
    gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    vao2 = gl.createVertexArray();
    gl.bindVertexArray(vao2);
    pbuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pbuf);
    gl.bufferData(gl.ARRAY_BUFFER, PB.byteLength, gl.DYNAMIC_DRAW);
    for (const [n, o] of [
      ["a", 0],
      ["b", 16],
    ]) {
      l = gl.getAttribLocation(pts, n);
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, o);
    }
    {
      const [a, u] = mk(VS, SKY);
      skp = a;
      U6 = u;
      wTex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, wTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, WS, WS, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      wFb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, wFb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, wTex, 0);
      const rb0 = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb0);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, WS, WS);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(skp);
      gl.uniform1i(U6.earth, 0);
      gl.uniform1i(U6.topo, 2);
      gl.uniform1i(U6.cloud, 8);
      gl.uniform1i(U6.wld, 7);
      gl.uniform1i(U6.emp, 9);
      {
        const t = gl.createTexture();
        gl.activeTexture(gl.TEXTURE9);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          1,
          1,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          new Uint8Array(4),
        );
        hang(asset("throne.png"), true, (m) => {
          gl.activeTexture(gl.TEXTURE9);
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, m);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
            gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
        });
      }
    }
    [msh, U4] = mk(MV, MF);
    [chp, U5] = mk(CV, CF);
    await pause();
    buildCells();
    await pause();
    gl.useProgram(msh);
    gl.uniform1i(U4.dis, 6);
    gl.uniform4fv(
      U4.sd,
      SD.flatMap((c) => [...c.p, c.land]),
    );
    gl.useProgram(sph);
    gl.uniform1i(U1.dis, 6);
    [
      ["day", asset("day.webp"), [14, 60, 86]],
      ["night", asset("night.webp"), [24, 28, 34]],
      ["mapA", asset("relief-a.webp"), [0, 0, 0]],
      ["mapB", asset("relief-b.webp"), [0, 60, 0]],
      ["cloud", asset("cloud.webp"), [0, 0, 0]],
      ["wind", asset("wind.png"), [128, 128, 0]],
      ["skyc", asset("sky-clouds.webp"), [0, 0, 0]],
    ].forEach(([n, src, c], i) => {
      if (n == "skyc") i = 8;
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array(c));
      if (n == "wind") {
        gl.useProgram(wnd);
        gl.uniform1i(U3.wind, i);
        gl.useProgram(sph);
      } else if (n != "skyc") {
        gl.uniform1i(U1[n], i);
        gl.useProgram(msh);
        gl.uniform1i(U4[n], i);
        gl.useProgram(sph);
      }
      hang(src, false, (m) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, m);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      });
    });
  }

  /* ================= physics =================
   Each planet has radius 1 and GM = 1, so escape speed is sqrt(2). */
  const fx = $("fx"),
    x = fx.getContext("2d");
  let W = 0,
    Hh = 0,
    dpr = 1,
    q = 1,
    tall = false;
  const setRes = () => {
    const s = Math.min(dpr, 2) * q;
    glc.width = (W * s) | 0;
    glc.height = (Hh * s) | 0;
  };
  const size = () => {
    const s = $("stage");
    W = s.clientWidth;
    Hh = s.clientHeight;
    tall = W < Hh * 0.8;
    dpr = Math.min(devicePixelRatio || 1, 2);
    fx.width = W * dpr;
    fx.height = Hh * dpr;
    setRes();
  };
  const ro = new ResizeObserver(size);
  ro.observe($("stage"));
  size();
  const P = Array.from({ length: N }, () => ({
    on: 0,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    s: 0,
    t: 0,
    age: 0,
    seed: Math.random(),
    rot: 0,
    vr: 0,
    ring: 0,
    rr: 0,
    big: 0,
  }));
  let head = 0;
  const add = (o) => {
    for (let i = 0; i < 60; i++) {
      head = (head + 1) % N;
      if (!P[head].on || (!P[head].ring && !P[head].big && i > 8)) break;
    }
    const p = P[head];
    Object.assign(
      p,
      {
        on: 1,
        age: 0,
        ring: 0,
        big: 0,
        t: 0,
        seed: Math.random(),
        rot: rnd(6),
        vr: rnd(2.5, -2.5),
        s: 0.01,
      },
      o,
    );
    return p;
  };
  const im = Array.from({ length: 12 }, () => ({ n: [0, 0, 1], t: 0, z: 0 }));
  let imA = 0,
    imB = 0;
  let p = 0,
    h = 0,
    world = 0,
    slow = 1,
    hot = -1,
    spin = 0;
  // spin axes; the merged world turns in the plane of its ring, quickly at first: the impact leaves it spinning
  const AX = [
    [-0.33, 0.92, 0.21],
    [0.22, 0.96, 0.17],
  ].map((a) => {
    const l = Math.hypot(...a);
    return a.map((k) => k / l);
  });
  const axisM = () => {
    if (tall) return AX[1];
    const [u, v] = plane(),
      n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
      l = Math.hypot(...n) * Math.sign(n[1]);
    return n.map((k) => k / l);
  };
  const turn = (dt) => {
    const w = (phase == "approach" || phase == "fall" ? 0.05 : 0) * dt;
    spin += w;
    im.forEach((m, i) => {
      const a = AX[i < 6 ? 0 : 1],
        n = m.n,
        c = Math.cos(w),
        s = Math.sin(w),
        d = (a[0] * n[0] + a[1] * n[1] + a[2] * n[2]) * (1 - c);
      m.n = [
        n[0] * c + (a[1] * n[2] - a[2] * n[1]) * s + a[0] * d,
        n[1] * c + (a[2] * n[0] - a[0] * n[2]) * s + a[1] * d,
        n[2] * c + (a[0] * n[1] - a[1] * n[0]) * s + a[2] * d,
      ];
    });
  };
  let post = 0,
    fin = 0,
    ft = 0,
    lava = 0,
    lift = 1,
    cutT = 9,
    dn = 0,
    phase = "approach",
    D = 1.42,
    V = 0,
    phi = 0,
    om = 0,
    heat = 0,
    cool = 0,
    wob = 0,
    wv = 0,
    flash = 0,
    since = 0,
    zoom = 0,
    spawn = 0,
    rb = 0,
    jolt = 0,
    F = [0, 0, 0, 1],
    TAm = [1, 0, 0, 0, 1, 0, 0, 0, 1],
    TBm = TAm,
    shards = [];
  if (reduce) {
    phase = "done";
    D = 0;
    cool = 1;
    rb = 1;
    zoom = 1;
    since = 20;
  }
  // the orbital plane: the pair starts side by side, then swings through depth as it merges
  const plane = () =>
    tall
      ? [
          [0, 1, 0],
          [0.42, 0, 0.907],
        ]
      : [
          [0.99, 0.14, 0],
          [-0.05, 0.33, 0.943],
        ];
  let ax = [1, 0, 0];
  const setAx = () => {
    const [u, v] = plane(),
      c = Math.cos(phi),
      s = Math.sin(phi);
    ax = [0, 1, 2].map((i) => (u[i] * c + v[i] * s) * (tall ? -1 : 1));
  };
  const CUT = 0.42,
    near = () => 1;
  /* ---- the quake: once the scroll reaches it, it plays by the clock, once. Scrolling cannot push the stones about ---- */
  const QP = 0.26,
    QE = 5.6,
    BIG = 3,
    sAt = (v) => 1.03 * Math.pow(cl(v / CUT), 1.35);
  let qt = -1,
    qs0 = 0,
    qskip = false;
  // where on the limb it lets go (dx), when, how long it falls, where it lands (x, depth below the horizon), size far and near
  const SLW = [
      [-0.16, 1.75, 1.15, -0.1, 0.012, 0.021, 0.032],
      [0.2, 2.15, 1.2, 0.47, 0.04, 0.024, 0.056],
      [0.03, 2.65, 1.35, 0.215, 0.112, 0.031, 0.118],
      [-0.3, 1.95, 1.0, -0.42, 0.01, 0.009, 0.012],
      [0.1, 2.45, 1.05, 0.13, 0.026, 0.01, 0.017],
      [-0.06, 3.1, 1.0, 0.02, 0.05, 0.01, 0.021],
      [0.28, 3.0, 1.05, 0.6, 0.075, 0.011, 0.028],
      [-0.22, 3.35, 1.0, -0.52, 0.06, 0.009, 0.02],
    ],
    SLT = [
      [-0.2, 1.75, 1.15, -0.15, 0.014, 0.015, 0.024],
      [0.2, 2.15, 1.2, 0.16, 0.042, 0.017, 0.036],
      [0.02, 2.65, 1.35, 0.105, 0.15, 0.021, 0.066],
      [-0.3, 1.95, 1.0, -0.19, 0.012, 0.007, 0.01],
      [0.1, 2.45, 1.05, 0.06, 0.026, 0.008, 0.012],
      [-0.06, 3.1, 1.0, -0.06, 0.045, 0.008, 0.013],
      [0.24, 3.0, 1.05, 0.2, 0.095, 0.008, 0.017],
      [-0.14, 3.35, 1.0, -0.16, 0.125, 0.008, 0.018],
    ];
  const SLB = () => (W / Hh < 1 ? SLT : SLW),
    qS = (t) => qs0 + (0.95 - qs0) * Math.pow(cl(t / QE), 2.7),
    limb = (s, dx) => {
      const a = W / Hh,
        R = mix(0.16, 1.16, s) * mix(0.72, 1, ss(0.5, 1.5, a));
      return [
        mix(0.18, 0.14, s) * a * 0.5 + dx * R * Math.min(1, a / 1.2),
        mix(0.52, -0.035, s) +
          R -
          R * Math.sqrt(1 - Math.min(0.9, (dx * Math.min(1, a / 1.2)) ** 2)),
      ];
    };
  const qImp = (i) => {
    const q = SLB()[i];
    return qt - q[1] - q[2];
  };
  // each blow is a jolt that rings and dies; the rumble under it grows until the last one lands
  function qShake() {
    if (qt < 0) return [0, 0];
    let a = 0.0011 * ss(0, 1.4, qt) + 0.0022 * ss(1.4, 3.8, qt),
      x0 = 0,
      y0 = 0;
    SLB().forEach((q, i) => {
      const e = qImp(i);
      if (e > 0) {
        const m = [0.007, 0.012, 0.03, 0.002, 0.003, 0.003, 0.004, 0.003][i],
          k = m * Math.exp(-e * (i == 2 ? 2.3 : 3.6));
        y0 += k * Math.cos(e * 41);
        x0 += k * 0.55 * Math.sin(e * 33 + i);
        a += k * 0.12;
      }
    });
    return [
      x0 + a * Math.sin(qt * 71) + a * 0.6 * Math.sin(qt * 113 + 1),
      y0 + a * Math.sin(qt * 83 + 2) + a * 0.6 * Math.cos(qt * 127),
    ];
  }
  const Q1 = new Float32Array(32),
    Q2 = new Float32Array(32),
    Q3 = new Float32Array(32);
  function qState(s) {
    Q1.fill(0);
    Q2.fill(0);
    Q3.fill(0);
    if (qt < 0) return;
    const k = Math.min(1, W / Hh / 1.5);
    SLB().forEach((q, i) => {
      const [dx, tr, tf, lx, dep, s0, s1] = q,
        t = qt - tr;
      if (t < -0.05) return;
      const L = limb(s, dx),
        j = i * 4,
        X = lx * (W / Hh < 1 ? 1 : Math.max(0.62, k));
      Q3[j] = L[0];
      Q3[j + 1] = L[1] + s0 * 0.55;
      Q3[j + 2] = s0 * 1.12;
      Q3[j + 3] = ss(-0.05, 0.22, t);
      if (t < 0) return;
      const A = limb(qS(tr), dx),
        u = cl(t / tf),
        e = u * u,
        hit = t - tf,
        near = mix(1, e, 0.75),
        yb = -dep,
        sink = hit > 0 ? 1 - Math.exp(-hit * 5) : 0,
        sz = mix(s0, s1, e);
      Q1[j] = mix(A[0], X, mix(u, e, 0.6));
      Q1[j + 1] = mix(A[1] + s0 * 0.55, yb + s1 * 0.42, e) - sink * s1 * 0.2;
      Q1[j + 2] = sz;
      Q1[j + 3] = yb;
      const r0 = 3.14 + (i % 2 ? 0.3 : -0.25),
        r1 = r0 + (i % 2 ? 1 : -1) * (i < BIG ? 0.62 : 2.3);
      Q2[j] = mix(r0, r1, Math.pow(u, 1.4)) + (hit > 0 ? (i % 2 ? 0.1 : -0.12) * sink : 0);
      Q2[j + 1] = -0.3 + (0.3 * ((i * 37) % 10)) / 10 - u * 0.28;
      Q2[j + 2] = hit > 0 ? hit : -1;
      Q2[j + 3] = e * (1 - ss(0, 0.8, hit));
    });
  }
  // grit off the limb, and what each blow throws: water and splinters on plain ballistic arcs
  function qGrit(hz, sh) {
    if (qt < 0) return;
    const h = (a, b) => {
        const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5;
        return s - Math.floor(s);
      },
      P = (px, py) => [W / 2 + (px - sh[0]) * Hh, Hh * (1 - hz) - (py - sh[1]) * Hh],
      bit = (px, py, r, a, i, al) => {
        const n = 5 + (i % 3),
          v = [];
        for (let j = 0; j < n; j++) {
          const b = a + (j / n) * 6.283,
            q = r * (0.62 + 0.6 * h(i, j + 20));
          v.push([px + Math.cos(b) * q, py + Math.sin(b) * q * 0.86]);
        }
        x.globalAlpha = al;
        x.fillStyle = "#1d1517";
        x.beginPath();
        v.forEach((q, j) => x[j ? "lineTo" : "moveTo"](q[0], q[1]));
        x.fill();
        if (r > 1.1) {
          x.fillStyle = "#8b6552";
          x.beginPath();
          x.moveTo(px - r * 0.08, py + r * 0.06);
          v.forEach((q) => {
            if (q[0] < px + r * 0.25) x.lineTo(q[0], q[1]);
          });
          x.fill();
        }
      };
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (let i = 0; i < 90; i++) {
      const t = qt - (0.7 + 3.6 * h(i, 1)),
        tf = 0.9 + 0.35 * h(i, 2);
      if (t < 0 || t > tf) continue;
      const dx = (h(i, 3) - 0.5) * 0.72,
        A = limb(qS(qt - t), dx),
        u = t / tf,
        yb = -0.004 - 0.085 * h(i, 4) ** 2,
        q = P(A[0] + (h(i, 5) - 0.5) * 0.1 * u, mix(A[1], yb, u * u));
      bit(
        q[0],
        q[1],
        Hh * (0.0011 + 0.0036 * h(i, 6) ** 3) * (1 + u * 0.8),
        qt * (h(i, 7) - 0.5) * 9,
        i,
        Math.min(1, t * 6),
      );
    }
    SLB().forEach((q, k) => {
      const e = qImp(k);
      if (e < 0 || e > 2.4) return;
      const sz = q[6],
        X = Q1[k * 4],
        yb = -q[4],
        n = k < BIG ? (k == 2 ? 150 : 80) : 22;
      for (let i = 0; i < n; i++) {
        const a = h(i, k + 1) * 6.283,
          sp = 0.25 + 0.75 * h(i, k + 2),
          up = Math.sqrt(sz) * (1.35 + 1.75 * h(i, k + 3)) * (k < BIG ? 1 : 0.7),
          g = 2.5,
          z = Math.sin(a) * sp * sz * 0.55 * e * 2,
          px = X + Math.cos(a) * (sz * 0.45 + sp * Math.sqrt(sz) * 1.05 * e),
          py = yb - z * 0.4 + up * e - g * e * e;
        if (py < yb - z * 0.4 - 0.004) continue;
        const w = P(px, py);
        if (i % 6 == 0) {
          bit(
            w[0],
            w[1],
            Hh * sz * (0.022 + 0.05 * h(i, k + 4)),
            e * (h(i, k + 5) - 0.5) * 16,
            i,
            1,
          );
        } else {
          const w2 = P(px - Math.cos(a) * sp * Math.sqrt(sz) * 0.03, py - (up - 2 * g * e) * 0.022);
          x.globalAlpha = 0.85 * Math.exp(-e * 0.8) * (0.4 + 0.6 * h(i, k + 6));
          x.strokeStyle = i % 3 ? "#e6bda4" : "#fff0e2";
          x.lineWidth = Math.max(0.7, Hh * sz * (0.008 + 0.018 * h(i, k + 7)));
          x.lineCap = "round";
          x.beginPath();
          x.moveTo(w[0], w[1]);
          x.lineTo(w2[0], w2[1]);
          x.stroke();
        }
      }
    });
    x.globalAlpha = 1;
  }
  const qHop = () => {
    if (qt < 0) return 0;
    let y = 0;
    for (const [i, v] of [
      [1, 0.1],
      [2, 0.34],
    ]) {
      const e = qImp(i) - 0.05;
      if (e > 0) y = Math.max(y, v * e - 1.1 * e * e);
    }
    return y;
  };

  // tidal stress falls with the cube of distance; equal bodies start shedding near the Roche limit (centres 2.44 radii apart)
  const tidal = () => Math.min(1.15, (1.22 / Math.max(D, 0.6)) ** 3),
    sunNow = () => {
      const a = tall ? [0.3, -0.85, 0.28] : [0.86, 0.33, 0.16],
        b = [-0.7, 0.36, 0.62],
        t = ss(0.1, 0.9, zoom),
        v = a.map((k, i) => mix(k, b[i], t));
      v[2] += Math.sin(t * Math.PI) * 0.8;
      const l = Math.hypot(...v);
      return v.map((k) => k / l);
    };
  const Rad = () => mix(1.26, 1, ss(0, 1, D));
  function strike(side, n, z) {
    const i = side < 0 ? imA++ % 6 : 6 + (imB++ % 6);
    im[i] = { n, t: 0, z };
  }
  function ejecta(px, py, pz, n, count, sp, t, s) {
    for (let i = 0; i < count; i++) {
      const d = [n[0] + rnd(0.9, -0.9), n[1] + rnd(0.9, -0.9), n[2] + rnd(0.9, -0.9)],
        l = Math.hypot(...d) || 1,
        v = sp * rnd(1.2, 0.35);
      add({
        x: px + n[0] * 0.02,
        y: py + n[1] * 0.02,
        z: pz + n[2] * 0.02,
        vx: (d[0] / l) * v,
        vy: (d[1] / l) * v,
        vz: (d[2] / l) * v,
        s: s * rnd(1, 0.3),
        t: t * rnd(1, 0.6),
      });
    }
  }
  function launch(big) {
    // a slab breaks off the facing side of one world and is pulled over to the other
    const sd = Math.random() < 0.5 ? -1 : 1,
      f = ax.map((v) => -sd * v),
      a = [0, 0, 0].map(() => rnd(1, -1)),
      k = big ? 0.55 : 0.85;
    let n = f.map((v, i) => v + a[i] * k);
    n[2] += 0.22;
    const l = Math.hypot(...n);
    n = n.map((v) => v / l);
    const v = big ? rnd(1.12, 0.86) : rnd(1.05, 0.35),
      t = [rnd(0.5, -0.5), rnd(0.7, -0.7), rnd(0.35, -0.1)];
    add({
      x: ax[0] * sd * D + n[0] * 1.01,
      y: ax[1] * sd * D + n[1] * 1.01,
      z: ax[2] * sd * D + n[2] * 1.01,
      vx: n[0] * v + t[0] * 0.3,
      vy: n[1] * v + t[1] * 0.3,
      vz: n[2] * v + t[2] * 0.3,
      s: big ? rnd(0.07, 0.03) : rnd(0.013, 0.003),
      t: big ? 0.42 : rnd(0.35, 0),
      big: big ? 1 : 0,
    });
    if (big)
      ejecta(
        ax[0] * sd * D + n[0],
        ax[1] * sd * D + n[1],
        ax[2] * sd * D + n[2],
        n,
        7,
        0.6,
        0.7,
        0.009,
      );
  }
  // slot frame at the moment of impact: x points from the first world to the second; the second is turned half a turn so both break from the contact point outward
  function slots() {
    const X = [...ax],
      Y = nz(
        [-X[1] * X[0], 1 - X[1] * X[1], -X[1] * X[2]].map((k, i) =>
          Math.abs(X[1]) > 0.95 ? [0, 0, 1][i] : k,
        ),
      ),
      Z = cr(X, Y),
      S = [0, 1, 2].flatMap((i) => [X[i], Y[i], Z[i]]),
      SR = mm(S, [-1, 0, 0, 0, 1, 0, 0, 0, -1]);
    TAm = mm(bodyM(AX[0], spin), S);
    TBm = mm(bodyM(AX[1], spin), SR);
    F = Mq(S);
    return [S, SR];
  }
  function contact() {
    // far above the energy that binds them: both bodies are blown to pieces
    phase = "break";
    since = 0;
    flash = 0.9;
    rb = 0;
    jolt = 0;
    for (const i of im) i.z = 0;
    const vs = Math.max(0.7, -V);
    for (let i = 0; i < 1500; i++) seamShot(4.2, 0.8);
    const [S, SR] = slots();
    shards = [];
    chips.length = 0;
    for (const sd of [0, 1]) {
      const M = sd ? SR : S,
        o = ax.map((k) => k * (sd ? D : -D)),
        q = Mq(M);
      SD.forEach((c, i) => {
        const l = mv(M, c.c),
          x = l.map((k, j) => k + o[j]),
          d = Math.hypot(...x);
        shards.push({
          i,
          sd,
          keep: c.side == sd,
          x,
          v: ax.map((k) => k * (sd ? -vs : vs) * 0.55),
          q: [...q],
          w: [0, 0, 0],
          rel: d / 3.6,
          pop: d / 3.6 + rnd(1.1, 0.12),
          free: false,
          u: 0,
          s: 1,
          ord: 0,
          rad: c.rad,
        });
      });
    }
    // pieces of other worlds, already adrift far outside the view
    SD.forEach((c, i) => {
      if (c.side < 2) return;
      const a = rnd(6.283),
        d = rnd(9.5, 7);
      shards.push({
        i,
        sd: c.side,
        keep: true,
        x: [Math.cos(a) * d, Math.sin(a) * d * 0.8, rnd(1.5, -3)],
        v: [0, 0, 0],
        q: nz([rnd(1, -1), rnd(1, -1), rnd(1, -1), rnd(1, -1)]),
        w: [0, 0, 0].map(() => rnd(0.8, -0.8)),
        rel: 0,
        free: true,
        far: true,
        u: 0,
        s: 1,
        ord: 0,
        rad: c.rad,
      });
    });
    order();
    D = 0;
    V = 0;
  }
  // the core goes back first, then the crust from the south pole up, the lands from elsewhere mixed in
  function order() {
    shards
      .filter((k) => k.keep)
      .sort((a, b) => {
        const f = (k) => {
          const c = SD[k.i].c,
            l = Math.hypot(...c);
          return l < 0.5 ? l - 9 : c[1] + SD[k.i].seed * 0.9;
        };
        return f(a) - f(b);
      })
      .forEach((k, i, a) => (k.ord = (i / a.length) * 0.68));
  }
  const tall2 = (k) => 1.26 * (1 + (SD[k.i].h - 0.45) * 0.095 * lift); // plates sit at uneven heights, so their edges show as cliffs
  function seat(a) {
    const sc = tall2(a);
    a.x = mv(qM(F), SD[a.i].c).map((k) => k * sc);
    a.q = F;
    a.s = sc * 0.985;
  }
  function chip(x, v, s, t) {
    if (chips.length >= (tall ? 600 : 1100)) return;
    chips.push({
      x: [...x],
      v,
      s,
      s0: s,
      q: nz([rnd(1, -1), rnd(1, -1), rnd(1, -1), rnd(1, -1)]),
      w: [rnd(1, -1), rnd(1, -1), rnd(1, -1)],
      sp: rnd(5, 1),
      id: Math.random(),
      t,
      ring: Math.random() < 0.42,
      rr: Math.random() < 0.68 ? rnd(2.15, 1.7) : rnd(2.75, 2.3),
    });
  }
  function chipStep(dt) {
    const A = axisM(),
      n = tall
        ? (() => {
            const [u, v] = plane();
            return nz(cr(u, v));
          })()
        : A,
      sg = (() => {
        const [u, v] = plane();
        return dot(cr(u, v), n) < 0 ? -1 : 1;
      })(),
      loose = phase == "break",
      pull = loose ? ss(0.02, 0.7, rb) : 1;
    for (let i = chips.length - 1; i >= 0; i--) {
      const a = chips[i];
      a.t *= Math.exp(-dt * 0.5);
      a.q = qm(qa(nz(a.w), a.sp * dt * (a.ring ? mix(0.35, 1, calm()) : 1)), a.q);
      a.sp *= Math.exp(-dt * 0.1);
      if (pull > 0) {
        const h = dot(a.x, n),
          r = a.x.map((k, j) => k - h * n[j]),
          l = Math.hypot(...r) || 1,
          e = r.map((k) => k / l);
        if (a.ring) {
          const tv = cr(n, e).map(
              (k, j) =>
                k * sg * calm() * Math.sqrt(1 / l) * 1.2 + e[j] * (a.rr - l) * 1.1 - n[j] * h * 2.2,
            ),
            k = Math.min(1, pull * 2.6 * dt);
          a.v = a.v.map((v, j) => v + (tv[j] - v) * k);
          a.s = Math.min(a.s, mix(a.s, Math.min(a.s0, 0.034), dt));
        } else {
          const L = Math.hypot(...a.x) || 1;
          a.v = a.v.map((v, j) => v * (1 - dt * 0.8 * pull) - (a.x[j] / L) * dt * 5 * pull);
          if (L < 1.15 || !loose) {
            a.s -= dt * 0.3;
            if (a.s <= 0) {
              chips.splice(i, 1);
              continue;
            }
          }
        }
      }
      if (!(a.ring && pull > 0.3)) {
        const k = Math.exp(-dt * 0.42);
        a.v = a.v.map((v) => v * k);
      }
      a.x = a.x.map((k, j) => k + a.v[j] * dt);
    }
  }
  function shardStep(dt) {
    const slot = qM(F),
      A = axisM();
    if (rb > 0.3) {
      const k = Math.exp(-dt * 2.6);
      for (const a of shards)
        if (a.v && !a.p0) {
          a.v = a.v.map((q) => q * k);
          if (a.w) a.w = a.w.map((q) => q * k);
        }
    }
    // the blast spends itself, then the pull wins: slowly at first, faster as the mass gathers
    if (since > 2.4) {
      const b0 = rb;
      rb = Math.min(
        1,
        rb +
          dt *
            (rb < 0.3
              ? 0.055
              : rb < 0.345
                ? 0.026
                : mix(0.036, 0.045, ss(0.345, 0.45, rb)) + 0.05 * ss(0.86, 0.93, rb)),
      );
      if (b0 < 0.3 && rb >= 0.3) {
        jolt = 1;
        flash = 0.12;
      }
    }
    for (let z = shards.length - 1; z >= 0; z--) {
      const a = shards[z];
      if (!a.free && since > a.rel) {
        a.free = true;
        const d = Math.hypot(...a.x) || 0.1,
          sp = rnd(3.9, 1.5) * (1.25 - 0.25 * Math.min(1, d));
        a.v = a.x.map((k, j) => a.v[j] * 0.4 + (k / d) * sp + rnd(0.9, -0.9));
        a.w = [0, 0, 0].map(() => rnd(3.4, -3.4) / (0.5 + a.rad * 2));
        for (let e = 0; e < 8; e++)
          add({
            x: a.x[0] + rnd(0.1, -0.1),
            y: a.x[1] + rnd(0.1, -0.1),
            z: a.x[2] + rnd(0.1, -0.1),
            vx: a.v[0] * rnd(1.5, 0.4) + rnd(0.5, -0.5),
            vy: a.v[1] * rnd(1.5, 0.4) + rnd(0.5, -0.5),
            vz: a.v[2] + rnd(0.5, -0.5),
            s: rnd(0.014, 0.003),
            t: rnd(1, 0.4),
            ring: Math.random() < 0.4 ? 1 : 0,
            rr: Math.random() < 0.68 ? rnd(2.15, 1.66) : rnd(2.75, 2.28),
          });
        for (let e = 0; e < 3; e++)
          chip(
            a.x.map((k) => k + rnd(0.15, -0.15)),
            a.v.map((k) => k * rnd(1.35, 0.5) + rnd(0.9, -0.9)),
            rnd(0.07, 0.02),
            rnd(0.9, 0.3),
          );
      }
      // pieces with no slot waiting for them burst again in flight
      if (!a.keep && since > a.pop) {
        for (let e = 0; e < 7; e++)
          chip(
            a.x.map((k) => k + rnd(a.rad, -a.rad) * 0.7),
            a.v.map((k) => k * rnd(1.15, 0.75) + rnd(1, -1)),
            rnd(a.rad * 0.42, 0.03),
            rnd(0.8, 0.2),
          );
        for (let e = 0; e < 12; e++)
          add({
            x: a.x[0] + rnd(0.2, -0.2),
            y: a.x[1] + rnd(0.2, -0.2),
            z: a.x[2] + rnd(0.2, -0.2),
            vx: a.v[0] + rnd(0.8, -0.8),
            vy: a.v[1] + rnd(0.8, -0.8),
            vz: a.v[2] + rnd(0.8, -0.8),
            s: rnd(0.01, 0.003),
            t: rnd(1, 0.6),
            ring: Math.random() < 0.5 ? 1 : 0,
            rr: rnd(2.7, 1.66),
          });
        shards.splice(z, 1);
        continue;
      }
      if (a.keep && rb > a.ord && rb > 0) {
        if (a.hit) {
          seat(a);
          continue;
        }
        if (!a.p0) {
          a.p0 = [...a.x];
          a.q0 = [...a.q];
        }
        a.u = Math.min(1, (rb - a.ord) / 0.32);
        // falls in ever faster and slams home
        const e = Math.pow(ss(0, 1, a.u), 1.25),
          sc = tall2(a),
          t = mv(slot, SD[a.i].c).map((k) => k * sc),
          w = a.u * a.u * (1.5 + SD[a.i].seed * 1.3),
          h = dot(a.p0, A) * ss(0, 0.8, a.u) * 0.75,
          o = mv(
            qM(qa(A, w)),
            a.p0.map((k, j) => k - A[j] * h),
          );
        a.x = o.map((k, j) => mix(k, t[j], e));
        a.q = slerp(a.q0, F, ss(0, 0.92, a.u));
        a.s = mix(1, sc * 0.985, e);
        if (a.u == 1) {
          a.hit = since;
          seat(a);
          const c = a.x,
            l = Math.hypot(...c);
          if (l > 0.6) {
            jolt = Math.min(0.5, jolt + 0.1);
            for (let e = 0; e < 9; e++)
              add({
                x: (c[0] * 1.3) / l,
                y: (c[1] * 1.3) / l,
                z: (c[2] * 1.3) / l,
                vx: (c[0] / l) * rnd(1, 0.3) + rnd(0.7, -0.7),
                vy: (c[1] / l) * rnd(1, 0.3) + rnd(0.7, -0.7),
                vz: (c[2] / l) * 0.6 + rnd(0.7, -0.7),
                s: rnd(0.009, 0.003),
                t: rnd(1, 0.6),
                ring: Math.random() < 0.5 ? 1 : 0,
                rr: rnd(2.7, 1.66),
              });
          }
        }
        continue;
      }
      if (a.free) {
        const dr = Math.exp(-dt * (a.far ? 0 : 0.42));
        a.v = a.v.map((v) => v * dr);
        const W = Math.hypot(...a.w);
        if (W > 0.01)
          a.q = qm(
            qa(
              a.w.map((k) => k / W),
              W * dt,
            ),
            a.q,
          );
        a.w = a.w.map((k) => k * Math.exp(-dt * 0.15));
      }
      a.x = a.x.map((k, j) => k + a.v[j] * dt);
    }
    // shards that touch shove each other apart
    for (let i = 0; i < shards.length; i++) {
      const a = shards[i];
      if (!a.free || a.u || a.far) continue;
      for (let j = i + 1; j < shards.length; j++) {
        const b = shards[j];
        if (!b.free || b.u || b.far) continue;
        const X = a.x[0] - b.x[0],
          Y = a.x[1] - b.x[1],
          Z = a.x[2] - b.x[2],
          l = Math.hypot(X, Y, Z) || 0.01,
          m = (a.rad + b.rad) * 0.95 - l;
        if (m > 0) {
          const f = (m * dt * 5) / l,
            A3 = b.rad ** 3 / (a.rad ** 3 + b.rad ** 3);
          a.v[0] += X * f * A3;
          a.v[1] += Y * f * A3;
          a.v[2] += Z * f * A3;
          b.v[0] -= X * f * (1 - A3);
          b.v[1] -= Y * f * (1 - A3);
          b.v[2] -= Z * f * (1 - A3);
        }
      }
    }
    if (rb >= 1) {
      phase = "forge";
      ft = 0;
      flash = 0.16;
      jolt = 1;
    }
  }
  function seamShot(lo, hi) {
    const [u, v] = plane(),
      R = Math.sqrt(Math.max(0.02, 1 - D * D)) + 0.05,
      a = rnd(6.283);
    let e1 = [-ax[1], ax[0], 0],
      l = Math.hypot(...e1) || 1;
    e1 = e1.map((k) => k / l);
    const e2 = [
      ax[1] * e1[2] - ax[2] * e1[1],
      ax[2] * e1[0] - ax[0] * e1[2],
      ax[0] * e1[1] - ax[1] * e1[0],
    ];
    const c = Math.cos(a),
      s = Math.sin(a),
      o = [0, 1, 2].map((i) => e1[i] * c + e2[i] * s),
      sp = rnd(hi, lo),
      j = () => rnd(0.34, -0.34),
      ring = Math.random() < 0.7;
    add({
      x: o[0] * R,
      y: o[1] * R,
      z: o[2] * R,
      vx: o[0] * sp + j(),
      vy: o[1] * sp + j(),
      vz: o[2] * sp + j(),
      s: Math.random() < 0.05 ? rnd(0.035, 0.016) : rnd(0.011, 0.003),
      t: rnd(1, 0.5),
      ring: ring ? 1 : 0,
      rr: Math.random() < 0.68 ? rnd(2.15, 1.66) : rnd(2.75, 2.28),
    });
  }
  const calm = () => mix(1, 0.13, ss(0, 0.55, cool));
  function reset() {
    qt = -1;
    qskip = false;
    fin = ft = lava = dn = 0;
    lift = 1;
    for (const o of P) o.on = 0;
    for (const i of im) i.z = 0;
    phase = "approach";
    D = 1.42;
    V = om = heat = cool = wob = wv = flash = since = zoom = 0;
    phi = 0;
    rb = 0;
    jolt = 0;
    shards = [];
    chips.length = 0;
  }

  function step(dt) {
    const nr = near();
    setAx();
    for (const i of im) i.t += dt;
    flash *= Math.exp(-dt * 3.4);
    if (phase == "approach") {
      D = 1.42;
      if (qt < 0) {
        if (qskip && p > CUT) qt = QE;
        else if (p > QP) {
          qt = 0;
          qs0 = sAt(Math.min(p, QP + 0.02));
        }
      } else qt += dt;
      if (qt >= QE) {
        phase = "fall";
        V = -0.08;
        cutT = 0;
        qskip = false;
      }
    }
    cutT += dt;
    if (phase == "fall") {
      V -= dt * (1 / (4 * D * D)) * 1.35;
      om = mix(om, 0.5, dt * 1.4);
      D += V * dt;
      phi += om * dt;
      if (Math.random() < dt * 60) launch(Math.random() < 0.12);
      if (D <= 1.0) contact();
    }
    if (phase != "approach" && phase != "fall") {
      since += dt;
      zoom = ss(0.05, 2.2, since);
      F = qm(qa(axisM(), dt * mix(0.085, 0.022, ss(0, 0.55, cool))), F);
      jolt *= Math.exp(-dt * 5);
      chipStep(dt);
      // the last piece is home: melt rises for a moment, holds, then drains and the lands stand up out of it
      if (phase != "break" && ft < 9) {
        ft += dt;
        lava = ss(0, 1.7, ft) * (1 - ss(3.1, 7.2, ft));
        lift = 1 - 0.85 * ss(0.1, 1.5, ft) * (1 - ss(3.4, 6.6, ft));
        if (phase == "forge" && ft > 5.4) {
          phase = "heal";
          cool = 0.002;
        }
      }
      if (lava > 0.02)
        for (const c of chips) {
          const l = Math.hypot(...c.x);
          c.t = Math.max(c.t, lava * 0.62 * Math.exp(-(l - 1.4) * 1.1));
        }
      if (phase == "break") shardStep(dt);
      else for (const a of shards) seat(a);
      if (phase == "heal" || phase == "done")
        if (phase == "heal") {
          cool = Math.min(1, cool + dt / (cool > 0.12 && cool < 0.4 ? 10 : 3.4));
          if (cool == 1) phase = "done";
        }
    }
    // debris: gravity of both bodies, integrated in two sub-steps
    const pre0 = phase == "approach" || phase == "fall",
      r = Rad(),
      loose = phase == "break",
      gm = loose ? mix(0.06, 1, ss(0.5, 1, rb)) : 1,
      [u, v] = plane(),
      nx = u[1] * v[2] - u[2] * v[1],
      ny = u[2] * v[0] - u[0] * v[2],
      nz = u[0] * v[1] - u[1] * v[0],
      settle = loose ? ss(0.02, 0.6, rb) : pre0 ? 0 : 1,
      cm = calm();
    for (let e = 0; e < 2; e++) {
      const d = dt / 2;
      for (const o of P) {
        if (!o.on) continue;
        o.age += d;
        o.rot += o.vr * d;
        let gx = 0,
          gy = 0,
          gz = 0,
          dead = false;
        for (let i = -1; i < 2; i += 2) {
          const X = ax[0] * i * D - o.x,
            Y = ax[1] * i * D - o.y,
            Z = ax[2] * i * D - o.z,
            l = Math.hypot(X, Y, Z),
            k = gm / Math.max(0.3, l * l * l);
          gx += X * k;
          gy += Y * k;
          gz += Z * k;
          if (l < r && (!loose || rb > 0.85) && o.age > (o.ring ? 1.5 : 0.12)) {
            dead = true;
            const n = [-X / l, -Y / l, -Z / l];
            if (o.big && pre0) {
              strike(i, n, 0.018 + o.s * 0.85);
              ejecta(o.x, o.y, o.z, n, 26, 0.95, 1, 0.011);
            }
            break;
          }
          if (l < r * 1.1 && o.big) o.t = Math.min(1.15, o.t + d * 5);
        }
        if (dead) {
          o.on = 0;
          continue;
        }
        {
          const g = o.ring ? d * cm * cm : d;
          o.vx += gx * g;
          o.vy += gy * g;
          o.vz += gz * g;
        }
        if (o.ring && settle > 0) {
          const n = o.x * nx + o.y * ny + o.z * nz,
            X = o.x - n * nx,
            Y = o.y - n * ny,
            Z = o.z - n * nz,
            l = Math.hypot(X, Y, Z) || 1,
            vc = cm * Math.sqrt(2 / l),
            rr = (o.rr - l) * 0.9,
            tx = ((ny * Z - nz * Y) / l) * vc + (X / l) * rr - n * nx * 2.2,
            ty = ((nz * X - nx * Z) / l) * vc + (Y / l) * rr - n * ny * 2.2,
            tz = ((nx * Y - ny * X) / l) * vc + (Z / l) * rr - n * nz * 2.2,
            k = settle * 2.4 * d;
          o.vx += (tx - o.vx) * k;
          o.vy += (ty - o.vy) * k;
          o.vz += (tz - o.vz) * k;
        }
        if (loose && !(o.ring && settle > 0.3)) {
          const k = Math.exp(-d * 0.45);
          o.vx *= k;
          o.vy *= k;
          o.vz *= k;
        }
        o.x += o.vx * d;
        o.y += o.vy * d;
        o.z += o.vz * d;
        o.t *= Math.exp(-d * (o.big ? 0.12 : o.s > 0.013 ? 0.35 : 0.6));
        if (o.big && o.age > 0.1 && Math.random() < d * 26)
          add({
            x: o.x,
            y: o.y,
            z: o.z,
            vx: o.vx * 0.55 + rnd(0.08, -0.08),
            vy: o.vy * 0.55 + rnd(0.08, -0.08),
            vz: o.vz * 0.55,
            s: rnd(0.008, 0.003),
            t: 0.8,
          });
        if (Math.abs(o.x) > 9 || Math.abs(o.y) > 9 || (!o.ring && o.age > 14)) o.on = 0;
      }
    }
  }
  const R0 = () => (tall ? W * 0.7 : Math.min(Hh * 0.6, W * 0.4)),
    R1 = () =>
      tall
        ? W * 0.29
        : Math.min(Hh * (Hh <= 480 ? 0.14 : 0.205), Hh <= 480 ? 999 : (Hh - 262) * 0.292, W * 0.15);

  $("again").onclick = () => {
    reset();
    qskip = true;
    p = PMAX;
    elapsed = LEAD;
  };
  if (reduce) $("again").remove();
  [...$("pairs").children].forEach((l, i) => {
    l.onpointerenter = () => (hot = i);
    l.onpointerleave = () => (hot = -1);
  });

  if (reduce) {
    setAx();
    slots();
    SD.forEach((c, i) =>
      shards.push({
        i,
        sd: c.side,
        keep: true,
        x: [0, 0, 0],
        q: F,
        s: 1,
        u: 1,
        hit: 0.001,
        rad: c.rad,
      }),
    );
    shards.forEach(seat);
  }
  /* ================= sound =================
   Everything is made on the spot: noise, sines and one synthetic room. Beds follow the film's own state every frame,
   blows are fired by the event that causes them, so picture and sound cannot drift apart. */
  function makeSound(c) {
    let rs = 9;
    const R = () => (rs = (rs * 48271) % 2147483647) / 2147483647,
      mid = (m) => 440 * 2 ** ((m - 69) / 12),
      out = c.createGain(),
      lim = c.createDynamicsCompressor(),
      bus = c.createGain(),
      room = c.createConvolver(),
      wet = c.createGain();
    lim.threshold.value = -7;
    lim.knee.value = 6;
    lim.ratio.value = 14;
    lim.attack.value = 0.002;
    lim.release.value = 0.22;
    out.gain.value = 0;
    wet.gain.value = 0.5;
    bus.connect(lim);
    bus.connect(room).connect(wet).connect(lim);
    lim.connect(out).connect(c.destination);
    const buf = (sec, fn, ch = 1) => {
      const n = (c.sampleRate * sec) | 0,
        b = c.createBuffer(ch, n, c.sampleRate);
      for (let k = 0; k < ch; k++) {
        const d = b.getChannelData(k);
        fn(d, n);
      }
      return b;
    };
    room.buffer = buf(
      3.4,
      (d, n) => {
        let l = 0;
        for (let i = 0; i < n; i++) {
          l += (R() * 2 - 1 - l) * (0.75 - (0.6 * i) / n);
          d[i] = l * (1 - i / n) ** 2.8;
        }
      },
      2,
    );
    const white = buf(3, (d, n) => {
        for (let i = 0; i < n; i++) d[i] = R() * 2 - 1;
      }),
      brown = buf(5, (d, n) => {
        let l = 0;
        for (let i = 0; i < n; i++) {
          l = (l + 0.02 * (R() * 2 - 1)) / 1.02;
          d[i] = l * 3.5;
        }
        const e = (c.sampleRate * 0.4) | 0;
        for (let i = 0; i < e; i++) {
          const k = i / e;
          d[i] = d[i] * k + d[n - e + i] * (1 - k);
        }
      }),
      // stone giving way: a dense run of tiny snaps that thins out
      gravel = buf(1.4, (d, n) => {
        let e = 0,
          l = 0;
        for (let i = 0; i < n; i++) {
          if (R() < 0.0045 * (1 - i / n) ** 1.5 + 0.0002) e = 0.35 + 0.65 * R();
          e *= 0.9965 - 0.004 * R();
          l += ((R() * 2 - 1) * e - l) * 0.45;
          d[i] = l * 1.9;
        }
      });
    const G = (v, to = bus) => {
        const g = c.createGain();
        g.gain.value = v;
        g.connect(to);
        return g;
      },
      F = (type, f, q, to) => {
        const b = c.createBiquadFilter();
        b.type = type;
        b.frequency.value = f;
        b.Q.value = q;
        b.connect(to);
        return b;
      },
      P = (x, to) => {
        const p = c.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, x));
        p.connect(to);
        return p;
      };
    // beds: always running, silent until their scene
    const bed = (b, type, f, q) => {
        const g = G(0),
          fl = F(type, f, q, g),
          s = c.createBufferSource();
        s.buffer = b;
        s.loop = true;
        s.connect(fl);
        s.start();
        return { g: g.gain, f: fl.frequency };
      },
      pad = (notes, w, cut) => {
        const g = G(0),
          f = F("lowpass", cut, 0.6, g);
        notes.forEach((m, i) =>
          [-6, 6].forEach((d) => {
            const o = c.createOscillator();
            o.type = w;
            o.frequency.value = mid(m);
            o.detune.value = d;
            const a = c.createGain();
            a.gain.value = 1 / notes.length;
            o.connect(a).connect(P((i / (notes.length - 1) - 0.5) * 1.1, f));
            o.start();
          }),
        );
        return { g: g.gain, f: f.frequency };
      };
    const water = bed(white, "lowpass", 420, 0.4),
      wind = bed(white, "bandpass", 300, 1.1),
      rumble = bed(brown, "lowpass", 85, 0.5),
      grind = bed(brown, "bandpass", 210, 0.8),
      fire = bed(brown, "highpass", 700, 0.4),
      rise = bed(white, "bandpass", 500, 1.6),
      calmP = pad([38, 45, 50, 54, 57, 61], "triangle", 620),
      dread = pad([26, 38, 39, 45], "sawtooth", 190),
      space = pad([33, 45, 52, 59], "sine", 900),
      magic = pad([57, 60, 64, 66, 71], "triangle", 1300),
      warm = pad([38, 45, 52, 54, 57, 61, 66], "triangle", 1150);
    const hit = (
        b,
        T,
        { v, d, type = "lowpass", f0, f1, q = 0.7, pan = 0, at = 0.004, rate = 1, off },
      ) => {
        const g = c.createGain(),
          fl = F(type, f0, q, g),
          s = c.createBufferSource();
        g.connect(P(pan, bus));
        s.buffer = b;
        s.playbackRate.value = rate;
        s.loop = d > b.duration / rate;
        fl.frequency.setValueAtTime(f0, T);
        if (f1) fl.frequency.exponentialRampToValueAtTime(f1, T + d);
        g.gain.setValueAtTime(0.0001, T);
        g.gain.exponentialRampToValueAtTime(v, T + at);
        g.gain.exponentialRampToValueAtTime(0.0001, T + d);
        s.connect(fl);
        s.start(T, off ?? R() * Math.max(0, b.duration - Math.min(d, b.duration)));
        s.stop(T + d + 0.02);
      },
      tone = (T, { v, d, f0, f1, type = "sine", pan = 0, at = 0.004, glide }) => {
        const o = c.createOscillator(),
          g = c.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f0, T);
        if (f1) o.frequency.exponentialRampToValueAtTime(f1, T + (glide || d));
        g.gain.setValueAtTime(0.0001, T);
        g.gain.exponentialRampToValueAtTime(v, T + at);
        g.gain.exponentialRampToValueAtTime(0.0001, T + d);
        o.connect(g).connect(P(pan, bus));
        o.start(T);
        o.stop(T + d + 0.02);
      };
    const crack = (T, v, pan) => {
        hit(white, T, { v: v * 0.9, d: 0.045, type: "highpass", f0: 1400, pan, at: 0.001 });
        hit(gravel, T + 0.01, {
          v: v * 1.3,
          d: 0.5 + 0.6 * R(),
          type: "bandpass",
          f0: 900 + 900 * R(),
          f1: 300,
          q: 0.6,
          pan,
          rate: 0.55 + 0.5 * R(),
          off: 0,
        });
        tone(T, { v: v * 0.7, d: 0.22, f0: 150, f1: 48, pan });
      },
      thud = (T, v, pan) => {
        tone(T, {
          v: v * 1.15,
          d: 0.5 + 1.3 * v,
          f0: 105,
          f1: 27,
          glide: 0.35 + 0.4 * v,
          pan: pan * 0.4,
        });
        hit(brown, T, { v: v * 1.9, d: 0.7 + 1.6 * v, f0: 700, f1: 60, pan });
        hit(gravel, T, {
          v: v * 0.9,
          d: 1.3,
          type: "bandpass",
          f0: 1500,
          f1: 420,
          q: 0.5,
          pan,
          rate: 0.7,
          off: 0,
        });
        hit(white, T + 0.02, {
          v: v * 0.55,
          d: 0.5 + 1.5 * v,
          type: "bandpass",
          f0: 2600,
          f1: 620,
          q: 0.45,
          pan,
          at: 0.05,
        });
      },
      chirp = (T, t) => {
        const n = Math.min(9, Math.max(3, (t.replace(/[^a-z]/gi, "").length / 2.6) | 0)),
          sad = /helping|hello/.test(t) ? -4 : /HOT|But/.test(t) ? 5 : 0;
        for (let i = 0; i < n; i++) {
          const f = mid(79 + sad + [0, 3, 5, -2, 7, 2][(R() * 6) | 0]);
          tone(T + i * 0.075, {
            v: 0.03,
            d: 0.065,
            f0: f,
            f1: f * (R() < 0.5 ? 1.12 : 0.92),
            type: "square",
            at: 0.003,
          });
        }
      },
      toll = (T) => {
        for (const [m, v, d] of [
          [31, 0.34, 3.4],
          [38, 0.15, 2.8],
          [43.3, 0.07, 2.2],
          [50.6, 0.045, 1.6],
        ])
          tone(T, { v, d, f0: mid(m), at: 0.012 });
        hit(brown, T, { v: 0.22, d: 1.6, f0: 240, f1: 60, at: 0.15 });
      };
    const S = {
        q: -1,
        ph: "approach",
        hits: 0,
        say: "",
        dl: "",
        blow: new Set(),
        next: 0,
        zap: 0,
        ft: 0,
        cool: 0,
        fin: 0,
      },
      set = (b, v, T, k = 0.12) => b.g.setTargetAtTime(v, T, k);
    return {
      out,
      ctx: c,
      tick(T) {
        const a = phase == "approach",
          f = phase == "fall",
          b = phase == "break",
          z = qt >= 0 && a ? qt : -1,
          back = fin > 0.5,
          X = W / Hh;
        if (z < S.q || (a && S.ph != "approach")) {
          S.blow.clear();
          S.hits = 0;
          S.next = 0;
        }
        const calmV = back ? 1 : a ? (z < 0 ? 1 : 1 - ss(0.2, 2.4, z)) : 0,
          white1 = z < 0 ? 0 : ss(QE - 1.05, QE, z);
        set(water, 0.05 * calmV + (z > 0 ? 0.022 * (1 - white1) : 0), T, 0.3);
        water.f.setTargetAtTime(420 + 130 * Math.sin(T * 0.37) + 70 * Math.sin(T * 0.83), T, 0.3);
        set(
          wind,
          (0.016 + 0.01 * Math.sin(T * 0.23)) * calmV + (cool > 0.6 && !back ? 0.006 : 0),
          T,
          0.4,
        );
        wind.f.setTargetAtTime(300 + 110 * Math.sin(T * 0.17), T, 0.4);
        set(calmP, 0.085 * calmV, T, 0.7);
        set(dread, z < 0 ? (f ? 0.13 : 0) : 0.15 * ss(0.3, 3.6, z), T, 0.35);
        const close = f ? ss(1.4, 1, D) : 0,
          after = b ? Math.exp(-since * 0.9) : 0;
        set(
          rumble,
          z >= 0
            ? 0.12 + 0.34 * ss(0, 3.4, z) * (1 - 0.75 * white1)
            : f
              ? 0.3 + 0.45 * close
              : after * 1.0 + (b ? 0.05 + 0.1 * ss(0.65, 0.95, rb) : 0) + lava * 0.3,
          T,
          0.1,
        );
        rumble.f.setTargetAtTime(z >= 0 ? 70 + 60 * ss(1, 4, z) : f ? 80 + 80 * close : 70, T, 0.2);
        set(
          grind,
          z >= 0
            ? 0.26 * ss(0.4, 2.6, z) * (1 - white1)
            : f
              ? 0.16 + 0.42 * close * close
              : after * 0.5,
          T,
          0.1,
        );
        set(
          fire,
          lava * 0.26 +
            (f ? 0.05 * close : 0) +
            after * 0.22 +
            (cool > 0 ? 0.06 * (1 - ss(0, 0.4, cool)) : 0),
          T,
          0.15,
        );
        set(rise, z >= 0 ? 0.22 * white1 * white1 : f ? 0.1 * close ** 3 : 0, T, 0.05);
        rise.f.setTargetAtTime(400 + 3400 * (f ? close : white1) ** 2, T, 0.05);
        set(space, b ? 0.08 * ss(1.8, 4, since) * (1 - ss(0.94, 1, rb)) : 0, T, 0.8);
        const cs = reduce ? 0 : cast();
        set(magic, 0.05 * cs * (0.8 + 0.2 * Math.sin(T * 2.1)), T, 0.35);
        magic.f.setTargetAtTime(900 + 700 * cs + 350 * Math.sin(T * 0.6), T, 0.2);
        set(warm, back ? 0 : 0.105 * ss(0.25, 0.9, cool), T, 0.8);
        // the crust: snaps come faster as it opens
        if (z > 0.25 && z < QE - 0.5 && T > S.next) {
          crack(T, 0.1 + 0.2 * ss(0.3, 4.2, z) * (0.5 + R() * 0.5), R() * 1.4 - 0.7);
          S.next = T + (0.55 - 0.4 * ss(0.4, 4.4, z)) * (0.4 + 1.2 * R());
        }
        if (z >= 0)
          SLB().forEach((q, i) => {
            const p = (q[3] / X) * 2,
              m = [0.22, 0.32, 0.62, 0.07, 0.09, 0.09, 0.12, 0.08][i];
            if (z > q[1] && !S.blow.has("r" + i) && z < q[1] + 0.4) {
              S.blow.add("r" + i);
              if (i < BIG) crack(T, 0.42 + 0.2 * (i == 2), p);
              const d = Math.max(0.2, q[1] + q[2] - z);
              hit(white, T, {
                v: 0.035 + 0.13 * m,
                d: d + 0.05,
                type: "bandpass",
                f0: i < BIG ? 1500 : 2600,
                f1: i < BIG ? 190 : 700,
                q: 1.5,
                pan: p,
                at: d * 0.9,
              });
            }
            if (qImp(i) > 0 && !S.blow.has("h" + i) && qImp(i) < 0.4) {
              S.blow.add("h" + i);
              thud(T, m, p);
            }
          });
        // sky to sky
        if (f && T > S.zap && R() < 0.25 + 0.5 * close) {
          const p = R() * 0.8 - 0.4,
            v = 0.1 + 0.16 * close;
          hit(white, T, { v, d: 0.07 + 0.08 * R(), type: "highpass", f0: 2200, pan: p, at: 0.001 });
          for (let i = 1; i < 5; i++)
            hit(white, T + i * 0.028 * (0.5 + R()), {
              v: v * 0.5,
              d: 0.03,
              type: "bandpass",
              f0: 3000 + 3000 * R(),
              q: 2,
              pan: p,
              at: 0.001,
            });
          S.zap = T + 0.12 + 0.5 * R() * (1.3 - close);
        }
        if (b && S.ph == "fall") {
          // everything at once, then the room it leaves behind
          thud(T, 1, 0);
          tone(T, { v: 1.2, d: 4.2, f0: 72, f1: 19, glide: 2.6 });
          hit(brown, T, { v: 3.2, d: 5, f0: 2600, f1: 45, at: 0.002 });
          hit(white, T, { v: 0.75, d: 1.5, f0: 9000, f1: 260, at: 0.001 });
          for (let i = 0; i < 14; i++)
            crack(T + 0.12 + R() * 1.7, 0.42 * (1 - i / 18), R() * 1.8 - 0.9);
          for (let i = 0; i < 4; i++)
            hit(white, T + 0.2 + i * 0.34, {
              v: 0.11,
              d: 0.9,
              type: "bandpass",
              f0: 500 + 300 * i,
              f1: 190,
              q: 1.8,
              pan: i % 2 ? 0.9 : -0.9,
              at: 0.35,
            });
        }
        // each piece that comes home rings a step of one scale, so the planet slowly becomes a chord
        if (b) {
          const n = shards.filter((s) => s.hit).length;
          if (n > S.hits) {
            const k = Math.min(3, n - S.hits);
            for (let i = 0; i < k; i++) {
              const m = [38, 45, 50, 52, 54, 57, 61, 62, 64, 66][(n * 7 + i * 3) % 10],
                p = R() * 1.2 - 0.6;
              hit(brown, T + i * 0.05, { v: 0.34, d: 0.22, f0: 900, f1: 120, pan: p });
              hit(gravel, T + i * 0.05, {
                v: 0.16,
                d: 0.3,
                type: "bandpass",
                f0: 1700,
                q: 0.8,
                pan: p,
                off: 0,
              });
              tone(T + i * 0.05, { v: 0.05, d: 1.7, f0: mid(m + 12), pan: p, type: "triangle" });
            }
          }
          S.hits = n;
        }
        if (ft > 0 && S.ft <= 0) {
          thud(T, 0.75, 0);
          tone(T, { v: 0.5, d: 2.4, f0: 58, f1: 29 });
        }
        if (cool > 0.002 && S.cool <= 0.002)
          hit(white, T, { v: 0.13, d: 3.4, type: "highpass", f0: 2400, f1: 5200, at: 0.35 }); // steam
        if (cool >= 0.55 && S.cool < 0.55)
          [50, 57, 61, 64, 66, 69].forEach((m, i) =>
            tone(T + i * 0.13, {
              v: 0.05,
              d: 3.2,
              f0: mid(m + 12),
              pan: i / 5 - 0.5,
              type: "triangle",
              at: 0.01,
            }),
          );
        if (wt > 0 && !back)
          PAIRS.forEach((_, i) => {
            const p = WO[i] % 2 ? -0.25 : 0.25,
              k = WO[i];
            if (wT(i) > 0 && !S.blow.has("w" + i)) {
              S.blow.add("w" + i);
              if (wT(i) < 0.3)
                hit(white, T, {
                  v: 0.045,
                  d: WG,
                  type: "bandpass",
                  f0: 700,
                  f1: 4200,
                  q: 2.2,
                  pan: -0.5,
                  at: WG * 0.55,
                });
            }
            if (wS(i) > 0 && !S.blow.has("a" + i)) {
              S.blow.add("a" + i);
              if (wS(i) < 0.3) {
                const m = [62, 66, 69, 71, 74, 78, 81][k];
                tone(T, { v: 0.1, d: 2.4, f0: mid(m), pan: 0.4 + p, type: "triangle" });
                tone(T, { v: 0.035, d: 1.2, f0: mid(m + 12) * 1.003, pan: 0.4 - p });
                tone(T, { v: 0.05, d: 0.9, f0: mid(m - 24), type: "triangle", pan: 0.3 });
                hit(white, T, {
                  v: 0.05,
                  d: 0.09,
                  type: "highpass",
                  f0: 5000,
                  pan: 0.5,
                  at: 0.001,
                });
              }
            }
          });
        if (wt <= 0) for (const k of ["w", "a"]) for (let i = 0; i < 7; i++) S.blow.delete(k + i);
        const say = $("say").textContent,
          dl = $("dl"),
          dt = +dl.style.opacity > 0.05 ? dl.textContent : "";
        if (say && say !== S.say) chirp(T, say);
        if (dt && dt !== S.dl) toll(T);
        S.say = say;
        S.dl = dt;
        S.q = z;
        S.ph = phase;
        S.ft = ft;
        S.cool = cool;
      },
    };
  }
  // browsers keep audio shut until a click, so the visitor opens it
  let snd = null,
    sndOn = false,
    setSound = () => {};
  const sb0 = $("snd"),
    level = (v) => {
      if (snd) snd.out.gain.setTargetAtTime(v, snd.ctx.currentTime, 0.12);
    };
  if (reduce || !(window.AudioContext || window.webkitAudioContext)) sb0.remove();
  else {
    setSound = (on) => {
      sndOn = on;
      if (sndOn && !snd) snd = makeSound(new (window.AudioContext || window.webkitAudioContext)());
      if (sndOn) snd.ctx.resume();
      level(sndOn ? 0.8 : 0);
      sb0.setAttribute("aria-pressed", sndOn);
      sb0.lastElementChild.textContent = sndOn ? "Mute" : "Turn sound on";
    };
    sb0.onclick = () => {
      setSound(!sndOn);
      onSound(sndOn);
    };
    document.addEventListener(
      "visibilitychange",
      () => {
        if (snd) document.hidden ? snd.ctx.suspend() : sndOn && snd.ctx.resume();
      },
      { signal: life.signal },
    );
  }
  // the wires run on their own clock: middle one first, then outward
  let wt = 0;
  const WO = [5, 3, 1, 0, 2, 4, 6],
    WG = 1.25,
    wT = (i) => wt - 0.25 - WO[i] * 0.17,
    wS = (i) => wT(i) - WG,
    wE = (t) => {
      const u = cl(t / WG);
      return u < 0.5 ? 4 * u * u * u : 1 - 4 * (1 - u) ** 3;
    };
  if (reduce) wt = 99;
  let last = 0,
    frames = 0,
    acc = 0;
  function advance(dt) {
    if ((phase != "approach" || qt >= 0) && p < 0.12) reset();
    wt = cool > 0.72 ? wt + dt : 0;
    if (phase == "done") dn += dt;
    post = fin >= 1 ? post + dt : 0;
    fin += cl((phase == "done" && wt > REVEAL && tail > 0.35 ? 1 : 0) - fin, -dt / 1.7, dt / 1.7);
    // scrolling on hurries the film along; it never skips a scene
    const rate = phase == "approach" ? 1 + 0.4 * ss(0.5, 0.9, p) : mix(1, 2.4, ss(0.62, 0.86, p)),
      n = Math.ceil((rate * dt) / 0.034);
    for (let i = 0; i < n; i++) {
      const d = (rate * dt) / n;
      slow = mix(
        slow,
        phase == "fall" ? 0.8 : phase == "break" && since < 1.3 && rb == 0 ? 0.5 : 1,
        1 - Math.exp(-d * 4),
      );
      world += d * slow;
      turn(d * slow);
      step(d * slow * 0.92);
    }
  }
  // The clock runs only while the visitor is watching. p is the lake's own timeline: it brings the other
  // world down, trips the quake, then rests at PMAX, where the film runs at its natural speed.
  let playing = false,
    tail = 0,
    elapsed = 0,
    raf = 0,
    finished = false;
  function tick(now) {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.14, (now - last) / 1000 || 0);
    last = now;
    const b = host.getBoundingClientRect();
    // the journey rests with this stage exactly one screen below: touching the edge is still out of view
    if (b.bottom < 1 || b.top > innerHeight - 1) {
      level(0);
      return;
    }
    level(sndOn && (playing || finished) ? 0.8 : 0);
    if (dt) {
      acc += dt;
      if (++frames == 40) {
        if (acc / 40 > 0.025 && q > 0.5) {
          q *= 0.78;
          setRes();
        }
        frames = acc = 0;
      }
    }
    if (!reduce) {
      if (playing && !finished) {
        p = Math.min(PMAX, p + dt * (p <= QP ? QP / LEAD : 0.05));
        elapsed += dt;
        onProgress(Math.min(0.985, elapsed / LENGTH));
      }
      if (playing || finished || elapsed == 0) advance(dt);
      const f = phase == "done" && wt > REVEAL;
      if (f != finished) {
        finished = f;
        if (f) onProgress(1);
        onFinish(f);
      }
    }
    render(now);
    if (sndOn && (playing || finished)) snd.tick(snd.ctx.currentTime);
  }
  const ringA = () =>
    Math.max(ss(0, 0.55, cool), 0.9 * ss(0.5, 2, ft) * (phase == "break" ? 0 : 1));
  // Nova the performer. One pose per beat; parts swap like sprites, limbs turn in steps so the pixels stay honest
  const NV = { g: null, on: {}, lean: 0, sq: 0, y: 0, x: 0, t: 0, fl: 0 };
  function pose(o) {
    if (!NV.g) {
      NV.g = {};
      for (const e of $("nova").querySelectorAll("g"))
        for (const k in e.dataset) (NV.g[k] ??= {})[e.dataset[k]] = e;
    }
    const st = (v) => Math.round((v || 0) / 6) * 6;
    for (const [k, n, tr] of [
      ["al", o.l || "down", `rotate(${st(o.la)} 5.5 16.5)`],
      ["ar", o.r || "down", `rotate(${st(o.ra)} 17.5 16.5)`],
      ["ll", o.legs || "stand", `rotate(${st(o.k1)} 9.5 22)`],
      ["lr", o.legs || "stand", `rotate(${st(o.k2)} 13.5 22)`],
      ["f", o.f || "open", `translate(${Math.round(o.ex || 0)} ${Math.round(o.ey || 0)})`],
    ]) {
      if (NV.on[k] !== n) {
        if (NV.on[k]) NV.g[k][NV.on[k]].classList.remove("on");
        NV.g[k][n].classList.add("on");
        NV.on[k] = n;
      }
      const e = NV.g[k][n];
      if (e.tr !== tr) {
        e.setAttribute("transform", tr);
        e.tr = tr;
      }
    }
  }
  function perform(now, pre, nx, ny, nh, C, Rp, tall) {
    const s = (w, a = 1, q = 0) => Math.sin(now * w + q) * a,
      blink = now % 3400 < 130,
      idle = { la: s(0.002, 7), ra: -s(0.002, 7), k1: s(0.0031, 9), k2: -s(0.0031, 9) },
      doom = tall ? { ex: -1, ey: 1 } : { ex: -1, ey: 0 };
    if (reduce) return { r: "up", f: "happy" };
    if (pre)
      return D < 1.33
        ? { l: "out", r: "out", la: s(0.05, 6), ra: s(0.05, 6, 1), f: "error", legs: "float" }
        : { ...idle, l: "out", r: "out", f: "surprised", ex: s(0.004) };
    if (phase != "break") {
      if (phase == "forge" || lava > 0.12) return {}; // the hot scene stays exactly as it was
      if (cool > 0 && cool <= 0.09)
        return { l: "down", r: "up", ra: s(0.02, 12), f: "blink", sq: 0.05 * Math.abs(s(0.012)) }; // phew
      if (cool > 0 && cool < 0.42) {
        const h = ss(0.09, 0.13, cool) * (1 - ss(0.13, 0.17, cool));
        return tall
          ? { l: "up", r: "up", la: s(0.012, 10), ra: -s(0.012, 10), f: "starry", y: -h * nh * 0.5 }
          : {
              l: "out",
              la: s(0.009, 8),
              r: "up",
              ra: s(0.012, 10),
              f: "starry",
              y: -h * nh * 0.5,
              lean: -6,
            };
      }
      if (cool > 0.75)
        return {
          l: "down",
          r: "up",
          ra: s(0.011, 20),
          f: "happy",
          y: -Math.abs(s(0.006, nh * 0.05)),
        };
      return { ...idle, f: blink ? "blink" : "open" };
    }
    if (since < 2.8)
      return {
        l: "out",
        r: "out",
        la: s(0.02, 14),
        ra: s(0.02, 14, 2),
        f: "dizzy",
        legs: "float",
        k1: s(0.016, 16),
        k2: -s(0.016, 16),
      };
    // whatever is drifting closest gets watched, and ducked
    let bd = 1e9,
      bx = 0,
      by = 0;
    for (const a of shards) {
      if (a.u > 0.97) continue;
      const z = 1 / (1 - a.x[2] * 0.15),
        X = C[0] + a.x[0] * Rp * z - nx,
        Y = C[1] - a.x[1] * Rp * z - ny,
        d = Math.hypot(X, Y) - a.rad * Rp * z;
      if (d < bd) {
        bd = d;
        bx = X;
        by = Y;
      }
    }
    const look = {
        ex: Math.abs(bx) < nh * 0.25 ? 0 : Math.sign(bx),
        ey: Math.abs(by) < nh * 0.3 ? 0 : Math.sign(by),
      },
      near = bd < nh * 0.1;
    if (rb < 0.05)
      return {
        ...idle,
        l: "out",
        r: "out",
        la: s(0.004, 16),
        ra: s(0.004, 16, 2),
        f: blink ? "blink" : "open",
        ex: s(0.0016) > 0 ? 1 : -1,
        legs: "float",
      };
    if (rb < 0.16) {
      const h = ss(0.1, 0.108, rb);
      return h > 0.5
        ? { l: "hips", r: "hips", f: "happy", lean: s(0.006, 7), y: -Math.abs(s(0.006, nh * 0.05)) }
        : {
            ...idle,
            r: "point",
            ra: s(0.01, 8),
            f: blink ? "blink" : "happy",
            y: -Math.abs(s(0.007, nh * 0.06)),
          };
    } // takes the credit
    if (rb < 0.195) return { ...idle, ...look, f: blink ? "blink" : "open", lean: 5 };
    if (rb < 0.302) {
      const j = ss(0.195, 0.203, rb) * (1 - ss(0.203, 0.225, rb));
      return {
        l: "out",
        r: "out",
        la: s(0.03, 6),
        ra: s(0.03, 6, 1),
        f: "surprised",
        ...doom,
        y: -j * nh * 0.45,
        lean: 9,
        legs: "stand",
        k1: s(0.02, 8),
        k2: -s(0.02, 8),
      };
    }
    if (rb < 0.352)
      return { l: "out", r: "up", la: 12, ra: -12, f: "surprised", legs: "float", k1: 18, hold: 1 }; // a statue, mid step
    if (rb < 0.402) {
      const q = rb > 0.385;
      return {
        l: "out",
        r: "up",
        la: 12 + s(0.045, 4),
        ra: -12 + s(0.045, 4, 1),
        f: q ? "open" : "squint",
        ex: q ? (s(0.008) > 0 ? 1 : -1) : 0,
        legs: "float",
        k1: 18,
        k2: q ? s(0.02, 10) : 0,
        hold: 0.8,
        x: s(0.07, 1.6),
        sweat: 1,
      };
    }
    if (rb < 0.47) {
      const n = s(0.0034);
      return {
        l: "hips",
        r: "hips",
        f: "glare",
        lean: -5 + n * 4,
        y: -nh * 0.1,
        sq: -0.05,
        legs: "stand",
        hold: 0.6,
      };
    } // his impression of the tall one
    if (rb < 0.552) {
      const w = s(0.0042),
        v = s(0.0042, 1, 0.9);
      return {
        l: w > 0.1 ? "up" : "out",
        r: w < -0.1 ? "up" : "out",
        la: v * 18,
        ra: -v * 18,
        f: rb > 0.51 ? "squint" : blink ? "blink" : "starry",
        lean: w * 13,
        x: w * nh * 0.16,
        y: -Math.abs(v) * nh * 0.1,
        k1: v * 22,
        k2: v * 22,
        spark: 1,
      };
    } // conducting, badly
    if (rb < 0.578)
      return {
        l: "down",
        r: "up",
        ra: s(0.02, 6),
        f: "flat",
        ex: 1,
        ey: -1,
        lean: 6,
        sq: 0.05,
        smoke: 1,
      }; // looks at his hand. Taps it
    if (near && rb > 0.65 && rb < 0.8)
      return {
        l: "head",
        r: "head",
        f: "squint",
        x: s(0.06, 2),
        lean: -Math.sign(bx) * 14,
        y: nh * 0.08,
        sq: 0.1,
      };
    if (rb < 0.65) {
      const h = Math.abs(s(0.008));
      return {
        l: "out",
        r: "out",
        la: -12 + h * 24,
        ra: 12 - h * 24,
        f: "open",
        ex: now % 1100 < 550 ? -1 : 1,
        ey: 1,
        y: -h * nh * 0.07,
        lean: now % 1100 < 550 ? -7 : 7,
      };
    }
    if (rb < 0.742)
      return {
        ...idle,
        l: "down",
        r: "down",
        f: blink ? "blink" : rb > 0.7 ? "starry" : "open",
        ...doom,
        lean: -6,
        y: -ss(0.5, 1, s(0.006)) * nh * 0.05,
      };
    if (rb < 0.8) {
      const h = Math.abs(s(0.01));
      return {
        l: "down",
        la: -10,
        r: "up",
        ra: s(0.024, 22),
        f: "happy",
        y: -h * nh * 0.26,
        sq: h < 0.2 ? 0.09 : -0.04,
        k1: h * 18,
        k2: -h * 18,
      };
    } // me, me, me
    if (rb < 0.875) {
      const d = ss(0.8, 0.82, rb),
        z = rb > 0.842;
      return {
        l: z ? "palm" : "down",
        r: z ? "palm" : "down",
        f: rb < 0.812 ? "surprised" : "sad",
        ...(rb < 0.812 ? doom : {}),
        lean: z ? s(0.006, 6) : -3,
        y: nh * 0.05 * d,
        sq: 0.07 * d,
        hold: 0.7,
      };
    }
    {
      const pk = rb > 0.945 && rb < 0.965;
      return {
        l: "cross",
        r: "cross",
        f: pk ? "open" : "flat",
        ex: pk ? -1 : 1,
        ey: pk ? 0 : -1,
        k2: -Math.max(0, s(0.02, 22)),
        lean: 6,
        y: nh * 0.03,
        sq: pk ? 0 : 0.03 * Math.max(0, s(0.004)),
        hold: 0.6,
      };
    }
  } // sulking, tapping a boot, checking whether anyone saw
  const cast = () =>
    phase == "break" && !reduce ? ss(0.29, 0.34, rb) * (1 - ss(0.8, 0.86, rb)) : 0;
  function drawWorld(w, h, cx, cy, rp, sun, cld, pz, dim) {
    const m = U4;
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(msh);
    gl.bindVertexArray(vao4);
    gl.uniform2f(m.res, w, h);
    gl.uniform2f(m.C, cx, cy);
    gl.uniform1f(m.Rp, rp);
    gl.uniform1f(m.T, world);
    gl.uniform3f(m.sun, ...sun);
    gl.uniform1f(m.cld, cld);
    gl.uniform1f(m.age, since);
    gl.uniform1f(m.pz, pz);
    gl.uniform1f(m.cool, cool);
    gl.uniform1f(m.dim, dim);
    gl.uniform1f(m.lava, lava);
    for (const a of shards) {
      if (a.s < 0.02) continue;
      const c = SD[a.i];
      gl.uniform3f(m.pos, ...a.x);
      gl.uniform3f(m.cen, ...c.c);
      gl.uniformMatrix3fv(m.Or, true, qM(a.q));
      gl.uniformMatrix3fv(m.Tx, true, a.sd == 1 ? TBm : TAm);
      gl.uniform1f(m.seed, c.seed);
      gl.uniform1i(m.me, a.i);
      gl.uniform1f(m.set, a.hit ? ss(0, 0.5, since - a.hit) : 0);
      gl.uniform1f(m.side, a.sd);
      gl.uniform1f(m.scl, a.s);
      a.mg =
        a.keep && a.p0
          ? cast() * ss(0, 0.12, a.u) * (a.hit ? Math.exp(-(since - a.hit) * 2.6) : 1)
          : 0;
      gl.uniform1f(m.mg, a.mg);
      gl.uniform1f(m.lk, a.hit && !reduce ? 1.7 * Math.exp(-(since - a.hit) * 0.75) : 0);
      gl.drawElements(gl.TRIANGLES, c.n, gl.UNSIGNED_INT, c.off);
    }
    if (ringA() > 0.001 && h != WS) {
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(sph);
      gl.bindVertexArray(vao1);
      gl.uniform1f(U1.brk, 2);
      gl.uniform2f(U1.res, w, h);
      gl.uniform2f(U1.C, cx, cy);
      gl.uniform1f(U1.Rp, rp);
      gl.uniform1f(U1.rg, ringA());
      gl.uniform3f(U1.sun, ...sun);
      {
        const [a, b] = plane();
        gl.uniform3f(
          U1.rn,
          a[1] * b[2] - a[2] * b[1],
          a[2] * b[0] - a[0] * b[2],
          a[0] * b[1] - a[1] * b[0],
        );
      }
      gl.uniform1f(U1.T, world);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
    }
    if (chips.length) {
      const u = U5;
      gl.useProgram(chp);
      gl.bindVertexArray(vao5);
      chips.forEach((a, i) => {
        const j = i * 10;
        CB[j] = a.x[0];
        CB[j + 1] = a.x[1];
        CB[j + 2] = a.x[2];
        CB[j + 3] = lift ? a.s : a.s * 0.42;
        CB[j + 4] = a.q[0];
        CB[j + 5] = a.q[1];
        CB[j + 6] = a.q[2];
        CB[j + 7] = a.q[3];
        CB[j + 8] = a.id;
        CB[j + 9] = a.t;
      });
      gl.bindBuffer(gl.ARRAY_BUFFER, cbuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, CB, 0, chips.length * 10);
      gl.uniform2f(u.res, w, h);
      gl.uniform2f(u.C, cx, cy);
      gl.uniform1f(u.Rp, rp);
      gl.uniform1f(u.pz, pz);
      gl.uniform3f(u.sun, ...sun);
      gl.uniform1f(u.age, since);
      gl.drawElementsInstanced(gl.TRIANGLES, chipN, gl.UNSIGNED_SHORT, 0, chips.length);
    }
  }
  const line = (t) => {
    if ($("say").textContent !== t) $("say").textContent = t;
  };
  const lakeS = () => (qt < 0 ? sAt(Math.min(p, QP + 0.02)) : qS(qt));
  function lake(now, end) {
    const w = glc.width,
      h = glc.height,
      hz = W > Hh ? 0.235 : 0.25,
      s = lakeS(),
      sh = end ? [0, 0] : qShake();
    if (gl) {
      if (end) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dFb);
        gl.viewport(0, 0, 512, 256);
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.useProgram(wnd);
        gl.activeTexture(gl.TEXTURE6);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.uniform1f(U3.T, world);
        gl.bindVertexArray(vao1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.activeTexture(gl.TEXTURE7);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, wFb);
        gl.activeTexture(gl.TEXTURE6);
        gl.bindTexture(gl.TEXTURE_2D, dTex);
        gl.viewport(0, 0, WS, WS);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        lift = 0;
        shards.forEach(seat);
        drawWorld(WS, WS, WS / 2, WS / 2, WS / 4.6 / 1.27, sunNow(), 0.8, 0, 0);
        lift = 1;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.activeTexture(gl.TEXTURE7);
        gl.bindTexture(gl.TEXTURE_2D, wTex);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.viewport(0, 0, w, h);
      gl.useProgram(skp);
      gl.bindVertexArray(vao1);
      gl.uniform2f(U6.res, w, h);
      gl.uniform1f(U6.s, s);
      if (!end) qState(s);
      gl.uniform1f(
        U6.qk,
        end || qt < 0 ? 0 : 0.001 + 0.62 * ss(0.15, 2.6, qt) + 0.55 * ss(3.6, 5.4, qt),
      );
      gl.uniform2f(U6.shk, ...sh);
      gl.uniform4fv(U6.sl, Q1);
      gl.uniform4fv(U6.sr, Q2);
      gl.uniform4fv(U6.sc, Q3);
      gl.uniform1f(U6.hz, hz);
      gl.uniform1f(U6.Tm, world);
      gl.uniform1f(U6.tr, end ? 0 : 0.35 * ss(0.45, 1, s) + (qt < 0 ? 0 : 0.75 * ss(0.2, 3, qt)));
      gl.uniform1f(U6.mend, end ? 1 : 0);
      gl.uniform1f(U6.em, end ? ss(1.6, 3.8, post) : 0);
      {
        const [a, b] = plane();
        gl.uniform3f(
          U6.rn,
          a[1] * b[2] - a[2] * b[1],
          a[2] * b[0] - a[0] * b[2],
          a[0] * b[1] - a[1] * b[0],
        );
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    const j = end ? 0 : ss(0.7, 1, s) * 1.6,
      X = W / 2 - (W > Hh ? 0.3 * Hh : 0) - sh[0] * Hh,
      Y0 = Hh * (1 - hz) + hz * Hh * 0.36 - Hh * 0.0068 + sh[1] * Hh,
      hop = end ? 0 : qHop() * Hh,
      Y = Y0 - hop,
      nw = Math.max(19, Hh * 0.026);
    root.querySelectorAll(".nv").forEach((e, i) => {
      e.style.visibility = "visible";
      e.style.left = X + "px";
      e.style.width = nw + "px";
      e.style.top = (i ? Y + 1 : Y0 + hop * 0.6 + Hh * 0.0135) + "px";
    });
    $("dl").style.opacity = 0;
    $("tag").style.visibility = "hidden";
    $("nova").style.visibility = $("cam").style.visibility = "hidden";
    line("");
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, fx.width, fx.height);
    if (!end) qGrit(hz, sh);
    $("pairs").style.visibility = "hidden";
    $("end").style.opacity = 0;
    const ag = $("again");
    if (ag) {
      ag.style.opacity = 0;
      ag.style.visibility = "hidden";
    }
    const a = end ? 0 : 1 - ss(0.1, 0.17, p);
    $("t").style.opacity = a;
    $("t").style.transform = `translateY(${(1 - a) * -24}px)`;
    const l = end ? 0 : ss(0.155, 0.195, p) * (qt < 0 ? 1 : 1 - ss(0.5, 1.3, qt)),
      asp = W / Hh;
    $("wf").style.opacity = l;
    $("wb").style.opacity = l;
    $("wf").style.transform =
      `translate(${W / 2 + 0.07 * W * (tall ? 0 : 1)}px,${Hh * (tall ? 0.24 : 0.2)}px)`;
    $("wb").style.transform =
      `translate(${W / 2 + (tall ? 0 : 0.02 * W)}px,${Hh * (tall ? 0.95 : 0.93)}px)`;
  }
  function render(now) {
    const v = $("veil");
    v.style.background = fin > 0 ? "#07060c" : "#fff3e4";
    v.style.opacity = reduce
      ? 0
      : fin > 0
        ? 1 - Math.abs(2 * fin - 1)
        : phase == "approach"
          ? ss(QE - 0.85, QE - 0.08, qt)
          : Math.exp(-cutT * 2.1) * (cutT < 4 ? 1 : 0);
    if (!reduce && (phase == "approach" || fin > 0.5)) return lake(now, fin > 0.5);
    root.querySelectorAll(".nv").forEach((e) => (e.style.visibility = "hidden"));
    $("t").style.opacity = 0;
    $("wf").style.opacity = 0;
    $("wb").style.opacity = 0;
    setAx();
    const nr = near(),
      pre = phase == "approach" || phase == "fall",
      r = Rad(),
      push = ss(0, 2.2, ft) * (1 - ss(3.2, 7, ft)) * (pre ? 0 : 1),
      Rp =
        mix(R0(), R1(), zoom) *
        (1 + (tall ? 0.12 : 0.36) * push) *
        (reduce
          ? 1
          : phase == "fall"
            ? 1 + 0.12 * ss(1.42, 1, D)
            : phase == "break"
              ? 1 + 0.2 * Math.exp(-since * 3.2)
              : 1),
      sk = reduce
        ? 0
        : (phase == "fall" ? 0.8 + 6 * Math.pow(ss(1.36, 1, D), 2) : pre ? 0.6 : 0) +
          (phase == "break" ? Math.exp(-since * 1.7) * 30 + jolt * 3.2 : 0),
      C = [
        W / 2 + Math.sin(now * 0.061) * sk,
        Hh * mix(0.5, mix(0.54, 0.625, ss(0, 0.6, cool)), zoom) + Math.cos(now * 0.073) * sk,
      ];
    const stress = pre ? ss(0.42, 1, tidal()) : 0,
      red = pre ? nr : mix(0.1, 1, Math.exp(-since * 0.9)),
      broke = !pre,
      pz = pre ? 0 : 0.15 * ss(0, 0.6, since) * (1 - ss(0.7, 1, rb)),
      k = mix(0.01, 0.3, ss(1.1, 0.9, D)),
      sun = sunNow(),
      dim = tall ? ss(0.75, 1, cool) * 0.55 : 0;
    if (gl) {
      const f = glc.width / W;
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dFb);
      gl.viewport(0, 0, 512, 256);
      gl.useProgram(wnd);
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.uniform1f(U3.T, world);
      gl.bindVertexArray(vao1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, dTex);
      gl.viewport(0, 0, glc.width, glc.height);
      gl.useProgram(sph);
      gl.bindVertexArray(vao1);
      const u = U1,
        [pu, pv] = plane();
      gl.uniform3f(
        u.rn,
        pu[1] * pv[2] - pu[2] * pv[1],
        pu[2] * pv[0] - pu[0] * pv[2],
        pu[0] * pv[1] - pu[1] * pv[0],
      );
      gl.uniform1f(u.rg, pre ? 0 : ringA());
      gl.uniform1f(u.brk, broke ? 1 : 0);
      const cld = pre ? 1 : phase == "break" ? 1 - ss(0, 0.35, since) : ss(0.05, 0.8, cool);
      gl.uniform1f(u.cld, cld);
      gl.uniform1f(u.age, since);
      gl.uniform2f(u.res, glc.width, glc.height);
      gl.uniform2f(u.C, C[0] * f, C[1] * f);
      gl.uniform3f(u.ax, ...ax);
      gl.uniform3f(u.sun, ...sun);
      gl.uniform3f(u.axM, ...axisM());
      gl.uniform1f(u.spin, spin);
      for (const [n, v] of Object.entries({
        Rp: Rp * f,
        D,
        r,
        k,
        T: world,
        red,
        stress,
        heat,
        cool,
        flash: reduce ? 0 : flash * 0.5,
        wob,
        tide: pre ? 0.055 * tidal() : 0,
        seam: 0,
        dim,
        dpx: f,
      }))
        gl.uniform1f(u[n], v);
      gl.uniform4fv(
        u.im,
        im.flatMap((i) => [...i.n, i.t]),
      );
      gl.uniform1fv(
        u.ims,
        im.map((i) => i.z * (1 - ss(7, 10, i.t))),
      );
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (broke) drawWorld(glc.width, glc.height, C[0] * f, C[1] * f, Rp * f, sun, cld, pz, dim);
      let n = 0;
      for (const o of P) {
        if (!o.on) continue;
        const j = n++ * 8;
        PB[j] = o.x;
        PB[j + 1] = o.y;
        PB[j + 2] = o.z;
        PB[j + 3] = o.s;
        PB[j + 4] = o.t;
        PB[j + 5] = o.seed;
        PB[j + 6] = o.rot;
        PB[j + 7] = cl(o.age * 9) * (o.ring ? 1 : 1 - ss(11, 14, o.age));
      }
      if (n) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(pts);
        gl.bindVertexArray(vao2);
        gl.bindBuffer(gl.ARRAY_BUFFER, pbuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, PB, 0, n * 8);
        const u = U2;
        gl.uniform2f(u.res, glc.width, glc.height);
        gl.uniform2f(u.C, C[0] * f, C[1] * f);
        gl.uniform3f(u.ax, ...ax);
        gl.uniform3f(u.sun, ...sun);
        gl.uniform1f(u.Rp, Rp * f);
        gl.uniform1f(u.D, D);
        gl.uniform1f(u.r, broke ? 0 : r);
        gl.uniform1f(u.pz, pz);
        gl.uniform1f(u.red, red);
        gl.depthMask(false);
        gl.drawArrays(gl.POINTS, 0, n);
        gl.depthMask(true);
      }
      gl.disable(gl.DEPTH_TEST);
    }
    // threads between each feature and its service
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, W, Hh);
    {
      const q = ss(0.5, 1, cool);
      if (q > 0.01 && lava < 0.05) {
        const rr = Rp * 1.262,
          n0 = reduce ? 0 : now;
        x.save();
        x.globalCompositeOperation = "lighter";
        x.lineCap = "butt";
        // sunlight sliding along the rim of the air
        {
          const a = 2.55 + Math.sin(n0 * 0.00016) * 0.62,
            n = 44;
          for (let j = 0; j < n; j++) {
            const v = (j / (n - 1)) * 2 - 1,
              w = Math.pow(1 - v * v, 2) * q,
              b = a + v * 1.05;
            for (const [lw, al, of] of [
              [rr * 0.1, 0.05, 1.03],
              [rr * 0.035, 0.14, 1.012],
              [1.8, 0.8, 1.002],
            ]) {
              x.lineWidth = lw;
              x.strokeStyle = `rgba(168,212,255,${al * w})`;
              x.beginPath();
              x.arc(C[0], C[1], rr * of, -b, -b + 2.1 / n + 0.004);
              x.stroke();
            }
          }
        }
        // storms on the night side: a cloud lights from inside, now and then
        if (!reduce)
          for (let i = 0; i < 4; i++) {
            const T = n0 / 2600 + i * 0.37,
              k = Math.floor(T),
              t = T - k,
              h = (v) => {
                const s = Math.sin((k * 7.13 + i * 3.7 + v) * 127.1) * 43758.5;
                return s - Math.floor(s);
              };
            if (h(1) > 0.55) continue;
            const e = Math.exp(-t * 16) + 0.7 * Math.exp(-Math.pow((t - 0.13) * 30, 2));
            if (e < 0.03) continue;
            const X = C[0] + rr * (0.42 + 0.36 * h(2)),
              Y = C[1] + rr * (-0.35 + 0.95 * h(3)),
              r = rr * (0.12 + 0.12 * h(4));
            if (Math.hypot(X - C[0], Y - C[1]) > rr * 0.88) continue;
            const g = x.createRadialGradient(X, Y, 0, X, Y, r);
            g.addColorStop(0, `rgba(206,220,255,${0.5 * e * q})`);
            g.addColorStop(0.35, `rgba(140,165,255,${0.24 * e * q})`);
            g.addColorStop(1, "rgba(110,130,255,0)");
            x.fillStyle = g;
            x.fillRect(X - r, Y - r, 2 * r, 2 * r);
          }
        // the ring: one soft band of light going slowly round, and ice that catches it
        const [pu, pv] = plane(),
          at = (a, R) => {
            const c = Math.cos(a) * R,
              s = Math.sin(a) * R;
            return [
              C[0] + (pu[0] * c + pv[0] * s) * Rp,
              C[1] - (pu[1] * c + pv[1] * s) * Rp,
              pu[2] * c + pv[2] * s,
            ];
          },
          seen = (p) => p[2] > 0 || Math.hypot(p[0] - C[0], p[1] - C[1]) > rr * 1.005,
          sw = n0 * 0.000115 + 0.6;
        // filled as slices of an annulus, so the band keeps the ring's own perspective
        for (const [R0, R1, al] of [
          [1.68, 2.12, 0.27],
          [2.33, 2.72, 0.23],
          [1.86, 1.9, 0.34],
          [2.08, 2.1, 0.8],
          [2.35, 2.365, 0.8],
          [2.56, 2.6, 0.32],
        ])
          for (let j = 0; j < 34; j++) {
            const v = (j / 34) * 2 - 1,
              a0 = sw + v * 0.85,
              a1 = a0 + 1.7 / 34,
              A = at(a0, R0),
              B = at(a1, R0),
              E = at(a1, R1),
              G = at(a0, R1);
            if (!seen(A) || !seen(B)) continue;
            x.fillStyle = `rgba(255,222,180,${al * Math.pow(1 - v * v, 2) * q})`;
            x.beginPath();
            x.moveTo(A[0], A[1]);
            x.lineTo(B[0], B[1]);
            x.lineTo(E[0], E[1]);
            x.lineTo(G[0], G[1]);
            x.fill();
          }
        x.lineCap = "round";
        for (let i = 0; i < 90; i++) {
          const h = (v) => {
              const s = Math.sin((i + 1) * 12.9898 * v) * 43758.5;
              return s - Math.floor(s);
            },
            R = h(1) < 0.62 ? 1.7 + h(2) * 0.42 : 2.33 + h(2) * 0.4,
            a = h(3) * 6.2832 + n0 * 0.0000556,
            p = at(a, R);
          if (!seen(p)) continue;
          let d = (a - sw) % 6.2832;
          if (d > 3.1416) d -= 6.2832;
          if (d < -3.1416) d += 6.2832;
          const near = Math.exp(-d * d * 3),
            w =
              Math.pow(Math.max(0, Math.sin(n0 * (0.0007 + 0.0009 * h(4)) + i * 2.4)), 10) *
              (0.45 + 0.55 * near) *
              q;
          if (w < 0.03) continue;
          const S = (tall ? 3.5 : 6) * (0.5 + 0.7 * h(5)) * (0.6 + 0.6 * w),
            c = i % 5 ? "255,240,214" : "159,211,255";
          x.lineWidth = 1.1;
          x.strokeStyle = `rgba(${c},${w})`;
          x.beginPath();
          x.moveTo(p[0] - S, p[1]);
          x.lineTo(p[0] + S, p[1]);
          x.moveTo(p[0], p[1] - S);
          x.lineTo(p[0], p[1] + S);
          x.stroke();
          x.fillStyle = `rgba(${c},${0.16 * w})`;
          x.beginPath();
          x.arc(p[0], p[1], S * 1.3, 0, 7);
          x.fill();
        }
        x.restore();
      }
    }
    // ---- the hit. First the two airs fight over the gap, then everything happens at once
    if (!reduce && (phase == "fall" || (phase == "break" && since < 2.2))) {
      const h = (a, b) => {
          const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5;
          return s - Math.floor(s);
        },
        l2 = Math.hypot(ax[0], ax[1]) || 1,
        ux = ax[0] / l2,
        uy = -ax[1] / l2,
        rr = r * Rp;
      x.save();
      x.globalCompositeOperation = "lighter";
      x.lineCap = x.lineJoin = "round";
      const line = (q, c, al, lw) => {
        for (const [w, k] of [
          [lw * 7, 0.07],
          [lw * 3, 0.2],
          [lw, 1],
        ]) {
          x.lineWidth = w;
          x.strokeStyle = `rgba(${c},${al * k})`;
          x.beginPath();
          q.forEach((v, i) => x[i ? "lineTo" : "moveTo"](v[0], v[1]));
          x.stroke();
        }
      };
      if (phase == "fall") {
        const t = ss(1.36, 1.02, D),
          dp = D * Rp * l2,
          lim = (sd, a) => {
            const c = Math.cos(a),
              s = Math.sin(a);
            return [
              C[0] + sd * ux * dp - sd * (ux * c - uy * s * sd) * rr,
              C[1] + sd * uy * dp - sd * (uy * c + ux * s * sd) * rr,
            ];
          };
        // compressed air starts to shine
        {
          const R = Rp * (0.35 + 0.55 * t),
            w = Math.max(0.1, (D - 1) * 1.5 + 0.1);
          x.save();
          x.translate(C[0], C[1]);
          x.rotate(Math.atan2(uy, ux));
          x.scale(w, 1);
          const g = x.createRadialGradient(0, 0, 0, 0, 0, R),
            f = 0.85 + 0.15 * Math.sin(now * 0.05);
          g.addColorStop(0, `rgba(255,236,206,${0.75 * t * t * f})`);
          g.addColorStop(0.3, `rgba(255,160,84,${0.4 * t * f})`);
          g.addColorStop(1, "rgba(255,80,30,0)");
          x.fillStyle = g;
          x.fillRect(-R, -R, 2 * R, 2 * R);
          x.restore();
        }
        // cloud and air dragged off both limbs and into the gap
        for (let i = 0; i < 64; i++) {
          const sd = i % 2 ? 1 : -1,
            a0 = (h(i, 1) - 0.5) * 2.5,
            v = 0.00034 + 0.0004 * h(i, 2),
            q = (now * v + h(i, 3)) % 1,
            al = t * Math.sin(q * 3.1416) * (0.25 + 0.45 * h(i, 4)),
            pt = (k) => {
              const m = lim(sd, a0 * (1 - 0.75 * k)),
                e = k * k * 0.9;
              return [
                mix(m[0], C[0], e * 0.7) + uy * 0,
                mix(m[1], C[1] + (m[1] - C[1]) * 0.35, e * 0.7),
              ];
            },
            n = 7,
            q0 = Math.max(0, q - 0.07 - 0.05 * t);
          x.lineWidth = (1 + 2.2 * h(i, 5)) * (tall ? 0.7 : 1);
          x.strokeStyle = sd < 0 ? `rgba(214,232,255,${al})` : `rgba(255,196,140,${al * 0.8})`;
          x.beginPath();
          for (let j = 0; j <= n; j++) {
            const P = pt(mix(q0, q, j / n));
            x[j ? "lineTo" : "moveTo"](P[0], P[1]);
          }
          x.stroke();
        }
        // lightning from one sky to the other
        for (let i = 0; i < 5; i++) {
          const k = Math.floor(now / 62 + i * 0.41),
            on = h(k, i + 0.5);
          if (on > 0.1 + 0.42 * t) continue;
          const a = (h(k, i + 1) - 0.5) * 1.15,
            A = lim(-1, a),
            B = lim(1, -a * (0.8 + 0.4 * h(k, i + 2))),
            L2 = Math.hypot(B[0] - A[0], B[1] - A[1]),
            n = 11,
            q = [];
          for (let j = 0; j <= n; j++) {
            const s = j / n,
              o =
                Math.sin(s * 3.1416) * L2 * 0.26 * (h(k * 3 + j, i + 3) - 0.5) +
                (j && j < n ? (h(k * 5 + j, i + 7) - 0.5) * Rp * 0.045 : 0);
            q.push([mix(A[0], B[0], s) - uy * o, mix(A[1], B[1], s) + ux * o]);
          }
          line(q, "190,216,255", 0.55 + 0.45 * t, tall ? 1.1 : 1.7);
          if (h(k, i + 4) < 0.6) {
            const m = q[4 + ((h(k, 9) * 3) | 0)],
              b = [m];
            for (let j = 1; j < 5; j++)
              b.push([
                m[0] + (h(k, j + i) - 0.5) * Rp * 0.07 * j,
                m[1] + (h(k, i + 11) < 0.5 ? -1 : 1) * Rp * 0.045 * j,
              ]);
            line(b, "170,200,255", 0.45 * t, 0.9);
          }
          for (const P of [A, B]) {
            const R = Rp * 0.13,
              g = x.createRadialGradient(P[0], P[1], 0, P[0], P[1], R);
            g.addColorStop(0, `rgba(226,238,255,${0.55 * t})`);
            g.addColorStop(1, "rgba(120,160,255,0)");
            x.fillStyle = g;
            x.fillRect(P[0] - R, P[1] - R, 2 * R, 2 * R);
          }
        }
      } else {
        const e1 = nz([-ax[1], ax[0], 0.0001]),
          e2 = cr(ax, e1),
          at = (o, a, R) => {
            const c = Math.cos(a) * R,
              s = Math.sin(a) * R;
            return [
              C[0] + (ax[0] * o + e1[0] * c + e2[0] * s) * Rp,
              C[1] - (ax[1] * o + e1[1] * c + e2[1] * s) * Rp,
              ax[2] * o + e1[2] * c + e2[2] * s,
            ];
          },
          wob2 = (a, k) =>
            0.5 +
            0.27 * Math.sin(a * 3 + k * 1.7) +
            0.16 * Math.sin(a * 7 - k * 2.3) +
            0.13 * Math.sin(a * 17 + k * 5.1),
          front = (pos, c, al, len, seed, solid) => {
            const n = tall ? 130 : 210;
            x.lineCap = "round";
            for (let j = 0; j < n; j++) {
              const a = ((j + h(j, seed) * 0.9) / n) * 6.2832,
                v = wob2(a, seed),
                g = h(j, seed + 3),
                k = al * ss(0.18, 0.8, v) * (0.35 + 0.65 * g);
              if (k < 0.02) continue;
              const A = pos(a, (g - 0.5) * len * 0.25);
              if (solid && A[2] < -0.02) continue;
              for (const [m, o, w] of [
                [1, 0.13, 3.4],
                [0.5, 0.26, 2.2],
                [0.16, 0.5, 1.2],
              ]) {
                const B = pos(a, -len * m * (0.5 + v * (0.5 + g)));
                x.lineWidth = w * (tall ? 0.6 : 1) * (0.6 + g);
                x.strokeStyle = `rgba(${c},${k * o})`;
                x.beginPath();
                x.moveTo(A[0], A[1]);
                x.lineTo(B[0], B[1]);
                x.stroke();
              }
            }
          };
        // the wave crossing the face of each world, from the point of contact to the far side
        const th = since * 5.2;
        if (th < 2.5)
          for (const sd of [-1, 1])
            for (const lag of [0, 0.34]) {
              const q = th - lag;
              if (q < 0.05) continue;
              front(
                (a, d) => {
                  const u = Math.max(0.01, q + d);
                  return at(sd * (1 - Math.cos(u) * 1.004), a, Math.sin(u) * 1.004);
                },
                lag ? "255,120,44" : "255,206,140",
                (1 - ss(1.1, 2.5, q)) * (lag ? 0.8 : 1),
                lag ? 0.3 : 0.22,
                sd * 2 + lag * 9 + 5,
                true,
              );
            }
        // a sheet of fire squeezed out sideways, then a thin shell of light going on without it
        {
          const t = since,
            R = 1.02 + t * 3.4;
          front(
            (a, d) => at(0, a, Math.max(0.05, 0.35 + t * 5 + d)),
            "255,196,128",
            Math.exp(-t * 2.6),
            0.55,
            1,
          );
          front(
            (a, d) => at(0, a, Math.max(0.05, 0.25 + t * 3.2 + d)),
            "255,112,40",
            Math.exp(-t * 2.2),
            0.75,
            4,
          );
          for (let i = 0; i < 150; i++) {
            const a = h(i, 1) * 6.2832,
              v = 1.5 + 4.6 * Math.pow(h(i, 2), 1.6),
              dl = 0.1 * h(i, 3),
              q = t - dl;
            if (q <= 0) continue;
            const dr = (k) => (1 - Math.exp(-k * 1.7)) / 1.7,
              o = (h(i, 4) - 0.5) * 0.95,
              K = (k) => at(o * dr(k) * v * 0.55, a, 0.35 + v * dr(k) * 1.25),
              A = K(Math.max(0, q - 0.045 - 0.05 * h(i, 5))),
              B = K(q),
              life = Math.exp(-q * (1.5 + 1.8 * h(i, 6))) * Math.min(1, q * 22);
            if (life < 0.03) continue;
            const hot = Math.exp(-q * 2.4);
            x.lineWidth = (tall ? 0.6 : 1) * (1 + 2.4 * h(i, 7)) * (0.5 + 0.5 * life);
            x.strokeStyle = `rgba(255,${mix(120, 238, hot) | 0},${mix(40, 196, hot) | 0},${0.95 * life})`;
            x.beginPath();
            x.moveTo(A[0], A[1]);
            x.lineTo(B[0], B[1]);
            x.stroke();
          }
        }
        // white heart, gone before you can look at it
        {
          const f = Math.exp(-since * 3.6),
            R = Rp * (1.25 + since * 2.2);
          x.save();
          x.translate(C[0], C[1]);
          x.rotate(Math.atan2(uy, ux));
          x.scale(0.46 + since * 0.9, 1);
          const g = x.createRadialGradient(0, 0, 0, 0, 0, R);
          g.addColorStop(
            0,
            `rgba(255,${mix(150, 250, ss(0.35, 0.85, f)) | 0},${mix(56, 236, ss(0.4, 0.9, f)) | 0},${f})`,
          );
          g.addColorStop(
            0.16,
            `rgba(255,${mix(130, 232, ss(0.35, 0.85, f)) | 0},${mix(42, 170, ss(0.4, 0.9, f)) | 0},${0.92 * f})`,
          );
          g.addColorStop(0.34, `rgba(255,170,78,${0.66 * f})`);
          g.addColorStop(0.62, `rgba(240,84,24,${0.26 * f})`);
          g.addColorStop(1, "rgba(255,70,20,0)");
          x.fillStyle = g;
          x.fillRect(-R, -R, 2 * R, 2 * R);
          x.restore();
        }
      }
      x.restore();
    }
    // heat pouring off the welded globe
    if (lava > 0.01) {
      const rr = Rp * 1.262,
        g = x.createRadialGradient(C[0], C[1], rr * 0.985, C[0], C[1], rr * 2.1);
      for (const [o, a] of [
        [0, 0.0],
        [0.012, 0.62],
        [0.07, 0.34],
        [0.2, 0.15],
        [0.5, 0.04],
        [1, 0],
      ])
        g.addColorStop(o, `rgba(255,${(118 - o * 50) | 0},${(38 - o * 20) | 0},${a * lava})`);
      x.globalCompositeOperation = "lighter";
      x.fillStyle = g;
      x.fillRect(0, 0, W, Hh);
      x.globalCompositeOperation = "source-over";
    }
    const f = ss(0.72, 1, cool),
      RR = Rp * 1.26,
      L = $("pairs");
    L.style.opacity = wt > 0 ? 1 : 0;
    L.style.visibility = wt > 0 && Hh > 480 ? "visible" : "hidden";
    const nar = tall || W < 760;
    if (L.w !== W) {
      L.w = W;
      L.m = Math.max(...[...L.querySelectorAll("span")].map((k) => k.offsetWidth));
    }
    const dx = nar ? W * 0.055 : Math.min(RR * 2.45, W / 2 - L.m - 32),
      gap = tall ? RR * 0.27 : Math.min(Hh * 0.062, 46);
    // where the threads cross, light piles up and spills around the globe
    if (wt > 0 && !reduce && !nar && Hh > 480) {
      let b = 0;
      PAIRS.forEach((_, i) => {
        const t = wT(i) - WG * 0.5;
        if (t > -0.12) b += ss(-0.12, 0, t) * Math.exp(-Math.max(0, t) * 3.4);
      });
      const all = Math.max(...PAIRS.map((_, i) => (WO[i] == 6 ? wT(i) - WG * 0.5 : -9)));
      x.save();
      x.globalCompositeOperation = "lighter";
      if (b > 0.01) {
        const R = RR * (0.34 + 0.16 * b);
        x.translate(C[0], C[1]);
        x.scale(1, 0.62);
        const g = x.createRadialGradient(0, 0, 0, 0, 0, R);
        g.addColorStop(0, `rgba(255,236,200,${Math.min(0.62, 0.34 * b)})`);
        g.addColorStop(0.3, `rgba(255,190,118,${Math.min(0.34, 0.18 * b)})`);
        g.addColorStop(1, "rgba(255,140,70,0)");
        x.fillStyle = g;
        x.fillRect(-R, -R, 2 * R, 2 * R);
        x.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      if (all > 0 && all < 1.3) {
        const k = all / 1.3,
          R = RR * (0.8 + 0.55 * (1 - (1 - k) ** 3)),
          al = (1 - k) ** 2;
        for (const [w, a] of [
          [16, 0.05],
          [6, 0.12],
          [1.6, 0.5],
        ]) {
          x.lineWidth = w;
          x.strokeStyle = `rgba(255,208,150,${a * al})`;
          x.beginPath();
          x.arc(C[0], C[1], R, 0, 7);
          x.stroke();
        }
      }
      x.restore();
    }
    PAIRS.forEach((_, i) => {
      const y = (i - 3) * gap,
        X = C[0],
        Y = C[1] + y,
        li = L.children[i],
        on = hot < 0 || hot == i;
      li.style.transform = `translate(${X}px,${Y}px)`;
      li.style.opacity = on ? 1 : 0.35;
      li.children[0].style.right = dx + 12 + "px";
      li.children[1].style.left = dx + 12 + "px";
      if (!(wt > 0) || Hh <= 480) return;
      // the strands gather at the edge of the world, twist into one cable across it, and part again
      const T0 = wT(i),
        st = wS(i),
        loose = reduce ? 0 : st < 0 ? 1 : Math.exp(-st * 2.7),
        run = reduce ? 1 : ss(0.5, 1.7, st),
        gr = wE(T0),
        lim = RR / 1.26 / dx,
        rr = RR * 0.15 * (1 + 0.85 * loose),
        drift = reduce ? 0 : Math.sin(now * 0.0004) * 0.22;
      const strand = (v) => {
        const a = Math.abs(v),
          e = nar ? 1 : ss(lim * 0.55, 1, a),
          ang =
            (i / (PAIRS.length - 1) - 0.5) * Math.PI +
            ss(-lim * 1.15, lim * 1.15, v) * (6.283 + 3.1 * loose) +
            drift -
            loose * 1.6,
          w = 1 - e,
          wv =
            (1 - v * v) *
            loose *
            (nar ? dx * 0.16 : gap * 0.62) *
            (Math.sin(v * 7.5 - T0 * 15 + i * 1.9) * 0.65 +
              Math.sin(v * 15 + T0 * 21 + i) * 0.35 * (st < 0 ? 0.6 : 1));
        return [
          X + dx * v,
          C[1] + y * e + wv + (nar ? 0 : w * (rr * Math.sin(ang) - (v / lim) * RR * 0.14)),
          mix(1, 0.5 + 0.5 * Math.cos(ang), w),
        ];
      };
      const path = (a, b, n) => {
        x.beginPath();
        for (let j = 0; j <= n; j++) {
          const q = strand(mix(a, b, j / n));
          x[j ? "lineTo" : "moveTo"](q[0], q[1]);
        }
      };
      const tint = (v) => {
          const t = ss(-0.45, 0.45, v);
          return `${mix(244, 255, t) | 0},${mix(239, 200, t) | 0},${mix(230, 138, t) | 0}`;
        },
        far = mix(-1, 1, gr);
      const ink = (c, al) => {
        const g = x.createLinearGradient(X - dx, 0, X + dx, 0);
        for (let j = 0; j <= 28; j++) {
          const v = j / 14 - 1;
          g.addColorStop(
            j / 28,
            `rgba(${c || tint(v)},${al(strand(v)[2], Math.abs(v)).toFixed(3)})`,
          );
        }
        return g;
      };
      const strandAt = (v, k) => {
        const q = strand(v),
          s = loose * (nar ? 1.5 : 5.5) * (1 - v * v) * (0.4 + 0.6 * q[2]);
        return [q[0], q[1] + Math.sin(v * 17 - T0 * 13 + k * 2.09) * s, q[2]];
      };
      const lit = hot == i ? 1.5 : 1;
      x.globalAlpha = on ? 1 : 0.16;
      x.lineCap = x.lineJoin = "round";
      if (gr > 0.01) {
        path(-1, far, 72);
        x.strokeStyle = ink(
          "7,6,12",
          (z, a) => 0.5 * mix(0.4, 1, z) * (1 - ss(lim * 0.9, lim * 1.15, a)),
        );
        x.lineWidth = 4.5;
        x.stroke();
        x.strokeStyle = ink("", (z, a) => 0.1 * z * lit);
        x.lineWidth = 6;
        x.stroke();
        x.strokeStyle = ink("", (z, a) =>
          cl((0.42 + 0.5 * z * z) * mix(1, 0.62, ss(lim, 1, a) * (1 - ss(0.9, 1, a))) * lit),
        );
        x.lineWidth = hot == i ? 2.8 : 1.8;
        x.stroke();
      }
      if (!reduce && loose > 0.02 && T0 > 0) {
        x.save();
        x.globalCompositeOperation = "lighter";
        for (let k = 0; k < 3; k++) {
          x.beginPath();
          for (let j = 0; j <= 64; j++) {
            const q = strandAt(mix(-1, far, j / 64), k);
            x[j ? "lineTo" : "moveTo"](q[0], q[1]);
          }
          x.lineWidth = nar ? 0.6 : 0.9;
          x.strokeStyle = ink(
            k == 1 ? "255,214,160" : "",
            (z, a) => 0.5 * loose * (0.35 + 0.65 * z),
          );
          x.stroke();
        }
        // the match that lights it
        if (T0 < 0.7) {
          const q = strand(-1),
            k = T0 / 0.7,
            r = (nar ? 12 : 30) * (0.5 + 0.5 * k),
            g = x.createRadialGradient(q[0], q[1], 0, q[0], q[1], r);
          g.addColorStop(0, `rgba(255,255,255,${0.9 * (1 - k)})`);
          g.addColorStop(0.25, `rgba(255,232,200,${0.4 * (1 - k)})`);
          g.addColorStop(1, "rgba(255,200,140,0)");
          x.fillStyle = g;
          x.fillRect(q[0] - r, q[1] - r, 2 * r, 2 * r);
        }
        // the head: a comet that gets its speed from the planet
        if (gr > 0 && gr < 1) {
          const vh = far,
            sp = Math.sin(cl(T0 / WG) * 3.1416),
            tail = 0.1 + 0.62 * sp;
          for (let j = 0; j < 26; j++) {
            const u = j / 26,
              v0 = vh - tail * (1 - u),
              v1 = vh - tail * (1 - (j + 1) / 26);
            if (v0 < -1) continue;
            const A = strand(v0),
              B = strand(v1),
              w = u * u * (0.4 + 0.6 * B[2]);
            for (const [lw, al] of [
              [15, 0.07],
              [6, 0.22],
              [2.4, 0.95],
            ]) {
              x.lineWidth = lw * (nar ? 0.35 : 1) * (0.25 + 0.75 * u);
              x.strokeStyle = `rgba(${tint(v1)},${al * w})`;
              x.beginPath();
              x.moveTo(A[0], A[1]);
              x.lineTo(B[0], B[1]);
              x.stroke();
            }
          }
          const q = strand(vh),
            r = (nar ? 9 : 30) * (0.6 + 0.5 * sp),
            z = 0.45 + 0.55 * q[2],
            g = x.createRadialGradient(q[0], q[1], 0, q[0], q[1], r);
          g.addColorStop(0, `rgba(255,255,255,${z})`);
          g.addColorStop(0.14, `rgba(255,240,214,${0.85 * z})`);
          g.addColorStop(0.4, `rgba(255,196,128,${0.24 * z})`);
          g.addColorStop(1, "rgba(255,160,90,0)");
          x.fillStyle = g;
          x.fillRect(q[0] - r, q[1] - r, 2 * r, 2 * r);
        }
        // what it sheds on the way
        for (let j = 0; j < (nar ? 10 : 34); j++) {
          const h1 = (j * 0.6180339 + i * 0.37) % 1,
            h2 = (j * 0.7548776 + i * 0.13) % 1,
            v = h1 * 2 - 1,
            born = (() => {
              const u = h1;
              return WG * (u < 0.5 ? Math.cbrt(u / 4) : 1 - Math.cbrt((1 - u) / 4));
            })(),
            a = T0 - born,
            L1 = 0.35 + 0.6 * h2;
          if (a < 0 || a > L1) continue;
          const q = strand(v),
            k = a / L1,
            s = (h2 - 0.5) * 2,
            px = q[0] + (26 * k - 9 * k * k) * (1.2 - h2),
            py = q[1] + s * (nar ? 10 : 30) * (1 - (1 - k) ** 2) + 14 * k * k;
          x.fillStyle = `rgba(${tint(v)},${0.95 * (1 - k) ** 1.5 * (0.4 + 0.6 * q[2])})`;
          const z = (nar ? 0.9 : 1.3) * (1 + h1) * (1 - 0.5 * k);
          x.beginPath();
          x.arc(px, py, z * 0.6, 0, 7);
          x.fill();
        }
        // arrival: the name takes the hit
        if (st > 0 && st < 1.1) {
          const q = strand(1),
            k = st / 1.1,
            e = 1 - (1 - k) ** 3,
            al = (1 - k) ** 2,
            r = nar ? 18 : 62,
            g = x.createRadialGradient(q[0], q[1], 0, q[0], q[1], r);
          g.addColorStop(0, `rgba(255,246,228,${al})`);
          g.addColorStop(0.18, `rgba(255,206,140,${0.55 * al})`);
          g.addColorStop(1, "rgba(255,150,70,0)");
          x.fillStyle = g;
          x.fillRect(q[0] - r, q[1] - r, 2 * r, 2 * r);
          for (const [d, m] of [[1, 0.8]]) {
            x.lineWidth = 1.6 * (1 - k) + 0.3;
            x.strokeStyle = `rgba(255,220,168,${0.8 * al * m})`;
            x.beginPath();
            x.arc(q[0], q[1], 4 + e * d * (nar ? 13 : 36), 0, 7);
            x.stroke();
          }
          for (let j = 0; j < (nar ? 7 : 16); j++) {
            const a = j * 2.39996 + i + 0.7 * Math.sin(j * 5.1),
              R1 =
                (nar ? 6 + 9 * ((j * 0.618) % 1) : 12 + 56 * ((j * 0.618 + i * 0.29) % 1) ** 1.6) *
                e,
              R0 = R1 * (0.35 + 0.6 * k);
            x.lineWidth = 1.5 * (1 - k) + 0.2;
            x.strokeStyle = `rgba(255,${(222 - 60 * k) | 0},${(168 - 90 * k) | 0},${al})`;
            x.beginPath();
            x.moveTo(q[0] + Math.cos(a) * R0, q[1] + Math.sin(a) * R0);
            x.lineTo(q[0] + Math.cos(a) * R1, q[1] + Math.sin(a) * R1 + 6 * k * k);
            x.stroke();
          }
        }
        x.restore();
      }
      // light runs the wires both ways; where it arrives, the logo takes the hit
      const glow = [0, 0];
      if (!reduce && run > 0) {
        x.save();
        x.globalAlpha *= run;
        x.globalCompositeOperation = "lighter";
        {
          const s0 = ((now * 0.00022 + i * 0.09) % 1) * 2.6 - 1.3;
          for (let j = 0; j < 20; j++) {
            const v = s0 + (j / 20 - 0.5) * 0.5;
            if (v < -1 || v > 0.975) continue;
            const A = strand(v),
              B = strand(v + 0.025),
              w = Math.sin((j / 20) * 3.1416);
            x.lineWidth = 5;
            x.strokeStyle = `rgba(${tint(v)},${0.16 * w * (0.3 + 0.7 * A[2]) * lit})`;
            x.beginPath();
            x.moveTo(A[0], A[1]);
            x.lineTo(B[0], B[1]);
            x.stroke();
          }
        }
        for (const d of [1, -1]) {
          const t = (now * 0.00019 + i * 0.618 + (d > 0 ? 0 : 0.5)) % 1,
            E = t / 0.86,
            hd = cl(E),
            tl = cl(E - 0.26),
            c = d > 0 ? "255,250,240" : "255,196,128",
            n = 22;
          if (hd > tl) {
            for (let j = 0; j < n; j++) {
              const u0 = j / n,
                A = strand(d * (mix(tl, hd, u0) * 2 - 1)),
                B = strand(d * (mix(tl, hd, (j + 1) / n) * 2 - 1)),
                w = u0 * u0 * (0.35 + 0.65 * B[2]) * lit;
              for (const [lw, al] of [
                [9, 0.1],
                [4, 0.26],
                [1.8, 0.95],
              ]) {
                x.lineWidth = lw * (nar ? 0.4 : 1) * (0.35 + 0.65 * u0);
                x.strokeStyle = `rgba(${c},${Math.min(1, al * w)})`;
                x.beginPath();
                x.moveTo(A[0], A[1]);
                x.lineTo(B[0], B[1]);
                x.stroke();
              }
            }
            if (E < 1) {
              const q = strand(d * (hd * 2 - 1)),
                z = 0.35 + 0.65 * q[2],
                o = x.createRadialGradient(q[0], q[1], 0, q[0], q[1], nar ? 6 : 15);
              o.addColorStop(0, `rgba(255,255,255,${z})`);
              o.addColorStop(0.15, `rgba(${c},${0.7 * z})`);
              o.addColorStop(0.45, `rgba(${c},${0.16 * z})`);
              o.addColorStop(1, `rgba(${c},0)`);
              x.fillStyle = o;
              x.fillRect(q[0] - 15, q[1] - 15, 30, 30);
              for (let j = 0; j < 4; j++) {
                const h = (now * 0.0021 + j * 0.25 + i * 0.31) % 1,
                  b = strand(d * (cl(hd - h * 0.12) * 2 - 1)),
                  y1 = Math.sin(j * 2.4 + i) * h * (nar ? 6 : 13);
                x.fillStyle = `rgba(${c},${0.85 * (1 - h) * z})`;
                x.fillRect(b[0] + Math.cos(j * 3 + i) * h * 6 - 1, b[1] + y1 - 1, 2, 2);
              }
            }
          }
          const g = run * ss(0.8, 0.86, t) * (1 - ss(0.86, 1, t)),
            k = d > 0 ? 1 : 0;
          glow[k] = g;
          if (g > 0.01) {
            const q = strand(d),
              X2 = q[0],
              r = nar ? 16 : 30,
              o = x.createRadialGradient(X2, q[1], 0, X2, q[1], r);
            o.addColorStop(0, `rgba(${c},${0.5 * g})`);
            o.addColorStop(1, `rgba(${c},0)`);
            x.fillStyle = o;
            x.fillRect(X2 - r, q[1] - r, 2 * r, 2 * r);
            const w = ss(0.86, 1, t);
            x.lineWidth = 1.4;
            x.strokeStyle = `rgba(${c},${0.75 * (1 - w) * g})`;
            x.beginPath();
            x.arc(X2, q[1], 5 + w * (nar ? 9 : 20), 0, 7);
            x.stroke();
          }
        }
        x.restore();
      }
      [0, 1].forEach((k) => {
        const tt = reduce ? 9 : k ? st + 0.05 : T0 + 0.12,
          e = ss(0, k ? 0.42 : 0.38, tt),
          bk = 1 + (k ? 0.16 : 0.06) * Math.exp(-Math.max(0, tt) * 5) * Math.cos(tt * 13),
          y = li.children[k],
          g = Math.max(glow[k], reduce || tt < 0 ? 0 : Math.exp(-tt * (k ? 1.5 : 3)));
        y.style.opacity = ss(0, 0.12, tt);
        y.style.clipPath =
          e < 1
            ? k
              ? `inset(-20px ${(1 - e) * 100}% -20px -20px)`
              : `inset(-20px -20px -20px ${(1 - e) * 100}%)`
            : "";
        y.style.transformOrigin = k ? "0 50%" : "100% 50%";
        y.style.transform =
          tt < 1.6 ? `translate(${(k ? -1 : 1) * (1 - e) * 14}px,-50%) scale(${bk})` : "";
        y.style.color =
          g > 0.02
            ? `rgb(${k ? "255," : "255,"}${mix(239, k ? 222 : 246, g) | 0},${mix(230, k ? 170 : 255, g) | 0})`
            : "";
        y.style.textShadow =
          g > 0.02
            ? `0 1px 6px #07060c,0 0 3px #07060c,0 0 ${14 * g}px rgba(${k ? "255,206,146" : "255,250,240"},${0.75 * g})`
            : "";
      });
      for (const [v, c] of [
        [-1, "#f4efe6"],
        [1, "#ffce96"],
      ]) {
        if (v > 0 ? gr < 1 : T0 < 0) continue;
        const q = strand(v);
        x.fillStyle = x.strokeStyle = c;
        x.beginPath();
        x.arc(q[0], q[1], 2.9, 0, 7);
        x.fill();
        x.save();
        x.globalAlpha *= 0.4;
        x.lineWidth = 1;
        x.beginPath();
        x.arc(q[0], q[1], hot == i ? 7 : 5, 0, 7);
        x.stroke();
        x.restore();
      }
      x.globalAlpha = 1;
    });
    $("end").style.opacity = ss(0.45, 0.8, cool);
    $("end").style.transform = `translateY(${(1 - ss(0.45, 0.8, cool)) * 24}px)`;
    const ag = $("again");
    if (ag) {
      ag.style.opacity = f;
      ag.style.visibility = f > 0.05 ? "visible" : "hidden";
    }

    // braced between the worlds, spun by the blast, adrift in the exact middle of nothing, then sat on whatever turns up
    if (phase != "break") $("cam").style.visibility = "hidden";
    const nh = $("nova").offsetHeight || 90,
      top = C[1] - RR - nh * 0.42,
      hop = lava > 0.12 ? Math.abs(Math.sin(now * 0.011)) * RR * 0.17 * ss(0.12, 0.4, lava) : 0,
      up = pre ? 0 : phase == "break" ? ss(0.1, 0.5, rb) : 1,
      sp = pre ? 0 : ss(0, 2.6, since),
      bob = Math.sin(now * 0.0021) * 9;
    let nx = C[0] + (pre ? Math.sin(now * 0.06) * 2.6 : Math.sin(now * 0.0013) * 16 * (1 - up)),
      ny = mix(
        C[1] + (pre ? 0 : bob),
        Math.max(nh * 0.6 + (tall ? 150 : 96) * (1 - ss(0, 0.4, cool)), top) -
          hop -
          (phase == "break" ? 26 + bob * 0.6 : 0),
        up,
      );
    const A = perform(now, pre, nx, ny, nh, C, Rp, tall);
    pose(A);
    {
      const d = Math.min(0.12, Math.max(0, (now - NV.t) / 1000)),
        e = 1 - Math.exp(-d * 13);
      NV.t = now;
      for (const [k, v] of [
        ["lean", A.lean || 0],
        ["sq", A.sq || 0],
        ["x", A.x || 0],
        ["y", A.y || 0],
        ["fl", A.hold || 0],
      ])
        NV[k] += (v - NV[k]) * e;
      if (!reduce && !pre) {
        nx += NV.x;
        ny += NV.y + (phase == "break" ? bob * 0.6 * NV.fl : 0);
      }
    }
    const kick = pre ? 0 : Math.sin(ss(0, 1.7, since) * Math.PI);
    nx += kick * W * 0.16;
    ny -= kick * Hh * 0.2;
    const rot = pre
      ? Math.sin(now * 0.045) * 4
      : (1 - Math.pow(1 - sp, 3)) * 1440 * (phase == "break" && since < 2.6 ? 1 : 0) +
        (phase == "break"
          ? Math.sin(now * 0.0016) * 16 * (1 - up)
          : lava > 0.12
            ? Math.sin(now * 0.022) * 13 * ss(0.12, 0.4, lava)
            : 0);
    $("nova").style.visibility = "visible";
    $("nova").style.transform =
      `translate(${nx}px,${ny}px) rotate(${rot + (pre || reduce ? 0 : NV.lean)}deg) scale(${pre ? 1 + 0.05 * Math.sin(now * 0.05) : 1 + NV.sq},${pre ? 1 - 0.05 * Math.sin(now * 0.05) : 1 - NV.sq})`;
    $("nova").style.opacity = 1;
    if (A.spark && !pre)
      for (let i = 0; i < 7; i++) {
        const t = (now * 0.0011 + i / 7) % 1,
          q = i % 2 ? 1 : -1,
          a = i * 2.4,
          S = Math.max(2, nh * 0.035);
        x.fillStyle = `rgba(${i % 3 ? "255,122,147" : "255,217,168"},${0.95 * (1 - t)})`;
        x.fillRect(
          Math.round(nx + q * nh * 0.44 + Math.cos(a) * t * nh * 0.3),
          Math.round(ny - nh * 0.1 - t * nh * 0.42 + Math.sin(a) * 4),
          S,
          S,
        );
      }
    if (!pre && (A.smoke || A.sweat))
      for (let i = 0; i < 6; i++) {
        const t = (now * 0.0009 + i / 6) % 1,
          S = Math.max(2, nh * (A.sweat ? 0.03 : 0.045)),
          q = i % 2 ? 1 : -1;
        if (A.sweat) {
          x.fillStyle = `rgba(159,211,255,${0.95 * (1 - t)})`;
          x.fillRect(
            Math.round(nx + q * nh * (0.3 + 0.22 * t)),
            Math.round(ny - nh * (0.42 + 0.1 * Math.sin(t * 3.1)) + t * nh * 0.15),
            S,
            S * 1.5,
          );
        } else {
          const X = A.smoke == 1 ? nx + nh * 0.36 : nx + Math.sin(i * 2.4) * nh * 0.3,
            Y = A.smoke == 1 ? ny - nh * 0.12 : ny + nh * 0.4;
          x.fillStyle = `rgba(${A.smoke == 2 ? "214,205,198" : "150,142,166"},${0.6 * (1 - t) * Math.min(1, t * 6)})`;
          x.fillRect(
            Math.round(X + Math.sin(t * 6 + i) * nh * 0.05),
            Math.round(Y - t * nh * (A.smoke == 1 ? 0.4 : 0.7)),
            S * (1 + t),
            S * (1 + t),
          );
        }
      }
    // someone else is out here. Two eyes first, then a shape; a hand goes up and the pieces obey; then nobody
    const ca =
        pre || phase != "break" || reduce ? 0 : ss(0.13, 0.19, rb) * (1 - ss(0.84, 0.89, rb)),
      cs = $("cam").style;
    cs.visibility = ca > 0.01 ? "visible" : "hidden";
    {
      const o = reduce || pre ? 0 : ss(0.14, 0.19, cool) * (1 - ss(0.36, 0.42, cool)),
        t = $("tag"),
        q = t.style;
      q.visibility = o > 0.01 ? "visible" : "hidden";
      q.opacity = o;
      if (o > 0.01) {
        const tw = t.offsetWidth,
          th = t.offsetHeight,
          rr = Rp * 1.26;
        if (tall || W < 760)
          q.transform = `translate(${W / 2 - tw / 2}px,${Math.min(C[1] + rr * 1.2, Hh - th - 90)}px)`;
        else {
          const X = Math.max(20, C[0] - rr * 1.75 - tw),
            Y = C[1] - rr * 0.42 - th / 2;
          q.transform = `translate(${X}px,${Y}px)`;
          t.firstChild.style.width =
            Math.max(0, C[0] - rr * 0.62 - X - tw - 14) * ss(0.14, 0.22, cool) + "px";
        }
      }
    }
    {
      const L =
          pre || phase != "break" || reduce
            ? 0
            : [
                [0.195, 0.272, "It does not."],
                [0.302, 0.345, "Be still."],
                [0.405, 0.475, "What breaks,"],
                [0.475, 0.565, "I make whole."],
                [0.655, 0.735, "Every one of them survived."],
                [0.8, 0.868, "No. You were never here."],
              ].find((k) => rb > k[0] && rb < k[1]),
        d = $("dl");
      if (L) {
        if (d.textContent !== L[2]) d.textContent = L[2];
        const w = L[1] - L[0],
          o = ss(0, 0.22, (rb - L[0]) / w) * (1 - ss(0.84, 1, (rb - L[0]) / w));
        d.style.opacity = o;
        d.style.letterSpacing = (0.07 * (1 - ss(0, 1, (rb - L[0]) / w))).toFixed(3) + "em";
      } else if (d.style.opacity !== "0") {
        d.style.opacity = 0;
        d.textContent = "";
      }
    }
    if (ca > 0.01) {
      const show = ss(0.17, 0.29, rb) * (1 - ss(0.79, 0.85, rb)),
        X = W * (tall ? 0.24 : 0.2),
        Y = Hh * (tall ? 0.815 : 0.47) + Math.sin(now * 0.0012) * 4;
      cs.opacity = ca;
      cs.transform = `translate(${X}px,${Y}px) translate(-50%,-50%)`;
      const i = $("cam").firstChild.style;
      i.backgroundPosition =
        ((rb > 0.29 && rb < 0.86 ? 3 : 0) + (((now / 170) | 0) % 3)) * 20 + "% 0";
      i.filter = `brightness(${(0.1 + 0.9 * show).toFixed(2)})`;
      i.opacity = ss(0.15, 0.2, rb) * (1 - ss(0.81, 0.86, rb));
      const m = cast();
      if (m > 0.01) {
        const ch = $("cam").offsetHeight,
          hx = X + ch * 0.9 * 0.4,
          hy = Y - ch * 0.262,
          on = (q, r, al) => {
            const g = x.createRadialGradient(q[0], q[1], 0, q[0], q[1], r);
            g.addColorStop(0, `rgba(214,255,226,${al})`);
            g.addColorStop(0.18, `rgba(92,240,150,${al * 0.62})`);
            g.addColorStop(0.5, `rgba(30,160,90,${al * 0.18})`);
            g.addColorStop(1, "rgba(10,90,50,0)");
            x.fillStyle = g;
            x.fillRect(q[0] - r, q[1] - r, 2 * r, 2 * r);
          };
        const FY = Y + ch * 0.47,
          RG = (cx, cy, rx, ry, rot, n, al, lw) => {
            x.lineWidth = lw;
            x.strokeStyle = `rgba(120,240,165,${al})`;
            x.beginPath();
            x.ellipse(cx, cy, rx, ry, 0, 0, 6.2832);
            x.stroke();
            x.beginPath();
            for (let i = 0; i < n; i++) {
              const a = rot + (i / n) * 6.2832,
                k = i % 4 ? 1.035 : 1.09;
              x.moveTo(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
              x.lineTo(cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k);
            }
            x.stroke();
          };
        {
          const g = x.createRadialGradient(
            C[0],
            C[1],
            Rp * 1.3,
            C[0],
            C[1],
            Math.hypot(W, Hh) * 0.62,
          );
          g.addColorStop(0, "rgba(3,7,6,0)");
          g.addColorStop(1, `rgba(3,8,6,${0.72 * m})`);
          x.fillStyle = g;
          x.fillRect(0, 0, W, Hh);
        }
        x.save();
        x.globalCompositeOperation = "lighter";
        x.lineCap = "round";
        // behind him: a slow green dark, tongues of it climbing off the cloak, grit that has forgotten to fall
        x.save();
        x.translate(X, Y);
        x.scale(0.62, 1);
        {
          const r = ch * 0.98,
            g = x.createRadialGradient(0, 0, ch * 0.12, 0, 0, r),
            b = m * (0.9 + 0.1 * Math.sin(now * 0.0021));
          g.addColorStop(0, `rgba(38,170,96,${0.4 * b})`);
          g.addColorStop(0.45, `rgba(16,96,56,${0.24 * b})`);
          g.addColorStop(1, "rgba(4,40,24,0)");
          x.fillStyle = g;
          x.fillRect(-r, -r, 2 * r, 2 * r);
        }
        x.restore();
        for (let i = 0; i < 13; i++) {
          const t = (now * 0.00019 + i * 0.381) % 1,
            sd = i * 2.399,
            bx = X + Math.sin(sd) * ch * 0.3,
            h = ch * (0.28 + 0.16 * Math.sin(sd * 3)),
            y0 = FY - t * ch * 0.95,
            al = m * Math.sin(t * 3.1416) * 0.3;
          x.beginPath();
          for (let j = 0; j <= 10; j++) {
            const q = j / 10;
            x[j ? "lineTo" : "moveTo"](
              bx +
                Math.sin(q * 3.4 + now * 0.0016 + sd) * ch * 0.045 * (0.4 + q) +
                (X - bx) * 0.35 * t * q,
              y0 - h * q,
            );
          }
          const g = x.createLinearGradient(0, y0, 0, y0 - h);
          g.addColorStop(0, "rgba(60,220,130,0)");
          g.addColorStop(0.35, `rgba(70,225,135,${al})`);
          g.addColorStop(1, "rgba(150,255,190,0)");
          x.strokeStyle = g;
          x.lineWidth = ch * 0.022;
          x.stroke();
          x.lineWidth = ch * 0.006;
          x.stroke();
        }
        for (let i = 0; i < 26; i++) {
          const t = (now * 0.00008 * (1 + (i % 3) * 0.4) + i * 0.618) % 1,
            sd = i * 1.7,
            s = Math.max(2, ch * 0.0125 * (1 + (i % 2))),
            al = m * Math.sin(t * 3.1416);
          x.fillStyle = i % 4 ? `rgba(96,220,142,${0.55 * al})` : `rgba(214,255,226,${0.85 * al})`;
          x.fillRect(
            Math.round(X + Math.sin(sd * 5) * ch * 0.52 + Math.sin(now * 0.0009 + sd) * 6),
            Math.round(FY - t * ch * 1.12),
            s,
            s,
          );
        }
        RG(X, FY, ch * 0.46, ch * 0.085, now * 0.0003, 28, 0.42 * m, 1.2);
        RG(X, FY, ch * 0.62, ch * 0.118, -now * 0.0002, 40, 0.2 * m, 1);
        // round the world itself, two great turning circles, and the wave that stops everything
        {
          const R1 = Rp * 1.75,
            R2 = Rp * 2.02;
          RG(C[0], C[1], R1, R1, now * 0.00016, 48, 0.17 * m, 1);
          RG(C[0], C[1], R2, R2, -now * 0.0001, 72, 0.1 * m, 1);
        }
        {
          const w = ss(0.3, 0.345, rb);
          if (w > 0 && w < 1) {
            const r = w * Math.hypot(W, Hh) * 0.8;
            for (const [lw, al] of [
              [26, 0.05],
              [8, 0.12],
              [1.6, 0.5],
            ]) {
              x.lineWidth = lw;
              x.strokeStyle = `rgba(120,245,170,${al * (1 - w)})`;
              x.beginPath();
              x.arc(hx, hy, r, 0, 6.2832);
              x.stroke();
            }
          }
        }
        on([hx, hy], ch * (0.3 + 0.03 * Math.sin(now * 0.013)), m);
        const held = shards
          .filter((a) => a.mg > 0.02 && !a.hit && a.u > 0.05)
          .map((a) => {
            const z = 1 / (1 - a.x[2] * pz),
              X = C[0] + a.x[0] * Rp * z,
              Y = C[1] - a.x[1] * Rp * z;
            return [
              a,
              X > -40 && X < W + 40 && Y > -40 && Y < Hh + 40 ? a.rad * z * (0.6 + 0.4 * a.u) : 0,
            ];
          })
          .filter((k) => k[1] > 0)
          .sort((a, b) => b[1] - a[1])
          .slice(0, tall ? 6 : 9);
        for (const [a] of held) {
          const z = 1 / (1 - a.x[2] * pz),
            px = C[0] + a.x[0] * Rp * z,
            py = C[1] - a.x[1] * Rp * z,
            pr = Math.max(9, a.rad * Rp * z * 1.08),
            al = a.mg * m * ss(1, 0.82, a.u),
            sd = SD[a.i].seed * 6.28,
            vx = px - hx,
            vy = py - hy,
            l = Math.hypot(vx, vy) || 1,
            ux = vx / l,
            uy = vy / l,
            bend = l * 0.24 * Math.sin(sd * 3 + now * 0.0008);
          // one strand from the palm, breathing, ending where it takes hold
          const at = (t) => {
            const s = 1 - t,
              b = 4 * t * s * bend + Math.sin(t * 15 - now * 0.011 + sd) * 5 * Math.sin(t * 3.1416),
              q = t * (l - pr * 0.8);
            return [hx + ux * q - uy * b, hy + uy * q + ux * b];
          };
          x.beginPath();
          for (let j = 0; j <= 26; j++) {
            const q = at(j / 26);
            x[j ? "lineTo" : "moveTo"](q[0], q[1]);
          }
          for (const [w, c, k] of [
            [8, "30,150,85", 0.1],
            [2.6, "60,205,120", 0.26],
            [0.9, "196,246,212", 0.55],
          ]) {
            x.lineWidth = w;
            x.strokeStyle = `rgba(${c},${k * al})`;
            x.stroke();
          }
          const h = (now * 0.0011 + sd) % 1;
          on(at(1 - h), 9, al * 0.8);
          // and two loops turning around the piece itself
          for (const d of [0, 1]) {
            x.beginPath();
            x.ellipse(
              px,
              py,
              pr * 1.12,
              pr * (0.3 + 0.16 * d),
              sd + d * 1.5 + now * 0.0006,
              now * 0.004 * (d ? -1 : 1) + sd,
              now * 0.004 * (d ? -1 : 1) + sd + 4.1,
            );
            x.lineWidth = 4;
            x.strokeStyle = `rgba(50,210,120,${0.14 * al})`;
            x.stroke();
            x.lineWidth = 1.1;
            x.strokeStyle = `rgba(190,255,212,${0.5 * al})`;
            x.stroke();
          }
        }
        x.restore();
      }
    }
    line(
      reduce
        ? ""
        : pre
          ? D < 1.33
            ? "My arms are tiny!"
            : ""
          : phase == "break"
            ? since < 2.1
              ? ""
              : rb < 0.05
                ? "...hello?"
                : rb < 0.155
                  ? "Oh. It does that by itself."
                  : rb < 0.35
                    ? ""
                    : rb < 0.4
                      ? "I am SO still."
                      : rb < 0.572
                        ? ""
                        : rb < 0.648
                          ? "But none of these match!"
                          : rb < 0.742
                            ? ""
                            : rb < 0.795
                              ? "Can I name it?"
                              : rb < 0.89
                                ? ""
                                : rb < 0.985
                                  ? "...I was helping too."
                                  : ""
            : lava > 0.3
              ? "Hot. Hot. HOT!"
              : cool > 0.09 && cool < 0.42
                ? "I am calling it Battleworld."
                : cool > 0.75
                  ? tall
                    ? "Sort of round."
                    : "There. Sort of round."
                  : "",
    );
    const sb = $("say"),
      bw = sb.offsetWidth,
      bh = sb.offsetHeight,
      side = !pre && up > 0.9 && nx + nh * 0.55 + bw < W - 8;
    sb.style.transform = side
      ? `translate(${Math.min(nx + nh * 0.55, W - bw - 10)}px,${ny - bh * 0.6}px)`
      : `translate(${cl(nx - bw / 2, 10, W - bw - 10)}px,${ny - nh * 0.62 - bh - 8}px)`;
  }

  raf = requestAnimationFrame(tick);
  return {
    supported: !!gl,
    /** Every texture has arrived (or failed: the film still runs on flat colours). */
    ready: hung,
    play(on) {
      playing = on;
    },
    /** 0..1 through the stretch after the film: past a third, the story returns to the lake. */
    setTail(v) {
      tail = v;
    },
    setSound(on) {
      setSound(on);
    },
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      life.abort();
      void snd?.ctx.close();
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
      root.innerHTML = "";
    },
  };
}
