using UnityEngine;

namespace GlowUp.AR
{
    /// <summary>
    /// HOW CLOSE the virtual make-up comes to the real shade, as a number (29 Nov 2026). It does not change how make-up is drawn:
    /// it measures it, so the colour can be tuned on a phone against a number instead of by eye.
    ///
    ///  - <see cref="Rendered"/>: what a skin pixel becomes under one layer at full strength, the way the live shader
    ///    GlowUp/FaceMakeupBlend draws it (the tint of ArColorMath, then the thin "pigment" pass of the shade itself on top).
    ///  - <see cref="DeltaE2000"/>: the CIEDE2000 colour difference between two colours (about 1 = just noticeable,
    ///    above about 5 = clearly a different colour). Checked against the published test data of Sharma, Wu and Dalal (2005)
    ///    in Editor/Tests/ArShadeAccuracyTests.cs.
    /// Colours go in as the app stores them (sRGB, like "#C24B62"); the maths runs in linear light as the shader does.
    /// </summary>
    public static class ArShadeAccuracy
    {
        /// <summary>A colour in CIE L*a*b* (D65 white).</summary>
        public struct Lab { public double L, a, b; public Lab(double l, double a, double b) { L = l; this.a = a; this.b = b; } }

        /// <summary>
        /// The colour a pixel of skin `skinSrgb` becomes under a layer of `shadeSrgb` at full strength (sRGB in, sRGB out).
        /// `layer` = MakeupQuality.Face, Cheeks, Eyes, Lips or Brows; `finishOpacity` = the finish's opacity (matte 1).
        /// The pixel is taken to be exactly the skin colour the layer assumes, as when the light adapter has measured it.
        /// </summary>
        public static Color Rendered(Color shadeSrgb, Color skinSrgb, int layer, float finishOpacity = 1f, float pigmentParts = 0.22f, float pigmentForLighter = 0.3f)
        {
            Color shade = shadeSrgb.linear, skin = skinSrgb.linear;
            // ArFaceMakeup.Update: strength = intensity x the part's opacity (at least MakeupQuality.SolidOpacity) x the finish's opacity
            float strength = Mathf.Clamp01(Mathf.Max(AreaOpacity(layer), MakeupQuality.SolidOpacity(layer)) * finishOpacity);
            float share = GuidedPigment.Share(shade, skin, Mathf.Max(layer == MakeupQuality.Face ? 0f : pigmentParts, MakeupQuality.Pigment(layer)),
                                              MakeupQuality.ExtraForLighter(layer, pigmentForLighter));
            Color tinted = ArColorMath.Tint(skin, shade, skin, strength);
            Color result = Color.Lerp(tinted, new Color(shade.r, shade.g, shade.b, 1f), Mathf.Clamp01(strength * share));   // the pigment pass, blended over
            result.a = 1f;
            return result.gamma;
        }

        /// <summary>FallbackMakeupOverlay's opacity at full strength per part (lips 0.78, cheeks 0.55, eyes 0.62, face 0.34, brows 0.7).</summary>
        static float AreaOpacity(int layer)
        {
            switch (layer)
            {
                case MakeupQuality.Lips: return 0.78f;
                case MakeupQuality.Cheeks: return 0.55f;
                case MakeupQuality.Eyes: return 0.62f;
                case MakeupQuality.Face: return 0.34f;
                default: return 0.7f;
            }
        }

        /// <summary>An sRGB colour (0 to 1 per channel) in CIE L*a*b*, D65 white (the sRGB standard's own white).</summary>
        public static Lab ToLab(Color srgb)
        {
            double r = Linear(srgb.r), g = Linear(srgb.g), b = Linear(srgb.b);
            double x = 0.4124564 * r + 0.3575761 * g + 0.1804375 * b;
            double y = 0.2126729 * r + 0.7151522 * g + 0.0721750 * b;
            double z = 0.0193339 * r + 0.1191920 * g + 0.9503041 * b;
            double fx = F(x / 0.95047), fy = F(y / 1.0), fz = F(z / 1.08883);
            return new Lab(116.0 * fy - 16.0, 500.0 * (fx - fy), 200.0 * (fy - fz));
        }

