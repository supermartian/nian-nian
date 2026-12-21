// Runtime for the packed Tabby skin. Each column carries xyz + a spare lane.
// A pose is 30 affine transforms, column major. All distances in metres.
#include <wasm_simd128.h>
using V = float __attribute__((vector_size(16)));
using U = unsigned short;
using B = unsigned char;
#define API(name) extern "C" __attribute__((export_name(#name)))
constexpr int capacity=65536, maximum=450000, tris=93000;
struct Packed {short p[3]; signed char n[3]; B w[3],j[4]; U uv[2];};
struct Model {unsigned count,indices; Packed vertices[capacity+tris*3/10+1];};
struct Matrix {V x,y,z,p;};
// Bind position + lid offset, normal + four u8 joint indices, hair + length, weights.
struct Rest {
 V p,n,flow,weights;
 B* joints(){return reinterpret_cast<B*>(&n)+3*sizeof(float);}
};
static_assert(sizeof(Rest)==64);
struct Sample {V p,n,flow;};
struct Hair {U a,b,c; B x,y; U u,v; B seed[4];};
static_assert(sizeof(Packed)==20 && sizeof(Hair)==16);
static Model model;
static Matrix bones[30];
struct Delta { signed char xyz[2][3]; };
// A sentinel provides the two extra bytes for an eight-byte SIMD load.
static Delta folds[capacity+1],normals[capacity+1];
struct Shoulder { U index; Delta pos,normal; };
static_assert(sizeof(Shoulder)==14);
static Shoulder shoulders[capacity+1];
API(shoulder) Shoulder* shoulder(){return shoulders;}
API(fold) Delta* fold(){return folds;}
API(normal) Delta* normal(){return normals;}
// Expand [x0,y0,z0,x1,y1,z1] into two vec4s, zeroing the spare lanes.
struct MorphPair {
 V sit,loaf;
 MorphPair(const Delta& delta) {
   auto bytes=wasm_v128_load64_zero(&delta);
   auto xyz=wasm_i8x16_shuffle(bytes,bytes,0,1,2,8,3,4,5,8,8,8,8,8,8,8,8,8);
   auto pair=wasm_i16x8_extend_low_i8x16(xyz);
   sit=wasm_f32x4_convert_i32x4(wasm_i32x4_extend_low_i16x8(pair));
   loaf=wasm_f32x4_convert_i32x4(wasm_i32x4_extend_high_i16x8(pair));
 }
};
inline V morph(const Delta& delta,float a,float b){
 MorphPair p(delta);
 return p.sit*a+p.loaf*b;
}
static Rest bind[capacity];
static Sample output[capacity];
static Hair hair[maximum];
static float cumulative[tris];
constexpr unsigned binBits=17, binCount=1u<<binBits;
static unsigned first[binCount];
static U* indices;

API(mesh) Model* mesh(){return &model;}
API(rig) Matrix* rig(){return bones;}
API(samples) Sample* samples(){return output;}
API(fibres) Hair* fibres(){return hair;}
static unsigned seed=30051;
inline unsigned randomBits(){
 seed^=seed<<13; seed^=seed>>17; seed^=seed<<5;
 return seed;
}
inline float dot(V a,V b){V c=a*b;return c[0]+c[1]+c[2];}
inline float norm(V x){return __builtin_sqrtf(dot(x,x)+1.e-16f);}
inline V unit(V x){return x*(1.f/norm(x));}
inline V cross(V a,V b){
 auto yz=[](V q){return __builtin_shufflevector(q,q,1,2,0,3);};
 return yz(a*yz(b)-b*yz(a));
}
inline float sat(float x){return __builtin_fminf(1.f,__builtin_fmaxf(0.f,x));}
inline float S(float a,float b,float t){float f=sat((t-a)/(b-a));return f*f*(3-2*f);}
inline V mix(V a,V b,float t){return a+(b-a)*t;}
inline float absf(float x){return __builtin_fabsf(x);}
inline float sq(float x){return x*x;}
inline float sine(float x){ // low amplitude hair whorls
 x=x*.159154943f; x-=__builtin_floorf(x+.5f);return x*(8.f-16.f*absf(x));
}

