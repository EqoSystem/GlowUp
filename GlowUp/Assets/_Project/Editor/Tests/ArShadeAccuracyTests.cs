using System.Globalization;
using GlowUp.AR;
using GlowUp.Scan;
using NUnit.Framework;
using UnityEngine;

namespace GlowUp.Tests
{
    /// <summary>
    /// The colour-difference measure (CIEDE2000) against its published test data, and the virtual make-up moving the skin
    /// towards the real shade for every skin tone, part and suggested shade (ArShadeAccuracy).
    /// </summary>
    public class ArShadeAccuracyTests
    {
        // Sharma, Wu and Dalal (2005), supplementary test data (ciede2000testdata.txt, downloaded 29 Nov 2026):
        // L1 a1 b1 L2 a2 b2 and the CIEDE2000 difference, all 34 pairs.
        const string SharmaPairs = @"
50.0000 2.6772 -79.7751 50.0000 0.0000 -82.7485 2.0425
50.0000 3.1571 -77.2803 50.0000 0.0000 -82.7485 2.8615
50.0000 2.8361 -74.0200 50.0000 0.0000 -82.7485 3.4412
50.0000 -1.3802 -84.2814 50.0000 0.0000 -82.7485 1.0000
50.0000 -1.1848 -84.8006 50.0000 0.0000 -82.7485 1.0000
50.0000 -0.9009 -85.5211 50.0000 0.0000 -82.7485 1.0000
50.0000 0.0000 0.0000 50.0000 -1.0000 2.0000 2.3669
50.0000 -1.0000 2.0000 50.0000 0.0000 0.0000 2.3669
50.0000 2.4900 -0.0010 50.0000 -2.4900 0.0009 7.1792
50.0000 2.4900 -0.0010 50.0000 -2.4900 0.0010 7.1792
50.0000 2.4900 -0.0010 50.0000 -2.4900 0.0011 7.2195
50.0000 2.4900 -0.0010 50.0000 -2.4900 0.0012 7.2195
50.0000 -0.0010 2.4900 50.0000 0.0009 -2.4900 4.8045
50.0000 -0.0010 2.4900 50.0000 0.0010 -2.4900 4.8045
50.0000 -0.0010 2.4900 50.0000 0.0011 -2.4900 4.7461
50.0000 2.5000 0.0000 50.0000 0.0000 -2.5000 4.3065
50.0000 2.5000 0.0000 73.0000 25.0000 -18.0000 27.1492
50.0000 2.5000 0.0000 61.0000 -5.0000 29.0000 22.8977
50.0000 2.5000 0.0000 56.0000 -27.0000 -3.0000 31.9030
50.0000 2.5000 0.0000 58.0000 24.0000 15.0000 19.4535
50.0000 2.5000 0.0000 50.0000 3.1736 0.5854 1.0000
50.0000 2.5000 0.0000 50.0000 3.2972 0.0000 1.0000
50.0000 2.5000 0.0000 50.0000 1.8634 0.5757 1.0000
50.0000 2.5000 0.0000 50.0000 3.2592 0.3350 1.0000
60.2574 -34.0099 36.2677 60.4626 -34.1751 39.4387 1.2644
63.0109 -31.0961 -5.8663 62.8187 -29.7946 -4.0864 1.2630
61.2901 3.7196 -5.3901 61.4292 2.2480 -4.9620 1.8731
35.0831 -44.1164 3.7933 35.0232 -40.0716 1.5901 1.8645
22.7233 20.0904 -46.6940 23.0331 14.9730 -42.5619 2.0373
36.4612 47.8580 18.3852 36.2715 50.5065 21.2231 1.4146
90.8027 -2.0831 1.4410 91.1528 -1.6435 0.0447 1.4441
90.9257 -0.5406 -0.9208 88.6381 -0.8985 -0.7239 1.5381
6.7747 -0.2908 -2.4247 5.8714 -0.0985 -2.2286 0.6377
2.0776 0.0795 -1.1350 0.9033 -0.0636 -0.5514 0.9082";

