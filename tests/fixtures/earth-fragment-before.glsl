precision highp float;
uniform sampler2D dayT,nightT,dDay,dRel,dNight,dImp;uniform vec2 res;uniform vec3 g;uniform vec2 rot;uniform vec3 sun;uniform float dpr;uniform float nf;
uniform vec4 dbb;uniform float dk;uniform float lt;uniform float zw;uniform vec3 hot[24];   // Phase 1 regional detail: bounding box (lon0,lat0,lon1,lat1 in radians) and fade-in
const float PI=3.14159265;
#ifndef LT0
#define LT0 .44
#define LT1 .30
#define LSEA .66,.68,.71
#endif
void main(){
  vec2 px=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y)/dpr;
  vec2 d=(px-g.xy)/g.z; float r2=dot(d,d); if(r2>1.){gl_FragColor=vec4(0.);return;}
  float X=d.x,Y=-d.y,Zd=sqrt(1.-r2),c0=cos(rot.y),s0=sin(rot.y);
  float sp=c0*Y+s0*Zd, phi=asin(clamp(sp,-1.,1.)), cpcd=-s0*Y+c0*Zd, lam=rot.x+atan(X,cpcd);
  float ua=(lam+PI)/(2.*PI);
  #ifdef DER
  float u1=fract(ua), u2=fract(ua+.5)-.5; ua = fwidth(u1) <= fwidth(u2)+1e-6 ? u1 : u2;  // pick the copy of x with no jump here: no seam at 180° or over the poles
  #endif
  vec2 uv=vec2(ua,(PI*.5-phi)/PI);  // no fract(): textures repeat, and fract's jump at 180° made a visible line (wrong mipmap) down the Pacific
  // Investedia grade (owner 20 Nov 2026): satellite detail, black-and-orange identity. No blue oceans, no green land.
  vec3 day=texture2D(dayT,uv).rgb; float gl0=dot(day,vec3(.299,.587,.114)); float sea=smoothstep(.02,.09,day.b-day.r)*(1.-smoothstep(.28,.45,gl0));  // ocean from the global image: flat, no tile blocks
  // Phase 1 (owner 21 Nov 2026): when zoomed in, a sharper NASA image of just the area on screen replaces the global one, faded at its edges
  float lw=lam; if(lw<dbb.x-PI) lw+=2.*PI; if(lw>dbb.z+PI) lw-=2.*PI;
  vec2 duv=vec2((lw-dbb.x)/(dbb.z-dbb.x),(dbb.w-phi)/(dbb.w-dbb.y));
  float inD=dk*smoothstep(0.,.04,min(duv.x,1.-duv.x))*smoothstep(0.,.04,min(duv.y,1.-duv.y));
  if(inD>0.){ vec4 dd=texture2D(dDay,duv); day=mix(day,dd.rgb,inD*(1.-sea)*dd.a); }  // .a = this tile has arrived (else the global image shows: no black gaps)
  float lum=dot(day,vec3(.299,.587,.114));
  // (sea computed above)  // full-strength ocean mask so zoomed-in and global oceans match  // Blue Marble oceans are dark blue: detect them
  float tone=.06+.17*pow(smoothstep(.04,.8,lum),.85);  /* softer contrast (deserts calmer) */                                // monochrome: charcoal to cool grey, terrain kept as light/dark texture (owner 20 Nov 2026: no sepia)
  vec3 nat=day/max(lum,.04);                                                 // the real colour of this spot, without its brightness
  vec3 base=vec3(tone)*vec3(1.,.995,.985);  // owner 21 Nov 2026: no colour (no green), neutral grey              // owner 20 Nov 2026: dark neutral land with a trace of natural colour and warmth (not sepia, not flat grey)
  vec4 rr4=inD>0.?texture2D(dRel,duv):vec4(.5,.5,.5,0.); float rel=mix(.5,rr4.r,rr4.a);                                  // NASA ASTER elevation relief (light from the north-west)
  // relief (owner 21 Nov 2026): directional light from the north-west; lit slopes a touch warm, shaded slopes cool and deep; flat land stays calm
  float sh=rel-.5, mtn=smoothstep(.03,.2,abs(sh));
  vec3 relk=vec3(1.)+vec3(1.25,1.18,1.08)*max(sh,0.)*1.6*mtn+vec3(1.0,1.04,1.12)*min(sh,0.)*1.75*mtn;
  base*=mix(vec3(1.),max(relk,vec3(.18)),inD*(1.-sea));
  // built-up areas (owner 21 Nov 2026): NASA/Landsat man-made impervious surface, 30 m (light blue = sparse ... dark blue = dense)
  vec4 im=inD>0.?texture2D(dImp,duv):vec4(0.); float dens=im.a*clamp(1.15-im.r*1.35,.22,1.);   // rural 0 · suburban ~.3 · urban core ~1
  base=mix(base,(vec3(.24,.232,.218)+vec3(.30,.285,.25)*dens*dens)*(.85+.3*lum/max(.1,lum+.05)),smoothstep(.0,.1,dens)*inD*(1.-sea));  /* owner 22 Nov 2026 (B): built-up areas read as light concrete grey by day */  // stronger: city cores clearly lighter than suburbs, suburbs than countryside; Landsat texture kept inside  // denser = lighter warm grey; roads and urban fabric appear
  if(false){ vec3 g0=texture2D(dayT,uv).rgb; float l0=dot(g0,vec3(.299,.587,.114));      // global sea mask too: Landsat has no data / grey water offshore
    sea=max(sea,max(smoothstep(.04,.16,g0.b-g0.r)*(1.-smoothstep(.28,.45,l0))*smoothstep(.0,.03,.06-im.a),inD*(1.-smoothstep(.0,.03,lum)))); }
  base=mix(base,vec3(.038,.038,.048),sea);                                   // oceans almost black
  float cp=cos(phi), sdot=sin(phi)*sun.z+cp*cos(lam-sun.x)*sun.y;          // cos(angle to the sun)
  float dayk=smoothstep(-.07,.16,sdot);
  vec3 col=base*mix(nf,1.15,dayk)*mix(.8,1.,Zd);  /* nf: night floor, .22 on the globe, lighter on the homepage (owner 28 Nov 2026) */                        // owner 20 Nov 2026 (B): clear day/night
  col+=vec3(.05,.045,.04)*smoothstep(.12,0.,abs(sdot))*.6;                 // soft dusk edge
  float L0=texture2D(nightT,uv).r; float L=pow(max(0.,(L0-.09)/.91),1.25);
  float core=smoothstep(.15,.85,L);
  /* owner 22 Nov 2026 (zoom pop): as you zoom in, the global lights move gradually to the same calm curve the sharp tiles use,
     so the tiles only add sharpness when they arrive, not a jump in brightness */
  { float xg=max(0.,(L0-.3)/.7), xg3=pow(xg,1.6); L=mix(L,.4*xg3/(xg3+.3),zw); core=mix(core,smoothstep(.5,1.,xg),zw); }
  vec4 nd4=texture2D(dNight,duv); if(inD>0.&&nd4.a>0.){ float x=max(0.,(nd4.r-.4)/.6), x3=pow(x,1.6); float Ld=.4*x3/(x3+.3);  /* owner 21 Nov 2026: calmer zoomed-in lights, only real built-up cores */   // compressed highs: no white hotspots, detail kept
    L=mix(L,Ld,inD*nd4.a); core=mix(core,smoothstep(.5,1.,x),inD*nd4.a); }                                        // only the densest cores turn warm white  // NASA VIIRS 500 m metro lights (calmer curve: this layer is brighter)         // city lights only (drops Black Marble's faint ground)
  col+=mix(vec3(1.,.6,.26),vec3(1.,.9,.76),core)*L*1.55*(1.-dayk);  // real night lights: amber/soft orange in the fainter areas, warm white in the brightest cores                                 // tiny ivory points, very little amber; orange stays for data
  /* owner 22 Nov 2026 (B, city footprint): thin orange outline where the built-up area ends (main urban areas only); faint at night */
  #ifdef DER
  { vec2 o=vec2(.006,.006*(dbb.z-dbb.x)/max(1e-4,dbb.w-dbb.y)); float sd=0.; for(int i=-2;i<=2;i++) for(int j=-2;j<=2;j++){ vec4 q=texture2D(dImp,duv+vec2(float(i),float(j))*o); sd+=q.a*clamp(1.15-q.r*1.35,.22,1.); } sd/=25.;  /* smoothed: only large built-up areas get an edge, not every village */
    float dc=smoothstep(.36,.46,sd); float w=fwidth(dc); float edge=1.-smoothstep(0.,max(w*1.6,1e-4),abs(dc-.5)); col=mix(col,vec3(1.,.48,.1),edge*inD*(1.-sea)*mix(.22,.55,dayk)); }
  #endif
  /* owner 22 Nov 2026: news places light up as the city itself when zoomed in (instead of a big orange dot) */
  if(inD>0.){ float hk=0.; vec3 P=vec3(cos(phi)*cos(lam),cos(phi)*sin(lam),sin(phi));
    for(int i=0;i<24;i++){ vec3 h=hot[i]; if(h.z<=0.) continue; vec3 Q=vec3(cos(h.y)*cos(h.x),cos(h.y)*sin(h.x),sin(h.y)); float ang=acos(clamp(dot(P,Q),-1.,1.)); hk=max(hk,h.z*(1.-smoothstep(.002,.0075,ang))); }
    float urb=smoothstep(.04,.3,dens); col=mix(col,col*.7,hk*urb*inD*(1.-sea)); col+=vec3(1.,.38,.05)*hk*.6*urb*inD*(1.-sea); }  /* built-up areas only (owner 22 Nov: close in, countryside turned orange too) */  /* orange city glow on top of the lights (same hue as the lights, so it is added, not blended) */
  if(lt>.5){  // light theme (owner 21 Nov 2026): soft grey-blue oceans, light warm-grey land with the same terrain, gentle night side, faint lights
    float t2=LT0+LT1*smoothstep(.03,.75,lum); vec3 land=vec3(t2)*vec3(1.,.995,.985);
    vec3 lc=mix(land,vec3(LSEA),sea); lc*=mix(1.,.58+.84*rel,inD*(1.-sea)); lc=mix(lc,vec3(.50,.49,.47)+vec3(.1)*(1.-dens),smoothstep(.32,.75,dens)*inD*.85*(1.-sea));  /* light mode: built-up areas as concrete grey, denser = darker (owner 21 Nov 2026) */
    col=lc*mix(.72,1.,dayk)*mix(.9,1.,Zd)+mix(vec3(1.,.6,.26),vec3(1.,.85,.6),core)*L*.5*(1.-dayk); }
  float edge=smoothstep(1.,1.-2.2/(g.z*dpr),sqrt(r2));                     // 1-2 device pixel antialiased rim
  gl_FragColor=vec4(col*edge,edge);
}