// Sparse facial controls in the same eye-centred frame as face.js.
// The chin follows the mandible while both whisker pads lift outwards.
struct Muzzle { unsigned index; float jaw,cheek,lip; };
static Muzzle muzzle[4096];
static unsigned muzzleCount;
API(smile) void smile(float open,float lift){
 const Matrix &h=bones[4];
 const V side=h.x*.83205f-h.z*.55470f,forward=h.x*.55470f+h.z*.83205f;
 const V lower=(h.y*(-.018f)+forward*(-.0036f))*open;
 const V raise=(h.y*.0056f+forward*.0020f)*lift;
 const V spread=side*(.0025f*lift);
 for(unsigned k=0;k<muzzleCount;k++){
   const auto &m=muzzle[k];
   auto &o=output[m.index];
   o.p+=lower*m.jaw+raise*absf(m.cheek)+spread*m.cheek;
   o.flow[3]*=1.f-m.lip*sat(4.f*open);
 }
}

API(init) float init(int count){
 if(!model.count || !model.indices || model.indices%3 || model.count>capacity ||
    model.indices>3*tris || count<0 || count>maximum)return -1;
 indices=(U*)(model.vertices+model.count);
 muzzleCount=0;
 for(unsigned i=0;i<model.count;i++){
   auto &s=model.vertices[i];auto &r=bind[i];
   r.p=V{float(s.p[0]),float(s.p[1]),float(s.p[2]),0}*(1/60000.f);
   r.n=unit(V{float(s.n[0]),float(s.n[1]),float(s.n[2]),0});
   r.weights=V{float(s.w[0]),float(s.w[1]),float(s.w[2]),float(255-s.w[0]-s.w[1]-s.w[2])}*(1/255.f);
   float tail=0,ear=0,head=0,leg=0;
   for(int j=0;j<4;j++){
     int k=s.j[j];float w=r.weights[j];
     if(k>=14)leg+=w;
     else if(k>=7)tail+=w;
     else if(k>=5)ear+=w;
     else if(k==4)head+=w;
   }
   float x=r.p[0],y=r.p[1],z=r.p[2];
   V eye=x>.217f?V{.237f,.354f,.0704f,0}:V{.1956f,.3531f,.098f,0};
   V q=r.p-eye;
   float d=norm(q*V{1,1.3f,1,0});
   float lateral=(x-.2163f)*.83205f-(z-.0842f)*.5547f;
   // The eyelid fills the crease around the cornea without compressing
   // the iris vertically. Fit a smooth cap to the brow and cheek planes.
   float u=absf(lateral)-.0255f, v=y-.35355f;
   float depth=(x-.2163f)*.5547f+(z-.0842f)*.83205f;
   if(depth>-.035f && v<-.008f && v>-.071f && absf(lateral)<.045f){
     const float a=absf(lateral)*1000.f, y=v*1000.f, z=depth*1000.f;
     const float jaw=S(-38.f,-45.f,y+.12f*a)*S(33.f,10.f,a)*S(-35.f,3.f,z);
     const float cheek=S(1.f,12.f,a)*S(45.f,24.f,a)*S(-20.f,7.f,z)
                     *S(-8.f,-27.f,y)*S(-45.f,-35.f,y);
     const float lip=S(23.f,16.f,a)*S(-32.f,-38.f,y)*S(-53.f,-45.f,y)*S(-5.f,6.f,z);
     if(jaw+cheek+lip>0){
       if(muzzleCount>=4096)return -1;
       muzzle[muzzleCount++]={i,jaw,lateral<0?-cheek:cheek,lip};
     }
   }
   float cap=.00295f-.28f*u+.155f*v-8.f*u*u-3.f*v*v;
   float zone=S(2.25f,.73f,sq(u/.012f)+sq((v-.15f*u)/.0105f))*S(-.015f,-.009f,depth);
   float lidDepth=zone*(cap-depth);
   // Groom fields change continuously at the neck, cheek, shoulder, hock and tail.
   float bib=S(.073f,.17f,x)*S(.36f,.233f,y);
   float length=.014f+.0065f*bib+.002f*S(.1f,-.14f,x);
   V flow={-1,-.45f-.43f*S(.28f,.18f,y),z*3,0};
   flow=mix(flow,V{-.14f,-1.f,z*3,0},bib);
   flow=mix(flow,V{-.05f,-1,0,0},leg);
   length+=(.0038f-length)*leg;
   // The crown fans outward from the nasal bridge, the cheek hair sweeps back.
   V snout=V{.224f,.322f,.098f,0};
   V face=unit(r.p-snout);
   face[1]+=.16f-.76f*S(.357f,.318f,y)*S(.009f,.041f,absf(lateral));
   flow=mix(flow,face,head+ear);
   flow=mix(flow,V{-.13f,1,.02f,0},ear);
   float faceLen=.0025f+.0058f*S(.025f,.074f,norm(r.p-snout));
   faceLen*=S(.009f,.018f,d);
   length+=(faceLen-length)*(head+ear);
   length+=(.0045f-length)*ear;
   flow=mix(flow,V{-.49f+1.64f*S(.407f,.494f,y),1.f-.78f*S(.441f,.493f,y),.15f,0},tail);
   length+=(.013f-length)*tail;
   flow+=V{sine(744*y+91*z),sine(659*z+210*x),sine(575*x-217*y),0}*.088f;
   V tangent=flow-r.n*dot(r.n,flow);
   r.flow=unit(tangent+r.n*(.31f+.11f*tail))*length;
   r.flow[3]=length;
   r.p[3]=lidDepth;
   __builtin_memcpy(r.joints(),s.j,4);
 }
 float area=0;
 for(unsigned t=0;t<model.indices;t+=3){
   V a=bind[indices[t]].p,b=bind[indices[t+1]].p,c=bind[indices[t+2]].p;
   area+=norm(cross(b-a,c-a))*.5f;
   cumulative[t/3]=area;
 }
 // The top random bits locate the lower edge of an equal-area bin.
 // Start at its first possible triangle, then compare the full 24-bit
 // sample against the original CDF so every root stays on the same face.
 unsigned cursor=0;
 for(unsigned k=0;k<binCount;k++){
   float lower=(float(k)/binCount)*area;
   while(cumulative[cursor]<lower)++cursor;
   first[k]=cursor;
 }
 // Prefixes are independent uniform area samples, so quality can change in motion.
 seed=30051;
 for(int i=0;i<count;i++){
   unsigned bits=randomBits();
   float target=(float(bits>>8)/16777216.f)*area;
   unsigned l=first[bits>>(32-binBits)];
   while(cumulative[l]<target)++l;
   auto &f=hair[i];auto* ids=indices+l*3;
   f.a=ids[0];f.b=ids[1];f.c=ids[2];
   int x=randomBits()>>24,y=randomBits()>>24;
   if(x+y>255){x=255-x;y=255-y;}
   f.x=x;f.y=y;
   auto uv=[&](int k){auto v=model.vertices;return (x*v[f.a].uv[k]+y*v[f.b].uv[k]+(255-x-y)*v[f.c].uv[k]+127)/255;};
   f.u=uv(0);f.v=uv(1);
   for(B &s:f.seed)s=B(randomBits()>>24);
 }
 return area;
}