        static double Linear(float c) => c <= 0.04045f ? c / 12.92 : System.Math.Pow((c + 0.055) / 1.055, 2.4);
        static double F(double t) => t > 216.0 / 24389.0 ? System.Math.Pow(t, 1.0 / 3.0) : (24389.0 / 27.0 * t + 16.0) / 116.0;

        /// <summary>CIEDE2000 colour difference (kL = kC = kH = 1), following Sharma, Wu and Dalal's implementation notes.</summary>
        public static double DeltaE2000(Lab one, Lab two)
        {
            const double Deg = System.Math.PI / 180.0;
            double c1 = System.Math.Sqrt(one.a * one.a + one.b * one.b), c2 = System.Math.Sqrt(two.a * two.a + two.b * two.b);
            double cMean = (c1 + c2) / 2.0;
            double c7 = System.Math.Pow(cMean, 7);
            double g = 0.5 * (1.0 - System.Math.Sqrt(c7 / (c7 + System.Math.Pow(25.0, 7))));
            double a1 = (1.0 + g) * one.a, a2 = (1.0 + g) * two.a;
            double cp1 = System.Math.Sqrt(a1 * a1 + one.b * one.b), cp2 = System.Math.Sqrt(a2 * a2 + two.b * two.b);
            double hp1 = Hue(one.b, a1), hp2 = Hue(two.b, a2);

            double dL = two.L - one.L, dC = cp2 - cp1;
            double dh = 0.0;
            if (cp1 * cp2 != 0.0)
            {
                dh = hp2 - hp1;
                if (dh > 180.0) dh -= 360.0; else if (dh < -180.0) dh += 360.0;
            }
            double dH = 2.0 * System.Math.Sqrt(cp1 * cp2) * System.Math.Sin(dh / 2.0 * Deg);

            double lMean = (one.L + two.L) / 2.0, cpMean = (cp1 + cp2) / 2.0;
            double hMean = hp1 + hp2;
            if (cp1 * cp2 != 0.0)
            {
                if (System.Math.Abs(hp1 - hp2) <= 180.0) hMean = (hp1 + hp2) / 2.0;
                else hMean = hp1 + hp2 < 360.0 ? (hp1 + hp2 + 360.0) / 2.0 : (hp1 + hp2 - 360.0) / 2.0;
            }
            double t = 1.0 - 0.17 * System.Math.Cos((hMean - 30.0) * Deg) + 0.24 * System.Math.Cos(2.0 * hMean * Deg)
                       + 0.32 * System.Math.Cos((3.0 * hMean + 6.0) * Deg) - 0.20 * System.Math.Cos((4.0 * hMean - 63.0) * Deg);
            double dTheta = 30.0 * System.Math.Exp(-System.Math.Pow((hMean - 275.0) / 25.0, 2));
            double cp7 = System.Math.Pow(cpMean, 7);
            double rC = 2.0 * System.Math.Sqrt(cp7 / (cp7 + System.Math.Pow(25.0, 7)));
            double l50 = (lMean - 50.0) * (lMean - 50.0);
            double sL = 1.0 + 0.015 * l50 / System.Math.Sqrt(20.0 + l50);
            double sC = 1.0 + 0.045 * cpMean;
            double sH = 1.0 + 0.015 * cpMean * t;
            double rT = -System.Math.Sin(2.0 * dTheta * Deg) * rC;
            double tl = dL / sL, tc = dC / sC, th = dH / sH;
            return System.Math.Sqrt(tl * tl + tc * tc + th * th + rT * tc * th);
        }

        static double Hue(double b, double a)
        {
            if (a == 0.0 && b == 0.0) return 0.0;
            double h = System.Math.Atan2(b, a) * 180.0 / System.Math.PI;
            return h < 0.0 ? h + 360.0 : h;
        }

        /// <summary>The CIEDE2000 difference of two sRGB colours.</summary>
        public static double DeltaE2000(Color srgbOne, Color srgbTwo) => DeltaE2000(ToLab(srgbOne), ToLab(srgbTwo));
    }
}
