// Millimetres in a face-local frame with the origin between the two eyes.
export const bareGLSL = /* glsl */ `
vec3 catFacePoint(vec3 rest) {
    vec3 p = 1000. * rest - vec3(216.30, 353.55, 84.20);
    return vec3(dot(p.xz, vec2(.8320503,-.5547002)), p.y,
                dot(p.xz, vec2(.5547002,.8320503)));
}

vec2 catSocket(vec3 p) {
    float x = abs(p.x) - 25.5;
    return vec2(x, p.y - .20*sign(p.x) - .15*x);
}

float bare(vec3 rest) {
    if (rest.y < .307 || rest.y > .372 || rest.z < .041) return 0.;
    vec3 p = catFacePoint(rest);
    if (p.z < -10. || abs(p.x) > 42.) return 0.;
    vec2 e = catSocket(p)/vec2(11.7, 9.85);
    float eye = 1.-smoothstep(1., 1.42, dot(e,e));
    float x = abs(p.x-.35);
    float nose = max(max(-p.y-36.+1.15*x, p.y+24.5), x-8.8);
    float lip = max(abs(p.y+39.3+.31*x)-1., x-15.);
    return max(eye, 1.-smoothstep(-.2, 1.45, min(lip,nose)));
}
`;

// Evaluate the lip line on the moving jaw in head space. The upper lip
// follows the two pads, while the tongue sits behind the lower rim.
export const mouthGLSL = /* glsl */ `
uniform vec3 smile;
uniform mat4 head;

float catNoise(vec2 p) {
    vec3 q = fract(p.xyx*vec3(.1031,.1030,.0973));
    q += dot(q, q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
}

vec3 mouth(vec3 world, vec3 coat, bool retro) {
    vec3 p=catFacePoint(transpose(mat3(head))*(world-head[3].xyz));
    float jaw=smile.x, lift=smile.y;
    float width=8.+6.*lift+3.5*jaw;
    float x=(p.x-.35)/width, a=abs(x);
    if (p.z< -6. || abs(p.x)>27. || p.y> -32.) return coat;
    // The scan has a painted crease between the closed lips. Cover the
    // stretched ends of that crease with short, downward-swept chin fur.
    if (!retro) {
        float chin=smoothstep(-6.,3.,p.z)*smoothstep(33.,42.,-p.y);
        chin*=1.-smoothstep(15.,27.,abs(p.x));
        vec2 sweep=vec2(8.*p.x+.054*p.x*p.y,1.92*p.y-.61*abs(p.x));
        float fibre=catNoise(floor(sweep))+.6*catNoise(floor(sweep*1.65));
        vec3 cream=vec3(.76,.704,.665)+.079*(fibre-.8)-.0017*p.x;
        cream*=1.-.13*smoothstep(57.,71.,-p.y);
        coat=mix(coat,cream,.82*chin*smoothstep(.11,.52,jaw));
    }
    float u=min(a,1.);
    float top=-38.7+lift*(.9+1.8*u*u)-2.45*sin(u*3.14159);
    float bulge=max(0.,1.-x*x);
    float bottom=-38.7+lift*(.9+2.15*a*a)-(20.8*jaw+1.25*lift)*bulge;
    float opening=max(0.,top-bottom);
    float down=top-p.y;
    float edge=min(down,opening-down);
    if(a>1.)edge=-length(vec2((a-1.)*width,down));
    float aa=retro?.85:clamp(.57*fwidth(edge),.52,1.4);
    float visible=smoothstep(.015,.17,jaw);
    float rim=smoothstep(-1.65-aa,.15+aa,edge)*visible;
    vec3 lip=mix(vec3(.31,.14,.132),vec3(.46,.24,.212),smoothstep(3.,18.,down));
    vec3 throat=mix(vec3(.132,.039,.043),vec3(.41,.165,.174),smoothstep(0.,17.,down));
    // Rounded tongue, a shallow central furrow and two wet side margins.
    float height=(-38.7+.9*lift-p.y)/max(.1,jaw);
    float tongue=height-6.-25.*x*x;
    vec2 glint=vec2((a-.34)*width,height-15.8);
    float wet=1.-smoothstep(.10,1.28,length(glint*vec2(1.5,.9)));
    vec3 pink=mix(vec3(.31,.108,.119),vec3(.72,.36,.37),smoothstep(5.,20.,height));
    pink+=.27*wet-.052*exp(-180.*x*x)*(1.-smoothstep(11.,19.,height));
    if(!retro)pink+=.042*(catNoise(floor(p.xy*3.))-.5);
    vec3 inside=mix(throat,pink,smoothstep(-1.,3.,tongue));
    float tooth=1.03-abs((a-.55)*width)-.48*down;
    inside=mix(inside,vec3(.76,.586,.51),smoothstep(-aa,aa,tooth)*smoothstep(.66,.95,jaw));
    inside*=.74+.26*smoothstep(0.,3.,edge);
    vec3 color=mix(lip,inside,smoothstep(-aa,aa+.6,edge));
    float shade=smoothstep(-3.8,0.,edge)*visible;
    return mix(coat*(1.-shade*.48),color,rim);
}
`;

