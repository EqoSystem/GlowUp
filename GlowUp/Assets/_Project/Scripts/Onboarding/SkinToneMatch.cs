using System.Collections.Generic;
using UnityEngine;

namespace GlowUp.Onboarding
{
    /// <summary>
    /// Picks the skin tone tile that is nearest to a colour sampled from a selfie (panel revision, 22 Nov 2026). Distance is measured in
    /// CIE Lab (how different two colours LOOK), not in RGB. The result is a suggestion: lighting changes the colour a camera sees,
    /// so the user always keeps the last word. Pure maths, tested in Editor/Tests/SkinToneSelfieTests.cs.
    /// </summary>
    public static class SkinToneMatch
    {
        /// <summary>The tile colours of Step 3, in the order Fair, Light, Medium, Tan, Deep, Dark (the same hex values the scene's tiles use).</summary>
        public static readonly string[] Names = { "Fair", "Light", "Medium", "Tan", "Deep", "Dark" };
        public static readonly Color32[] Palette =
        {
            new Color32(0xF7, 0xF4, 0xE2, 255), new Color32(0xF2, 0xDE, 0xC9, 255), new Color32(0xD4, 0xA8, 0x6F, 255),
            new Color32(0xB6, 0x97, 0x72, 255), new Color32(0x9D, 0x85, 0x5D, 255), new Color32(0x5F, 0x45, 0x3B, 255)
        };

        /// <summary>The index of the nearest palette colour (-1 when the palette is empty).</summary>
        public static int Nearest(Color32 sample, Color32[] palette = null)
        {
            palette = palette ?? Palette;
            int best = -1; float bestDistance = float.MaxValue;
            Vector3 s = Lab(sample);
            for (int i = 0; i < palette.Length; i++)
            {
                float d = (Lab(palette[i]) - s).sqrMagnitude;
                if (d < bestDistance) { bestDistance = d; best = i; }
            }
            return best;
        }

        public static string NameOf(Color32 sample) { int i = Nearest(sample); return i < 0 ? "" : Names[i]; }

        /// <summary>The middle value of each channel over the given pixels (a median ignores a bright glare or a dark shadow better than an average).</summary>
        public static Color32 Median(System.Collections.Generic.IList<Color32> pixels)
        {
            if (pixels == null || pixels.Count == 0) return new Color32(0, 0, 0, 255);
            var r = new byte[pixels.Count]; var g = new byte[pixels.Count]; var b = new byte[pixels.Count];
            for (int i = 0; i < pixels.Count; i++) { r[i] = pixels[i].r; g[i] = pixels[i].g; b[i] = pixels[i].b; }
            System.Array.Sort(r); System.Array.Sort(g); System.Array.Sort(b);
            int m = pixels.Count / 2;
            return new Color32(r[m], g[m], b[m], 255);
        }

        // ---------------------------------------------------------------------------------------
        //  Reading a selfie (owner QA, 1 Dec 2026: "the result is always Tan")
        //  Why it was always Tan: the six TILE colours above are not skin measurements (Fair and Light are almost white), and a
        //  phone camera exposes every face to a middle brightness and warm bulbs add yellow, so a light face landed on Tan.
        //  Now: skin patches (forehead, cheeks) are cleaned of glare, shadow and stray hair, the light's colour cast is reduced,
        //  and the tone comes from the Individual Typology Angle (ITA) of the skin in CIE Lab, with its six standard classes.
        //  When the photo cannot be trusted, NO tone is given: the user is asked to take it again (never a default tone).
        // ---------------------------------------------------------------------------------------

        /// <summary>Why a selfie gave no tone (None = it did).</summary>
        public enum ReadProblem { None, NoFace, TooDark, TooBright, UnevenLight, NotSkin }

        /// <summary>The result of reading skin patches.</summary>
        public struct ToneReading
        {
            public int index;               // into Names; -1 when problem is not None
            public Color32 colour;          // the skin colour found (after the light's colour cast was reduced)
            public float ita;               // degrees
            public ReadProblem problem;
            public bool nearBorder;         // within 2 degrees of the next tone: worth a second look
        }

        /// <summary>
        /// ITA class borders in degrees, lightest first (Class I above 55 ... Class VI at or below -30), as given in Schneider et al. 2026,
        /// arXiv:2604.02055, section 3.4.2 (see docs/SOURCES_REGISTER.md). Class I to VI are matched to Fair, Light, Medium, Tan, Deep, Dark
        /// in that order: the project's own match, not part of the standard.
        /// </summary>
        public static readonly float[] ItaBorders = { 55f, 41f, 28f, 10f, -30f };

