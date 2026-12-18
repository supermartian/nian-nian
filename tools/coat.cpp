// The markings are authored in bind-space millimetres, not per UV chart.
// UV splits and the moving joints thus share pigment on either side.
#include <cmath>
#include <cstdint>
#include <algorithm>
using std::max;
using std::min;

namespace {
struct RGB {
    float r, g, b;
    RGB operator+(RGB c) const { return {r + c.r, g + c.g, b + c.b}; }
    RGB operator+(float t) const { return {r + t, g + t, b + t}; }
    RGB operator*(float t) const { return {r * t, g * t, b * t}; }
};
float sq(float t) {
    return t * t;
}
float sat(float t) {
    return std::clamp(t, 0.f, 1.f);
}
float s(float a, float b, float x) {
    float t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
}
float mix(float a, float b, float t) {
    return a + (b - a) * t;
}
RGB mix(RGB a, RGB b, float t) {
    return a * (1 - t) + b * t;
}
float oval(float u, float v, float ru, float rv, float w = .35f) {
    return s(1 + w, 1 - w, sq(u / ru) + sq(v / rv));
}
float hash(uint32_t x) {
    x ^= x >> 16;
    x *= 0x7feb352d;
    x ^= x >> 15;
    x *= 0x846ca68b;
    x ^= x >> 16;
    return x * (2.0f / 4294967295.f) - 1.f;
}
float noise(float x, float y, float z) {
    int i = floorf(x), j = floorf(y), k = floorf(z);
    float a = s(0, 1, x - i), b = s(0, 1, y - j), c = s(0, 1, z - k);
    constexpr unsigned Y = 31337, Z = 2654435761;
    unsigned h = i + Y * j + Z * k;
    auto row = [a](unsigned v) { return mix(hash(v), hash(v + 1), a); };
    return mix(mix(row(h), row(h + Y), b), mix(row(h + Z), row(h + Y + Z), b), c);
}
// Project the four 10 cm swatches onto locally oriented patches. Adjacent
// patches use different windows; only their soft fringes need to overlap.
struct Swatches {
    int width, height;
    const uint8_t* pixels;
    const float* patches;

    RGB load(int x, int y) const {
        auto p = pixels + 3 * (y * width + x);
        return {float(p[0]), float(p[1]), float(p[2])};
    }

    RGB at(int layer, float across, float along) const {
        // The reference guard hairs lean slightly to the left in each sample.
        // Undo that lean in the tangent frame, so the mean follows the groom.
        constexpr float lean[] = {-.316f, -.087f, -.126f, -.283f};
        int w = width / 2, h = height / 2;
        float u = std::clamp((.5f + .01f * (across + lean[layer] * along)) * w, 2.f, w - 3.f);
        float v = std::clamp((.5f + .01f * along) * h, 2.f, h - 3.f);
        int x = int(u) + (layer & 1) * w, y = int(v) + (layer >> 1) * h;
        float a = u - int(u), b = v - int(v);
        return mix(mix(load(x, y), load(x + 1, y), a), mix(load(x, y + 1), load(x + 1, y + 1), a), b);
    }

    void sample(float x, float y, float z, RGB* layers) const {
        float px = x / 16 + 16, py = y / 16, pz = z / 16 + 8;
        int ix = int(px), iy = int(py), iz = int(pz);
        float u = px - ix, v = py - iy, w = pz - iz;
        float a = s(.21f, .79f, u), b = s(.21f, .79f, v), c = s(.21f, .79f, w);
        for (int i = 0; i < 2; i++)
            for (int j = 0; j < 2; j++)
                for (int k = 0; k < 2; k++) {
                    float weight = (i ? a : 1 - a) * (j ? b : 1 - b) * (k ? c : 1 - c);
                    if (weight <= 0)
                        continue;
                    unsigned index = ((ix + i) * 33 + iy + j) * 16 + iz + k;
                    const float* frame = patches + 6 * index;
                    auto project = [&](const float* f) {
                        return 16 * ((u - i) * f[0] + (v - j) * f[1] + (w - k) * f[2]);
                    };
                    float sx = project(frame) + hash(index * 2) * 16;
                    float sy = project(frame + 3) + hash(index * 2 + 1) * 18;
                    for (int layer = 0; layer < 4; layer++)
                        layers[layer] = layers[layer] + at(layer, sx, sy) * weight;
                }
    }
} swatches;

extern "C" void setFur(int width, int height, const uint8_t* pixels, const float* patches) {
    swatches = {width, height, pixels, patches};
}

#include "portrait.h"

struct Fur {
    float x, y, z, tail;
    RGB base;
    // low-pass luminance from source coat, individual strands, medium scale, fine scale
    float l = 0, fibre = 0, wool = 0, speck = 0;
    RGB white{}, ginger{}, dark{}, brindle{};