export const faceGLSL = mouthGLSL + /* glsl */ `
uniform mat3 uFaceFrame;
uniform sampler2D lids;
uniform vec4 expression;

// Two fitted seam curves in the cropped 736 x 352 albedo. Map each
// lid from its moving margin back to the corresponding half of the fur.
vec3 lidAlbedo(vec3 p, vec2 q, float x, float upper, float lower) {
    float u = clamp(x, -1.1, 1.1);
    float seam = p.x < 0.
        ? -5.57 + u*(-.855 + u*(1.492 + u*(1.428 - .646*u)))
        : -5.21 + u*(-.598 + u*(1.066 + u*(1.565 - .475*u)));
    float above = max(0.,q.y - upper*8.55);
    float below = max(0.,lower*8.55 - q.y);
    float stretch = 1. - smoothstep(.9,1.55,abs(x));
    float v = seam + .15*q.x + above - below;
    v += above*max(0.,upper*8.55-seam)*.055
       - below*max(0.,seam-lower*8.55)*.072;
    vec2 uv = (vec2(362.,172.) + vec2(7.52*p.x, -7.53*mix(p.y,v,stretch)))/vec2(736.,352.);
    return texture(lids,uv,-.32).rgb;
}

vec3 catEye(vec3 p, vec2 q, vec3 view, vec3 lit, float blink, vec3 world, float shadow) {
    float side = sign(p.x);
    float x = q.x/10.45;
    float y = q.y/(8.55+expression.x*1.12);
    float socket = length(q/vec2(10.45,8.8));
    float coverage = 1.-smoothstep(1.10,1.58,socket);
    if (coverage <= 0.) return lit;

    // Keep the eye corners anchored. The upper lid covers more of the
    // cornea than the lower lid, and both meet on a single tapered curve.
    float u = clamp(x,-1.,1.);
    float aperture = pow(max(0.,1.-u*u),.51+.18*blink);
    float seam = -.265 + .135*u*u - .02*u + .067*u*u*u;
    seam=mix(seam,.12-.22*u*u+.12*u,smile.z);
    float upper = mix(aperture*(.752+.09*u*u)+.047*u, seam, blink);
    float lower = mix(-aperture*.945+.047*u, seam, blink);
    upper+=expression.x*(.19*aperture*(1.-blink)-.39*u*blink*(1.-smile.z));
    lower-=expression.x*.19*u*blink*(1.-smile.z);
    float margin = min(upper-y,y-lower);
    float exposure = min(1.-abs(x),margin);
    float aa = clamp(.52*fwidth(exposure),.019,.085);
    vec3 albedo = lidAlbedo(p,q,x,upper,lower);
    vec3 cap = vec3(side*(.28+.016*q.x), -.155+.025*p.y, 1.);
    vec3 lidNormal = normalize(uFaceFrame*vec3(.83205*cap.x+.5547, cap.y,
                                               -.5547*cap.x+.83205));
    vec3 lid = illuminate(albedo,world,lidNormal,view,shadow,0.);
    vec3 skin = mix(lit,lid,coverage);
    if (exposure <= -aa || blink >= 1.) return skin;
    vec2 uv = vec2((q.x+.64)*side, p.y-.30-.20*side) / 9.5 - expression.zw;
    float r = length(uv);
    float theta = atan(uv.y, uv.x+.00001);
    float flutes = sin(29.*theta + 1.5*sin(theta*11.) + 4.*r);
    float ribs = sin(101.*theta + 2.*flutes + 6.*r);
    float grain = catNoise(floor(vec2(theta*64., r*9. + flutes)));
    float fibre = .024*flutes + .025*ribs + .052*(grain-.5);
    vec3 pigment = mix(vec3(.43,.455,.33), vec3(.68,.61,.39),
                       smoothstep(.34,.94,r + .65*fibre));
    pigment += fibre * vec3(1.,.91,.71);
    pigment *= .74 - .18*y + .048*smoothstep(.5,.82,r);
    pigment *= 1. - .52*smoothstep(.78,1.07,r + .25*fibre);

    // Dark central slit with rounded ends, the pigment ring and the upper
    // lid's cast shadow. The cornea remains reflective over the pupil.
    float slit = abs(uv.x)*4.42 + 3.09*uv.y*uv.y;
    slit=mix(slit,length(uv*vec2(1.33,1.07))/max(.5,expression.y),expression.x);
    float pupil = 1.-smoothstep(.77,1.09,slit+.33*fibre);
    pigment *= .81+.19*smoothstep(.9,1.68,slit+.45*fibre);
    pigment = mix(pigment, vec3(.036,.027,.022), pupil);
    pigment *= .58+.42*smoothstep(.035,.56,upper-y);

    vec3 sphere = p-vec3(side*23.65,1.50,-12.);
    vec3 n = normalize(uFaceFrame*vec3(.83205*sphere.x+.5547*sphere.z, sphere.y,
                                     -.5547*sphere.x+.83205*sphere.z));
    vec3 ray = reflect(-view, n);
    float fresnel = pow(1.-clamp(dot(n,view),0.,1.),3.);
    vec3 toward = normalize(vec3(view.x,0.,view.z)+vec3(1.e-5,0.,0.));
    vec3 screenX = vec3(toward.z,0.,-toward.x);
    vec2 window = vec2(dot(ray,screenX), ray.y) - vec2(-.435,.55);
    float facing = smoothstep(-.28,.3,dot(ray,toward));
    float pane = max(abs(window.x)*.85,abs(window.y));
    float sky = .018 + .092*smoothstep(.08,.36,ray.y);
    float soft = .21*(1.-smoothstep(.055,.37,pane));
    float glint = .32*(1.-smoothstep(.049,.123,length(window*vec2(1.,.85))));
    float glint2 = .27*(1.-smoothstep(.012,.057,length(window-vec2(.205,-.045))));
    // The larger window can disappear behind the brow. The smaller pane
    // near the viewer still catches the front surface of the tear film.
    vec3 localV = transpose(uFaceFrame)*view;
    vec2 look = vec2(dot(localV.xz,vec2(.83205,-.5547)),localV.y);
    vec2 catchlight = uv - vec2(-.148,.238) - vec2(.251,.22)*look;
    float paneEdge = max(abs(catchlight.x)*.93,abs(catchlight.y));
    float gleam = .58*(1.-smoothstep(.033,.103,paneEdge))
                + .14*(1.-smoothstep(.06,.24,paneEdge))
                + .46*(1.-smoothstep(.013,.053,length(catchlight-vec2(.173,-.034))));
    vec3 gloss = vec3(.83,.93,1.)*(sky + facing*(soft+glint+glint2) +
                  gleam*smoothstep(.05,.47,dot(n,view)) + .28*fresnel);
    gloss+=expression.x*vec3(.93,.87,.80)*
      (1.-smoothstep(.065,.17,length((uv-vec2(-.29,.34))*vec2(1.5,.72))));
    pigment += gloss * smoothstep(-.045,.16,upper-y) * (1.-.8*blink);

    // The wet edge and catchlights are clipped to the exposed cornea.
    // Its margin tapers to zero as the two furred lids meet.
    float wet = 1.-smoothstep(.012,.063,abs(y-lower-.056));
    vec3 rim = vec3(.105,.064,.049) + vec3(.09,.047,.035)*smoothstep(.77,1.,-x);
    float contact = smoothstep(.0,.13,upper-lower);
    float border = mix(.079,.112,smoothstep(-.15,.12,y-(upper+lower)*.5));
    vec3 eye = mix(rim,pigment,smoothstep(border-aa,border+aa,exposure));
    eye += vec3(.205,.173,.144)*wet*(1.-smoothstep(.32,1.,abs(x))) *
           (1.-blink)*smoothstep(-.01,.39,upper-y);
    return mix(skin,eye,contact*smoothstep(-aa,aa,exposure));
}

vec3 face(vec3 rest, vec3 normal, vec3 view, vec3 lit, float blink, vec3 world, float shadow) {
    if (smile.x>0. && rest.y<.325 && rest.y>.292 && rest.z>.052)
        lit=mouth(world,lit,false);
    if (rest.y < .312 || rest.y > .373 || rest.z < .041) return lit;
    vec3 p = catFacePoint(rest);
    if (p.z < -14. || abs(p.x)>43.) return lit;
    vec2 q = catSocket(p);
    if (abs(q.x)<17. && abs(q.y)<14.) return catEye(p,q,view,lit,blink,world,shadow);

    if (p.z>13. && abs(p.x)<9. && p.y< -23.) {
        float mask = max(-p.y-35.5+1.16*abs(p.x-.35), p.y+24.8);
        float leather = (1.-smoothstep(-1.,.4,mask))*smoothstep(.077,.23,lit.r);
        float pore = catNoise(floor(p.xy*4.2));
        vec3 h = normalize(view + normalize(vec3(-view.z,.88,view.x)+view));
        float sheen = pow(max(0.,dot(normal,h)),20.);
        vec3 tint = lit*vec3(.93,.78,.81)*(.88+.19*pore)
                  + vec3(.16,.135,.134)*sheen*(.57+.78*pore);
        return mix(lit,tint,leather);
    }
    return lit;
}
`;