// Give neighbouring GPU lanes nearby skin samples. Reorder only within
// a single LOD increment so each selectable prefix keeps the same roots.
constexpr unsigned batch=2000;
API(cluster) unsigned cluster(unsigned count){
 if(count>maximum)return 0;
 Hair sorted[batch];
 for(unsigned base=0;base+batch<=count;base+=batch){
   U next[256]={};
   auto *h=hair+base;
   for(unsigned i=0;i<batch;i++)next[h[i].a>>8]++;
   unsigned offset=0;
   for(auto &n:next){unsigned size=n;n=offset;offset+=size;}
   for(unsigned i=0;i<batch;i++){
     unsigned k=next[h[i].a>>8]++;
     wasm_v128_store(sorted+k,wasm_v128_load(h+i));
   }
   for(unsigned i=0;i<batch;i++)wasm_v128_store(h+i,wasm_v128_load(sorted+i));
 }
 return batch;
}

API(skin) void skin(float blink,float sit,float loaf){
 const bool bent=sit!=0.f||loaf!=0.f;
 for(unsigned i=0;i<model.count;i++){
   auto &r=bind[i];auto &o=output[i];
   const B *j=r.joints();
   auto &a=bones[j[0]],&b=bones[j[1]],&c=bones[j[2]],&d=bones[j[3]];
   V w=r.weights;
   // Blend the four joint matrices once for all three vector transforms.
   auto blend=[&](V Matrix::*k){return (a.*k*w[0]+b.*k*w[1])+(c.*k*w[2]+d.*k*w[3]);};
   V X=blend(&Matrix::x),Y=blend(&Matrix::y),Z=blend(&Matrix::z),T=blend(&Matrix::p);
   auto rotate=[&](V q){return X*q[0]+Y*q[1]+Z*q[2];};
   V p=r.p+V{.5547f,0,.83205f,0}*(r.p[3]*blink);
   {
     // Preserve the original packed rig's rounding order under -ffast-math.
     #pragma clang fp reassociate(off)
     if(bent){
       MorphPair f(folds[i]);
       o.p=T+f.sit*(sit*.00025f)+X*p[0]+Y*p[1]+Z*p[2]+f.loaf*(loaf*.00025f);
     }else o.p=T+X*p[0]+Y*p[1]+Z*p[2];
   }
   // The compliant underside settles against the floor even at the
   // low point of the breathing cycle. Apply contact before picking.
   o.p[1]=__builtin_fmaxf(0.f,o.p[1]);
   V n=unit(rotate(r.n));
   {
     #pragma clang fp reassociate(off)
     o.n=bent?n+morph(normals[i],sit/64,loaf/64):n;
     o.n[3]=0.f;
   }
   o.flow=rotate(r.flow);
   o.flow[3]=r.flow[3];
 }
}