    RGB trunk() {
        float a = x + 7 * wool + 1.9f * speck + .025f * fibre;
        float b = y + 5 * wool + 2 * speck + .028f * fibre;
        float c = z - 6 * wool + 2 * speck + .025f * fibre;
        // The white bib crosses the shoulders, sweeps into the belly and
        // continues down both forelegs. The ginger breeches end in white socks.
        float bib = s(50, 73, a - .37f * (b - 216) + 8 * s(-75, 69, c) + 22 * s(228, 164, b));
        bib *= 1.f - s(254, 300, b) * s(183, 140, a) * s(-76, -47, c) * s(77, 43, c);
        float belly = s(174, 145, b + 43 * s(-43, -92, a));
        float socks = s(116, 92, b - .16f * (a + 133));
        float snowy = max(max(bib, belly), socks);
        // Dark saddle just behind the nape, followed by three faint stripes.
        float saddle = oval(a - 76 + .20f * c, c - 2, 36, 57, .34f) * s(278, 300, b);
        float shadow = oval(a - 67, c + 13, 42, 64, .64f) * s(270, 312, b);
        float collar = 0;
        for (int i = 0; i < 3; i++) {
            float line = x - 39 + 15 * i - .24f * (305 - b) + 3 * sinf(c * .09f + i) + 1.7f*wool + speck;
            collar =
                max(collar, s(7.2f, 1, fabsf(line)) * s(2, 34, c) * s(207, 264, b) * (.92f - .08f * i));
        }
        // Two asymmetric strokes on the rump and the dark arch flanking the tail.
        float rump = oval(a + 111, c + 37 + .15f * (a + 111), 53, 14, .55f) * s(271, 313, b);
        float root = oval(a + 149, c - 31 + .43f * (a + 149), 17, 40, .53f) * s(273, 303, b);
        float band = oval(a + 176 + .08f * (c + 20), c + 17, 13, 54, .53f) * s(240, 297, b);
        // Side blotches have a dark brown agouti base and broken black stripes.
        float thigh = oval(a + 124, b - 199 + .21f * (a + 124), 61, 32, .46f) * s(40, 69, c);
        float other = oval(a + 124, b - 209 - .24f * (a + 124), 46, 20, .65f) * s(-37, -65, c);
        float stripes = s(156, 44, l);
        float black = max(max(saddle, collar), max(max(rump, root), band));
        float tabby = max(max(thigh, other), shadow * .17f);
        RGB color = mix(ginger, brindle, tabby);
        color = mix(color, dark, max(black * (.67f + .33f * stripes), tabby * (.12f + .88f * stripes)));
        color = mix(color, white, snowy);
        // Pad colours and claw clefts.
        float toe = s(28, 9, y);
        color = mix(color, base * .92f + 6, toe);
        color =
            color + 6.5f * noise(x * .83f + .5f * sinf(y * .26f), y * .135f, z * .89f) * snowy * (1 - toe);
        return color;
    }

    RGB tailcoat() {
        float along = y - 285 + max(0.f, x + 229) * s(433, 470, y);
        float warm = s(196, 124, along);
        float ring = s(9, 2, fabsf(fmodf(along + 90 + 3 * wool + 2 * speck, 36.f) - 18));
        float stripe = .39f * s(125, 16, l) + ring * .42f + s(170, 52, l) * .19f;
        RGB fur = mix(white * .66f, ginger, warm * .67f);
        fur = mix(fur, brindle, .36f) + fibre * .29f;
        fur = mix(fur, dark, max(stripe, s(205, 229, along)));
        return fur;
    }

