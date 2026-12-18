// Reproject the ImageGen portrait in the same eye-centred orthographic
// frame as art/guide.jpg. Resample only the forward-facing coat. Eye, nose,
// lips and ear edges keep their own topological outlines and materials.
static int faceW, faceH;
static const uint8_t* portraitPixels;
extern "C" void setPortrait(int w, int h, const uint8_t* data) {
    faceW=w; faceH=h; portraitPixels=data;
}
static RGB portrait(RGB c,float x,float y,float z) {
    if (!portraitPixels || y<289 || x<95) return c;
    float u=((x-216.30f)*3-(z-84.2f)*2)*.2773501f;
    float v=y-353.55f;
    float d=((x-216.30f)*2+(z-84.2f)*3)*.2773501f;
    float a=fabsf(u);
    float face=s(-51,-28,d)*s(-62,-38,v)*s(58,39,v)*s(68,52,a);
    face*=s(1.f,1.51f,sq((a-25.45f)/11.7f)+sq((v-.15f*(a-25.45f))/9.65f));
    face*=1-oval(u-1,v+30,10.3f,7.3f,.7f);
    face*=1-oval(u,v+41,19,4.8,.65f);
    // Keep the inner pinnae out of the projection, including the clipped cap.
    face*=1-s(23,38,v)*s(23,45,a);
    if (face<.0001f) return c;
    float px=std::clamp((.503f+u*(6.f/980))*faceW,0.f,float(faceW-2));
    float py=std::clamp((.497f-v*(6.f/1020))*faceH,0.f,float(faceH-2));
    auto at=[&](int i,int j){
        auto p=portraitPixels+3*(i+j*faceW);
        return RGB{float(p[0]),float(p[1]),float(p[2])};
    };
    int i=int(px),j=int(py);
    RGB sample=mix(mix(at(i,j),at(i+1,j),px-i),mix(at(i,j+1),at(i+1,j+1),px-i),py-j);
    return mix(c,sample,.84f*face);
}