// Only the shoulder / ruff boundary needs a corrective after the roll.
// Keep both directions in a sparse list so upright poses pay no cost.
API(relax) void relax(unsigned count,float amount){
 const float left=__builtin_fmaxf(amount,0.f),right=__builtin_fmaxf(-amount,0.f);
 if(count>model.count)return;
 for(unsigned i=0;i<count;i++){
   const auto &s=shoulders[i];auto &o=output[s.index];
   o.p+=morph(s.pos,left*.00025f,right*.00025f);
   o.p[1]=__builtin_fmaxf(0.f,o.p[1]);
   o.n=unit(o.n+morph(s.normal,left/64,right/64));
 }
}

// Rotate after applying the seated corrections so the knee and shoulder
// folds follow the body. SIMD XZ rotation preserves height and hair length.
API(pivot) void pivot(float c,float s,float center){
 const V a{c,1,c,1},b{s,0,-s,0},offset{center*(1-c),0,center*s,0};
 auto turn=[&](V v){return v*a+__builtin_shufflevector(v,v,2,1,0,3)*b;};
 for(unsigned i=0;i<model.count;i++){
   auto &o=output[i];
   o.p=turn(o.p)+offset;
   o.n=turn(o.n);
   o.flow=turn(o.flow);
 }
 // The face shading and whisker roots read the rigid head frame directly.
 auto &h=bones[4];
 h.x=turn(h.x);h.y=turn(h.y);h.z=turn(h.z);h.p=turn(h.p)+offset;
}

#include "reflex.h"
#include "pick.h"
