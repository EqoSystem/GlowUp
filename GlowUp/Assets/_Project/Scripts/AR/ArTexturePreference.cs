using GlowUp.Data;

namespace GlowUp.AR
{
    /// <summary>
    /// Which texture (finish) AR Try-On shows, and where that choice came from. There are no texture chips any more
    /// (29 Nov 2026): the texture follows from the product.
    ///
    /// Order of trust: the texture the website lists for the product (products/{id}.finish), then what the scan read
    /// from the pack (the AI), then the usual texture of that kind of product (a gloss is glossy, a highlighter
    /// shimmers, a foundation is matte), then the default. The screen says which one it used, so the texture is never a
    /// silent guess. Pure logic, tested in Editor/Tests/ArTexturePreferenceTests.cs.
    /// </summary>
    public static class ArTexturePreference
    {
        /// <summary>Where the texture came from. Chosen = tapped by the user (only when the texture tabs are switched back on).</summary>
        public enum Source { Product, Scan, Kind, Default, Chosen }

        /// <summary>The texture to show. `names` = the textures the make-up layer knows (FallbackMakeupOverlay's list).</summary>
        public static string Choose(string productFinish, string scanFinish, string cosmeticType, string[] names, string defaultFinish, out Source source)
        {
            names = names ?? new string[0];
            string listed = ProductFinish.Clean(productFinish);
            if (System.Array.IndexOf(names, listed) >= 0 && listed.Length > 0) { source = Source.Product; return listed; }
            string read = ProductFinish.Clean(scanFinish);
            if (System.Array.IndexOf(names, read) >= 0 && read.Length > 0) { source = Source.Scan; return read; }
            string guess = UsualFor(cosmeticType);
            if (guess.Length > 0 && System.Array.IndexOf(names, guess) >= 0) { source = Source.Kind; return guess; }
            source = Source.Default;
            return defaultFinish;
        }

        /// <summary>The texture a kind of product usually has ("" = no usual one, e.g. a lipstick comes in every texture).</summary>
        public static string UsualFor(string cosmeticType)
        {
            string t = (cosmeticType ?? "").ToLowerInvariant();
            if (t.Contains("gloss")) return "glossy";
            if (t.Contains("highlighter")) return "shimmer";
            if (t.Contains("foundation") || t.Contains("concealer") || t.Contains("powder") || t.Contains("contour")
                || t.Contains("brow") || t.Contains("liner") || t.Contains("mascara")) return "matte";
            return "";
        }

        /// <summary>A few words for the one line under the product: where the texture came from.</summary>
        public static string SourceLine(Source source)
        {
            switch (source)
            {
                case Source.Product: return "from the product's details";
                case Source.Scan: return "read by the scan";
                case Source.Kind: return "usual for this kind";
                case Source.Chosen: return "your choice";
                default: return "standard look";
            }
        }

        /// <summary>The one line under the product, e.g. "Lips · Glossy · from the product's details". Kept short so it never wraps.</summary>
        public static string Line(string area, string finish, Source source)
        {
            string texture = string.IsNullOrEmpty(finish) ? "" : char.ToUpperInvariant(finish[0]) + finish.Substring(1);
            return (string.IsNullOrEmpty(area) ? "" : area + " · ") + texture + " · " + SourceLine(source);
        }
    }
}