    RGB face(float u, float v, float d) {
        float a = fabsf(u);
        float f = fibre * .016f + wool * 1.2f + speck * .55f;
        float U = u + .85f * f, V = v + f;
        float A = fabsf(U);
        float left = s(8, -4, U);
        // The left temple in the portrait has a brown mask extending from
        // the outer canthus. The far side is mostly ginger.
        float cheek = oval(U + 36, V + .23f * (-U - 24) + 3, 28, 19, .57f);
        float temple = oval(U + 47, V - 5, 15, 14, .8f);
        RGB color = mix(ginger, brindle + 7 * wool + fibre * .24f, max(cheek, temple));
        float stripe = s(143, 21, l);
        float cheekline = s(-4, -14, U) * s(126, 26, l) * s(-25, -12, V) * s(21, 10, V) * s(-69, -44, U);
        // Reuse the tapered M-shaped forelock and the dark roots at the ears.
        float crown = s(12, 40, V) * s(43, 9, A);
        float bars = s(4, 16, V) * s(44, 19, A);
        float black = max(crown * (.32f + .68f * stripe), max(stripe * bars * .79f, cheekline * .71f));
        black = max(black, s(43, 29, A) * s(8, 31, V) * s(132, 41, l) * .85f);
        black = max(black, oval(U + 45, V + 2, 15, 8, .74f) * .48f);
        black = max(black, oval(U + 9, V - 44, 20, 14, .85f) * s(195, 55, l));
        color = mix(color, dark, black);
        // Soot-black stripe down the back of the head visible from behind.
        float nape = oval(U + 4 + (V - 20) * .17f, V - 33, 17, 48, .64f) * s(-67, -93, d);
        float farEar = oval(U - 50, V - 24, 23, 8.3f, .62f) * s(-47, -72, d);
        color = mix(color, dark, max(nape, farEar) * (.75f + .25f * stripe));
        // Wide white blaze off centre on bridge and chin, asymmetrical bib line.
        float bridgeWidth = 10.f - .31f * max(-4.f, V) + 2.3f * s(-7, -19, V);
        float blaze =
            s(bridgeWidth + 2, bridgeWidth - 2, fabsf(U + 1.6f + .14f * V)) * s(33, 16, V) * s(-16, 4, d);
        float chin = s(-14, -23, V + 3 * s(44, 64, A) - 3 * s(17, 42, A) + 2.7f * left);
        chin *= s(-91, -52, d);
        color = mix(color, white, max(blaze, chin));
        // The right eye has a warm rust coloured hook beside the tear duct.
        float tear = oval(U - 13, V + 12, 3.4f, 8, .9f) * s(-30, -12, d);
        color = mix(color, RGB{109, 62, 35}, tear * .85f);
        // Eyelids and fur around the tear ducts follow the original eye sockets.
        float eye = oval(a - 25.9f, v - .085f * (a - 27), 14.5f, 11.6f, .4f) * s(-19, -10, d);
        float rim = oval(a - 24.f, v + 2.f, 18, 15, .56f) * s(-29, -15, d);
        float iris = s(0, 33, base.g - base.b) * s(-23, 9, base.g - base.r);
        RGB socket = mix(base, RGB{base.g * .96f, base.g * .88f, base.g * .59f}, iris * .95f);
        socket = mix(socket, RGB{172, 125, 80} + fibre * .33f, s(173, 242, l) * .51f);
        color = mix(color, socket, max(eye, rim * s(103, 29, l) * .94f));
        // Cinnamon spot on the whisker pad, smaller spot on opposite side.
        float pad = max(oval(U + 13, V + 29 + .17f * (U + 10), 11, 7.2f, .65f),
                        oval(U - 13, V + 27, 8.4f, 5.3f, .87f) * .77f) *
                    s(1, 11, d);
        float furrow = noise(U * .12f, V * 1.44f + 1.12f * sinf(.26f * A), d * .39f);
        color = mix(color, ginger + furrow * 21 + fibre * .38f, pad * .89f);
        float follicles = oval(a - 19, v + 31, 9, 9, .69f) * s(3, 12, d) * s(143, 41, l);
        color = mix(color, {96, 53, 39}, follicles);
        // Retain exact nostril and philtrum shape.
        float nose = oval(u - 1, v + 28, 11, 8.8, .29f) * s(8, 14, d) * s(-22, -24, v - .23f * a);
        float mouth = oval(u, v + 41, 22, 8, .6f) * s(-9, 0, d);
        RGB skin = {base.r * .668f + 5, base.g * .637f + 3, base.b * .79f + 6};
        color = mix(color, skin, nose * s(180, 103, l));
        color = mix(color, base, mouth * s(233, 106, l));
        // Soft pink pinnae with dark outer guard hairs.
        float ear = s(20, 38, V) * s(25, 39, A) * s(-71, -58, d);
        float pink = s(9, 43, base.r - base.g) * s(95, 158, l);
        RGB pinna = mix(ginger, base, max(.47f, pink));
        pinna = mix(pinna, base, s(100, 177, l));
        color = mix(color, pinna, ear);
        float outer = s(29, 52, V) * s(24, 47, A) * s(9, -18, d);
        float edge = s(170, 62, l) * .39f + .21f;
        color = mix(color, mix(ginger, dark, edge) + .25f * fibre, outer * (1 - s(129, 186, l)));
        return color;
    }