        /// <summary>Individual Typology Angle: arctan((L* - 50) / b*) in degrees. Higher = lighter skin.</summary>
        public static float Ita(Vector3 lab) => Mathf.Atan2(lab.x - 50f, lab.z) * Mathf.Rad2Deg;

        /// <summary>The tone (index into Names) of an ITA value.</summary>
        public static int IndexOfIta(float ita)
        {
            for (int i = 0; i < ItaBorders.Length; i++) if (ita > ItaBorders[i]) return i;
            return ItaBorders.Length;
        }

        /// <summary>The tone of one colour by ITA (no checks: a wall gets a tone too). -1 for a colour that is not skin-like.</summary>
        public static int ToneOf(Color32 skin)
        {
            Vector3 lab = Lab(skin);
            return LooksLikeSkin(lab) ? IndexOfIta(Ita(lab)) : -1;
        }

        /// <summary>Skin is yellow-red in Lab: b* clearly above 0, a* not green and not a strong red or pink.</summary>
        public static bool LooksLikeSkin(Vector3 lab) => lab.x >= 8f && lab.x <= 98f && lab.z >= 3f && lab.y >= -2f && lab.y <= 38f;

        static float Luma(Color32 c) => (0.2126f * c.r + 0.7152f * c.g + 0.0722f * c.b) / 255f;

        /// <summary>
        /// The skin colour of one patch: glare (a channel at 250 or more) and deep shadow or hair (brightest channel under 25) are left
        /// out, then only the middle half by brightness is kept (shadows, brows and highlights fall away), and its median is taken.
        /// False when too few pixels are left. `clipped` = the share of glare pixels.
        /// </summary>
        public static bool PatchColour(IList<Color32> pixels, out Color32 colour, out float clipped)
        {
            colour = new Color32(0, 0, 0, 255); clipped = 0f;
            if (pixels == null || pixels.Count == 0) return false;
            var kept = new List<Color32>(pixels.Count);
            int glare = 0;
            foreach (Color32 p in pixels)
            {
                if (p.r >= 250 || p.g >= 250 || p.b >= 250) { glare++; continue; }
                if (Mathf.Max(p.r, Mathf.Max(p.g, p.b)) < 25) continue;
                kept.Add(p);
            }
            clipped = glare / (float)pixels.Count;
            if (kept.Count < 12) return false;
            kept.Sort((a, b) => Luma(a).CompareTo(Luma(b)));
            int from = kept.Count / 4, to = kept.Count - kept.Count / 4;
            colour = Median(kept.GetRange(from, Mathf.Max(1, to - from)));
            return true;
        }

        /// <summary>
        /// How much each channel is multiplied to undo the colour of the light ("white patch"): the brightest 3% of the pixels AROUND the
        /// face (a wall, a shirt) are taken to be white. Each factor stays between 0.8 and 1.25, so a coloured background cannot change the
        /// skin much. No change (1, 1, 1) when nothing bright enough is around the face.
        /// </summary>
        public static Vector3 WhiteGain(IList<Color32> around)
        {
            if (around == null || around.Count < 50) return Vector3.one;
            var sorted = new List<Color32>(around);
            sorted.Sort((a, b) => Luma(b).CompareTo(Luma(a)));
            int n = Mathf.Max(5, sorted.Count * 3 / 100);
            float r = 0, g = 0, b = 0;
            for (int i = 0; i < n; i++) { r += sorted[i].r; g += sorted[i].g; b += sorted[i].b; }
            r /= n; g /= n; b /= n;
            float grey = (r + g + b) / 3f;
            if (grey < 115f || r < 1f || g < 1f || b < 1f) return Vector3.one;      // nothing near white around the face
            return new Vector3(Mathf.Clamp(grey / r, 0.8f, 1.25f), Mathf.Clamp(grey / g, 0.8f, 1.25f), Mathf.Clamp(grey / b, 0.8f, 1.25f));
        }

        static Color32 Apply(Color32 c, Vector3 gain) => new Color32(
            (byte)Mathf.Clamp(Mathf.RoundToInt(c.r * gain.x), 0, 255), (byte)Mathf.Clamp(Mathf.RoundToInt(c.g * gain.y), 0, 255),
            (byte)Mathf.Clamp(Mathf.RoundToInt(c.b * gain.z), 0, 255), 255);

        /// <summary>Lab distance at which two patches of one face count as lit differently (one side in shadow).</summary>
        public const float UnevenDistance = 16f;