// Each vibrissa is a quadratic Bézier anchored just beneath the whisker pad.
// Rows have staggered follicles, different reach and a shared downward arc.
export function whiskers() {
    const data = [];
    let seed = 0x5ba9c2;
    const rnd = () => ((seed = Math.imul(seed,1664525)+1013904223>>>0)/4294967296-.5);
    const point = (x,y,z) => data.push((216.30+.83205*x+.55470*z)*.001,
        (353.55+y)*.001, (84.20-.55470*x+.83205*z)*.001);
    for (const s of [-1,1]) {
        for (let row=0; row<3; ++row) {
            for (let col=0; col<4; ++col) {
                const x = 12.3 + col*3.5 + row*.45 + rnd();
                const y = -24.7 - row*3.9 - .09*x + rnd()*1.7;
                const z = 15.9-.042*(x-9)**2-.026*(y+28)**2;
                const reach = 65+col*6-row*9+rnd()*14;
                const lift = 9 - 16*row - 4.3*col + rnd()*9;
                const flare = 28 - 9*col + rnd()*10;
                point(s*x,y,z);
                point(s*(x+reach*.41),y+lift*.31+12+rnd()*4,z+21+.44*flare+rnd()*7);
                point(s*(x+reach),y+lift,z+flare);
                data.push((.165 + rnd()*.055)*.001);
            }
        }
        for (let i=0; i<5; ++i) {
            const x = 19+2.95*i+rnd()*1.7;
            const y = 18+rnd()*4;
            const z = 3.1-.088*(x-23)**2-.65*(y-18);
            point(s*x,y,z);
            point(s*(x+3+i*3), y+25+rnd()*7, z+15+rnd()*9);
            point(s*(x+6+i*8+rnd()*9), y+50-i*7+rnd()*11, z+8+rnd()*14);
            data.push((.102 + rnd()*.039)*.001);
        }
    }
    return new Float32Array(data);
}
