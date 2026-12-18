// Sparse post-skin correctives. Bind-space X points toward the toes, Z runs
// across them. Each digit has its own flexion, with a soft blend in the web.
struct PawSite { U index; B pull,tip,across,digit; };
static PawSite sites[capacity];
static unsigned start[5];

API(initPaws) void initPaws(){
 // Centres of the main pads and the four arches from tools/paws.py, in mm.
 constexpr float palm[]={115,124,-155,-119};
 constexpr float mid[]={45.5f,-45,59.5f,-58};
 constexpr float arc[][4]={{132,138,136,126},{136,145,146,138},
                           {-138,-132,-135,-144},{-108,-101,-98,-104}};
 unsigned next=0;
 for(int j=0;j<4;j++){
   start[j]=next;
   for(unsigned i=0;i<model.count;i++){
     V p=bind[i].p;
     if(p[1]>=.125f||2*(p[0]<0)+(p[2]<0)!=j)continue;
     float x=p[0]*1000,y=p[1]*1000,z=p[2]*1000;
     float u=sat(.5f+(z-mid[j])/(j==2?33.f:31.f));
     int a=(u<2.f/3.f?int(3*u):2);
     float blend=S(.12f,.88f,3*u-a);
     float row=arc[j][a]+(arc[j][a+1]-arc[j][a])*blend;
     float tip=S(palm[j]+4,row+1,x)*S(34,14,y);
     sites[next++]={U(i),B(255*S(125,j<2?36:53,y)+.5f),B(tip*255+.5f),
                    B(u*255+.5f),B((a+blend)*85+.5f)};
   }
 }
 start[4]=next;
}

inline V point(const Matrix& m,float x,float y,float z){
 return m.p+(m.x*x+m.y*y+m.z*z)*.001f;
}
API(flex) void flex(unsigned j,float pull,float spread,float c0,float c1,float c2,float c3){
 if(j>=4)return;
 const float curls[]={c0,c1,c2,c3};
 float s=j%2?-1:1;
 const auto &foot=bones[17+4*j],&lower=bones[15+4*j];
 V elbow=j<2?point(lower,89-6*s,128,52*s):point(lower,-94,127,52*s);
 V wrist=j<2?point(lower,116-5*s,38,43*s):point(lower,-161-6*s,59,49*s);
 V paw=j<2?point(foot,132-5*s,0,45*s):point(foot,-126-18*s,0,58*s);
 // Move toward this leg's elbow, even when lying on the opposite side.
 V retract=unit(elbow-paw)*(.0135f*pull);
 V axis=unit(foot.z);
 for(unsigned i=start[j];i<start[j+1];i++){
   auto site=sites[i];
   auto &o=output[site.index];
   float w=site.pull/255.f, tip=site.tip/255.f;
   int k=(site.digit<170?site.digit/85:2);
   float curl=(curls[k]+(curls[k+1]-curls[k])*(site.digit/85.f-k))*tip;
   float fan=(site.across/127.5f-1)*tip;
   float bend=-.114f*w*pull;
   float angle=bend-.26f*curl;
   // The wrist swings around the transverse axis. Add distal flexion at
   // the knuckle, without rotating the whole paw around the toe pivot.
   V offset=cross(axis,o.p-wrist);
   o.p+=retract*w+offset*bend+cross(axis,offset)*(.5f*bend*bend);
   o.p+=axis*(fan*(.0034f*spread-.0014f*curl))
        -foot.y*(.0039f*curl)+foot.x*(.0009f*tip*spread-.0028f*curl);
   o.p[1]=__builtin_fmaxf(0.f,o.p[1]);
   auto turn=[&](V v){
     V tangent=cross(axis,v);
     return v+tangent*(angle*(1-angle*angle/6))+cross(axis,tangent)*(.5f*angle*angle);
   };
   o.n=turn(o.n);
   o.flow=turn(o.flow);
 }
}