    RGB sample(float low) {
        l = low;
        fibre = .29f * base.r + .59f * base.g + .12f * base.b - l;
        wool = noise(x * .081f, y * .081f, z * .081f);
        speck = noise(x * .34f, y * .34f, z * .34f);
        float cloud = noise(x * .034f, y * .034f, z * .034f);
        float hair = std::clamp(fibre, -68.f, 93.f);
        // Small per-channel offsets neutralise the swatches' capture lighting.
        // Keep their individual silver guard hairs and shadows, then add back
        // part of the high-frequency undercoat on the original UVs.
        RGB layers[4]{};
        swatches.sample(x, y, z, layers);
        ginger =
            layers[0] + RGB{21, 25, 27} + 6 * cloud + 4 * wool + .23f * hair + 12 * (s(37, 151, l) - .45f);
        white = layers[1] * .85f + RGB{65, 72, 75} + 2 * cloud + 2 * speck + .13f * hair;
        dark = layers[2] * .85f + RGB{0, 3, 4} + 3 * cloud + .19f * hair;
        brindle = layers[3] + RGB{15, 16, 14} + .12f * hair;
        if (tail > .999f)
            return tailcoat();
        float u = ((x - 216.3f) * 3 - (z - 84.2f) * 2) * .277350098f;
        float v = y - 353.55f;
        float d = ((x - 216.3f) * 2 + (z - 84.2f) * 3) * .277350098f;
        float head = s(-61, -31, v) * s(-159, -110, d);
        RGB color;
        if (head >= 1)
            color = face(u, v, d);
        else {
            color = trunk();
            if (head > 0)
                color = mix(color, face(u, v, d), head);
        }
        if (tail > 0)
            color = mix(color, tailcoat(), tail);
        color = portrait(color, x, y, z);
        return color;
    }
};
} // namespace

// Interpolate bind coordinates at each texel centre. No dependence on
// UV orientation, triangle winding or chart scale.
extern "C" void bake(int W, int H, const float* vertices, int nt, const uint16_t* tris, const uint8_t* rgb,
                     const uint8_t* low, uint8_t* out, uint8_t* mask) {
    for (int t = 0; t < nt; t++) {
        auto a = vertices + 6 * tris[3 * t], b = vertices + 6 * tris[3 * t + 1],
             c = vertices + 6 * tris[3 * t + 2];
        int x0 = max(0, (int)ceilf(min({a[0], b[0], c[0]}) - .5f));
        int x1 = min(W - 1, (int)floorf(max({a[0], b[0], c[0]}) - .5f));
        int y0 = max(0, (int)ceilf(min({a[1], b[1], c[1]}) - .5f));
        int y1 = min(H - 1, (int)floorf(max({a[1], b[1], c[1]}) - .5f));
        float ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - a[0], vy = c[1] - a[1];
        float det = ux * vy - uy * vx;
        if (fabsf(det) < 1e-8f)
            continue;
        for (int y = y0; y <= y1; y++)
            for (int x = x0; x <= x1; x++) {
                float px = x + .5f - a[0], py = y + .5f - a[1];
                float u = (px * vy - py * vx) / det, v = (py * ux - px * uy) / det, w = 1.f - u - v;
                if (min({u, v, w}) < -1e-5f)
                    continue;
                auto attr = [=](int i) { return w * a[i] + u * b[i] + v * c[i]; };
                int k = y * W + x;
                auto p = rgb + 3 * k;
                Fur fur = {attr(2), attr(3), attr(4), attr(5), {float(p[0]), float(p[1]), float(p[2])}};
                RGB color = fur.sample(low[k]);
                auto byte = [](float v) { return uint8_t(std::clamp(v + .5f, 0.f, 255.f)); };
                out[3 * k] = byte(color.r);
                out[3 * k + 1] = byte(color.g);
                out[3 * k + 2] = byte(color.b);
                mask[k] = 0;
            }
    }
}