        [Test]
        public void TheColourDifferenceMatchesThePublishedTestData()
        {
            int rows = 0;
            foreach (string row in SharmaPairs.Split('\n'))
            {
                string[] n = row.Trim().Split(new[] { ' ' }, System.StringSplitOptions.RemoveEmptyEntries);
                if (n.Length != 7) continue;
                double[] v = System.Array.ConvertAll(n, s => double.Parse(s, CultureInfo.InvariantCulture));
                double got = ArShadeAccuracy.DeltaE2000(new ArShadeAccuracy.Lab(v[0], v[1], v[2]), new ArShadeAccuracy.Lab(v[3], v[4], v[5]));
                Assert.AreEqual(v[6], got, 0.0001, "pair " + (rows + 1));
                // the difference is the same either way round
                Assert.AreEqual(got, ArShadeAccuracy.DeltaE2000(new ArShadeAccuracy.Lab(v[3], v[4], v[5]), new ArShadeAccuracy.Lab(v[0], v[1], v[2])), 0.0001);
                rows++;
            }
            Assert.AreEqual(34, rows);
        }

        [Test]
        public void SrgbIsTurnedIntoLabCorrectly()
        {
            ArShadeAccuracy.Lab white = ArShadeAccuracy.ToLab(Color.white), black = ArShadeAccuracy.ToLab(Color.black);
            Assert.AreEqual(100.0, white.L, 0.01); Assert.AreEqual(0.0, white.a, 0.01); Assert.AreEqual(0.0, white.b, 0.01);
            Assert.AreEqual(0.0, black.L, 0.01);
            // pure sRGB red is about L 53.24, a 80.09, b 67.20 (D65)
            ArShadeAccuracy.Lab red = ArShadeAccuracy.ToLab(Color.red);
            Assert.AreEqual(53.24, red.L, 0.05); Assert.AreEqual(80.09, red.a, 0.1); Assert.AreEqual(67.20, red.b, 0.1);
        }

        static Color Hex(string hex) { ColorUtility.TryParseHtmlString(hex, out Color c); return c; }

        /// <summary>The skin colour each part's layer assumes under it (ArFaceMakeup's Lips Underneath and Brows Underneath; the skin tone otherwise).</summary>
        static Color SkinFor(int layer, string toneHex) => layer == MakeupQuality.Lips ? new Color(0.72f, 0.45f, 0.45f)
            : layer == MakeupQuality.Brows ? new Color(0.42f, 0.32f, 0.27f) : Hex(toneHex);

        [Test]
        public void TheMakeUpAlwaysBringsTheSkinCloserToTheShade()
        {
            string[] parts = { ShadeAdvisor.Lips, ShadeAdvisor.Cheeks, ShadeAdvisor.Eyes, ShadeAdvisor.Face, ShadeAdvisor.Brows };
            var report = new System.Text.StringBuilder("AR shade accuracy (CIEDE2000, full strength, matte):\n");
            for (int t = 0; t < ShadeAdvisor.ToneColours.Count; t++)
            {
                string tone = GlowUp.Onboarding.SkinToneMatch.Names[t];
                foreach (string part in parts)
                {
                    int layer = MakeupQuality.LayerOf(part);
                    Color skin = SkinFor(layer, ShadeAdvisor.ToneColours[t]);
                    double sum = 0; int n = 0;
                    foreach (string hex in ShadeAdvisor.Recommend(tone, part))
                    {
                        Color shade = Hex(hex);
                        double bare = ArShadeAccuracy.DeltaE2000(skin, shade);
                        double worn = ArShadeAccuracy.DeltaE2000(ArShadeAccuracy.Rendered(shade, skin, layer), shade);
                        // a shade clearly different from the skin (dE00 above 3): the make-up must look more like it than bare skin does.
                        // A shade nearly the skin's own colour (a brow pencil on brows): the result must stay near it.
                        if (bare > 3.0) Assert.Less(worn, bare, tone + " " + part + " " + hex + ": the make-up must look more like the shade than bare skin does");
                        else Assert.Less(worn, 3.0, tone + " " + part + " " + hex + ": a shade close to the skin must stay close");
                        sum += worn; n++;
                    }
                    if (n > 0) report.Append(tone).Append(' ').Append(part).Append(": mean dE00 ").Append((sum / n).ToString("0.0", CultureInfo.InvariantCulture)).Append('\n');
                }
            }
            Debug.Log(report.ToString());
        }
    }
}
