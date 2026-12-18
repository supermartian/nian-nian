// Read xyz in world space from contact(), or the same point on the undeformed
// coat from restHit(). The last rest lane is the signed cosine to the viewer.
static V hit, restPoint;
API(contact) V* contact(){return &hit;}
API(restHit) V* restHit(){return &restPoint;}

// Shear onto the two non-dominant axes so the whole ray maps to (0,0).
// Each of the four strict half-planes has a bit. If all three corners carry
// one bit, convexity excludes the ray. A small band on both sides of either
// plane keeps edges and near-zero projected coordinates for the exact test.
template<int k> static void classify(V origin,V ray,B* side){
 constexpr int a=(k+1)%3,b=(k+2)%3;
 const float eps=1.e-5f*(1.f+norm(origin));
 const V slope=ray*(1.f/ray[k]), offset=slope*origin[k]-origin;
 auto project=[&](V p){return p-slope*p[k]+offset;};

 // output[] has a full final group of four even for a partial mesh. The
 // unused lanes have no corresponding triangle indices and are ignored.
 static_assert(capacity%4==0);
 for(unsigned i=0;i<model.count;i+=4){
   V p=project(output[i].p),q=project(output[i+1].p);
   V r=project(output[i+2].p),s=project(output[i+3].p);
   V ab=__builtin_shufflevector(p,q,a,b,a+4,b+4);
   V cd=__builtin_shufflevector(r,s,a,b,a+4,b+4);
   V u=__builtin_shufflevector(ab,cd,0,2,4,6);
   V v=__builtin_shufflevector(ab,cd,1,3,5,7);
   v128_t bits=(v128_t)(((u>eps)&1)|((u< -eps)&2)|((v>eps)&4)|((v< -eps)&8));
   v128_t bytes=wasm_i8x16_shuffle(bits,bits,0,4,8,12,0,0,0,0,0,0,0,0,0,0,0,0);
   wasm_v128_store32_lane(side+i,bytes,0);
 }
}

API(pick) int pick(float x,float y,float z,float dx,float dy,float dz){
 V origin{x,y,z,0},ray{dx,dy,dz,0};
 // init() has already attached the fibres. Reuse its sampling scratch
 // space; no extra allocation or work on frames with no pointer contact.
 static_assert(sizeof(cumulative)>=capacity);
 auto* side=reinterpret_cast<B*>(cumulative);
 if(absf(dx)>=absf(dy)&&absf(dx)>=absf(dz)){
   if(dx==0){hit=origin;restPoint=V{};return -1;}
   classify<0>(origin,ray,side);
 }else if(absf(dy)>=absf(dz)) classify<1>(origin,ray,side);
 else classify<2>(origin,ray,side);

 // Preserve the original double-sided test, distance limit and tie order.
 float close=12,bu=0,bv=0;
 int best=-1;
 for(unsigned t=0;t<model.indices;t+=3){
   const U ia=indices[t],ib=indices[t+1],ic=indices[t+2];
   if(side[ia]&side[ib]&side[ic])continue;
   V a=output[ia].p,e=output[ib].p-a,f=output[ic].p-a;
   V p=cross(ray,f);
   float det=dot(e,p);
   if(absf(det)<1.e-11f)continue;
   V s=origin-a;
   float u=dot(s,p)/det;
   if(u<0 || u>1)continue;
   V q=cross(s,e);
   float v=dot(ray,q)/det;
   if(v<0 || u+v>1)continue;
   float dist=dot(f,q)/det;
   if(dist>0 && dist<close){close=dist;best=t;bu=u;bv=v;}
 }
 hit=origin+ray*close;
 if(best<0){restPoint=V{};return -1;}
 const U ia=indices[best],ib=indices[best+1],ic=indices[best+2];
 float wa=1.f-bu-bv;
 restPoint=bind[ia].p*wa+bind[ib].p*bu+bind[ic].p*bv;
 V normal=output[ia].n*wa+output[ib].n*bu+output[ic].n*bv;
 restPoint[3]=-dot(unit(normal),unit(ray));
 return ia;
}