        /// <summary>
        /// Reads the skin tone from one or more skin patches of the same face (forehead and both cheeks, or one tapped spot).
        /// `gain` = WhiteGain of the surroundings; `frameBrightness` = the photo's mean brightness 0 to 1 (-1 = not known).
        /// Gives NO tone (index -1, problem set) when the photo cannot be trusted.
        /// </summary>
        public static ToneReading Read(IList<IList<Color32>> patches, Vector3 gain, float frameBrightness)
        {
            var result = new ToneReading { index = -1, problem = ReadProblem.None };
            if (frameBrightness >= 0f && frameBrightness < 0.08f) { result.problem = ReadProblem.TooDark; return result; }
            var colours = new List<Color32>();
            float clippedSum = 0f; int patchCount = 0, dark = 0;
            if (patches != null)
                foreach (IList<Color32> patch in patches)
                {
                    if (patch == null || patch.Count == 0) continue;
                    patchCount++;
                    if (PatchColour(patch, out Color32 c, out float clipped)) colours.Add(Apply(c, gain));
                    else if (clipped < 0.5f) dark++;
                    clippedSum += clipped;
                }
            if (patchCount == 0) { result.problem = ReadProblem.NoFace; return result; }
            if (clippedSum / patchCount > 0.4f) { result.problem = ReadProblem.TooBright; return result; }
            if (colours.Count == 0) { result.problem = dark > 0 ? ReadProblem.TooDark : ReadProblem.TooBright; return result; }

            // patches of one face that look very different: the light falls from one side
            var labs = colours.ConvertAll(Lab);
            for (int i = 0; i < labs.Count; i++)
                for (int j = i + 1; j < labs.Count; j++)
                    if ((labs[i] - labs[j]).magnitude > UnevenDistance) { result.problem = ReadProblem.UnevenLight; return result; }

            Vector3 lab = Vector3.zero;
            foreach (Vector3 l in labs) lab += l;
            lab /= labs.Count;
            int rs = 0, gs = 0, bs = 0;
            foreach (Color32 c in colours) { rs += c.r; gs += c.g; bs += c.b; }
            result.colour = new Color32((byte)(rs / colours.Count), (byte)(gs / colours.Count), (byte)(bs / colours.Count), 255);
            if (lab.x < 8f) { result.problem = ReadProblem.TooDark; return result; }
            if (!LooksLikeSkin(lab)) { result.problem = ReadProblem.NotSkin; return result; }

            result.ita = Ita(lab);
            result.index = IndexOfIta(result.ita);
            foreach (float border in ItaBorders) if (Mathf.Abs(result.ita - border) < 2f) result.nearBorder = true;
            return result;
        }

        /// <summary>sRGB to CIE Lab (D65).</summary>
        public static Vector3 Lab(Color32 c)
        {
            float Lin(byte v) { float x = v / 255f; return x <= 0.04045f ? x / 12.92f : Mathf.Pow((x + 0.055f) / 1.055f, 2.4f); }
            float r = Lin(c.r), g = Lin(c.g), b = Lin(c.b);
            float x2 = (0.4124564f * r + 0.3575761f * g + 0.1804375f * b) / 0.95047f;
            float y2 = 0.2126729f * r + 0.7151522f * g + 0.0721750f * b;
            float z2 = (0.0193339f * r + 0.1191920f * g + 0.9503041f * b) / 1.08883f;
            float F(float t) => t > 0.008856f ? Mathf.Pow(t, 1f / 3f) : 7.787f * t + 16f / 116f;
            float fx = F(x2), fy = F(y2), fz = F(z2);
            return new Vector3(116f * fy - 16f, 500f * (fx - fy), 200f * (fy - fz));
        }
    }

    /// <summary>The selfie kept for the skin tone step: one small picture in the app's own folder on this phone (never sent anywhere), deleted on request.</summary>
    public static class SelfieStore
    {
        public static string FilePath => System.IO.Path.Combine(Application.persistentDataPath, "skin_tone_selfie.jpg");
        public static bool Exists { get { try { return System.IO.File.Exists(FilePath); } catch (System.Exception) { return false; } } }
        public static bool Save(byte[] jpeg) { try { System.IO.File.WriteAllBytes(FilePath, jpeg); return true; } catch (System.Exception) { return false; } }
        public static void Delete() { try { if (System.IO.File.Exists(FilePath)) System.IO.File.Delete(FilePath); } catch (System.Exception) { } }
    }
}
