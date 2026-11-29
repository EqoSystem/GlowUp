using System;

namespace GlowUp.Scan
{
    /// <summary>
    /// A flat picture (a dim room, pale print on a pastel or shiny pack) gets its contrast stretched before the text
    /// reader sees it: the darkest 2% become black and the brightest 2% white, and everything between is spread out.
    /// A picture that already has good contrast is left alone, and so is one with almost nothing in it.
    ///
    /// The stretched copy is ONLY for the text reader: the pictures that are kept (and the shade colour) stay as the
    /// camera saw them. Plain C#: ScanContrastTests runs it in the Editor.
    /// </summary>
    public static class ScanContrast
    {
        /// <summary>Brightness spread (0 to 255, between the 2% darkest and 2% brightest) from which a picture counts as good already.</summary>
        public const int GoodSpread = 150;
        /// <summary>Below this spread there is nothing to bring out (a plain surface): left alone.</summary>
        public const int NothingBelow = 24;
        /// <summary>The share of pixels at each end that is allowed to become fully black or white.</summary>
        public const float Clip = 0.02f;

        /// <summary>
        /// The darkest and brightest brightness of the picture (0 to 255), leaving out the `Clip` share at each end.
        /// Every 4th pixel is looked at, which is plenty for this and 4 times quicker.
        /// </summary>
        public static void Spread(int[] pixels, int count, out int low, out int high)
        {
            var histogram = new int[256];
            int seen = 0;
            for (int i = 0; i < count; i += 4) { histogram[Brightness(pixels[i])]++; seen++; }
            int cut = (int)(seen * Clip);
            low = 0; high = 255;
            for (int sum = 0, v = 0; v < 256; v++) { sum += histogram[v]; if (sum > cut) { low = v; break; } }
            for (int sum = 0, v = 255; v >= 0; v--) { sum += histogram[v]; if (sum > cut) { high = v; break; } }
        }

        /// <summary>
        /// Writes the stretched picture into `into` (made bigger when needed) and returns true, or returns false (and
        /// leaves `into` alone) when the picture's contrast is good already or there is nothing in it.
        /// </summary>
        public static bool Stretch(int[] pixels, int count, ref int[] into)
        {
            if (pixels == null || count <= 0 || count > pixels.Length) return false;
            Spread(pixels, count, out int low, out int high);
            int spread = high - low;
            if (spread >= GoodSpread || spread < NothingBelow) return false;
            var map = new byte[256];
            for (int v = 0; v < 256; v++) map[v] = (byte)Math.Max(0, Math.Min(255, (v - low) * 255 / spread));
            if (into == null || into.Length < count) into = new int[count];
            for (int i = 0; i < count; i++)
            {
                int p = pixels[i];
                into[i] = (p & unchecked((int)0xFF000000)) | (map[(p >> 16) & 0xFF] << 16) | (map[(p >> 8) & 0xFF] << 8) | map[p & 0xFF];
            }
            return true;
        }

        /// <summary>How bright one ARGB pixel looks, 0 to 255 (green counts most, blue least, as the eye sees it).</summary>
        public static int Brightness(int argb) => (((argb >> 16) & 0xFF) * 77 + ((argb >> 8) & 0xFF) * 150 + (argb & 0xFF) * 29) >> 8;
    }
}
